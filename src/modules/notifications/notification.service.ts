import { prisma } from "../../config/prisma";

/**
 * NotificationService (SDD 3.2 / 6.1) : emails de confirmation et rappels.
 *
 * Transport :
 * - SENDGRID_API_KEY + MAIL_FROM définis → envoi réel via l'API SendGrid ;
 * - sinon → log structuré sur la sortie standard (développement, démo).
 * Les messages sont aussi conservés dans `outbox` (utile pour les tests).
 */

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export const outbox: EmailMessage[] = [];
const OUTBOX_LIMIT = 200;

async function deliver(message: EmailMessage) {
  outbox.push(message);
  if (outbox.length > OUTBOX_LIMIT) outbox.shift();

  const apiKey = process.env.SENDGRID_API_KEY;
  const from = process.env.MAIL_FROM;

  if (apiKey && from) {
    const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: message.to }] }],
        from: { email: from },
        subject: message.subject,
        content: [{ type: "text/plain", value: message.text }],
      }),
    });

    if (!response.ok) {
      throw new Error(`SendGrid error ${response.status}`);
    }
    return;
  }

  if (!process.env.VITEST) {
    console.log(
      JSON.stringify({ level: "info", event: "email", ...message })
    );
  }
}

/** Un échec d'envoi ne doit jamais faire échouer l'action métier. */
async function safeDeliver(message: EmailMessage) {
  // Pas d'email vers un compte supprimé (adresse anonymisée).
  if (message.to.endsWith("@bookloop.invalid")) return;

  try {
    await deliver(message);
  } catch (error) {
    console.error("Notification delivery failed:", error);
  }
}

export type LoanEvent =
  | "REQUESTED"
  | "ACCEPTED"
  | "REJECTED"
  | "CANCELLED"
  | "STARTED"
  | "RETURNED";

function formatDate(date: Date | null) {
  return date ? date.toISOString().slice(0, 10) : "-";
}

/** Appelé par LoanService à chaque changement de statut. */
export async function notifyLoanEvent(loanId: string, event: LoanEvent) {
  try {
    const loan = await prisma.loan.findUnique({
      where: { id: loanId },
      include: {
        book: { select: { title: true } },
        borrower: { select: { name: true, email: true } },
        lender: { select: { name: true, email: true } },
      },
    });

    if (!loan) return;

    const title = `« ${loan.book.title} »`;
    const { borrower, lender } = loan;
    const messages: EmailMessage[] = [];

    switch (event) {
      case "REQUESTED":
        messages.push({
          to: lender.email,
          subject: `Nouvelle demande d'emprunt pour ${title}`,
          text:
            `${borrower.name} souhaite emprunter ${title}.` +
            (loan.message ? `\nMessage : ${loan.message}` : "") +
            "\nConnectez-vous à BookLoop pour accepter ou refuser.",
        });
        break;
      case "ACCEPTED":
        messages.push({
          to: borrower.email,
          subject: `Demande acceptée : ${title}`,
          text: `${lender.name} a accepté votre demande. Convenez ensemble de la remise en main propre.`,
        });
        break;
      case "REJECTED":
        messages.push({
          to: borrower.email,
          subject: `Demande refusée : ${title}`,
          text: `Votre demande d'emprunt pour ${title} n'a pas été acceptée.`,
        });
        break;
      case "CANCELLED":
        messages.push({
          to: lender.email,
          subject: `Demande annulée : ${title}`,
          text: `${borrower.name} a annulé sa demande d'emprunt.`,
        });
        break;
      case "STARTED":
        messages.push({
          to: borrower.email,
          subject: `Prêt en cours : ${title}`,
          text: `Le prêt a commencé. Date de retour prévue : ${formatDate(loan.dueDate)}.`,
        });
        break;
      case "RETURNED":
        for (const user of [borrower, lender]) {
          messages.push({
            to: user.email,
            subject: `Retour confirmé : ${title}`,
            text: "Le prêt est clôturé. Pensez à évaluer l'autre partie sur BookLoop.",
          });
        }
        break;
    }

    for (const message of messages) {
      await safeDeliver(message);
    }
  } catch (error) {
    console.error("notifyLoanEvent failed:", error);
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Rappels automatiques avant échéance (SRS 3.1.3).
 * Un seul rappel par prêt en cours dont l'échéance tombe dans la fenêtre
 * (ou est dépassée). La réservation de `reminderSentAt` est atomique,
 * ce qui évite les doublons si plusieurs instances de l'API tournent.
 */
export async function sendDueReminders(
  now: Date = new Date(),
  windowDays = Number(process.env.REMINDER_DAYS_BEFORE ?? 2)
) {
  const limit = new Date(now.getTime() + windowDays * DAY_MS);

  const candidates = await prisma.loan.findMany({
    where: {
      status: "ONGOING",
      reminderSentAt: null,
      dueDate: { not: null, lte: limit },
    },
    select: { id: true },
  });

  let sent = 0;

  for (const { id } of candidates) {
    const claimed = await prisma.loan.updateMany({
      where: { id, status: "ONGOING", reminderSentAt: null },
      data: { reminderSentAt: now },
    });

    if (claimed.count !== 1) continue;

    const loan = await prisma.loan.findUniqueOrThrow({
      where: { id },
      include: {
        book: { select: { title: true } },
        borrower: { select: { email: true } },
        lender: { select: { email: true } },
      },
    });

    const overdue = loan.dueDate !== null && loan.dueDate < now;
    const subject = overdue
      ? `Retard : « ${loan.book.title} » devait être rendu le ${formatDate(loan.dueDate)}`
      : `Rappel : « ${loan.book.title} » est à rendre le ${formatDate(loan.dueDate)}`;

    await safeDeliver({
      to: loan.borrower.email,
      subject,
      text: "Merci de convenir avec le prêteur de la remise du livre, puis de confirmer le retour sur BookLoop.",
    });

    if (overdue) {
      await safeDeliver({
        to: loan.lender.email,
        subject,
        text: "L'emprunteur a été relancé. En cas de litige, vous pouvez signaler le prêt depuis BookLoop.",
      });
    }

    sent++;
  }

  return { sent };
}

let timer: NodeJS.Timeout | null = null;

/** Tâche périodique lancée par server.ts (pas par app.ts, pour les tests). */
export function startReminderScheduler(
  intervalMs = Number(process.env.REMINDER_INTERVAL_MS ?? 60 * 60 * 1000)
) {
  if (timer) return;

  const run = () => {
    sendDueReminders()
      .then(({ sent }) => {
        if (sent > 0) {
          console.log(
            JSON.stringify({ level: "info", event: "reminders_sent", sent })
          );
        }
      })
      .catch((error) => console.error("Reminder job failed:", error));
  };

  run();
  timer = setInterval(run, intervalMs);
  timer.unref();
}

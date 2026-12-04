import type { Types } from "mongoose";
import { Loan } from "../models/loan.model.js";
import { isOverdue, reminderLimit } from "../utils/loanRules.js";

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
    console.log(JSON.stringify({ level: "info", event: "email", ...message }));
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

interface LoanForMail {
  message: string | null;
  dueDate: Date | null;
  book?: { title: string } | null;
  borrower?: { name: string; email: string } | null;
  lender?: { name: string; email: string } | null;
}

async function loadLoanForMail(loanId: Types.ObjectId | string) {
  return Loan.findById(loanId)
    .populate([
      { path: "book", select: "title" },
      { path: "borrower", select: "name email" },
      { path: "lender", select: "name email" },
    ])
    .lean<LoanForMail>();
}

/** Appelé par le contrôleur des prêts à chaque changement de statut. */
export async function notifyLoanEvent(
  loanId: Types.ObjectId | string,
  event: LoanEvent
): Promise<void> {
  try {
    const loan = await loadLoanForMail(loanId);

    if (!loan?.book || !loan.borrower || !loan.lender) return;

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

/**
 * Rappels automatiques avant échéance (SRS 3.1.3).
 * Un seul rappel par prêt en cours dont l'échéance tombe dans la fenêtre
 * (ou est dépassée). La réservation de `reminderSentAt` est atomique,
 * ce qui évite les doublons si plusieurs instances de l'API tournent.
 */
export async function sendDueReminders(
  now: Date = new Date(),
  windowDays = Number(process.env.REMINDER_DAYS_BEFORE ?? 2)
): Promise<{ sent: number }> {
  const candidates = await Loan.find({
    status: "ONGOING",
    reminderSentAt: null,
    dueDate: { $ne: null, $lte: reminderLimit(now, windowDays) },
  }).select("_id");

  let sent = 0;

  for (const { _id } of candidates) {
    const claimed = await Loan.updateOne(
      { _id, status: "ONGOING", reminderSentAt: null },
      { reminderSentAt: now }
    );

    if (claimed.modifiedCount !== 1) continue;

    const loan = await loadLoanForMail(_id);

    if (!loan?.book || !loan.borrower || !loan.lender) continue;

    const overdue = isOverdue(loan.dueDate, now);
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
): void {
  if (timer) return;

  const run = () => {
    sendDueReminders()
      .then(({ sent }) => {
        if (sent > 0) {
          console.log(JSON.stringify({ level: "info", event: "reminders_sent", sent }));
        }
      })
      .catch((error) => console.error("Reminder job failed:", error));
  };

  run();
  timer = setInterval(run, intervalMs);
  timer.unref();
}

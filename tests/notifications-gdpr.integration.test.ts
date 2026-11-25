import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";

import app from "../src/app";
import { prisma } from "../src/config/prisma";
import {
  outbox,
  sendDueReminders,
} from "../src/modules/notifications/notification.service";

describe("Notifications, due-date reminders and GDPR rights", () => {
  const suffix = randomUUID();
  const password = "BookLoopTest123!";
  const userIds: string[] = [];
  const bookIds: string[] = [];

  let lender: { id: string; token: string; email: string };
  let borrower: { id: string; token: string; email: string };
  let bookId: string;
  let loanId: string;

  async function createUser(name: string) {
    const email = `${name.toLowerCase()}-${suffix}@example.com`;
    const registered = await request(app)
      .post("/api/auth/register")
      .send({ name, email, password });
    expect(registered.status).toBe(201);
    userIds.push(registered.body.user.id);

    const login = await request(app)
      .post("/api/auth/login")
      .send({ email, password });

    return {
      id: registered.body.user.id as string,
      token: login.body.token as string,
      email,
    };
  }

  function mailsTo(email: string) {
    return outbox.filter((m) => m.to === email);
  }

  beforeAll(async () => {
    lender = await createUser("NotifLender");
    borrower = await createUser("NotifBorrower");

    const book = await request(app)
      .post("/api/books")
      .set("Authorization", `Bearer ${lender.token}`)
      .send({ title: "Notification Book", author: "Author", condition: "Good" });
    bookId = book.body.book.id;
    bookIds.push(bookId);
  });

  afterAll(async () => {
    try {
      await prisma.review.deleteMany({ where: { loan: { bookId: { in: bookIds } } } });
      await prisma.loan.deleteMany({ where: { bookId: { in: bookIds } } });
      await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
      await prisma.auditLog.deleteMany({ where: { entityId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    } finally {
      await prisma.$disconnect();
    }
  });

  it("emails the lender when a loan is requested", async () => {
    const loan = await request(app)
      .post("/api/loans")
      .set("Authorization", `Bearer ${borrower.token}`)
      .send({ bookId, message: "Hello!" });
    expect(loan.status).toBe(201);
    loanId = loan.body.loan.id;

    expect(mailsTo(lender.email).some((m) => m.subject.includes("Nouvelle demande"))).toBe(true);
  });

  it("emails the borrower when the loan is accepted and started", async () => {
    await request(app)
      .patch(`/api/loans/${loanId}/accept`)
      .set("Authorization", `Bearer ${lender.token}`)
      .expect(200);

    const due = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await request(app)
      .patch(`/api/loans/${loanId}/start`)
      .set("Authorization", `Bearer ${lender.token}`)
      .send({ dueDate: due })
      .expect(200);

    const subjects = mailsTo(borrower.email).map((m) => m.subject);
    expect(subjects.some((s) => s.startsWith("Demande acceptée"))).toBe(true);
    expect(subjects.some((s) => s.startsWith("Prêt en cours"))).toBe(true);
  });

  it("shows the borrower's reliability rating to the lender", async () => {
    const loans = await request(app)
      .get("/api/loans/mine")
      .set("Authorization", `Bearer ${lender.token}`);
    const loan = loans.body.loans.find((l: { id: string }) => l.id === loanId);
    expect(loan.borrower).toHaveProperty("ratingAvg");
  });

  it("sends exactly one reminder before the due date", async () => {
    const before = mailsTo(borrower.email).length;

    await sendDueReminders();
    await sendDueReminders();

    const reminders = mailsTo(borrower.email)
      .slice(before)
      .filter((m) => m.subject.startsWith("Rappel"));
    expect(reminders).toHaveLength(1);

    const loan = await prisma.loan.findUniqueOrThrow({ where: { id: loanId } });
    expect(loan.reminderSentAt).not.toBeNull();
  });

  it("refuses account deletion while a loan is ongoing", async () => {
    const response = await request(app)
      .delete("/api/profile/me")
      .set("Authorization", `Bearer ${borrower.token}`);
    expect(response.status).toBe(409);
    expect(response.body.error).toBe("ACTIVE_LOANS");
  });

  it("notifies both parties once the return is confirmed by both", async () => {
    await request(app)
      .patch(`/api/loans/${loanId}/return`)
      .set("Authorization", `Bearer ${borrower.token}`)
      .expect(200);
    expect(mailsTo(lender.email).some((m) => m.subject.startsWith("Retour confirmé"))).toBe(false);

    await request(app)
      .patch(`/api/loans/${loanId}/return`)
      .set("Authorization", `Bearer ${lender.token}`)
      .expect(200);
    expect(mailsTo(lender.email).some((m) => m.subject.startsWith("Retour confirmé"))).toBe(true);
    expect(mailsTo(borrower.email).some((m) => m.subject.startsWith("Retour confirmé"))).toBe(true);
  });

  it("exports the user's personal data", async () => {
    const response = await request(app)
      .get("/api/profile/me/export")
      .set("Authorization", `Bearer ${borrower.token}`);
    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe(borrower.email);
    expect(response.body.user.borrowedLoans).toHaveLength(1);
    expect(response.body.user).not.toHaveProperty("passwordHash");
  });

  it("soft-deletes and anonymises the account", async () => {
    const response = await request(app)
      .delete("/api/profile/me")
      .set("Authorization", `Bearer ${borrower.token}`);
    expect(response.status).toBe(204);

    const user = await prisma.user.findUniqueOrThrow({ where: { id: borrower.id } });
    expect(user.deletedAt).not.toBeNull();
    expect(user.email).not.toBe(borrower.email);
    expect(user.name).toBe("Utilisateur supprimé");

    const me = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${borrower.token}`);
    expect(me.status).toBe(401);

    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: borrower.email, password });
    expect(login.status).toBe(401);

    const log = await prisma.auditLog.findFirst({
      where: { action: "ACCOUNT_DELETED", entityId: borrower.id },
    });
    expect(log).not.toBeNull();
  });
});

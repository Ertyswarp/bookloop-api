import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";

import app from "../src/app";
import { prisma } from "../src/config/prisma";

describe("Reports, admin moderation and audit log", () => {
  const suffix = randomUUID();
  const password = "BookLoopTest123!";
  const userIds: string[] = [];
  const bookIds: string[] = [];

  let admin: { id: string; token: string };
  let alice: { id: string; token: string };
  let bob: { id: string; token: string };
  let bookId: string;
  let reportId: string;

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
    expect(login.status).toBe(200);

    return {
      id: registered.body.user.id as string,
      token: login.body.token as string,
    };
  }

  beforeAll(async () => {
    admin = await createUser("ReportAdmin");
    alice = await createUser("ReportAlice");
    bob = await createUser("ReportBob");

    await prisma.user.update({
      where: { id: admin.id },
      data: { role: "ADMIN" },
    });

    const book = await request(app)
      .post("/api/books")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ title: "Report Test Book", author: "Author", condition: "Good" });
    expect(book.status).toBe(201);
    bookId = book.body.book.id;
    bookIds.push(bookId);
  });

  afterAll(async () => {
    try {
      await prisma.report.deleteMany({ where: { reporterId: { in: userIds } } });
      await prisma.auditLog.deleteMany({
        where: { OR: [{ actorId: { in: userIds } }, { entityId: { in: userIds } }] },
      });
      await prisma.book.deleteMany({ where: { id: { in: bookIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    } finally {
      await prisma.$disconnect();
    }
  });

  it("logs account creation in the audit log", async () => {
    const log = await prisma.auditLog.findFirst({
      where: { action: "ACCOUNT_CREATED", entityId: alice.id },
    });
    expect(log).not.toBeNull();
  });

  it("requires a target and a reason to report", async () => {
    const response = await request(app)
      .post("/api/reports")
      .set("Authorization", `Bearer ${bob.token}`)
      .send({ reason: "No target here" });
    expect(response.status).toBe(400);
  });

  it("forbids reporting oneself", async () => {
    const response = await request(app)
      .post("/api/reports")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ targetBookId: bookId, reason: "My own book" });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("CANNOT_REPORT_SELF");
  });

  it("lets a user report another user", async () => {
    const response = await request(app)
      .post("/api/reports")
      .set("Authorization", `Bearer ${bob.token}`)
      .send({ targetUserId: alice.id, targetBookId: bookId, reason: "Book description is misleading" });
    expect(response.status).toBe(201);
    expect(response.body.report.status).toBe("OPEN");
    reportId = response.body.report.id;
  });

  it("refuses admin routes to standard users (RBAC)", async () => {
    const response = await request(app)
      .get("/api/admin/reports")
      .set("Authorization", `Bearer ${bob.token}`);
    expect(response.status).toBe(403);
  });

  it("lists open reports for admins", async () => {
    const response = await request(app)
      .get("/api/admin/reports?status=OPEN")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(response.status).toBe(200);
    const ids = response.body.reports.map((r: { id: string }) => r.id);
    expect(ids).toContain(reportId);
  });

  it("resolves a report once", async () => {
    const first = await request(app)
      .patch(`/api/admin/reports/${reportId}/resolve`)
      .set("Authorization", `Bearer ${admin.token}`);
    expect(first.status).toBe(200);
    expect(first.body.report.status).toBe("RESOLVED");

    const second = await request(app)
      .patch(`/api/admin/reports/${reportId}/resolve`)
      .set("Authorization", `Bearer ${admin.token}`);
    expect(second.status).toBe(409);
  });

  it("suspends an account, which blocks its token and hides its books", async () => {
    const suspend = await request(app)
      .patch(`/api/admin/users/${alice.id}/suspend`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ suspended: true });
    expect(suspend.status).toBe(200);
    expect(suspend.body.user.isSuspended).toBe(true);

    const me = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${alice.token}`);
    expect(me.status).toBe(401);

    const catalog = await request(app).get("/api/books");
    const ids = catalog.body.books.map((b: { id: string }) => b.id);
    expect(ids).not.toContain(bookId);

    const reactivate = await request(app)
      .patch(`/api/admin/users/${alice.id}/suspend`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ suspended: false });
    expect(reactivate.status).toBe(200);
  });

  it("records moderation actions in the audit log", async () => {
    const response = await request(app)
      .get("/api/admin/audit-logs")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(response.status).toBe(200);

    const actions = response.body.logs
      .filter((l: { entityId: string }) => [alice.id, reportId].includes(l.entityId))
      .map((l: { action: string }) => l.action);

    expect(actions).toEqual(
      expect.arrayContaining([
        "REPORT_RESOLVED",
        "ACCOUNT_SUSPENDED",
        "ACCOUNT_REACTIVATED",
      ])
    );
  });

  it("exposes a public profile with rating but no contact data", async () => {
    const response = await request(app).get(`/api/users/${alice.id}`);
    expect(response.status).toBe(200);
    expect(response.body.user.name).toBe("ReportAlice");
    expect(response.body.user).toHaveProperty("ratingAvg");
    expect(response.body.user).not.toHaveProperty("email");
    expect(response.body.user.books.map((b: { id: string }) => b.id)).toContain(bookId);
  });

  it("supports PUT to update a book", async () => {
    const response = await request(app)
      .put(`/api/books/${bookId}`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ condition: "Very good" });
    expect(response.status).toBe(200);
    expect(response.body.book.condition).toBe("Very good");
  });
});

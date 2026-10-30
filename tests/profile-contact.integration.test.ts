import { randomUUID } from "node:crypto";
import {
  beforeAll,
  afterAll,
  describe,
  expect,
  it,
} from "vitest";
import request from "supertest";

import app from "../src/app";
import { prisma } from "../src/config/prisma";

describe("Profile and Loan Contact Privacy", () => {
  const suffix = randomUUID();
  const password = "BookLoopTest123!";

  // Fictional test numbers
  const ownerPhone = "+33600000001";
  const borrowerPhone = "+33600000002";

  const userIds: string[] = [];
  const bookIds: string[] = [];

  let ownerToken: string;
  let borrowerToken: string;
  let outsiderToken: string;

  let bookId: string;
  let loanId: string;

  async function createUser(name: string) {
    const email = `${name.toLowerCase()}-${suffix}@example.com`;

    const registration = await request(app)
      .post("/api/auth/register")
      .send({ name, email, password });

    expect(registration.status).toBe(201);
    userIds.push(registration.body.user.id);

    const login = await request(app)
      .post("/api/auth/login")
      .send({ email, password });

    expect(login.status).toBe(200);

    return login.body.token as string;
  }

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL;

    if (!databaseUrl) {
      throw new Error("DATABASE_URL is missing");
    }

    const dbName = new URL(databaseUrl)
      .pathname.split("/")
      .pop();

    if (dbName !== "bookloop_test") {
      throw new Error(
        "Tests must use bookloop_test, not the development database"
      );
    }

    ownerToken = await createUser("ContactOwner");
    borrowerToken = await createUser("ContactBorrower");
    outsiderToken = await createUser("ContactOutsider");

    const bookResponse = await request(app)
      .post("/api/books")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        title: "Privacy Test Book",
        author: "Test Author",
        condition: "Good",
      });

    expect(bookResponse.status).toBe(201);

    bookId = bookResponse.body.book.id;
    bookIds.push(bookId);

    const loanResponse = await request(app)
      .post("/api/loans")
      .set("Authorization", `Bearer ${borrowerToken}`)
      .send({ bookId });

    expect(loanResponse.status).toBe(201);
    loanId = loanResponse.body.loan.id;
  });

  afterAll(async () => {
    if (bookIds.length > 0) {
      await prisma.loan.deleteMany({
        where: { bookId: { in: bookIds } },
      });

      await prisma.book.deleteMany({
        where: { id: { in: bookIds } },
      });
    }

    if (userIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: userIds } },
      });
    }

    await prisma.$disconnect();
  });

  it("rejects profile access without authentication", async () => {
    const response = await request(app)
      .get("/api/profile/me");

    expect(response.status).toBe(401);
  });

  it("saves a phone number and enables sharing", async () => {
    const response = await request(app)
      .patch("/api/profile/me")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        phoneNumber: ownerPhone,
        sharePhoneWithLoans: true,
      });

    expect(response.status).toBe(200);
    expect(response.body.profile.phoneNumber).toBe(ownerPhone);
    expect(response.body.profile.sharePhoneWithLoans).toBe(true);
    expect(response.body.profile.passwordHash).toBeUndefined();
  });

  it("rejects invalid phone numbers", async () => {
    const response = await request(app)
      .patch("/api/profile/me")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ phoneNumber: "not-a-phone-number" });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("VALIDATION_ERROR");
  });

  it("hides contact details while REQUESTED", async () => {
    const response = await request(app)
      .get(`/api/loans/${loanId}/contact`)
      .set("Authorization", `Bearer ${borrowerToken}`);

    expect(response.status).toBe(409);
    expect(response.body.error).toBe("INVALID_LOAN_STATUS");
    expect(JSON.stringify(response.body)).not.toContain(ownerPhone);
  });

  it("reveals the owner's phone after acceptance", async () => {
    const accepted = await request(app)
      .patch(`/api/loans/${loanId}/accept`)
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(accepted.status).toBe(200);
    expect(accepted.body.loan.status).toBe("ACCEPTED");

    const response = await request(app)
      .get(`/api/loans/${loanId}/contact`)
      .set("Authorization", `Bearer ${borrowerToken}`);

    expect(response.status).toBe(200);
    expect(response.body.contact.phoneNumber).toBe(ownerPhone);
  });

  it("does not reveal the borrower's phone without consent", async () => {
    const response = await request(app)
      .get(`/api/loans/${loanId}/contact`)
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(response.status).toBe(200);
    expect(response.body.contact.phoneNumber).toBeNull();
  });

  it("allows the borrower to share their phone independently", async () => {
    const updated = await request(app)
      .patch("/api/profile/me")
      .set("Authorization", `Bearer ${borrowerToken}`)
      .send({
        phoneNumber: borrowerPhone,
        sharePhoneWithLoans: true,
      });

    expect(updated.status).toBe(200);

    const response = await request(app)
      .get(`/api/loans/${loanId}/contact`)
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(response.status).toBe(200);
    expect(response.body.contact.phoneNumber).toBe(borrowerPhone);
  });

  it("rejects contact access from unrelated users", async () => {
    const response = await request(app)
      .get(`/api/loans/${loanId}/contact`)
      .set("Authorization", `Bearer ${outsiderToken}`);

    expect(response.status).toBe(403);
    expect(JSON.stringify(response.body)).not.toContain(ownerPhone);
    expect(JSON.stringify(response.body)).not.toContain(borrowerPhone);
  });

  it("keeps contact available during an ongoing loan", async () => {
    const dueDate = new Date(Date.now() + 14 * 86400000)
      .toISOString()
      .slice(0, 10);

    const started = await request(app)
      .patch(`/api/loans/${loanId}/start`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ dueDate });

    expect(started.status).toBe(200);
    expect(started.body.loan.status).toBe("ONGOING");

    const response = await request(app)
      .get(`/api/loans/${loanId}/contact`)
      .set("Authorization", `Bearer ${borrowerToken}`);

    expect(response.status).toBe(200);
    expect(response.body.contact.phoneNumber).toBe(ownerPhone);
  });

  it("stops sharing immediately when consent is disabled", async () => {
    const updated = await request(app)
      .patch("/api/profile/me")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ sharePhoneWithLoans: false });

    expect(updated.status).toBe(200);

    const response = await request(app)
      .get(`/api/loans/${loanId}/contact`)
      .set("Authorization", `Bearer ${borrowerToken}`);

    expect(response.status).toBe(200);
    expect(response.body.contact.phoneNumber).toBeNull();
  });

  it("does not expose phone numbers in general API responses", async () => {
    const catalog = await request(app)
      .get("/api/books");

    const loans = await request(app)
      .get("/api/loans/mine")
      .set("Authorization", `Bearer ${borrowerToken}`);

    expect(catalog.status).toBe(200);
    expect(loans.status).toBe(200);

    for (const response of [catalog, loans]) {
      const body = JSON.stringify(response.body);

      expect(body).not.toContain(ownerPhone);
      expect(body).not.toContain(borrowerPhone);
      expect(body).not.toContain("phoneNumber");
    }
  });


  it("hides contact details after both users confirm return", async () => {
    // First confirmation: the lender
    const lenderReturn = await request(app)
      .patch(`/api/loans/${loanId}/return`)
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(lenderReturn.status).toBe(200);
    expect(lenderReturn.body.loan.status).toBe("ONGOING");
    expect(lenderReturn.body.loan.lenderConfirmed).toBe(true);
    expect(lenderReturn.body.loan.borrowerConfirmed).toBe(false);

    // Second confirmation: the borrower
    const borrowerReturn = await request(app)
      .patch(`/api/loans/${loanId}/return`)
      .set("Authorization", `Bearer ${borrowerToken}`);

    expect(borrowerReturn.status).toBe(200);
    expect(borrowerReturn.body.loan.status).toBe("RETURNED");
    expect(borrowerReturn.body.loan.borrowerConfirmed).toBe(true);
    expect(borrowerReturn.body.loan.lenderConfirmed).toBe(true);

    // Contact information must no longer be accessible
    const response = await request(app)
      .get(`/api/loans/${loanId}/contact`)
      .set("Authorization", `Bearer ${borrowerToken}`);

    expect(response.status).toBe(409);
    expect(response.body.error).toBe("INVALID_LOAN_STATUS");
    expect(JSON.stringify(response.body)).not.toContain(ownerPhone);
  });
});
import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import request from "supertest";

import app from "../src/app";
import { prisma } from "../src/config/prisma";

describe("Books and Loans integration", () => {
  const users: string[] = [];
  const books: string[] = [];

  const suffix = randomUUID();
  const password = "BookLoopTest123!";

  let aliceToken: string;
  let bobToken: string;
  let charlieToken: string;

  let aliceId: string;
  let bookId: string;
  let bobLoanId: string;
  let charlieLoanId: string;

  async function createTestUser(name: string) {
    const email = `${name.toLowerCase()}-${suffix}@example.com`;

    const registration = await request(app)
      .post("/api/auth/register")
      .send({ name, email, password });

    expect(registration.status).toBe(201);

    const userId: string = registration.body.user.id;
    users.push(userId);

    const login = await request(app)
      .post("/api/auth/login")
      .send({ email, password });

    expect(login.status).toBe(200);

    return {
      id: userId,
      token: login.body.token as string,
    };
  }

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL;

    if (
      !databaseUrl ||
      !new URL(databaseUrl).pathname
        .split("/")
        .pop()
        ?.includes("bookloop_test")
    ) {
      throw new Error(
        "Integration tests require the bookloop_test database"
      );
    }

    const alice = await createTestUser("Alice");
    const bob = await createTestUser("Bob");
    const charlie = await createTestUser("Charlie");

    aliceId = alice.id;
    aliceToken = alice.token;
    bobToken = bob.token;
    charlieToken = charlie.token;
  });

  afterAll(async () => {
    if (books.length > 0) {
      await prisma.loan.deleteMany({
        where: { bookId: { in: books } },
      });

      await prisma.book.deleteMany({
        where: { id: { in: books } },
      });
    }

    if (users.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: users } },
      });
    }

    await prisma.$disconnect();
  });

  it("creates a book owned by Alice", async () => {
    const response = await request(app)
      .post("/api/books")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({
        title: "1984",
        author: "George Orwell",
        condition: "Good",
        genre: "Dystopian Fiction",
      });

    expect(response.status).toBe(201);
    expect(response.body.book.ownerId).toBe(aliceId);
    expect(response.body.book.status).toBe("AVAILABLE");

    bookId = response.body.book.id;
    books.push(bookId);
  });

  it("allows Bob and Charlie to request the book", async () => {
    const bob = await request(app)
      .post("/api/loans")
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ bookId });

    expect(bob.status).toBe(201);
    expect(bob.body.loan.status).toBe("REQUESTED");
    bobLoanId = bob.body.loan.id;

    const charlie = await request(app)
      .post("/api/loans")
      .set("Authorization", `Bearer ${charlieToken}`)
      .send({ bookId });

    expect(charlie.status).toBe(201);
    charlieLoanId = charlie.body.loan.id;
  });

  it("prevents duplicate active requests", async () => {
    const response = await request(app)
      .post("/api/loans")
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ bookId });

    expect(response.status).toBe(409);
    expect(response.body.error).toBe("LOAN_ALREADY_REQUESTED");
  });

  it("prevents Bob from modifying Alice's book", async () => {
    const response = await request(app)
      .patch(`/api/books/${bookId}`)
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ condition: "Poor" });

    expect(response.status).toBe(403);
  });

  it("prevents Bob from accepting a request", async () => {
    const response = await request(app)
      .patch(`/api/loans/${bobLoanId}/accept`)
      .set("Authorization", `Bearer ${bobToken}`);

    expect(response.status).toBe(403);
  });

  it("allows Alice to accept Bob's request", async () => {
    const response = await request(app)
      .patch(`/api/loans/${bobLoanId}/accept`)
      .set("Authorization", `Bearer ${aliceToken}`);

    expect(response.status).toBe(200);
    expect(response.body.loan.status).toBe("ACCEPTED");
  });

  it("automatically rejects Charlie's request", async () => {
    const response = await request(app)
      .get("/api/loans/mine")
      .set("Authorization", `Bearer ${charlieToken}`);

    expect(response.status).toBe(200);

    const loan = response.body.loans.find(
      (item: { id: string }) => item.id === charlieLoanId
    );

    expect(loan.status).toBe("REJECTED");
  });

  it("prevents editing an accepted book", async () => {
    const response = await request(app)
      .patch(`/api/books/${bookId}`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ condition: "Fair" });

    expect(response.status).toBe(409);
  });

  it("allows Alice to confirm handover", async () => {
    const response = await request(app)
      .patch(`/api/loans/${bobLoanId}/start`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({
        dueDate: new Date(Date.now() + 14 * 86400000)
          .toISOString()
          .slice(0, 10),
      });

    expect(response.status).toBe(200);
    expect(response.body.loan.status).toBe("ONGOING");
  });

  it("keeps the loan ongoing after only Alice confirms", async () => {
    const response = await request(app)
      .patch(`/api/loans/${bobLoanId}/return`)
      .set("Authorization", `Bearer ${aliceToken}`);

    expect(response.status).toBe(200);
    expect(response.body.loan.status).toBe("ONGOING");
    expect(response.body.loan.lenderConfirmed).toBe(true);
    expect(response.body.loan.borrowerConfirmed).toBe(false);
  });

  it("completes the return when Bob also confirms", async () => {
    const response = await request(app)
      .patch(`/api/loans/${bobLoanId}/return`)
      .set("Authorization", `Bearer ${bobToken}`);

    expect(response.status).toBe(200);
    expect(response.body.loan.status).toBe("RETURNED");
    expect(response.body.loan.borrowerConfirmed).toBe(true);
    expect(response.body.loan.lenderConfirmed).toBe(true);
  });

  it("makes the book available again", async () => {
    const response = await request(app)
      .get(`/api/books/${bookId}`);

    expect(response.status).toBe(200);
    expect(response.body.book.status).toBe("AVAILABLE");
  });

  it("prevents returning the same loan twice", async () => {
    const response = await request(app)
      .patch(`/api/loans/${bobLoanId}/return`)
      .set("Authorization", `Bearer ${aliceToken}`);

    expect(response.status).toBe(409);
    expect(response.body.error).toBe("INVALID_LOAN_STATUS");
  });
});
import { randomUUID } from "node:crypto";
import {
  beforeAll, afterAll, describe, expect, it,
} from "vitest";
import request from "supertest";

import app from "../src/app";
import { prisma } from "../src/config/prisma";

describe("Reviews & Ratings integration", () => {
  const suffix = randomUUID();
  const password = "BookLoopTest123!";
  const userIds: string[] = [];
  const bookIds: string[] = [];

  let aliceId: string;
  let aliceToken: string;
  let bobToken: string;
  let charlieToken: string;
  let bookId: string;
  let loanId: string;

  async function createUser(name: string) {
    const email =
      `${name.toLowerCase()}-${suffix}@example.com`;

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
    const url = process.env.DATABASE_URL;

    if (
      !url ||
      new URL(url).pathname.split("/").pop() !== "bookloop_test"
    ) {
      throw new Error("Tests require the bookloop_test database");
    }

    const alice = await createUser("ReviewAlice");
    const bob = await createUser("ReviewBob");
    const charlie = await createUser("ReviewCharlie");

    aliceId = alice.id;
    aliceToken = alice.token;
    bobToken = bob.token;
    charlieToken = charlie.token;

    const book = await request(app)
      .post("/api/books")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({
        title: "Review Integration Test",
        author: "Test Author",
        condition: "Good",
      });

    expect(book.status).toBe(201);
    bookId = book.body.book.id;
    bookIds.push(bookId);

    const loan = await request(app)
      .post("/api/loans")
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ bookId });

    expect(loan.status).toBe(201);
    loanId = loan.body.loan.id;
  });

  afterAll(async () => {
    try {
      if (bookIds.length) {
        await prisma.review.deleteMany({
          where: { loan: { bookId: { in: bookIds } } },
        });
        await prisma.loan.deleteMany({
          where: { bookId: { in: bookIds } },
        });
        await prisma.book.deleteMany({
          where: { id: { in: bookIds } },
        });
      }

      if (userIds.length) {
        await prisma.user.deleteMany({
          where: { id: { in: userIds } },
        });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  it("rejects reviews without authentication", async () => {
    const response = await request(app)
      .post("/api/reviews")
      .send({ loanId, rating: 5 });

    expect(response.status).toBe(401);
  });

  it("rejects invalid ratings", async () => {
    for (const rating of [0, 6, 3.5]) {
      const response = await request(app)
        .post("/api/reviews")
        .set("Authorization", `Bearer ${bobToken}`)
        .send({ loanId, rating });

      expect(response.status).toBe(400);
    }
  });

  it("rejects reviews before the loan is returned", async () => {
    const response = await request(app)
      .post("/api/reviews")
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ loanId, rating: 5 });

    expect(response.status).toBe(409);
    expect(response.body.error).toBe("LOAN_NOT_RETURNED");
  });

  it("rejects reviews from unrelated users", async () => {
    const response = await request(app)
      .post("/api/reviews")
      .set("Authorization", `Bearer ${charlieToken}`)
      .send({ loanId, rating: 1 });

    expect(response.status).toBe(403);
    expect(response.body.error).toBe("FORBIDDEN");
  });

  it("completes the loan after both return confirmations", async () => {
    const accepted = await request(app)
      .patch(`/api/loans/${loanId}/accept`)
      .set("Authorization", `Bearer ${aliceToken}`);

    expect(accepted.status).toBe(200);

    const dueDate = new Date(Date.now() + 14 * 86400000)
      .toISOString()
      .slice(0, 10);

    const started = await request(app)
      .patch(`/api/loans/${loanId}/start`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ dueDate });

    expect(started.status).toBe(200);
    expect(started.body.loan.status).toBe("ONGOING");

    const lender = await request(app)
      .patch(`/api/loans/${loanId}/return`)
      .set("Authorization", `Bearer ${aliceToken}`);

    expect(lender.status).toBe(200);
    expect(lender.body.loan.status).toBe("ONGOING");

    const borrower = await request(app)
      .patch(`/api/loans/${loanId}/return`)
      .set("Authorization", `Bearer ${bobToken}`);

    expect(borrower.status).toBe(200);
    expect(borrower.body.loan.status).toBe("RETURNED");
  });

  it("allows Bob to review Alice after return", async () => {
    const response = await request(app)
      .post("/api/reviews")
      .set("Authorization", `Bearer ${bobToken}`)
      .send({
        loanId,
        rating: 5,
        comment: "Excellent book exchange!",
      });

    expect(response.status).toBe(201);
    expect(response.body.review.rating).toBe(5);
    expect(response.body.review.target.id).toBe(aliceId);

    const alice = await prisma.user.findUniqueOrThrow({
      where: { id: aliceId },
      select: { ratingAvg: true },
    });

    expect(alice.ratingAvg).toBe(5);
  });

  it("rejects duplicate reviews for the same loan", async () => {
    const response = await request(app)
      .post("/api/reviews")
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ loanId, rating: 1 });

    expect(response.status).toBe(409);
    expect(response.body.error).toBe("REVIEW_ALREADY_EXISTS");
  });

  it("allows Alice to review Bob independently", async () => {
    const response = await request(app)
      .post("/api/reviews")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ loanId, rating: 4 });

    expect(response.status).toBe(201);

    const bobReviews = await prisma.review.findMany({
      where: { targetId: response.body.review.target.id },
    });

    expect(bobReviews).toHaveLength(1);
    expect(bobReviews[0].rating).toBe(4);
  });

  it("lists only the current user's own reviews", async () => {
    const response = await request(app)
      .get("/api/reviews/mine")
      .set("Authorization", `Bearer ${bobToken}`);

    expect(response.status).toBe(200);
    expect(response.body.reviews).toHaveLength(1);
    expect(response.body.reviews[0].loanId).toBe(loanId);
    expect(response.body.reviews[0].rating).toBe(5);
  });
});
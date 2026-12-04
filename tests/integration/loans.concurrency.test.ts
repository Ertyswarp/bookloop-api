import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";

import app from "../../src/app.js";
import { Book, Loan } from "../../src/models/index.js";

describe("Loan concurrency", () => {
  const suffix = randomUUID();
  const password = "BookLoopTest123!";

  const userIds: string[] = [];
  const bookIds: string[] = [];

  let ownerToken: string;
  let borrower1Token: string;
  let borrower2Token: string;

  async function createUser(name: string) {
    const email = `${name.toLowerCase()}-${suffix}@example.com`;

    const registered = await request(app)
      .post("/api/auth/register")
      .send({ name, email, password });

    expect(registered.status).toBe(201);
    userIds.push(registered.body.user.id);

    const loggedIn = await request(app)
      .post("/api/auth/login")
      .send({ email, password });

    expect(loggedIn.status).toBe(200);

    return loggedIn.body.token as string;
  }

  beforeAll(async () => {
    ownerToken = await createUser("Owner");
    borrower1Token = await createUser("BorrowerOne");
    borrower2Token = await createUser("BorrowerTwo");
  });

  it("accepts at most one concurrent loan request", async () => {
    const bookResponse = await request(app)
      .post("/api/books")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        title: "Concurrency Test Book",
        author: "Test Author",
        condition: "Good",
      });

    expect(bookResponse.status).toBe(201);

    const bookId: string = bookResponse.body.book.id;
    bookIds.push(bookId);

    const firstRequest = await request(app)
      .post("/api/loans")
      .set("Authorization", `Bearer ${borrower1Token}`)
      .send({ bookId });

    const secondRequest = await request(app)
      .post("/api/loans")
      .set("Authorization", `Bearer ${borrower2Token}`)
      .send({ bookId });

    expect(firstRequest.status).toBe(201);
    expect(secondRequest.status).toBe(201);

    const firstLoanId = firstRequest.body.loan.id;
    const secondLoanId = secondRequest.body.loan.id;

    // Send both acceptance requests concurrently.
    const [first, second] = await Promise.all([
      request(app)
        .patch(`/api/loans/${firstLoanId}/accept`)
        .set("Authorization", `Bearer ${ownerToken}`),

      request(app)
        .patch(`/api/loans/${secondLoanId}/accept`)
        .set("Authorization", `Bearer ${ownerToken}`),
    ]);

    const statuses = [first.status, second.status].sort();

    expect(statuses).toEqual([200, 409]);

    const loans = await Loan.find({ bookId });

    const accepted = loans.filter(
      (loan) => loan.status === "ACCEPTED"
    );

    expect(accepted).toHaveLength(1);

    const rejected = loans.filter(
      (loan) => loan.status === "REJECTED"
    );

    expect(rejected).toHaveLength(1);

    const book = await Book.findById(bookId).orFail();

    expect(book.status).toBe("LOANED");
  });
});
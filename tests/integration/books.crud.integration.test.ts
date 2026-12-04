/**
 * Test d'intégration dans l'esprit de l'exemple du TP7 : une requête HTTP traverse
 * Express, le contrôleur, le modèle Mongoose et MongoDB.
 */
import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import app from "../../src/app.js";
import { Book, Loan, User } from "../../src/models/index.js";

const password = "BookLoop123!";

async function signUp(name: string) {
  const email = `${name.toLowerCase()}@crud.test`;

  await request(app).post("/api/auth/register").send({ name, email, password }).expect(201);

  const login = await request(app).post("/api/auth/login").send({ email, password }).expect(200);

  return login.body.token as string;
}

describe("Books API (integration)", () => {
  let ownerToken: string;
  let borrowerToken: string;

  beforeAll(async () => {
    await User.deleteMany({});
    ownerToken = await signUp("CrudOwner");
    borrowerToken = await signUp("CrudBorrower");
  });

  beforeEach(async () => {
    await Loan.deleteMany({});
    await Book.deleteMany({});
  });

  it("GET /api returns the welcome message", async () => {
    const response = await request(app).get("/api");

    expect(response.status).toBe(200);
    expect(response.body.ok).toBe(true);
  });

  it("creates a book and then returns it in the lists", async () => {
    const createRes = await request(app)
      .post("/api/books")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ title: "Le Petit Prince", author: "Saint-Exupéry", condition: "Bon état" });

    expect(createRes.status).toBe(201);
    expect(createRes.body.book).toHaveProperty("id");
    expect(createRes.body.book.status).toBe("AVAILABLE");

    const mine = await request(app)
      .get("/api/books/mine")
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(mine.status).toBe(200);
    expect(mine.body.books).toHaveLength(1);
    expect(mine.body.books[0].title).toBe("Le Petit Prince");

    const catalog = await request(app).get("/api/books");

    expect(catalog.body.books).toHaveLength(1);
    expect(catalog.body.books[0].owner.name).toBe("CrudOwner");
  });

  it("updates with PUT, hides, then deletes a book", async () => {
    const created = await request(app)
      .post("/api/books")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ title: "1984", author: "Orwell", condition: "Usé" });

    const id = created.body.book.id as string;

    const updated = await request(app)
      .put(`/api/books/${id}`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ condition: "Bon état", status: "HIDDEN" });

    expect(updated.status).toBe(200);
    expect(updated.body.book.condition).toBe("Bon état");

    // Un livre masqué n'apparaît plus dans le catalogue public.
    const catalog = await request(app).get("/api/books");
    expect(catalog.body.books).toHaveLength(0);

    const deleted = await request(app)
      .delete(`/api/books/${id}`)
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(deleted.status).toBe(204);
    expect(await Book.countDocuments()).toBe(0);
  });

  it("refuses another user's update and an invalid id", async () => {
    const created = await request(app)
      .post("/api/books")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ title: "Dune", author: "Herbert", condition: "Bon" });

    const forbidden = await request(app)
      .put(`/api/books/${created.body.book.id}`)
      .set("Authorization", `Bearer ${borrowerToken}`)
      .send({ condition: "Abîmé" });

    expect(forbidden.status).toBe(403);

    const invalid = await request(app)
      .put("/api/books/not-a-valid-id")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ condition: "Abîmé" });

    expect(invalid.status).toBe(400);
    expect(invalid.body.error).toBe("INVALID_BOOK_ID");
  });

  it("lets a borrower ask again once a request is rejected (Loan middleware keeps isActive in sync)", async () => {
    const created = await request(app)
      .post("/api/books")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ title: "Fondation", author: "Asimov", condition: "Bon" });

    const bookId = created.body.book.id as string;

    const first = await request(app)
      .post("/api/loans")
      .set("Authorization", `Bearer ${borrowerToken}`)
      .send({ bookId });

    expect(first.status).toBe(201);

    const duplicate = await request(app)
      .post("/api/loans")
      .set("Authorization", `Bearer ${borrowerToken}`)
      .send({ bookId });

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toBe("LOAN_ALREADY_REQUESTED");

    await request(app)
      .patch(`/api/loans/${first.body.loan.id}/reject`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .expect(200);

    const rejected = await Loan.findById(first.body.loan.id).orFail();
    expect(rejected.isActive).toBe(false);

    const again = await request(app)
      .post("/api/loans")
      .set("Authorization", `Bearer ${borrowerToken}`)
      .send({ bookId });

    expect(again.status).toBe(201);
  });

  it("returns 404 JSON for an unknown API route", async () => {
    const response = await request(app).get("/api/does-not-exist");

    expect(response.status).toBe(404);
    expect(response.body.error).toBe("ROUTE_NOT_FOUND");
  });
});

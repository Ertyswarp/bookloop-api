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

describe("Book Catalog Search API", () => {
  const suffix = randomUUID().slice(0, 8);
  const password = "BookLoopTest123!";

  const userIds: string[] = [];
  const bookIds: string[] = [];

  const cityA = `TestCityA-${suffix}`;
  const cityB = `TestCityB-${suffix}`;

  const genreA = `Fantasy-${suffix}`;
  const genreB = `Mystery-${suffix}`;

  const titleA = `CatalogAlpha-${suffix}`;
  const titleB = `CatalogBeta-${suffix}`;
  const titleC = `CatalogGamma-${suffix}`;
  const titleHidden = `CatalogHidden-${suffix}`;

  const authorA = `AuthorAlpha-${suffix}`;
  const authorB = `AuthorBeta-${suffix}`;

  let aliceToken: string;
  let bobToken: string;

  let bookAId: string;
  let bookBId: string;
  let bookCId: string;
  let hiddenBookId: string;

  async function createUser(name: string) {
    const email =
      `${name.toLowerCase()}-${suffix}@example.com`;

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

  async function createBook(
    token: string,
    title: string,
    author: string,
    genre: string
  ): Promise<string> {
    const response = await request(app)
      .post("/api/books")
      .set("Authorization", `Bearer ${token}`)
      .send({
        title,
        author,
        genre,
        condition: "Good",
      });

    expect(response.status).toBe(201);

    const id = response.body.book.id as string;
    bookIds.push(id);

    return id;
  }

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL;

    if (
      !databaseUrl ||
      new URL(databaseUrl).pathname.split("/").pop()
        !== "bookloop_test"
    ) {
      throw new Error(
        "Search tests must use bookloop_test"
      );
    }

    aliceToken = await createUser("SearchAlice");
    bobToken = await createUser("SearchBob");

    const aliceProfile = await request(app)
      .patch("/api/profile/me")
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ location: cityA });

    expect(aliceProfile.status).toBe(200);

    const bobProfile = await request(app)
      .patch("/api/profile/me")
      .set("Authorization", `Bearer ${bobToken}`)
      .send({ location: cityB });

    expect(bobProfile.status).toBe(200);

    bookAId = await createBook(
      aliceToken, titleA, authorA, genreA
    );

    bookBId = await createBook(
      aliceToken, titleB, authorB, genreB
    );

    bookCId = await createBook(
      bobToken, titleC, authorA, genreA
    );

    hiddenBookId = await createBook(
      aliceToken, titleHidden, authorA, genreA
    );

    const hidden = await request(app)
      .patch(`/api/books/${hiddenBookId}`)
      .set("Authorization", `Bearer ${aliceToken}`)
      .send({ status: "HIDDEN" });

    expect(hidden.status).toBe(200);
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
  });

  it("lists available books without filters", async () => {
    const response = await request(app).get("/api/books");

    expect(response.status).toBe(200);

    const ids = response.body.books.map(
      (book: { id: string }) => book.id
    );

    expect(ids).toContain(bookAId);
    expect(ids).toContain(bookBId);
    expect(ids).toContain(bookCId);
    expect(ids).not.toContain(hiddenBookId);
  });

  it("searches by title case-insensitively", async () => {
    const response = await request(app)
      .get("/api/books")
      .query({ query: titleA.toUpperCase() });

    expect(response.status).toBe(200);

    const ids = response.body.books.map(
      (book: { id: string }) => book.id
    );

    expect(ids).toContain(bookAId);
    expect(ids).not.toContain(bookBId);
    expect(ids).not.toContain(bookCId);
  });

  it("searches by author", async () => {
    const response = await request(app)
      .get("/api/books")
      .query({ query: authorA });

    expect(response.status).toBe(200);

    const ids = response.body.books.map(
      (book: { id: string }) => book.id
    );

    expect(ids).toContain(bookAId);
    expect(ids).toContain(bookCId);
    expect(ids).not.toContain(bookBId);
    expect(ids).not.toContain(hiddenBookId);
  });

  it("filters by genre case-insensitively", async () => {
    const response = await request(app)
      .get("/api/books")
      .query({ genre: genreB.toUpperCase() });

    expect(response.status).toBe(200);

    const ids = response.body.books.map(
      (book: { id: string }) => book.id
    );

    expect(ids).toContain(bookBId);
    expect(ids).not.toContain(bookAId);
    expect(ids).not.toContain(bookCId);
  });

  it("filters by city case-insensitively", async () => {
    const response = await request(app)
      .get("/api/books")
      .query({ location: cityB.toUpperCase() });

    expect(response.status).toBe(200);

    const ids = response.body.books.map(
      (book: { id: string }) => book.id
    );

    expect(ids).toContain(bookCId);
    expect(ids).not.toContain(bookAId);
    expect(ids).not.toContain(bookBId);
  });

  it("combines search, genre and city", async () => {
    const response = await request(app)
      .get("/api/books")
      .query({
        query: titleA,
        genre: genreA,
        location: cityA,
      });

    expect(response.status).toBe(200);

    const ids = response.body.books.map(
      (book: { id: string }) => book.id
    );

    expect(ids).toContain(bookAId);
    expect(ids).not.toContain(bookBId);
    expect(ids).not.toContain(bookCId);
    expect(ids).not.toContain(hiddenBookId);
  });

  it("returns an empty list for nonmatching filters", async () => {
    const response = await request(app)
      .get("/api/books")
      .query({
        query: titleA,
        location: cityB,
      });

    expect(response.status).toBe(200);
    expect(response.body.books).toEqual([]);
  });

  it("provides available genres and cities", async () => {
    const response = await request(app)
      .get("/api/books/filters");

    expect(response.status).toBe(200);

    expect(response.body.filters.genres).toContain(genreA);
    expect(response.body.filters.genres).toContain(genreB);

    expect(response.body.filters.cities).toContain(cityA);
    expect(response.body.filters.cities).toContain(cityB);
  });

  it("rejects invalid search parameters", async () => {
    const response = await request(app)
      .get("/api/books")
      .query({ unexpected: "value" });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("VALIDATION_ERROR");
  });

  it("does not expose private owner information", async () => {
    const response = await request(app)
      .get("/api/books")
      .query({ query: titleA });

    expect(response.status).toBe(200);

    const book = response.body.books.find(
      (item: { id: string }) => item.id === bookAId
    );

    expect(book).toBeDefined();

    expect(book.owner.location).toBe(cityA);
    expect(book.owner.phoneNumber).toBeUndefined();
    expect(book.owner.passwordHash).toBeUndefined();

    const json = JSON.stringify(response.body);

    expect(json).not.toContain("phoneNumber");
    expect(json).not.toContain("passwordHash");
  });
});
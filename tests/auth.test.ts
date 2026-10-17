
import { beforeAll, afterAll, describe, it, expect } from "vitest";
import request from "supertest";
import app from "../src/app";
import { prisma } from "../src/config/prisma";

describe("Authentication API", () => {
  const email = `auth-test-${crypto.randomUUID()}@example.com`;
  const password = "TestPassword123!";
  let token: string;

  beforeAll(() => {
    if (
      process.env.NODE_ENV !== "test" ||
      new URL(process.env.DATABASE_URL ?? "").pathname !== "/bookloop_test"
    ) {
      throw new Error("Unsafe test database configuration");
    }
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email },
    });

    await prisma.$disconnect();
  });

  it("should register a new user", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Auth Test",
        email,
        password,
      });

    expect(response.status).toBe(201);
    expect(response.body.user.email).toBe(email);
    expect(response.body.user.role).toBe("USER");
    expect(response.body.user.passwordHash).toBeUndefined();
  });

  it("should reject a duplicate email", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({
        name: "Duplicate Test",
        email,
        password,
      });

    expect(response.status).toBe(409);
    expect(response.body.error).toBe("EMAIL_ALREADY_USED");
  });

  it("should reject invalid registration data", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({
        name: "A",
        email: "invalid-email",
        password: "123",
      });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("VALIDATION_ERROR");
  });

  it("should login with valid credentials", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .send({ email, password });

    expect(response.status).toBe(200);
    expect(response.body.token).toEqual(expect.any(String));
    expect(response.body.user.email).toBe(email);

    token = response.body.token;
  });

  it("should reject an incorrect password", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .send({
        email,
        password: "WrongPassword123",
      });

    expect(response.status).toBe(401);
    expect(response.body.error).toBe("INVALID_CREDENTIALS");
  });

  it("should reject /me without a token", async () => {
    const response = await request(app).get("/api/auth/me");

    expect(response.status).toBe(401);
    expect(response.body.error).toBe("MISSING_TOKEN");
  });

  it("should return the profile with a valid token", async () => {
    const response = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe(email);
    expect(response.body.user.role).toBe("USER");
  });

  it("should reject an invalid token", async () => {
    const response = await request(app)
      .get("/api/auth/me")
      .set("Authorization", "Bearer invalid-token");

    expect(response.status).toBe(401);
    expect(response.body.error).toBe("INVALID_TOKEN");
  });
});
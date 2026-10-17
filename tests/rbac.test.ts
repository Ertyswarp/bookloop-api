
import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
} from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import app from "../src/app";
import { prisma } from "../src/config/prisma";

describe("RBAC API", () => {
  const email = `rbac-${randomUUID()}@example.com`;
  const password = "TestPassword123!";

  let token = "";
  let userId = "";

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL;

    if (
      process.env.NODE_ENV !== "test" ||
      !databaseUrl ||
      new URL(databaseUrl).pathname !== "/bookloop_test"
    ) {
      throw new Error("Unsafe test database configuration");
    }

    // Create a standard user
    const registerResponse = await request(app)
      .post("/api/auth/register")
      .send({
        name: "RBAC Test",
        email,
        password,
      });

    if (registerResponse.status !== 201) {
      throw new Error("Test user registration failed");
    }

    userId = registerResponse.body.user.id;

    // Login
    const loginResponse = await request(app)
      .post("/api/auth/login")
      .send({ email, password });

    if (loginResponse.status !== 200) {
      throw new Error("Test user login failed");
    }

    token = loginResponse.body.token;
  });

  afterAll(async () => {
    if (userId) {
      await prisma.user.delete({
        where: { id: userId },
      });
    }

    await prisma.$disconnect();
  });

  it("should reject access without a token", async () => {
    const response = await request(app)
      .get("/api/admin/test");

    expect(response.status).toBe(401);
    expect(response.body.error).toBe("MISSING_TOKEN");
  });

  it("should reject a standard USER", async () => {
    const response = await request(app)
      .get("/api/admin/test")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(403);
    expect(response.body.error).toBe("FORBIDDEN");
  });

  it("should allow an ADMIN", async () => {
    // Promote the test account locally
    await prisma.user.update({
      where: { id: userId },
      data: { role: "ADMIN" },
    });

    const response = await request(app)
      .get("/api/admin/test")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      message: "Admin access granted",
    });
  });
});
import jwt from "jsonwebtoken";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { stripMongoOperators } from "../../src/utils/sanitize.js";
import { signAccessToken, verifyAccessToken } from "../../src/services/token.service.js";

describe("stripMongoOperators (NoSQL injection)", () => {
  it("removes the $ne operator from the course attack scenario", () => {
    const body = { email: "victim@example.com", password: { $ne: null } };

    const removed = stripMongoOperators(body);

    expect(removed).toEqual(["$ne"]);
    expect(body).toEqual({ email: "victim@example.com", password: {} });
  });

  it("removes operators and dotted keys at any depth, including in arrays", () => {
    const body = {
      title: "Dune",
      $where: "sleep(1000)",
      owner: { "profile.role": "ADMIN", name: "Bob" },
      tags: [{ $gt: "" }, { ok: true }],
    };

    expect(stripMongoOperators(body).sort()).toEqual(["$gt", "$where", "profile.role"]);
    expect(body).toEqual({ title: "Dune", owner: { name: "Bob" }, tags: [{}, { ok: true }] });
  });

  it("leaves normal values untouched", () => {
    const body = { title: "1984", price: 12, author: "Orwell" };

    expect(stripMongoOperators(body)).toEqual([]);
    expect(body).toEqual({ title: "1984", price: 12, author: "Orwell" });
  });

  it("accepts non-object bodies", () => {
    expect(stripMongoOperators(undefined)).toEqual([]);
    expect(stripMongoOperators("text")).toEqual([]);
  });
});

describe("access tokens (JWT)", () => {
  const saved = { ...process.env };
  const user = { id: "6b0e88b5c9eb3c8fcc75de99", role: "USER" as const };

  beforeAll(() => {
    process.env.JWT_SECRET = "unit_test_access_secret_with_32_characters!";
    process.env.JWT_REFRESH_SECRET = "unit_test_refresh_secret_with_32_characters";
    process.env.JWT_EXPIRES_IN = "15m";
  });

  afterAll(() => {
    process.env = saved;
  });

  it("expires after 15 minutes by default, as in the course", () => {
    const payload = jwt.decode(signAccessToken(user)) as jwt.JwtPayload;

    expect(payload.exp! - payload.iat!).toBe(15 * 60);
    expect(payload).toMatchObject({ sub: user.id, role: "USER", type: "access" });
  });

  it("verifies a valid access token", () => {
    expect(verifyAccessToken(signAccessToken(user))).toBe(user.id);
  });

  it("rejects an expired access token", () => {
    const expired = jwt.sign(
      { sub: user.id, type: "access", exp: Math.floor(Date.now() / 1000) - 60 },
      process.env.JWT_SECRET!
    );

    expect(() => verifyAccessToken(expired)).toThrow(jwt.TokenExpiredError);
  });

  it("rejects a token signed with another secret", () => {
    const forged = jwt.sign({ sub: user.id, type: "access" }, "another_secret_another_secret_12345");

    expect(() => verifyAccessToken(forged)).toThrow(jwt.JsonWebTokenError);
  });

  it("refuses a refresh token used as an access token", () => {
    const refreshLike = jwt.sign({ sub: user.id, type: "refresh" }, process.env.JWT_SECRET!);

    expect(verifyAccessToken(refreshLike)).toBeNull();
  });
});

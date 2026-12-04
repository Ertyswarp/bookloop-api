/**
 * Secure coding (cours) : en-têtes helmet, injection NoSQL, JWT courts et
 * rotation des refresh tokens, à travers l'application réelle.
 */
import jwt from "jsonwebtoken";
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import app from "../../src/app.js";
import { Book, User } from "../../src/models/index.js";

const password = "BookLoop123!";
const email = "secure.alice@security.test";

async function login() {
  const res = await request(app).post("/api/auth/login").send({ email, password }).expect(200);
  return res.body as { token: string; accessToken: string; refreshToken: string };
}

describe("Security (integration)", () => {
  beforeAll(async () => {
    await request(app)
      .post("/api/auth/register")
      .send({ name: "Secure Alice", email, password })
      .expect(201);
  });

  describe("helmet", () => {
    it("adds security headers and hides the X-Powered-By header", async () => {
      const res = await request(app).get("/api/health");

      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.headers["x-frame-options"]).toBe("SAMEORIGIN");
      expect(res.headers["content-security-policy"]).toContain("default-src 'self'");
      expect(res.headers["cross-origin-resource-policy"]).toBe("cross-origin");
      expect(res.headers["x-powered-by"]).toBeUndefined();
    });
  });

  describe("NoSQL injection", () => {
    it("does not log in with { password: { $ne: null } } (course attack scenario)", async () => {
      const res = await request(app)
        .post("/api/auth/login")
        .send({ email, password: { $ne: null } });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("VALIDATION_ERROR");
      expect(res.body).not.toHaveProperty("token");
    });

    it("rejects an operator in place of the email", async () => {
      const res = await request(app)
        .post("/api/auth/login")
        .send({ email: { $gt: "" }, password });

      expect(res.status).toBe(400);
    });

    it("strips operator keys before they reach the database", async () => {
      const { accessToken } = await login();

      const res = await request(app)
        .post("/api/books")
        .set("Authorization", `Bearer ${accessToken}`)
        .send({ title: "Sanitized", author: "Test", condition: "Bon", $where: "sleep(5000)" });

      expect(res.status).toBe(201);

      const stored = await Book.findById(res.body.book.id).lean();
      expect(stored).not.toHaveProperty("$where");
    });

    it("rejects an operator hidden in the query string", async () => {
      const res = await request(app).get("/api/books?query[$ne]=x");

      expect(res.status).toBe(400);
    });
  });

  describe("JWT: short access tokens with refresh-token rotation", () => {
    it("returns an access token valid 15 minutes and a refresh token valid 7 days", async () => {
      const tokens = await login();
      const access = jwt.decode(tokens.accessToken) as jwt.JwtPayload;
      const refresh = jwt.decode(tokens.refreshToken) as jwt.JwtPayload;

      expect(tokens.token).toBe(tokens.accessToken);
      expect(access.exp! - access.iat!).toBe(15 * 60);
      expect(refresh.exp! - refresh.iat!).toBe(7 * 24 * 60 * 60);
    });

    it("answers TOKEN_EXPIRED for an expired access token", async () => {
      const user = await User.findOne({ email }).orFail();
      const expired = jwt.sign(
        { sub: user.id, type: "access", exp: Math.floor(Date.now() / 1000) - 1 },
        process.env.JWT_SECRET!
      );

      const res = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${expired}`);

      expect(res.status).toBe(401);
      expect(res.body.error).toBe("TOKEN_EXPIRED");
    });

    it("refuses a refresh token used as a Bearer access token", async () => {
      const { refreshToken } = await login();

      const res = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${refreshToken}`);

      expect(res.status).toBe(401);
    });

    it("rotates: a refresh token works once, then a reuse closes every session", async () => {
      const first = await login();

      const rotated = await request(app)
        .post("/api/auth/refresh")
        .send({ refreshToken: first.refreshToken })
        .expect(200);

      expect(rotated.body.refreshToken).not.toBe(first.refreshToken);
      await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${rotated.body.accessToken}`)
        .expect(200);

      // Réutilisation de l'ancien refresh token : refusée…
      const reuse = await request(app).post("/api/auth/refresh").send({ refreshToken: first.refreshToken });
      expect(reuse.status).toBe(401);
      expect(reuse.body.error).toBe("INVALID_REFRESH_TOKEN");

      // …et, par précaution, le nouveau refresh token est révoqué lui aussi.
      await request(app)
        .post("/api/auth/refresh")
        .send({ refreshToken: rotated.body.refreshToken })
        .expect(401);
    });

    it("revokes the refresh token on logout", async () => {
      const { refreshToken } = await login();

      await request(app).post("/api/auth/logout").send({ refreshToken }).expect(204);
      await request(app).post("/api/auth/refresh").send({ refreshToken }).expect(401);
    });

    it("rejects a missing or forged refresh token", async () => {
      await request(app).post("/api/auth/refresh").send({}).expect(400);

      const forged = await request(app).post("/api/auth/refresh").send({ refreshToken: "not.a.jwt" });
      expect(forged.status).toBe(401);
    });

    it("never returns the session list in API responses", async () => {
      const { accessToken } = await login();

      const profile = await request(app)
        .get("/api/profile/me/export")
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);

      expect(JSON.stringify(profile.body)).not.toContain("refreshTokenIds");
    });
  });
});

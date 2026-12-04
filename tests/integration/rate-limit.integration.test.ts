/**
 * Rate limiting (cours : express-rate-limit). Fichier à part : les compteurs des
 * limiteurs vivent en mémoire, et chaque fichier de test repart de zéro.
 * Les maxima sont lus à chaque requête : le test les abaisse, puis les rétablit.
 */
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "../../src/app.js";

const password = "BookLoop123!";
const saved = {
  login: process.env.LOGIN_RATE_LIMIT_MAX,
  signup: process.env.SIGNUP_RATE_LIMIT_MAX,
};

const register = (n: number) =>
  request(app)
    .post("/api/auth/register")
    .send({ name: `Limited ${n}`, email: `limited${n}@rate.test`, password });

describe("Rate limiting (integration)", () => {
  beforeAll(() => {
    process.env.SIGNUP_RATE_LIMIT_MAX = "2";
    process.env.LOGIN_RATE_LIMIT_MAX = "3";
  });

  afterAll(() => {
    process.env.SIGNUP_RATE_LIMIT_MAX = saved.signup;
    process.env.LOGIN_RATE_LIMIT_MAX = saved.login;
  });

  it("blocks the signup that exceeds the limit with 429 and RateLimit headers", async () => {
    await register(1).expect(201);
    await register(2).expect(201);

    const blocked = await register(3);

    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe("TOO_MANY_SIGNUP_ATTEMPTS");
    expect(blocked.headers).toHaveProperty("ratelimit-policy");
  });

  it("counts only failed logins, then blocks after 3 failures", async () => {
    const good = { email: "limited1@rate.test", password };
    const bad = { email: "limited1@rate.test", password: "WrongPassword1" };

    // Les connexions réussies ne comptent pas (skipSuccessfulRequests).
    for (let i = 0; i < 5; i++) {
      await request(app).post("/api/auth/login").send(good).expect(200);
    }

    for (let i = 0; i < 3; i++) {
      await request(app).post("/api/auth/login").send(bad).expect(401);
    }

    const blocked = await request(app).post("/api/auth/login").send(good);

    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe("TOO_MANY_LOGIN_ATTEMPTS");
  });
});

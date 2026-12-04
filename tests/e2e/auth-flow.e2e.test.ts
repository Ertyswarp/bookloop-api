/**
 * Test de bout en bout (cours : « End-to-End Tests — User signup & login flow »).
 * Un utilisateur s'inscrit, se connecte, utilise son jeton, le renouvelle,
 * puis se déconnecte : tout passe par l'API réelle et MongoDB.
 */
import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";

describe("User signup & login flow (E2E)", () => {
  it("creates, logs in, refreshes and logs out a user", async () => {
    const credentials = { email: "e2e.flow@bookloop.test", password: "BookLoop123!" };

    // 1. Inscription
    const signup = await request(app)
      .post("/api/auth/register")
      .send({ name: "E2E Flow", ...credentials });

    expect(signup.status).toBe(201);
    expect(signup.body.user).not.toHaveProperty("passwordHash");

    // 2. Connexion : un jeton est renvoyé
    const login = await request(app).post("/api/auth/login").send(credentials);

    expect(login.status).toBe(200);
    expect(login.body.token).toBeDefined();
    expect(login.body.refreshToken).toBeDefined();

    // 3. Le jeton ouvre les routes protégées
    const me = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${login.body.accessToken}`);

    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(credentials.email);

    // 4. Renouvellement du jeton (rotation)
    const refreshed = await request(app)
      .post("/api/auth/refresh")
      .send({ refreshToken: login.body.refreshToken });

    expect(refreshed.status).toBe(200);

    await request(app)
      .get("/api/profile/me")
      .set("Authorization", `Bearer ${refreshed.body.accessToken}`)
      .expect(200);

    // 5. Déconnexion : la session ne peut plus être renouvelée
    await request(app)
      .post("/api/auth/logout")
      .send({ refreshToken: refreshed.body.refreshToken })
      .expect(204);

    await request(app)
      .post("/api/auth/refresh")
      .send({ refreshToken: refreshed.body.refreshToken })
      .expect(401);
  });

  it("refuses a wrong password and an unknown account", async () => {
    await request(app)
      .post("/api/auth/register")
      .send({ name: "E2E Wrong", email: "e2e.wrong@bookloop.test", password: "BookLoop123!" })
      .expect(201);

    const wrong = await request(app)
      .post("/api/auth/login")
      .send({ email: "e2e.wrong@bookloop.test", password: "NotThePassword1" });

    expect(wrong.status).toBe(401);
    expect(wrong.body.token).toBeUndefined();

    const unknown = await request(app)
      .post("/api/auth/login")
      .send({ email: "nobody@bookloop.test", password: "BookLoop123!" });

    expect(unknown.status).toBe(401);
  });
});

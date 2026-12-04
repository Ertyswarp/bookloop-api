/**
 * Test de bout en bout : le parcours principal de BookLoop (UC1 puis UC2),
 * exactement comme dans la démonstration.
 * Alice prête « Dune » à Bob ; Bob le rend ; chacun évalue l'autre.
 */
import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../src/app.js";
import { outbox } from "../../src/services/notification.service.js";

const password = "BookLoop123!";

async function signUp(name: string, email: string) {
  await request(app).post("/api/auth/register").send({ name, email, password }).expect(201);
  const login = await request(app).post("/api/auth/login").send({ email, password }).expect(200);
  return { token: login.body.accessToken as string, id: login.body.user.id as string, email };
}

const as = (token: string) => ({ Authorization: `Bearer ${token}` });

describe("Borrowing a book, from search to review (E2E)", () => {
  it("runs the whole loan lifecycle", async () => {
    const alice = await signUp("Alice E2E", "alice.e2e@bookloop.test");
    const bob = await signUp("Bob E2E", "bob.e2e@bookloop.test");

    // Alice renseigne sa ville et propose un livre.
    await request(app).patch("/api/profile/me").set(as(alice.token)).send({ location: "Paris" }).expect(200);

    const created = await request(app)
      .post("/api/books")
      .set(as(alice.token))
      .send({ title: "Dune", author: "Frank Herbert", genre: "Science-fiction", condition: "Bon état" })
      .expect(201);

    const bookId = created.body.book.id as string;

    // Bob le trouve par titre et par ville (recherche par proximité).
    const search = await request(app).get("/api/books?query=dune&location=paris").expect(200);
    expect(search.body.books.map((b: { id: string }) => b.id)).toContain(bookId);

    // UC1 : Bob demande le livre avec un message ; Alice est prévenue.
    const requested = await request(app)
      .post("/api/loans")
      .set(as(bob.token))
      .send({ bookId, message: "Samedi ?" })
      .expect(201);

    const loanId = requested.body.loan.id as string;
    expect(outbox.some((m) => m.to === alice.email && m.subject.includes("Nouvelle demande"))).toBe(true);

    // Alice accepte, puis remet le livre avec une date de retour.
    await request(app).patch(`/api/loans/${loanId}/accept`).set(as(alice.token)).expect(200);

    const dueDate = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
    const started = await request(app)
      .patch(`/api/loans/${loanId}/start`)
      .set(as(alice.token))
      .send({ dueDate })
      .expect(200);

    expect(started.body.loan.status).toBe("ONGOING");

    // Le livre n'est plus dans le catalogue pendant le prêt.
    const during = await request(app).get("/api/books?query=dune").expect(200);
    expect(during.body.books).toHaveLength(0);

    // Les deux parties confirment le retour.
    await request(app).patch(`/api/loans/${loanId}/return`).set(as(bob.token)).expect(200);
    const returned = await request(app).patch(`/api/loans/${loanId}/return`).set(as(alice.token)).expect(200);

    expect(returned.body.loan.status).toBe("RETURNED");

    // UC2 : évaluations mutuelles ; la note de fiabilité d'Alice devient 5.
    await request(app).post("/api/reviews").set(as(bob.token)).send({ loanId, rating: 5, comment: "Parfait" }).expect(201);
    await request(app).post("/api/reviews").set(as(alice.token)).send({ loanId, rating: 4 }).expect(201);

    const profile = await request(app).get(`/api/users/${alice.id}`).expect(200);
    expect(profile.body.user.ratingAvg).toBe(5);
    expect(profile.body.user.reviewCount).toBe(1);

    // Le livre est de nouveau disponible.
    const after = await request(app).get("/api/books?query=dune").expect(200);
    expect(after.body.books.map((b: { id: string }) => b.id)).toContain(bookId);

    // L'historique de Bob contient le prêt clôturé.
    const history = await request(app).get("/api/loans/mine").set(as(bob.token)).expect(200);
    expect(history.body.loans[0]).toMatchObject({ id: loanId, status: "RETURNED" });
  });
});

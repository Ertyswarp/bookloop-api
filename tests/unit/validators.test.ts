import { describe, expect, it } from "vitest";
import {
  createBookSchema,
  createLoanSchema,
  createReportSchema,
  registerSchema,
  startLoanSchema,
  updateBookSchema,
  updateProfileSchema,
} from "../../src/validators/index.js";

const VALID_ID = "6b0e88b5c9eb3c8fcc75de99";

describe("createBookSchema", () => {
  it("accepts a valid book", () => {
    const result = createBookSchema.safeParse({
      title: "  Dune ",
      author: "Frank Herbert",
      genre: "Science-fiction",
      condition: "Bon état",
    });

    expect(result.success).toBe(true);
    expect(result.data?.title).toBe("Dune");
  });

  it("refuses a book without title or condition", () => {
    expect(createBookSchema.safeParse({ author: "X", condition: "Bon" }).success).toBe(false);
    expect(createBookSchema.safeParse({ title: "X", author: "Y" }).success).toBe(false);
  });

  it("refuses unknown fields such as ownerId (taken from the token)", () => {
    expect(
      createBookSchema.safeParse({ title: "X", author: "Y", condition: "Z", ownerId: VALID_ID })
        .success
    ).toBe(false);
  });
});

describe("updateBookSchema", () => {
  it("needs at least one field", () => {
    expect(updateBookSchema.safeParse({}).success).toBe(false);
  });

  it("only lets the owner switch between AVAILABLE and HIDDEN", () => {
    expect(updateBookSchema.safeParse({ status: "HIDDEN" }).success).toBe(true);
    expect(updateBookSchema.safeParse({ status: "LOANED" }).success).toBe(false);
  });
});

describe("createLoanSchema", () => {
  it("accepts a MongoDB id and an optional message", () => {
    expect(createLoanSchema.safeParse({ bookId: VALID_ID, message: "Samedi ?" }).success).toBe(true);
  });

  it("refuses an invalid book id", () => {
    expect(createLoanSchema.safeParse({ bookId: "not-an-id" }).success).toBe(false);
  });
});

describe("startLoanSchema", () => {
  it("refuses a due date in the past", () => {
    expect(startLoanSchema.safeParse({ dueDate: "2020-01-01" }).success).toBe(false);
  });

  it("accepts a due date in the future", () => {
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    expect(startLoanSchema.safeParse({ dueDate: tomorrow }).success).toBe(true);
  });
});

describe("registerSchema", () => {
  it("normalises the email to lower case", () => {
    const result = registerSchema.parse({
      name: "Alice",
      email: "Alice@Example.COM",
      password: "BookLoop123!",
    });

    expect(result.email).toBe("alice@example.com");
  });

  it("refuses a short password", () => {
    expect(
      registerSchema.safeParse({ name: "Alice", email: "a@b.fr", password: "123" }).success
    ).toBe(false);
  });
});

describe("updateProfileSchema", () => {
  it("requires the international phone format", () => {
    expect(updateProfileSchema.safeParse({ phoneNumber: "+33612345678" }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ phoneNumber: "0612345678" }).success).toBe(false);
  });
});

describe("createReportSchema", () => {
  it("needs a target user, book or loan", () => {
    expect(createReportSchema.safeParse({ reason: "Livre jamais rendu" }).success).toBe(false);
    expect(
      createReportSchema.safeParse({ loanId: VALID_ID, reason: "Livre jamais rendu" }).success
    ).toBe(true);
  });
});

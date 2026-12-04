/**
 * Tests unitaires des modèles Mongoose : validation, middleware et query helpers.
 * Aucune connexion à MongoDB : validate() et getFilter() ne touchent pas la base.
 */
import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import type { Error as MongooseError } from "mongoose";
import { Book } from "../../src/models/book.model.js";
import { Loan } from "../../src/models/loan.model.js";
import { Report } from "../../src/models/report.model.js";
import { Review } from "../../src/models/review.model.js";
import { User } from "../../src/models/user.model.js";

const ownerId = new Types.ObjectId();

/** Erreurs de validation d'un document, ou undefined s'il est valide. */
async function validationErrors(doc: { validate(): Promise<void> }) {
  try {
    await doc.validate();
    return undefined;
  } catch (error) {
    return (error as MongooseError.ValidationError).errors;
  }
}

describe("Book model", () => {
  it("requires a title, an author and a condition", async () => {
    const errors = await validationErrors(new Book({ ownerId }));

    expect(Object.keys(errors ?? {})).toEqual(
      expect.arrayContaining(["title", "author", "condition"])
    );
  });

  it("refuses an unknown status", async () => {
    const errors = await validationErrors(
      new Book({ ownerId, title: "T", author: "A", condition: "C", status: "LOST" })
    );

    expect(errors?.status).toBeDefined();
  });

  it("stores an empty genre as null (pre-validate middleware)", async () => {
    const book = new Book({ ownerId, title: "T", author: "A", condition: "C", genre: "  " });

    await book.validate();

    expect(book.genre).toBeNull();
    expect(book.status).toBe("AVAILABLE");
  });

  it("serialises _id as id, without __v", () => {
    const json = new Book({ ownerId, title: "T", author: "A", condition: "C" }).toJSON() as Record<
      string,
      unknown
    >;

    expect(json.id).toEqual(expect.any(String));
    expect(json).not.toHaveProperty("_id");
    expect(json).not.toHaveProperty("__v");
  });

  it("builds the catalogue filter with query helpers", () => {
    const filter = Book.find().available().matching("dune").ofGenre("Roman").getFilter();

    expect(filter.status).toBe("AVAILABLE");
    expect(filter.$or).toHaveLength(2);
    expect(filter.genre).toEqual({ $regex: "^Roman$", $options: "i" });
  });

  it("ignores empty search terms", () => {
    expect(Book.find().matching("  ").ofGenre(undefined).getFilter()).toEqual({});
  });
});

describe("Loan model", () => {
  const base = {
    bookId: new Types.ObjectId(),
    borrowerId: new Types.ObjectId(),
    lenderId: ownerId,
  };

  it("is active while requested (pre-validate middleware)", async () => {
    const loan = new Loan(base);

    await loan.validate();

    expect(loan.status).toBe("REQUESTED");
    expect(loan.isActive).toBe(true);
  });

  it("is no longer active once rejected", async () => {
    const loan = new Loan({ ...base, status: "REJECTED" });

    await loan.validate();

    expect(loan.isActive).toBe(false);
  });

  it("finds the loans of a user on both sides with the `involving` helper", () => {
    const userId = new Types.ObjectId();
    const filter = Loan.find().involving(userId).getFilter();

    expect(filter.$or).toEqual([{ borrowerId: userId }, { lenderId: userId }]);
  });
});

describe("Review model", () => {
  const base = {
    loanId: new Types.ObjectId(),
    authorId: new Types.ObjectId(),
    targetId: ownerId,
  };

  it("accepts an integer rating from 1 to 5", async () => {
    expect(await validationErrors(new Review({ ...base, rating: 4 }))).toBeUndefined();
  });

  it("refuses 0, 6 and decimals", async () => {
    for (const rating of [0, 6, 3.5]) {
      expect((await validationErrors(new Review({ ...base, rating })))?.rating).toBeDefined();
    }
  });
});

describe("Report model", () => {
  it("needs a target user, book or loan (pre-validate middleware)", async () => {
    const report = new Report({ reporterId: ownerId, reason: "Livre jamais rendu" });

    await expect(report.validate()).rejects.toThrow(/target user, book or loan/);
  });
});

describe("User model", () => {
  it("hashes the password before validation and never serialises it", async () => {
    const user = new User({ name: "Alice", email: "Alice@Example.com" });
    user.set("password", "BookLoop123!");

    await user.validate();

    expect(user.email).toBe("alice@example.com");
    expect(user.passwordHash).toMatch(/^\$2[aby]\$12\$/);
    expect(await user.comparePassword("BookLoop123!")).toBe(true);
    expect(await user.comparePassword("wrong-password")).toBe(false);

    const json = user.toJSON() as Record<string, unknown>;
    expect(json).not.toHaveProperty("passwordHash");
    expect(json).not.toHaveProperty("password");
  });

  it("selects only usable accounts with the `active` helper", () => {
    expect(User.find().active().inCity("Paris").getFilter()).toEqual({
      isSuspended: false,
      deletedAt: null,
      location: { $regex: "^Paris$", $options: "i" },
    });
  });
});

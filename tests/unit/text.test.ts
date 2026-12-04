import { describe, expect, it } from "vitest";
import {
  containsIgnoreCase,
  equalsIgnoreCase,
  escapeRegex,
  uniqueSortedValues,
} from "../../src/utils/text.js";
import { isObjectId } from "../../src/utils/ids.js";
import { fitsBcryptLimit } from "../../src/utils/password.js";

describe("escapeRegex", () => {
  it("neutralises regex metacharacters typed by a user", () => {
    expect(escapeRegex("C++ (2e éd.)")).toBe("C\\+\\+ \\(2e éd\\.\\)");
    expect(new RegExp(escapeRegex("a.b*")).test("aXbbb")).toBe(false);
  });
});

describe("case-insensitive filters", () => {
  it("builds an exact, case-insensitive match", () => {
    const filter = equalsIgnoreCase(" Paris ");
    const regex = new RegExp(filter.$regex, filter.$options);

    expect(regex.test("paris")).toBe(true);
    expect(regex.test("Paris 15e")).toBe(false);
  });

  it("builds a case-insensitive “contains” match", () => {
    const filter = containsIgnoreCase("dune");
    expect(new RegExp(filter.$regex, filter.$options).test("Le cycle de Dune")).toBe(true);
  });
});

describe("uniqueSortedValues (filtres du catalogue)", () => {
  it("removes blanks and case duplicates, keeps the first spelling, sorts in French", () => {
    expect(
      uniqueSortedValues(["Roman", "roman", " Essai ", "", null, undefined, "Étude", "Bande dessinée"])
    ).toEqual(["Bande dessinée", "Essai", "Étude", "Roman"]);
  });

  it("returns an empty list when there is nothing", () => {
    expect(uniqueSortedValues([])).toEqual([]);
  });
});

describe("isObjectId", () => {
  it("accepts a 24-character hexadecimal id", () => {
    expect(isObjectId("6b0e88b5c9eb3c8fcc75de99")).toBe(true);
  });

  it("refuses UUIDs, short strings and non-strings", () => {
    expect(isObjectId("2f1b1f4e-1c5a-4a3e-9d2e-6c0f6d8b5a11")).toBe(false);
    expect(isObjectId("123")).toBe(false);
    expect(isObjectId(42)).toBe(false);
  });
});

describe("fitsBcryptLimit", () => {
  it("accepts up to 72 bytes", () => {
    expect(fitsBcryptLimit("a".repeat(72))).toBe(true);
  });

  it("counts bytes, not characters", () => {
    // « é » occupe 2 octets en UTF-8 : 40 caractères = 80 octets.
    expect(fitsBcryptLimit("é".repeat(40))).toBe(false);
  });
});

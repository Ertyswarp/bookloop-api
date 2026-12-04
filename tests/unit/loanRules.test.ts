import { describe, expect, it } from "vitest";
import {
  canTransition,
  endOfDayUtc,
  isActiveLoanStatus,
  isFutureIsoDate,
  isOverdue,
  reminderLimit,
} from "../../src/utils/loanRules.js";

describe("canTransition (cycle de prêt)", () => {
  it("allows the happy path requested → accepted → ongoing → returned", () => {
    expect(canTransition("REQUESTED", "ACCEPTED")).toBe(true);
    expect(canTransition("ACCEPTED", "ONGOING")).toBe(true);
    expect(canTransition("ONGOING", "RETURNED")).toBe(true);
  });

  it("allows a pending request to be rejected or cancelled", () => {
    expect(canTransition("REQUESTED", "REJECTED")).toBe(true);
    expect(canTransition("REQUESTED", "CANCELLED")).toBe(true);
  });

  it("refuses skipping a step", () => {
    expect(canTransition("REQUESTED", "ONGOING")).toBe(false);
    expect(canTransition("ACCEPTED", "RETURNED")).toBe(false);
  });

  it("refuses any transition out of a closed loan", () => {
    for (const closed of ["REJECTED", "CANCELLED", "RETURNED"] as const) {
      expect(canTransition(closed, "ACCEPTED")).toBe(false);
      expect(canTransition(closed, "ONGOING")).toBe(false);
    }
  });
});

describe("isActiveLoanStatus", () => {
  it("is true for requested, accepted and ongoing loans", () => {
    expect(isActiveLoanStatus("REQUESTED")).toBe(true);
    expect(isActiveLoanStatus("ACCEPTED")).toBe(true);
    expect(isActiveLoanStatus("ONGOING")).toBe(true);
  });

  it("is false for closed loans", () => {
    expect(isActiveLoanStatus("REJECTED")).toBe(false);
    expect(isActiveLoanStatus("CANCELLED")).toBe(false);
    expect(isActiveLoanStatus("RETURNED")).toBe(false);
  });
});

describe("isFutureIsoDate (date de retour)", () => {
  const now = new Date("2026-12-01T10:00:00Z");

  it("accepts a valid date after today", () => {
    expect(isFutureIsoDate("2026-12-02", now)).toBe(true);
  });

  it("refuses today and past dates", () => {
    expect(isFutureIsoDate("2026-12-01", now)).toBe(false);
    expect(isFutureIsoDate("2026-11-30", now)).toBe(false);
  });

  it("refuses impossible or badly formatted dates", () => {
    expect(isFutureIsoDate("2027-02-30", now)).toBe(false);
    expect(isFutureIsoDate("02/12/2026", now)).toBe(false);
    expect(isFutureIsoDate("", now)).toBe(false);
  });
});

describe("due dates and reminders", () => {
  it("sets the due date at the end of the chosen day", () => {
    expect(endOfDayUtc("2026-12-15").toISOString()).toBe("2026-12-15T23:59:59.999Z");
  });

  it("computes the reminder window", () => {
    const now = new Date("2026-12-01T00:00:00Z");
    expect(reminderLimit(now, 2).toISOString()).toBe("2026-12-03T00:00:00.000Z");
  });

  it("detects an overdue loan", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    expect(isOverdue(new Date("2026-12-09T23:59:59Z"), now)).toBe(true);
    expect(isOverdue(new Date("2026-12-11T00:00:00Z"), now)).toBe(false);
    expect(isOverdue(null, now)).toBe(false);
  });
});

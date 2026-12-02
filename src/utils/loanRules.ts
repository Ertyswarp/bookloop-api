/**
 * Règles métier du cycle de prêt, sans base de données ni HTTP :
 * elles sont testées unitairement (tests/unit/loanRules.test.ts).
 */

export const LOAN_STATUSES = [
  "REQUESTED",
  "ACCEPTED",
  "REJECTED",
  "ONGOING",
  "RETURNED",
  "CANCELLED",
] as const;

export type LoanStatus = (typeof LOAN_STATUSES)[number];

/** Un prêt « actif » bloque le livre et empêche une seconde demande du même emprunteur. */
export const ACTIVE_LOAN_STATUSES: readonly LoanStatus[] = [
  "REQUESTED",
  "ACCEPTED",
  "ONGOING",
];

export function isActiveLoanStatus(status: LoanStatus): boolean {
  return ACTIVE_LOAN_STATUSES.includes(status);
}

/** Transitions autorisées (SDD 6.1 : demandé → accepté/refusé → en cours → retourné). */
export const LOAN_TRANSITIONS: Readonly<Record<LoanStatus, readonly LoanStatus[]>> = {
  REQUESTED: ["ACCEPTED", "REJECTED", "CANCELLED"],
  ACCEPTED: ["ONGOING"],
  ONGOING: ["RETURNED"],
  REJECTED: [],
  CANCELLED: [],
  RETURNED: [],
};

export function canTransition(from: LoanStatus, to: LoanStatus): boolean {
  return LOAN_TRANSITIONS[from].includes(to);
}

/** Date du jour au format AAAA-MM-JJ (UTC). */
export function todayIso(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Vrai si `value` est une date calendaire valide (AAAA-MM-JJ) strictement après aujourd'hui. */
export function isFutureIsoDate(value: string, now: Date = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const parsed = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value &&
    value > todayIso(now)
  );
}

/** L'échéance tombe à la fin de la journée choisie. */
export function endOfDayUtc(isoDate: string): Date {
  return new Date(`${isoDate}T23:59:59.999Z`);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Limite au-delà de laquelle un prêt en cours doit recevoir son rappel. */
export function reminderLimit(now: Date, daysBefore: number): Date {
  return new Date(now.getTime() + daysBefore * DAY_MS);
}

export function isOverdue(dueDate: Date | null, now: Date = new Date()): boolean {
  return dueDate !== null && dueDate.getTime() < now.getTime();
}

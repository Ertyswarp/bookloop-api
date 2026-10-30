import { z } from "zod";

export const createLoanSchema = z.object({
  bookId: z.uuid(),
  message: z.string().trim().max(500).optional(),
}).strict();

export const startLoanSchema = z.object({
  dueDate: z.iso.date().refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);

    return (
      !Number.isNaN(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value &&
      value > new Date().toISOString().slice(0, 10)
    );
  }, "Due date must be a valid future date"),
}).strict();

export type StartLoanInput = z.infer<typeof startLoanSchema>;

export const loanIdSchema = z.uuid();

export type CreateLoanInput = z.infer<typeof createLoanSchema>;
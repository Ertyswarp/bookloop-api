import { z } from "zod";

export const createLoanSchema = z.object({
  bookId: z.uuid(),
  message: z.string().trim().max(500).optional(),
}).strict();

export const loanIdSchema = z.uuid();

export type CreateLoanInput = z.infer<typeof createLoanSchema>;
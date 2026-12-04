/**
 * Schémas Zod des entrées de l'API (corps et paramètres de requête).
 * Ils sont purs : testés unitairement dans tests/unit/validators.test.ts.
 */
import { z } from "zod";
import { objectIdSchema } from "../utils/ids.js";
import { isFutureIsoDate } from "../utils/loanRules.js";

// --- Auth ---
const email = z.email().transform((value) => value.toLowerCase());

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email,
  password: z.string().min(8).max(72),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1),
});

export const refreshTokenSchema = z
  .object({ refreshToken: z.string().min(1).max(2048) })
  .strict();

// --- Livres ---
export const createBookSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    author: z.string().trim().min(1).max(150),
    genre: z.string().trim().max(100).optional(),
    condition: z.string().trim().min(1).max(100),
    photoUrl: z.url().max(2048).optional(),
  })
  .strict();

export const updateBookSchema = createBookSchema
  .extend({ status: z.enum(["AVAILABLE", "HIDDEN"]).optional() })
  .partial()
  .refine((data) => Object.keys(data).length > 0, "At least one field must be provided");

export const bookSearchSchema = z
  .object({
    query: z.string().trim().max(100).optional(),
    genre: z.string().trim().max(100).optional(),
    location: z.string().trim().max(100).optional(),
  })
  .strict();

// --- Prêts ---
export const createLoanSchema = z
  .object({
    bookId: objectIdSchema,
    message: z.string().trim().max(500).optional(),
  })
  .strict();

export const startLoanSchema = z
  .object({
    dueDate: z.iso.date().refine((value) => isFutureIsoDate(value), "Due date must be a valid future date"),
  })
  .strict();

// --- Avis ---
export const createReviewSchema = z
  .object({
    loanId: objectIdSchema,
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().max(1000).optional(),
  })
  .strict();

// --- Profil ---
export const updateProfileSchema = z
  .object({
    phoneNumber: z
      .union([
        z.string().trim().regex(/^\+[1-9]\d{7,14}$/, "Use international format, e.g. +33612345678"),
        z.null(),
      ])
      .optional(),
    sharePhoneWithLoans: z.boolean().optional(),
    location: z.union([z.string().trim().min(2).max(100), z.null()]).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, "At least one field is required");

// --- Signalements ---
export const createReportSchema = z
  .object({
    targetUserId: objectIdSchema.optional(),
    targetBookId: objectIdSchema.optional(),
    loanId: objectIdSchema.optional(),
    reason: z.string().trim().min(5).max(1000),
  })
  .strict()
  .refine(
    (data) => data.targetUserId || data.targetBookId || data.loanId,
    "A report needs a target user, book or loan"
  );

// --- Administration ---
export const reportFilterSchema = z
  .object({ status: z.enum(["OPEN", "RESOLVED"]).optional() })
  .strict();

export const suspendSchema = z.object({ suspended: z.boolean() }).strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type CreateBookInput = z.infer<typeof createBookSchema>;
export type UpdateBookInput = z.infer<typeof updateBookSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type CreateReportInput = z.infer<typeof createReportSchema>;

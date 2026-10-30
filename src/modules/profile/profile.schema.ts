import { z } from "zod";

export const updateProfileSchema = z.object({
  phoneNumber: z.union([
    z.string().trim().regex(
      /^\+[1-9]\d{7,14}$/,
      "Use international format, e.g. +33612345678"
    ),
    z.null(),
  ]).optional(),

  sharePhoneWithLoans: z.boolean().optional(),

  location: z.union([
  z.string().trim().min(2).max(100),
  z.null(),
]).optional(),
}).strict().refine(
  (data) => Object.keys(data).length > 0,
  "At least one field is required"
);

export type UpdateProfileInput =
  z.infer<typeof updateProfileSchema>;
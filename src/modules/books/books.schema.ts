
import { z } from "zod";

export const createBookSchema = z.object({
  title: z.string().trim().min(1).max(200),
  author: z.string().trim().min(1).max(150),
  genre: z.string().trim().max(100).optional(),
  condition: z.string().trim().min(1).max(100),
  photoUrl: z.url().max(2048).optional(),
}).strict();

export const updateBookSchema = createBookSchema
  .extend({
    status: z.enum(["AVAILABLE", "HIDDEN"]).optional(),
  })
  .partial()
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one field must be provided"
  );

export const bookIdSchema = z.uuid();

export type CreateBookInput = z.infer<typeof createBookSchema>;
export type UpdateBookInput = z.infer<typeof updateBookSchema>;
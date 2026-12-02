import { z } from "zod";

/** Un identifiant MongoDB (ObjectId) : 24 caractères hexadécimaux. */
export const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

export function isObjectId(value: unknown): value is string {
  return typeof value === "string" && OBJECT_ID_PATTERN.test(value);
}

export const objectIdSchema = z.string().regex(OBJECT_ID_PATTERN, "Invalid id");

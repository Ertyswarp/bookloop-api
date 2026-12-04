import type { ZodType, z } from "zod";
import { isObjectId } from "./ids.js";

/**
 * Erreur métier levée par un contrôleur ; le middleware d'erreurs la traduit
 * en réponse `{ error: code }` avec le bon statut HTTP.
 */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string
  ) {
    super(code);
    this.name = "HttpError";
  }
}

export const badRequest = (code: string) => new HttpError(400, code);
export const unauthorized = (code: string) => new HttpError(401, code);
export const forbidden = (code = "FORBIDDEN") => new HttpError(403, code);
export const notFound = (code: string) => new HttpError(404, code);
export const conflict = (code: string) => new HttpError(409, code);

/** Valide une entrée avec Zod ; une ZodError devient une réponse 400 VALIDATION_ERROR. */
export function parse<T extends ZodType>(schema: T, data: unknown): z.infer<T> {
  return schema.parse(data);
}

/** Vérifie un paramètre d'URL `:id` ; sinon 400 avec le code donné. */
export function requireObjectId(value: unknown, code = "INVALID_ID"): string {
  if (!isObjectId(value)) {
    throw badRequest(code);
  }

  return value;
}

/** Erreur MongoDB d'index unique (E11000). */
export function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

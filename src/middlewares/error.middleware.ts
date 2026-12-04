import type { ErrorRequestHandler, RequestHandler } from "express";
import mongoose from "mongoose";
import { ZodError, z } from "zod";
import { HttpError, isDuplicateKeyError } from "../utils/httpError.js";

/** Route inconnue sous /api. */
export const notFoundMiddleware: RequestHandler = (_req, res) => {
  res.status(404).json({ error: "ROUTE_NOT_FOUND" });
};

/**
 * Point unique de traduction des erreurs en réponses HTTP.
 * Les contrôleurs lèvent des erreurs ; Express 5 les transmet ici,
 * y compris depuis les fonctions async.
 */
export const errorMiddleware: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.code });
    return;
  }

  if (error instanceof ZodError) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      details: z.flattenError(error),
    });
    return;
  }

  if (error instanceof mongoose.Error.ValidationError) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      details: {
        fieldErrors: Object.fromEntries(
          Object.entries(error.errors).map(([field, err]) => [field, [err.message]])
        ),
      },
    });
    return;
  }

  if (error instanceof mongoose.Error.CastError) {
    res.status(400).json({ error: "INVALID_ID" });
    return;
  }

  if (isDuplicateKeyError(error)) {
    res.status(409).json({ error: "DUPLICATE_RESOURCE" });
    return;
  }

  // Corps JSON mal formé (express.json).
  if (
    typeof error === "object" &&
    error !== null &&
    (error as { type?: string }).type === "entity.parse.failed"
  ) {
    res.status(400).json({ error: "INVALID_JSON" });
    return;
  }

  console.error("Unhandled API error:", error);

  res.status(500).json({
    error: "INTERNAL_SERVER_ERROR",
    message: "An unexpected error occurred",
  });
};

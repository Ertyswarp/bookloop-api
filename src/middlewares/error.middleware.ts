
import type {
  ErrorRequestHandler
} from "express";

export const errorMiddleware: ErrorRequestHandler = (
  error,
  _req,
  res,
  _next
) => {
  // Journaliser l'erreur côté serveur
  console.error("Unhandled API error:", error);

  // Si la réponse a déjà commencé
  if (res.headersSent) {
    _next(error);
    return;
  }

  res.status(500).json({
    error: "INTERNAL_SERVER_ERROR",
    message: "An unexpected error occurred",
  });
};
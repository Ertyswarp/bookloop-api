import type { RequestHandler } from "express";
import helmet from "helmet";
import morgan from "morgan";
import { stripMongoOperators } from "../utils/sanitize.js";

/*
 * Middlewares tiers vus en cours (« Third-party Middleware ») et assainissement
 * des entrées (« Input Validation & Sanitization »).
 */

/**
 * helmet : en-têtes HTTP de sécurité (X-Content-Type-Options, CSP, HSTS…).
 * L'API est appelée depuis le front React : ses réponses restent lisibles
 * d'une autre origine (Cross-Origin-Resource-Policy: cross-origin).
 */
export const securityHeaders = helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
});

/**
 * morgan : une ligne de journal par requête (méthode, URL, statut, durée, taille),
 * par exemple « GET /api/books 200 12.3 ms - 1520 ». Désactivé pendant les tests.
 */
export const requestLogger: RequestHandler =
  process.env.NODE_ENV === "test"
    ? (_req, _res, next) => next()
    : morgan(process.env.NODE_ENV === "production" ? "combined" : "dev");

/**
 * Protection contre l'injection NoSQL : retire du corps JSON toute clé du type
 * « $ne » ou « a.b » avant qu'elle n'atteigne un contrôleur. Les schémas Zod
 * refusent ensuite les valeurs qui ne sont pas du bon type (400).
 */
export const sanitizeBody: RequestHandler = (req, _res, next) => {
  const removed = stripMongoOperators(req.body);

  if (removed.length > 0 && process.env.NODE_ENV !== "test") {
    console.warn(
      JSON.stringify({ level: "warn", event: "nosql_injection_attempt", path: req.path, keys: removed })
    );
  }

  next();
};

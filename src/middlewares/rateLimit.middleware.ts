import rateLimit from "express-rate-limit";

/*
 * Rate limiting (cours : « Rate Limiting & Throttling ») : limite le nombre de
 * requêtes d'une même adresse IP sur une fenêtre de temps, contre la force brute.
 * Au-delà, la réponse est 429 Too Many Requests.
 *
 * Les maxima se règlent par variables d'environnement (lues à chaque requête),
 * pour que les tests, qui se connectent des dizaines de fois, ne soient pas bloqués.
 */

const MINUTE = 60 * 1000;

const envLimit = (name: string, fallback: number) => () => {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
};

/** Connexion : 5 échecs par 15 minutes et par IP (une connexion réussie ne compte pas). */
export const loginLimiter = rateLimit({
  windowMs: 15 * MINUTE,
  limit: envLimit("LOGIN_RATE_LIMIT_MAX", 5),
  skipSuccessfulRequests: true,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "TOO_MANY_LOGIN_ATTEMPTS" },
});

/** Inscription : 3 comptes par heure et par IP. */
export const signupLimiter = rateLimit({
  windowMs: 60 * MINUTE,
  limit: envLimit("SIGNUP_RATE_LIMIT_MAX", 3),
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "TOO_MANY_SIGNUP_ATTEMPTS" },
});

/** Renouvellement des jetons : 30 par 15 minutes et par IP. */
export const refreshLimiter = rateLimit({
  windowMs: 15 * MINUTE,
  limit: envLimit("REFRESH_RATE_LIMIT_MAX", 30),
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "TOO_MANY_REQUESTS" },
});

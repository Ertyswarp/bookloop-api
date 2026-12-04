import { randomUUID } from "node:crypto";
import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";
import { User, type UserRole } from "../models/user.model.js";
import { isObjectId } from "../utils/ids.js";

/*
 * Authentification par jetons (cours, « Token-based authentication with JWT ») :
 * - access token court (15 min par défaut), signé avec JWT_SECRET ;
 * - refresh token long (7 jours), signé avec JWT_REFRESH_SECRET ;
 * - rotation : chaque refresh remplace le refresh token. L'ancien est révoqué,
 *   et un refresh token déjà utilisé est refusé (détection de réutilisation).
 */

const MAX_SESSIONS = 5;

type Expiry = NonNullable<SignOptions["expiresIn"]>;

function requireSecret(name: "JWT_SECRET" | "JWT_REFRESH_SECRET"): string {
  const secret = process.env[name];

  if (!secret || secret.length < 32) {
    throw new Error(`${name} is missing or too short (32 characters minimum)`);
  }

  return secret;
}

export const getJwtSecret = () => requireSecret("JWT_SECRET");
export const getRefreshSecret = () => requireSecret("JWT_REFRESH_SECRET");

const accessExpiry = () => (process.env.JWT_EXPIRES_IN || "15m") as Expiry;
const refreshExpiry = () => (process.env.JWT_REFRESH_EXPIRES_IN || "7d") as Expiry;

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export class InvalidRefreshTokenError extends Error {
  constructor() {
    super("INVALID_REFRESH_TOKEN");
  }
}

export function signAccessToken(user: { id: string; role: UserRole }): string {
  return jwt.sign({ sub: user.id, role: user.role, type: "access" }, getJwtSecret(), {
    expiresIn: accessExpiry(),
    algorithm: "HS256",
  });
}

function signRefreshToken(userId: string, jti: string): string {
  return jwt.sign({ sub: userId, type: "refresh" }, getRefreshSecret(), {
    expiresIn: refreshExpiry(),
    algorithm: "HS256",
    jwtid: jti,
  });
}

/** Sujet (id utilisateur) d'un access token valide, ou null. */
export function verifyAccessToken(token: string): string | null {
  const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ["HS256"] });

  if (typeof decoded === "string" || decoded.type === "refresh") return null;

  return isObjectId(decoded.sub) ? decoded.sub : null;
}

function decodeRefreshToken(token: string): { userId: string; jti: string } {
  let decoded: string | JwtPayload;

  try {
    decoded = jwt.verify(token, getRefreshSecret(), { algorithms: ["HS256"] });
  } catch {
    throw new InvalidRefreshTokenError();
  }

  if (
    typeof decoded === "string" ||
    decoded.type !== "refresh" ||
    !isObjectId(decoded.sub) ||
    typeof decoded.jti !== "string"
  ) {
    throw new InvalidRefreshTokenError();
  }

  return { userId: decoded.sub, jti: decoded.jti };
}

/** Connexion : ouvre une session (un refresh token de plus, 5 sessions au plus). */
export async function issueTokens(user: { id: string; role: UserRole }): Promise<TokenPair> {
  const jti = randomUUID();

  await User.updateOne(
    { _id: user.id },
    { $push: { refreshTokenIds: { $each: [jti], $slice: -MAX_SESSIONS } } }
  );

  return { accessToken: signAccessToken(user), refreshToken: signRefreshToken(user.id, jti) };
}

/**
 * Rotation : échange un refresh token valide contre une nouvelle paire.
 * Le remplacement de l'identifiant est atomique : deux échanges simultanés du
 * même jeton ne peuvent pas réussir tous les deux.
 */
export async function rotateTokens(refreshToken: string): Promise<TokenPair> {
  const { userId, jti } = decodeRefreshToken(refreshToken);
  const nextJti = randomUUID();

  const user = await User.findOneAndUpdate(
    { _id: userId, refreshTokenIds: jti, isSuspended: false, deletedAt: null },
    { $set: { "refreshTokenIds.$": nextJti } },
    { returnDocument: "after" }
  ).select("role");

  if (!user) {
    // Jeton inconnu : déjà utilisé (vol possible), révoqué ou compte inactif.
    // Par précaution, toutes les sessions de ce compte sont fermées.
    await User.updateOne({ _id: userId }, { $set: { refreshTokenIds: [] } });
    throw new InvalidRefreshTokenError();
  }

  return {
    accessToken: signAccessToken({ id: userId, role: user.role }),
    refreshToken: signRefreshToken(userId, nextJti),
  };
}

/** Déconnexion : révoque le refresh token de cette session. */
export async function revokeRefreshToken(refreshToken: string): Promise<void> {
  try {
    const { userId, jti } = decodeRefreshToken(refreshToken);
    await User.updateOne({ _id: userId }, { $pull: { refreshTokenIds: jti } });
  } catch (error) {
    // Un jeton invalide ou expiré n'ouvre déjà plus aucune session.
    if (!(error instanceof InvalidRefreshTokenError)) throw error;
  }
}

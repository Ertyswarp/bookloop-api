import type { Request, Response } from "express";
import { User } from "../models/user.model.js";
import { logAudit } from "../services/audit.service.js";
import {
  InvalidRefreshTokenError,
  issueTokens,
  revokeRefreshToken,
  rotateTokens,
} from "../services/token.service.js";
import { loginSchema, refreshTokenSchema, registerSchema } from "../validators/index.js";
import {
  conflict,
  forbidden,
  isDuplicateKeyError,
  parse,
  unauthorized,
} from "../utils/httpError.js";
import { fitsBcryptLimit } from "../utils/password.js";

/** POST /api/auth/register */
export async function register(req: Request, res: Response) {
  const data = parse(registerSchema, req.body);

  if (!fitsBcryptLimit(data.password)) {
    throw conflict("PASSWORD_TOO_LONG");
  }

  if (await User.exists({ email: data.email })) {
    throw conflict("EMAIL_ALREADY_USED");
  }

  const user = new User({ name: data.name, email: data.email });
  // Le middleware du modèle hache le mot de passe avant l'enregistrement.
  user.set("password", data.password);

  try {
    await user.save();
  } catch (error) {
    // Deux inscriptions simultanées avec le même email.
    if (isDuplicateKeyError(error)) throw conflict("EMAIL_ALREADY_USED");
    throw error;
  }

  await logAudit({
    actorId: user._id,
    action: "ACCOUNT_CREATED",
    entity: "User",
    entityId: user._id,
  });

  res.status(201).json({
    message: "Account created successfully",
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
    },
  });
}

/**
 * POST /api/auth/login — vérifie le mot de passe avec bcrypt, puis renvoie
 * un access token (15 min) et un refresh token (7 jours).
 * `token` reste renvoyé, identique à `accessToken`, pour les clients existants.
 */
export async function login(req: Request, res: Response) {
  const data = parse(loginSchema, req.body);

  const user = await User.findOne({ email: data.email }).select("+passwordHash");

  if (!user || !(await user.comparePassword(data.password))) {
    throw unauthorized("INVALID_CREDENTIALS");
  }

  if (user.isSuspended || user.deletedAt !== null) {
    throw forbidden("ACCOUNT_DISABLED");
  }

  const { accessToken, refreshToken } = await issueTokens({ id: user.id, role: user.role });

  res.status(200).json({
    token: accessToken,
    accessToken,
    refreshToken,
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  });
}

/**
 * POST /api/auth/refresh — rotation : un refresh token valide est échangé contre
 * une nouvelle paire ; l'ancien refresh token ne fonctionne plus.
 */
export async function refresh(req: Request, res: Response) {
  const { refreshToken } = parse(refreshTokenSchema, req.body);

  try {
    const tokens = await rotateTokens(refreshToken);
    res.status(200).json({ token: tokens.accessToken, ...tokens });
  } catch (error) {
    if (error instanceof InvalidRefreshTokenError) throw unauthorized("INVALID_REFRESH_TOKEN");
    throw error;
  }
}

/** POST /api/auth/logout — révoque le refresh token de la session. */
export async function logout(req: Request, res: Response) {
  const { refreshToken } = parse(refreshTokenSchema, req.body);

  await revokeRefreshToken(refreshToken);

  res.status(204).send();
}

/** GET /api/auth/me */
export function me(_req: Request, res: Response) {
  res.status(200).json({ user: res.locals.user });
}

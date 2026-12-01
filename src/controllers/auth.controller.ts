import type { Request, Response } from "express";
import jwt from "jsonwebtoken";
import { User } from "../models/user.model";
import { getJwtSecret } from "../middlewares/auth.middleware";
import { logAudit } from "../services/audit.service";
import { loginSchema, registerSchema } from "../validators";
import {
  conflict,
  forbidden,
  isDuplicateKeyError,
  parse,
  unauthorized,
} from "../utils/httpError";
import { fitsBcryptLimit } from "../utils/password";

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

/** POST /api/auth/login — renvoie un JWT valable une heure. */
export async function login(req: Request, res: Response) {
  const data = parse(loginSchema, req.body);

  const user = await User.findOne({ email: data.email }).select("+passwordHash");

  if (!user || !(await user.comparePassword(data.password))) {
    throw unauthorized("INVALID_CREDENTIALS");
  }

  if (user.isSuspended || user.deletedAt !== null) {
    throw forbidden("ACCOUNT_DISABLED");
  }

  const token = jwt.sign({ sub: user.id, role: user.role }, getJwtSecret(), {
    expiresIn: "1h",
    algorithm: "HS256",
  });

  res.status(200).json({
    token,
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  });
}

/** GET /api/auth/me */
export function me(_req: Request, res: Response) {
  res.status(200).json({ user: res.locals.user });
}

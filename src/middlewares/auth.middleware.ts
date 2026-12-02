import type { Request, Response, NextFunction } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { User } from "../models/user.model";
import { isObjectId } from "../utils/ids";

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET is missing or too short");
  }

  return secret;
}

/** Vérifie le JWT puis recharge l'utilisateur : un compte suspendu ou supprimé perd l'accès. */
export async function authMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authorization = req.headers.authorization;

  if (!authorization?.startsWith("Bearer ")) {
    res.status(401).json({ error: "MISSING_TOKEN" });
    return;
  }

  let userId: string;

  try {
    const decoded = jwt.verify(authorization.slice(7), getJwtSecret(), {
      algorithms: ["HS256"],
    });

    const sub = typeof decoded === "string" ? undefined : (decoded as JwtPayload).sub;

    if (!isObjectId(sub)) {
      res.status(401).json({ error: "INVALID_TOKEN" });
      return;
    }

    userId = sub;
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      res.status(401).json({ error: "INVALID_TOKEN" });
      return;
    }

    next(error);
    return;
  }

  const user = await User.findById(userId).select("name email role isSuspended deletedAt");

  if (!user || user.deletedAt !== null || user.isSuspended) {
    res.status(401).json({ error: "ACCOUNT_UNAVAILABLE" });
    return;
  }

  res.locals.user = {
    id: user.id as string,
    name: user.name,
    email: user.email,
    role: user.role,
  };

  next();
}

import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { User } from "../models/user.model.js";
import { verifyAccessToken } from "../services/token.service.js";

/**
 * Authentification (cours : « Authentication → who the user is »).
 * Vérifie l'access token, puis recharge l'utilisateur : un compte suspendu ou
 * supprimé perd l'accès immédiatement, même avec un jeton encore valide.
 */
export async function authMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authorization = req.get("authorization");

  if (!authorization?.startsWith("Bearer ")) {
    res.status(401).json({ error: "MISSING_TOKEN" });
    return;
  }

  let userId: string | null;

  try {
    userId = verifyAccessToken(authorization.slice(7));
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      // Le front échange alors son refresh token contre un nouvel access token.
      res.status(401).json({ error: "TOKEN_EXPIRED" });
      return;
    }

    if (error instanceof jwt.JsonWebTokenError) {
      res.status(401).json({ error: "INVALID_TOKEN" });
      return;
    }

    next(error);
    return;
  }

  if (!userId) {
    res.status(401).json({ error: "INVALID_TOKEN" });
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

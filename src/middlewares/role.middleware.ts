import type { RequestHandler } from "express";
import type { UserRole } from "../models/user.model.js";

/** Contrôle d'accès par rôle (RBAC, SRS 3.2.2). À placer après authMiddleware. */
export function requireRole(...allowedRoles: UserRole[]): RequestHandler {
  return (_req, res, next) => {
    const user = res.locals.user;

    if (!user) {
      res.status(401).json({ error: "UNAUTHORIZED" });
      return;
    }

    if (!allowedRoles.includes(user.role)) {
      res.status(403).json({ error: "FORBIDDEN" });
      return;
    }

    next();
  };
}

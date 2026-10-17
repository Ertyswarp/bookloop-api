
import type { RequestHandler } from "express";
import type { UserRole } from "@prisma/client";

export function requireRole(...allowedRoles: UserRole[]): RequestHandler {
  return (_req, res, next) => {
    const user = res.locals.user;

    if (!user) {
      res.status(401).json({
        error: "UNAUTHORIZED",
      });
      return;
    }

    if (!allowedRoles.includes(user.role)) {
      res.status(403).json({
        error: "FORBIDDEN",
      });
      return;
    }

    next();
  };
}
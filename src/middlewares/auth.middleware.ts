
import type { Request, Response, NextFunction } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { prisma } from "../config/prisma";

export async function authMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authorization = req.headers.authorization;

    if (!authorization?.startsWith("Bearer ")) {
      res.status(401).json({
        error: "MISSING_TOKEN",
      });
      return;
    }

    const token = authorization.slice(7);
    const secret = process.env.JWT_SECRET;

    if (!secret || secret.length < 32) {
      throw new Error("JWT_SECRET is missing or too short");
    }

    const decoded = jwt.verify(token, secret, {
      algorithms: ["HS256"],
    });

    if (
      typeof decoded === "string" ||
      typeof (decoded as JwtPayload).sub !== "string"
    ) {
      res.status(401).json({ error: "INVALID_TOKEN" });
      return;
    }

    const userId = (decoded as JwtPayload).sub as string;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isSuspended: true,
        deletedAt: true,
      },
    });

    if (!user || user.deletedAt !== null || user.isSuspended) {
      res.status(401).json({ error: "ACCOUNT_UNAVAILABLE" });
      return;
    }

    res.locals.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    };

    next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      res.status(401).json({ error: "INVALID_TOKEN" });
      return;
    }

    next(error);
  }
}
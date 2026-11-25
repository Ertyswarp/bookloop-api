
import bcrypt from "bcrypt";
import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import type { RegisterInput } from "./auth.schema";
import jwt from "jsonwebtoken";
import type { LoginInput } from "./auth.schema";
import { logAudit } from "../../utils/audit";

export async function registerUser(data: RegisterInput) {
  const existingUser = await prisma.user.findUnique({
    where: { email: data.email },
    select: { id: true },
  });

  if (existingUser) {
    return { error: "EMAIL_ALREADY_USED" as const };
  }

  if (Buffer.byteLength(data.password, "utf8") > 72) {
    return { error: "PASSWORD_TOO_LONG" as const };
  }

  const passwordHash = await bcrypt.hash(data.password, 12);

  try {
    const user = await prisma.user.create({
      data: {
        name: data.name,
        email: data.email,
        passwordHash,
        role: "USER",
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });

    await logAudit({
      actorId: user.id,
      action: "ACCOUNT_CREATED",
      entity: "User",
      entityId: user.id,
    });

    return { user };
  } catch (error) {
    // Deux inscriptions simultanées avec le même email
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return { error: "EMAIL_ALREADY_USED" as const };
    }

    throw error;
  }
}

export async function loginUser(data: LoginInput) {
  const user = await prisma.user.findUnique({
    where: { email: data.email },
  });

  if (!user) {
    return { error: "INVALID_CREDENTIALS" as const };
  }

  const isValidPassword = await bcrypt.compare(
    data.password,
    user.passwordHash
  );

  if (!isValidPassword) {
    return { error: "INVALID_CREDENTIALS" as const };
  }

  if (user.isSuspended || user.deletedAt !== null) {
    return { error: "ACCOUNT_DISABLED" as const };
  }

  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET is missing or too short");
  }

  const token = jwt.sign(
    { sub: user.id, role: user.role },
    secret,
    { expiresIn: "1h", algorithm: "HS256" }
  );

  return {
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
  };
}
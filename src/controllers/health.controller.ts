import type { Request, Response } from "express";
import { pingDb } from "../db/mongo.js";

/** GET /api — message d'accueil affiché par le front (TP8). */
export function getWelcome(_req: Request, res: Response) {
  res.status(200).json({ ok: true, message: "Bienvenue sur l'API BookLoop" });
}

/** GET /api/health — l'API répond. */
export function getHealth(_req: Request, res: Response) {
  res.status(200).json({ status: "ok", service: "bookloop-api" });
}

/** GET /api/health/db — MongoDB répond. */
export async function getDbHealth(_req: Request, res: Response) {
  let connected = false;

  try {
    connected = await pingDb();
  } catch (error) {
    console.error("Database ping failed:", error);
  }

  if (connected) {
    res.status(200).json({ status: "ok", database: "connected" });
  } else {
    res.status(503).json({ status: "error", database: "disconnected" });
  }
}

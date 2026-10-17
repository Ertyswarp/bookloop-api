
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { prisma } from "./config/prisma";
import authRoutes from "./modules/auth/auth.routes";
import adminTestRoutes from "./modules/auth/admin-test.routes";
import { errorMiddleware } from "./middlewares/error.middleware";

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminTestRoutes);

// Vérifier que l'API fonctionne
app.get("/api/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    service: "bookloop-api"
  });
});

// Vérifier la connexion PostgreSQL
app.get("/api/health/db", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
      status: "ok",
      database: "connected"
    });
  } catch (error) {
    console.error("Database connection failed:", error);

    res.status(503).json({
      status: "error",
      database: "disconnected"
    });
  }
});

app.use(errorMiddleware);
export default app;
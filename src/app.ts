import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { prisma } from "./config/prisma";
import authRoutes from "./modules/auth/auth.routes";
import adminRoutes from "./modules/admin/admin.routes";
import reportRoutes from "./modules/reports/reports.routes";
import userRoutes from "./modules/users/users.routes";
import { errorMiddleware } from "./middlewares/error.middleware";
import bookRoutes from "./modules/books/books.routes";
import loanRoutes from "./modules/loans/loans.routes";
import { transactionErrorMiddleware } from "./middlewares/transaction-error.middleware";
import profileRoutes from "./modules/profile/profile.routes";
import reviewRoutes from "./modules/reviews/reviews.routes";

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/books", bookRoutes);
app.use("/api/loans", loanRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/users", userRoutes);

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

app.use(transactionErrorMiddleware);
app.use(errorMiddleware);
export default app;
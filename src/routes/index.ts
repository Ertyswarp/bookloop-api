import { Router } from "express";
import { getDbHealth, getHealth, getWelcome } from "../controllers/health.controller";
import adminRoutes from "./admin.routes";
import authRoutes from "./auth.routes";
import bookRoutes from "./book.routes";
import loanRoutes from "./loan.routes";
import profileRoutes from "./profile.routes";
import reportRoutes from "./report.routes";
import reviewRoutes from "./review.routes";
import userRoutes from "./user.routes";

/** Toutes les routes de l'API, montées sous /api par app.ts. */
const router = Router();

router.get("/", getWelcome);
router.get("/health", getHealth);
router.get("/health/db", getDbHealth);

router.use("/auth", authRoutes);
router.use("/books", bookRoutes);
router.use("/loans", loanRoutes);
router.use("/reviews", reviewRoutes);
router.use("/profile", profileRoutes);
router.use("/users", userRoutes);
router.use("/reports", reportRoutes);
router.use("/admin", adminRoutes);

export default router;

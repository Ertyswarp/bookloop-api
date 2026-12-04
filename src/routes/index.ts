import { Router } from "express";
import { getDbHealth, getHealth, getWelcome } from "../controllers/health.controller.js";
import adminRoutes from "./admin.routes.js";
import authRoutes from "./auth.routes.js";
import bookRoutes from "./book.routes.js";
import loanRoutes from "./loan.routes.js";
import profileRoutes from "./profile.routes.js";
import reportRoutes from "./report.routes.js";
import reviewRoutes from "./review.routes.js";
import userRoutes from "./user.routes.js";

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


import { Router } from "express";
import { authMiddleware } from "../../middlewares/auth.middleware";
import { requireRole } from "../../middlewares/role.middleware";

const router = Router();

router.get(
  "/test",
  authMiddleware,
  requireRole("ADMIN"),
  (_req, res) => {
    res.status(200).json({
      message: "Admin access granted",
    });
  }
);

export default router;
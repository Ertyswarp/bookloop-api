import { Router } from "express";
import {
  deleteMyAccount,
  exportMyData,
  getProfile,
  updateProfile,
} from "../controllers/profile.controller.js";
import { authMiddleware } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(authMiddleware);

router.get("/me", getProfile);
router.patch("/me", updateProfile);
router.get("/me/export", exportMyData);
router.delete("/me", deleteMyAccount);

export default router;

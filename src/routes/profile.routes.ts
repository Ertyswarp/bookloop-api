import { Router } from "express";
import {
  deleteMyAccount,
  exportMyData,
  getProfile,
  updateProfile,
} from "../controllers/profile.controller";
import { authMiddleware } from "../middlewares/auth.middleware";

const router = Router();

router.use(authMiddleware);

router.get("/me", getProfile);
router.patch("/me", updateProfile);
router.get("/me/export", exportMyData);
router.delete("/me", deleteMyAccount);

export default router;

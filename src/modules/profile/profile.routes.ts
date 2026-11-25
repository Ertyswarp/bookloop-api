import { Router } from "express";
import { authMiddleware } from "../../middlewares/auth.middleware";
import {
  getProfileController,
  updateProfileController,
  exportMyDataController,
  deleteMyAccountController,
} from "./profile.controller";

const router = Router();

router.use(authMiddleware);

router.get("/me", getProfileController);
router.patch("/me", updateProfileController);
router.get("/me/export", exportMyDataController);
router.delete("/me", deleteMyAccountController);

export default router;
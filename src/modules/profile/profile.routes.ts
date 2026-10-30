import { Router } from "express";
import { authMiddleware } from "../../middlewares/auth.middleware";
import {
  getProfileController,
  updateProfileController,
} from "./profile.controller";

const router = Router();

router.use(authMiddleware);

router.get("/me", getProfileController);
router.patch("/me", updateProfileController);

export default router;
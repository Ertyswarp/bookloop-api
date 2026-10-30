import { Router } from "express";
import { authMiddleware } from "../../middlewares/auth.middleware";

import {
  createReviewController,
  getMyReviewsController,
} from "./reviews.controller";

const router = Router();

router.use(authMiddleware);

router.post("/", createReviewController);
router.get("/mine", getMyReviewsController);

export default router;
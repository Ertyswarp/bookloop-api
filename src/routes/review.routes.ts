import { Router } from "express";
import { createReview, listMyReviews } from "../controllers/review.controller.js";
import { authMiddleware } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(authMiddleware);

router.post("/", createReview);
router.get("/mine", listMyReviews);

export default router;

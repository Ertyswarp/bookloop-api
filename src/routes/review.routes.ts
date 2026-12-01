import { Router } from "express";
import { createReview, listMyReviews } from "../controllers/review.controller";
import { authMiddleware } from "../middlewares/auth.middleware";

const router = Router();

router.use(authMiddleware);

router.post("/", createReview);
router.get("/mine", listMyReviews);

export default router;

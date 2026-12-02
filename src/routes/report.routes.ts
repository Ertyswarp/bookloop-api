import { Router } from "express";
import { createReport, listMyReports } from "../controllers/report.controller";
import { authMiddleware } from "../middlewares/auth.middleware";

const router = Router();

router.use(authMiddleware);

router.post("/", createReport);
router.get("/mine", listMyReports);

export default router;

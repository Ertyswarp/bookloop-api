import { Router } from "express";
import { authMiddleware } from "../../middlewares/auth.middleware";

import {
  requestLoanController,
  getMyLoansController,
  acceptLoanController,
  rejectLoanController,
  cancelLoanController,
  startLoanController,
  returnLoanController,
  getLoanContactController,
} from "./loans.controller";

const router = Router();

router.use(authMiddleware);

router.post("/", requestLoanController);
router.get("/mine", getMyLoansController);

router.patch("/:id/accept", acceptLoanController);
router.patch("/:id/reject", rejectLoanController);
router.patch("/:id/cancel", cancelLoanController);
router.patch("/:id/start", startLoanController);
router.patch("/:id/return", returnLoanController);
router.get("/:id/contact", getLoanContactController);
export default router;
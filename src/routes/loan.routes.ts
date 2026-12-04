import { Router } from "express";
import {
  acceptLoan,
  cancelLoan,
  getLoanContact,
  listMyLoans,
  rejectLoan,
  requestLoan,
  returnLoan,
  startLoan,
} from "../controllers/loan.controller.js";
import { authMiddleware } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(authMiddleware);

router.post("/", requestLoan);
router.get("/mine", listMyLoans);
router.patch("/:id/accept", acceptLoan);
router.patch("/:id/reject", rejectLoan);
router.patch("/:id/cancel", cancelLoan);
router.patch("/:id/start", startLoan);
router.patch("/:id/return", returnLoan);
router.get("/:id/contact", getLoanContact);

export default router;

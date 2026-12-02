import { Router } from "express";
import {
  adminCheck,
  listAuditLogs,
  listReports,
  listUsers,
  resolveReport,
  runReminders,
  setUserSuspended,
} from "../controllers/admin.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import { requireRole } from "../middlewares/role.middleware";

const router = Router();

router.use(authMiddleware, requireRole("ADMIN"));

router.get("/test", adminCheck);
router.get("/reports", listReports);
router.patch("/reports/:id/resolve", resolveReport);
router.get("/users", listUsers);
router.patch("/users/:id/suspend", setUserSuspended);
router.get("/audit-logs", listAuditLogs);
router.post("/reminders/run", runReminders);

export default router;

import { Router, type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { authMiddleware } from "../../middlewares/auth.middleware";
import { requireRole } from "../../middlewares/role.middleware";
import { logAudit } from "../../utils/audit";
import { sendDueReminders } from "../notifications/notification.service";

/**
 * Interface administrateur (SRS 2.3 / 6.1) : signalements, comptes, audit.
 * Toutes les routes exigent le rôle ADMIN (RBAC, SRS 3.2.2).
 */

const router = Router();

router.use(authMiddleware, requireRole("ADMIN"));

const idSchema = z.uuid();

type Handler = (req: Request, res: Response) => Promise<void>;

function wrap(handler: Handler) {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };
}

function validId(req: Request, res: Response): string | null {
  const id = req.params.id;
  if (typeof id !== "string" || !idSchema.safeParse(id).success) {
    res.status(400).json({ error: "INVALID_ID" });
    return null;
  }
  return id;
}

const userSummary = { select: { id: true, name: true, email: true } } as const;

// Conservé pour les tests RBAC existants.
router.get("/test", (_req, res) => {
  res.status(200).json({ message: "Admin access granted" });
});

// --- Signalements ---

const reportFilterSchema = z
  .object({ status: z.enum(["OPEN", "RESOLVED"]).optional() })
  .strict();

router.get(
  "/reports",
  wrap(async (req, res) => {
    const parsed = reportFilterSchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR" });
      return;
    }

    const reports = await prisma.report.findMany({
      where: parsed.data.status ? { status: parsed.data.status } : {},
      include: {
        reporter: userSummary,
        targetUser: { select: { id: true, name: true, email: true, isSuspended: true } },
        targetBook: { select: { id: true, title: true, author: true } },
        loan: {
          select: {
            id: true,
            status: true,
            dueDate: true,
            book: { select: { title: true } },
            borrower: userSummary,
            lender: userSummary,
          },
        },
      },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    });

    res.status(200).json({ reports });
  })
);

router.patch(
  "/reports/:id/resolve",
  wrap(async (req, res) => {
    const id = validId(req, res);
    if (!id) return;

    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.report.updateMany({
        where: { id, status: "OPEN" },
        data: { status: "RESOLVED", resolvedAt: new Date() },
      });

      if (updated.count !== 1) return null;

      await logAudit(
        {
          actorId: res.locals.user.id,
          action: "REPORT_RESOLVED",
          entity: "Report",
          entityId: id,
        },
        tx
      );

      return tx.report.findUniqueOrThrow({ where: { id } });
    });

    if (!result) {
      const exists = await prisma.report.findUnique({ where: { id } });
      res
        .status(exists ? 409 : 404)
        .json({ error: exists ? "REPORT_ALREADY_RESOLVED" : "REPORT_NOT_FOUND" });
      return;
    }

    res.status(200).json({ report: result });
  })
);

// --- Comptes ---

router.get(
  "/users",
  wrap(async (_req, res) => {
    const users = await prisma.user.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        location: true,
        ratingAvg: true,
        isSuspended: true,
        createdAt: true,
        _count: { select: { reportsReceived: true, books: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    res.status(200).json({ users });
  })
);

const suspendSchema = z.object({ suspended: z.boolean() }).strict();

router.patch(
  "/users/:id/suspend",
  wrap(async (req, res) => {
    const id = validId(req, res);
    if (!id) return;

    const parsed = suspendSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR" });
      return;
    }

    if (id === res.locals.user.id) {
      res.status(400).json({ error: "CANNOT_SUSPEND_SELF" });
      return;
    }

    const user = await prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id },
        select: { role: true, deletedAt: true },
      });

      if (!target || target.deletedAt) return null;

      const updated = await tx.user.update({
        where: { id },
        data: { isSuspended: parsed.data.suspended },
        select: { id: true, name: true, email: true, isSuspended: true },
      });

      await logAudit(
        {
          actorId: res.locals.user.id,
          action: parsed.data.suspended ? "ACCOUNT_SUSPENDED" : "ACCOUNT_REACTIVATED",
          entity: "User",
          entityId: id,
        },
        tx
      );

      return updated;
    });

    if (!user) {
      res.status(404).json({ error: "USER_NOT_FOUND" });
      return;
    }

    res.status(200).json({ user });
  })
);

// --- Journal d'audit ---

router.get(
  "/audit-logs",
  wrap(async (_req, res) => {
    const logs = await prisma.auditLog.findMany({
      include: { actor: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    res.status(200).json({ logs });
  })
);

// --- Rappels (déclenchement manuel, pour démonstration / supervision) ---

router.post(
  "/reminders/run",
  wrap(async (_req, res) => {
    const result = await sendDueReminders();
    res.status(200).json(result);
  })
);

export default router;

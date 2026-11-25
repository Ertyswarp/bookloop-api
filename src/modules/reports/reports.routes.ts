import { Router, type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { authMiddleware } from "../../middlewares/auth.middleware";
import { logAudit } from "../../utils/audit";

/**
 * Signalements (BRD 2.1 / SRS 6.1) : un utilisateur signale un autre
 * utilisateur, un livre ou un prêt litigieux ; un administrateur les traite.
 */

export const createReportSchema = z
  .object({
    targetUserId: z.uuid().optional(),
    targetBookId: z.uuid().optional(),
    loanId: z.uuid().optional(),
    reason: z.string().trim().min(5).max(1000),
  })
  .strict()
  .refine(
    (data) => data.targetUserId || data.targetBookId || data.loanId,
    "A report needs a target user, book or loan"
  );

type ReportErrorCode = "TARGET_NOT_FOUND" | "CANNOT_REPORT_SELF" | "FORBIDDEN";

class ReportError extends Error {
  constructor(public readonly code: ReportErrorCode) {
    super(code);
  }
}

export async function createReport(
  reporterId: string,
  data: z.infer<typeof createReportSchema>
) {
  if (data.targetUserId === reporterId) {
    throw new ReportError("CANNOT_REPORT_SELF");
  }

  if (data.targetUserId) {
    const user = await prisma.user.findUnique({
      where: { id: data.targetUserId },
      select: { id: true },
    });
    if (!user) throw new ReportError("TARGET_NOT_FOUND");
  }

  if (data.targetBookId) {
    const book = await prisma.book.findUnique({
      where: { id: data.targetBookId },
      select: { ownerId: true },
    });
    if (!book) throw new ReportError("TARGET_NOT_FOUND");
    if (book.ownerId === reporterId) throw new ReportError("CANNOT_REPORT_SELF");
  }

  if (data.loanId) {
    const loan = await prisma.loan.findUnique({
      where: { id: data.loanId },
      select: { borrowerId: true, lenderId: true },
    });
    if (!loan) throw new ReportError("TARGET_NOT_FOUND");
    // Seules les parties d'un prêt peuvent ouvrir un litige sur ce prêt.
    if (loan.borrowerId !== reporterId && loan.lenderId !== reporterId) {
      throw new ReportError("FORBIDDEN");
    }
  }

  return prisma.$transaction(async (tx) => {
    const report = await tx.report.create({
      data: { ...data, reporterId },
    });

    await logAudit(
      {
        actorId: reporterId,
        action: "REPORT_CREATED",
        entity: "Report",
        entityId: report.id,
      },
      tx
    );

    return report;
  });
}

async function createReportController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const parsed = createReportSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      details: parsed.error.flatten(),
    });
    return;
  }

  try {
    const report = await createReport(res.locals.user.id, parsed.data);
    res.status(201).json({ report });
  } catch (error) {
    if (error instanceof ReportError) {
      const status =
        error.code === "TARGET_NOT_FOUND" ? 404 :
        error.code === "FORBIDDEN" ? 403 : 400;
      res.status(status).json({ error: error.code });
      return;
    }
    next(error);
  }
}

async function getMyReportsController(
  _req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const reports = await prisma.report.findMany({
      where: { reporterId: res.locals.user.id },
      orderBy: { createdAt: "desc" },
    });
    res.status(200).json({ reports });
  } catch (error) {
    next(error);
  }
}

const router = Router();

router.use(authMiddleware);
router.post("/", createReportController);
router.get("/mine", getMyReportsController);

export default router;

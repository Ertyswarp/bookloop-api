import type { Request, Response } from "express";
import { Book } from "../models/book.model.js";
import { Loan } from "../models/loan.model.js";
import { Report } from "../models/report.model.js";
import { User } from "../models/user.model.js";
import { logAudit } from "../services/audit.service.js";
import { createReportSchema } from "../validators/index.js";
import { badRequest, forbidden, notFound, parse } from "../utils/httpError.js";

const currentUserId = (res: Response) => res.locals.user.id as string;

/** POST /api/reports — signaler un utilisateur, un livre ou un prêt litigieux. */
export async function createReport(req: Request, res: Response) {
  const data = parse(createReportSchema, req.body);
  const reporterId = currentUserId(res);

  if (data.targetUserId === reporterId) throw badRequest("CANNOT_REPORT_SELF");

  if (data.targetUserId && !(await User.exists({ _id: data.targetUserId }))) {
    throw notFound("TARGET_NOT_FOUND");
  }

  if (data.targetBookId) {
    const book = await Book.findById(data.targetBookId).select("ownerId");

    if (!book) throw notFound("TARGET_NOT_FOUND");
    if (book.ownerId.equals(reporterId)) throw badRequest("CANNOT_REPORT_SELF");
  }

  if (data.loanId) {
    const loan = await Loan.findById(data.loanId).select("borrowerId lenderId");

    if (!loan) throw notFound("TARGET_NOT_FOUND");

    // Seules les parties d'un prêt peuvent ouvrir un litige sur ce prêt.
    if (!loan.borrowerId.equals(reporterId) && !loan.lenderId.equals(reporterId)) {
      throw forbidden();
    }
  }

  const report = await Report.create({ ...data, reporterId });

  await logAudit({
    actorId: reporterId,
    action: "REPORT_CREATED",
    entity: "Report",
    entityId: report._id,
  });

  res.status(201).json({ report });
}

/** GET /api/reports/mine */
export async function listMyReports(_req: Request, res: Response) {
  const reports = await Report.find({ reporterId: currentUserId(res) }).sort({ createdAt: -1 });

  res.status(200).json({ reports });
}

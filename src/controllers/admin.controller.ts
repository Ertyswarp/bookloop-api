import type { Request, Response } from "express";
import type { Types } from "mongoose";
import { AuditLog } from "../models/auditLog.model.js";
import { Book } from "../models/book.model.js";
import { Report } from "../models/report.model.js";
import { User } from "../models/user.model.js";
import { logAudit } from "../services/audit.service.js";
import { sendDueReminders } from "../services/notification.service.js";
import { reportFilterSchema, suspendSchema } from "../validators/index.js";
import {
  badRequest,
  conflict,
  notFound,
  parse,
  requireObjectId,
} from "../utils/httpError.js";

/*
 * Interface administrateur (SRS 2.3 / 6.1) : signalements, comptes, audit.
 * Toutes ces routes exigent le rôle ADMIN (voir routes/admin.routes.ts).
 */

const currentUserId = (res: Response) => res.locals.user.id as string;

const contactFields = "name email";

/** GET /api/admin/test — vérification du contrôle d'accès par rôle. */
export function adminCheck(_req: Request, res: Response) {
  res.status(200).json({ message: "Admin access granted" });
}

/** GET /api/admin/reports?status=OPEN|RESOLVED */
export async function listReports(req: Request, res: Response) {
  const { status } = parse(reportFilterSchema, req.query);

  const reports = await Report.find()
    .withStatus(status)
    .sort({ status: 1, createdAt: -1 })
    .populate([
      { path: "reporter", select: contactFields },
      { path: "targetUser", select: `${contactFields} isSuspended` },
      { path: "targetBook", select: "title author" },
      {
        path: "loan",
        select: "status dueDate bookId borrowerId lenderId",
        populate: [
          { path: "book", select: "title" },
          { path: "borrower", select: contactFields },
          { path: "lender", select: contactFields },
        ],
      },
    ]);

  res.status(200).json({ reports });
}

/** PATCH /api/admin/reports/:id/resolve */
export async function resolveReport(req: Request, res: Response) {
  const id = requireObjectId(req.params.id, "INVALID_ID");

  const report = await Report.findOneAndUpdate(
    { _id: id, status: "OPEN" },
    { status: "RESOLVED", resolvedAt: new Date() },
    { returnDocument: "after" }
  );

  if (!report) {
    throw (await Report.exists({ _id: id }))
      ? conflict("REPORT_ALREADY_RESOLVED")
      : notFound("REPORT_NOT_FOUND");
  }

  await logAudit({
    actorId: currentUserId(res),
    action: "REPORT_RESOLVED",
    entity: "Report",
    entityId: report._id,
  });

  res.status(200).json({ report });
}

type CountRow = { _id: Types.ObjectId; count: number };

const toCountMap = (rows: CountRow[]) =>
  new Map(rows.map((row) => [String(row._id), row.count]));

/** GET /api/admin/users — comptes, avec leur nombre de livres et de signalements reçus. */
export async function listUsers(_req: Request, res: Response) {
  const [users, bookCounts, reportCounts] = await Promise.all([
    User.find({ deletedAt: null })
      .select("name email role location ratingAvg isSuspended createdAt")
      .sort({ createdAt: -1 }),
    Book.aggregate<CountRow>([{ $group: { _id: "$ownerId", count: { $sum: 1 } } }]),
    Report.aggregate<CountRow>([
      { $match: { targetUserId: { $ne: null } } },
      { $group: { _id: "$targetUserId", count: { $sum: 1 } } },
    ]),
  ]);

  const books = toCountMap(bookCounts);
  const reports = toCountMap(reportCounts);

  res.status(200).json({
    users: users.map((user) => ({
      ...user.toJSON(),
      _count: {
        books: books.get(user.id) ?? 0,
        reportsReceived: reports.get(user.id) ?? 0,
      },
    })),
  });
}

/** PATCH /api/admin/users/:id/suspend — { "suspended": true | false } */
export async function setUserSuspended(req: Request, res: Response) {
  const id = requireObjectId(req.params.id, "INVALID_ID");
  const { suspended } = parse(suspendSchema, req.body);
  const adminId = currentUserId(res);

  if (id === adminId) throw badRequest("CANNOT_SUSPEND_SELF");

  const user = await User.findOneAndUpdate(
    { _id: id, deletedAt: null },
    { isSuspended: suspended },
    { returnDocument: "after" }
  ).select("name email isSuspended");

  if (!user) throw notFound("USER_NOT_FOUND");

  await logAudit({
    actorId: adminId,
    action: suspended ? "ACCOUNT_SUSPENDED" : "ACCOUNT_REACTIVATED",
    entity: "User",
    entityId: user._id,
  });

  res.status(200).json({ user });
}

/** GET /api/admin/audit-logs — 200 dernières actions sensibles. */
export async function listAuditLogs(_req: Request, res: Response) {
  const logs = await AuditLog.find()
    .sort({ createdAt: -1 })
    .limit(200)
    .populate({ path: "actor", select: "name" });

  res.status(200).json({ logs });
}

/** POST /api/admin/reminders/run — déclenche les rappels à la main (démo, supervision). */
export async function runReminders(_req: Request, res: Response) {
  res.status(200).json(await sendDueReminders());
}

import type { Request, Response } from "express";
import { Book } from "../models/book.model.js";
import { Loan } from "../models/loan.model.js";
import { Report } from "../models/report.model.js";
import { Review } from "../models/review.model.js";
import { User } from "../models/user.model.js";
import { logAudit } from "../services/audit.service.js";
import { updateProfileSchema } from "../validators/index.js";
import { conflict, notFound, parse } from "../utils/httpError.js";

const currentUserId = (res: Response) => res.locals.user.id as string;

const PROFILE_FIELDS =
  "name email role phoneNumber sharePhoneWithLoans location ratingAvg createdAt";

/** GET /api/profile/me */
export async function getProfile(_req: Request, res: Response) {
  const profile = await User.findById(currentUserId(res)).select(PROFILE_FIELDS);

  if (!profile) throw notFound("USER_NOT_FOUND");

  res.status(200).json({ profile });
}

/** PATCH /api/profile/me — ville, téléphone et partage du téléphone. */
export async function updateProfile(req: Request, res: Response) {
  const data = parse(updateProfileSchema, req.body);

  const profile = await User.findByIdAndUpdate(currentUserId(res), data, {
    returnDocument: "after",
    runValidators: true,
  }).select(PROFILE_FIELDS);

  if (!profile) throw notFound("USER_NOT_FOUND");

  res.status(200).json({ profile });
}

/** GET /api/profile/me/export — RGPD, droit d'accès : toutes les données du compte. */
export async function exportMyData(_req: Request, res: Response) {
  const userId = currentUserId(res);
  const bookTitle = { path: "book", select: "title" };

  const [user, books, borrowedLoans, lentLoans, reviewsWritten, reviewsReceived, reportsFiled] =
    await Promise.all([
      User.findById(userId).select(`${PROFILE_FIELDS} updatedAt`),
      Book.find({ ownerId: userId }),
      Loan.find({ borrowerId: userId }).populate(bookTitle),
      Loan.find({ lenderId: userId }).populate(bookTitle),
      Review.find({ authorId: userId }),
      Review.find({ targetId: userId }),
      Report.find({ reporterId: userId }),
    ]);

  if (!user) throw notFound("USER_NOT_FOUND");

  res
    .status(200)
    .setHeader("Content-Disposition", 'attachment; filename="bookloop-export.json"')
    .json({
      exportedAt: new Date().toISOString(),
      user: {
        ...user.toJSON(),
        books,
        borrowedLoans,
        lentLoans,
        reviewsWritten,
        reviewsReceived,
        reportsFiled,
      },
    });
}

/**
 * DELETE /api/profile/me — RGPD, droit à l'effacement (SDD 4 et 7).
 * Suppression logique : refusée tant qu'un prêt est accepté ou en cours ;
 * les demandes en attente sont closes, les livres masqués et les données
 * personnelles anonymisées. L'historique des prêts et avis reste cohérent.
 */
export async function deleteMyAccount(_req: Request, res: Response) {
  const userId = currentUserId(res);

  const user = await User.findById(userId).select("deletedAt");

  if (!user || user.deletedAt) throw notFound("USER_NOT_FOUND");

  const hasActiveLoan = await Loan.exists({
    $or: [{ borrowerId: userId }, { lenderId: userId }],
    status: { $in: ["ACCEPTED", "ONGOING"] },
  });

  if (hasActiveLoan) throw conflict("ACTIVE_LOANS");

  await Loan.updateMany({ borrowerId: userId, status: "REQUESTED" }, { status: "CANCELLED" });
  await Loan.updateMany({ lenderId: userId, status: "REQUESTED" }, { status: "REJECTED" });
  await Book.updateMany({ ownerId: userId }, { status: "HIDDEN" });

  await User.updateOne(
    { _id: userId },
    {
      name: "Utilisateur supprimé",
      email: `deleted-${userId}@bookloop.invalid`,
      passwordHash: "!",
      phoneNumber: null,
      sharePhoneWithLoans: false,
      location: null,
      deletedAt: new Date(),
      refreshTokenIds: [],
    }
  );

  await logAudit({
    actorId: userId,
    action: "ACCOUNT_DELETED",
    entity: "User",
    entityId: userId,
  });

  res.status(204).send();
}

import type { Request, Response } from "express";
import { Book } from "../models/book.model.js";
import { Loan } from "../models/loan.model.js";
import { Review } from "../models/review.model.js";
import { User } from "../models/user.model.js";
import { notFound, requireObjectId } from "../utils/httpError.js";

/**
 * GET /api/users/:id — profil public (SRS 3.1.4) : note de fiabilité, avis reçus
 * et livres disponibles. Aucune donnée de contact n'est exposée (RGPD).
 */
export async function getPublicProfile(req: Request, res: Response) {
  const id = requireObjectId(req.params.id, "INVALID_USER_ID");

  const user = await User.findById(id).active().select("name location ratingAvg createdAt");

  if (!user) throw notFound("USER_NOT_FOUND");

  const [reviewsReceived, books, reviewCount, loansAsLender] = await Promise.all([
    Review.find({ targetId: user._id })
      .select("rating comment createdAt authorId")
      .sort({ createdAt: -1 })
      .limit(20)
      .populate({ path: "author", select: "name" }),
    Book.find({ ownerId: user._id })
      .available()
      .select("title author genre condition")
      .sort({ createdAt: -1 }),
    Review.countDocuments({ targetId: user._id }),
    Loan.countDocuments({ lenderId: user._id }),
  ]);

  res.status(200).json({
    user: {
      ...user.toJSON(),
      reviewsReceived,
      books,
      reviewCount,
      loansAsLender,
    },
  });
}

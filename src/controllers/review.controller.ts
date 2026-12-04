import type { Request, Response } from "express";
import { Loan } from "../models/loan.model.js";
import { Review } from "../models/review.model.js";
import { createReviewSchema } from "../validators/index.js";
import {
  conflict,
  forbidden,
  isDuplicateKeyError,
  notFound,
  parse,
} from "../utils/httpError.js";

const currentUserId = (res: Response) => res.locals.user.id as string;

/**
 * POST /api/reviews — évaluation de l'autre partie après le retour (UC2).
 * La note moyenne de la cible est recalculée par le middleware du modèle Review.
 */
export async function createReview(req: Request, res: Response) {
  const data = parse(createReviewSchema, req.body);
  const authorId = currentUserId(res);

  const loan = await Loan.findById(data.loanId);

  if (!loan) throw notFound("LOAN_NOT_FOUND");

  const isBorrower = loan.borrowerId.equals(authorId);
  const isLender = loan.lenderId.equals(authorId);

  if (!isBorrower && !isLender) throw forbidden();
  if (loan.status !== "RETURNED") throw conflict("LOAN_NOT_RETURNED");

  if (await Review.exists({ loanId: loan._id, authorId })) {
    throw conflict("REVIEW_ALREADY_EXISTS");
  }

  try {
    const review = await Review.create({
      loanId: loan._id,
      authorId,
      targetId: isBorrower ? loan.lenderId : loan.borrowerId,
      rating: data.rating,
      comment: data.comment || null,
    });

    await review.populate([
      { path: "author", select: "name" },
      { path: "target", select: "name" },
    ]);

    res.status(201).json({ review });
  } catch (error) {
    if (isDuplicateKeyError(error)) throw conflict("REVIEW_ALREADY_EXISTS");
    throw error;
  }
}

/** GET /api/reviews/mine — avis rédigés. */
export async function listMyReviews(_req: Request, res: Response) {
  const reviews = await Review.find({ authorId: currentUserId(res) })
    .select("loanId rating comment createdAt")
    .sort({ createdAt: -1 });

  res.status(200).json({ reviews });
}

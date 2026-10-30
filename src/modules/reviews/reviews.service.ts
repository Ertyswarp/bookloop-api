import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { runSerializableTransaction } from "../../utils/transaction";
import type { CreateReviewInput } from "./reviews.schema";

type ReviewErrorCode =
  | "LOAN_NOT_FOUND"
  | "FORBIDDEN"
  | "LOAN_NOT_RETURNED"
  | "REVIEW_ALREADY_EXISTS";

export class ReviewError extends Error {
  constructor(public readonly code: ReviewErrorCode) {
    super(code);
    this.name = "ReviewError";
  }
}

const reviewInclude = {
  author: {
    select: {
      id: true,
      name: true,
    },
  },
  target: {
    select: {
      id: true,
      name: true,
    },
  },
} satisfies Prisma.ReviewInclude;

export async function createReview(
  userId: string,
  data: CreateReviewInput
) {
  try {
    return await runSerializableTransaction(async (tx) => {
      const loan = await tx.loan.findUnique({
        where: { id: data.loanId },
      });

      if (!loan) {
        throw new ReviewError("LOAN_NOT_FOUND");
      }

      const isBorrower = loan.borrowerId === userId;
      const isLender = loan.lenderId === userId;

      if (!isBorrower && !isLender) {
        throw new ReviewError("FORBIDDEN");
      }

      if (loan.status !== "RETURNED") {
        throw new ReviewError("LOAN_NOT_RETURNED");
      }

      const targetId = isBorrower
        ? loan.lenderId
        : loan.borrowerId;

      const existing = await tx.review.findUnique({
        where: {
          loanId_authorId: {
            loanId: loan.id,
            authorId: userId,
          },
        },
      });

      if (existing) {
        throw new ReviewError("REVIEW_ALREADY_EXISTS");
      }

      const review = await tx.review.create({
        data: {
          loanId: loan.id,
          authorId: userId,
          targetId,
          rating: data.rating,
          comment: data.comment || null,
        },
        include: reviewInclude,
      });

      // Recalculate the average rating for the reviewed user.
      const aggregate = await tx.review.aggregate({
        where: { targetId },
        _avg: { rating: true },
      });

      await tx.user.update({
        where: { id: targetId },
        data: {
          ratingAvg: aggregate._avg.rating,
        },
      });

      return review;
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new ReviewError("REVIEW_ALREADY_EXISTS");
    }

    throw error;
  }
}

export async function getMyReviews(userId: string) {
  return prisma.review.findMany({
    where: {
      authorId: userId,
    },
    select: {
      id: true,
      loanId: true,
      rating: true,
      comment: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
}
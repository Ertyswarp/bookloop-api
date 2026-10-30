import type {
  Request,
  Response,
  NextFunction,
} from "express";

import {
  createReviewSchema,
} from "./reviews.schema";

import {
  createReview,
  getMyReviews,
  ReviewError,
} from "./reviews.service";

export async function createReviewController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const parsed = createReviewSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      details: parsed.error.flatten(),
    });
    return;
  }

  try {
    const review = await createReview(
      res.locals.user.id,
      parsed.data
    );

    res.status(201).json({ review });
  } catch (error) {
    if (error instanceof ReviewError) {
      const status =
        error.code === "LOAN_NOT_FOUND" ? 404 :
        error.code === "FORBIDDEN" ? 403 : 409;

      res.status(status).json({ error: error.code });
      return;
    }

    next(error);
  }
}

export async function getMyReviewsController(
  _req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const reviews = await getMyReviews(res.locals.user.id);

    res.status(200).json({ reviews });
  } catch (error) {
    next(error);
  }
}
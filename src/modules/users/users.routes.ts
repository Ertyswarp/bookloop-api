import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/prisma";

/**
 * Profil public d'un utilisateur (SRS 3.1.4) : note moyenne de fiabilité,
 * avis reçus et livres disponibles. N'expose aucune donnée de contact (RGPD).
 */

const router = Router();

router.get("/:id", async (req, res, next) => {
  const id = req.params.id;

  if (!z.uuid().safeParse(id).success) {
    res.status(400).json({ error: "INVALID_USER_ID" });
    return;
  }

  try {
    const user = await prisma.user.findFirst({
      where: { id, deletedAt: null, isSuspended: false },
      select: {
        id: true,
        name: true,
        location: true,
        ratingAvg: true,
        createdAt: true,
        _count: { select: { reviewsReceived: true, lentLoans: true } },
        reviewsReceived: {
          select: {
            id: true,
            rating: true,
            comment: true,
            createdAt: true,
            author: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 20,
        },
        books: {
          where: { status: "AVAILABLE" },
          select: { id: true, title: true, author: true, genre: true, condition: true },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!user) {
      res.status(404).json({ error: "USER_NOT_FOUND" });
      return;
    }

    const { _count, ...rest } = user;

    res.status(200).json({
      user: {
        ...rest,
        reviewCount: _count.reviewsReceived,
        loansAsLender: _count.lentLoans,
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;

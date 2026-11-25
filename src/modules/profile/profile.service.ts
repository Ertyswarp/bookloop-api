import { prisma } from "../../config/prisma";
import { runSerializableTransaction } from "../../utils/transaction";
import { logAudit } from "../../utils/audit";
import type { UpdateProfileInput } from "./profile.schema";

const profileSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  phoneNumber: true,
  sharePhoneWithLoans: true,
  location: true,
  ratingAvg: true,
  createdAt: true,
} as const;

export async function getProfile(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: profileSelect,
  });
}

export async function updateProfile(
  userId: string,
  data: UpdateProfileInput
) {
  return prisma.user.update({
    where: { id: userId },
    data: {
      ...(data.phoneNumber !== undefined
        ? { phoneNumber: data.phoneNumber }
        : {}),
      ...(data.sharePhoneWithLoans !== undefined
        ? { sharePhoneWithLoans: data.sharePhoneWithLoans }
        : {}),
      ...(data.location !== undefined
        ? { location: data.location }
        : {}),
    },
    select: profileSelect,
  });
}

/**
 * RGPD — droit d'accès : export de toutes les données liées au compte.
 */
export async function exportMyData(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      ...profileSelect,
      updatedAt: true,
      books: true,
      borrowedLoans: { include: { book: { select: { title: true } } } },
      lentLoans: { include: { book: { select: { title: true } } } },
      reviewsWritten: true,
      reviewsReceived: true,
      reportsFiled: true,
    },
  });

  return {
    exportedAt: new Date().toISOString(),
    user,
  };
}

export class ProfileError extends Error {
  constructor(public readonly code: "ACTIVE_LOANS" | "USER_NOT_FOUND") {
    super(code);
  }
}

/**
 * RGPD — droit à l'effacement (SDD 4 et 7).
 * Suppression logique : refusée tant qu'un prêt est accepté ou en cours ;
 * les demandes en attente sont closes, les livres masqués et les données
 * personnelles anonymisées. L'historique des prêts et avis reste cohérent.
 */
export async function deleteMyAccount(userId: string) {
  return runSerializableTransaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { deletedAt: true },
    });

    if (!user || user.deletedAt) {
      throw new ProfileError("USER_NOT_FOUND");
    }

    const active = await tx.loan.count({
      where: {
        OR: [{ borrowerId: userId }, { lenderId: userId }],
        status: { in: ["ACCEPTED", "ONGOING"] },
      },
    });

    if (active > 0) {
      throw new ProfileError("ACTIVE_LOANS");
    }

    await tx.loan.updateMany({
      where: { borrowerId: userId, status: "REQUESTED" },
      data: { status: "CANCELLED" },
    });

    await tx.loan.updateMany({
      where: { lenderId: userId, status: "REQUESTED" },
      data: { status: "REJECTED" },
    });

    await tx.book.updateMany({
      where: { ownerId: userId },
      data: { status: "HIDDEN" },
    });

    await tx.user.update({
      where: { id: userId },
      data: {
        name: "Utilisateur supprimé",
        email: `deleted-${userId}@bookloop.invalid`,
        passwordHash: "",
        phoneNumber: null,
        sharePhoneWithLoans: false,
        location: null,
        deletedAt: new Date(),
      },
    });

    await logAudit(
      {
        actorId: userId,
        action: "ACCOUNT_DELETED",
        entity: "User",
        entityId: userId,
      },
      tx
    );
  });
}

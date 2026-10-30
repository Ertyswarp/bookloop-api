import { prisma } from "../../config/prisma";
import type { UpdateProfileInput } from "./profile.schema";

const profileSelect = {
  id: true,
  name: true,
  email: true,
  phoneNumber: true,
  sharePhoneWithLoans: true,
  location: true,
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
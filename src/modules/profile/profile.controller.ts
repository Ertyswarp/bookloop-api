import type { Request, Response, NextFunction } from "express";
import { updateProfileSchema } from "./profile.schema";
import { getProfile, updateProfile } from "./profile.service";

export async function getProfileController(
  _req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const profile = await getProfile(res.locals.user.id);

    if (!profile) {
      res.status(404).json({ error: "USER_NOT_FOUND" });
      return;
    }

    res.status(200).json({ profile });
  } catch (error) {
    next(error);
  }
}

export async function updateProfileController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const parsed = updateProfileSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      details: parsed.error.flatten(),
    });
    return;
  }

  try {
    const profile = await updateProfile(
      res.locals.user.id,
      parsed.data
    );

    res.status(200).json({ profile });
  } catch (error) {
    next(error);
  }
}
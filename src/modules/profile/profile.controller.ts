import type { Request, Response, NextFunction } from "express";
import { updateProfileSchema } from "./profile.schema";
import {
  getProfile,
  updateProfile,
  exportMyData,
  deleteMyAccount,
  ProfileError,
} from "./profile.service";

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

export async function exportMyDataController(
  _req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const data = await exportMyData(res.locals.user.id);

    res
      .status(200)
      .setHeader(
        "Content-Disposition",
        'attachment; filename="bookloop-export.json"'
      )
      .json(data);
  } catch (error) {
    next(error);
  }
}

export async function deleteMyAccountController(
  _req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    await deleteMyAccount(res.locals.user.id);
    res.status(204).send();
  } catch (error) {
    if (error instanceof ProfileError) {
      res
        .status(error.code === "ACTIVE_LOANS" ? 409 : 404)
        .json({ error: error.code });
      return;
    }

    next(error);
  }
}

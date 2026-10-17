
import type { Request, Response, NextFunction } from "express";
import { registerSchema, loginSchema } from "./auth.schema";
import { registerUser , loginUser} from "./auth.service";

export async function registerController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const parsed = registerSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        details: parsed.error.flatten(),
      });
      return;
    }

    const result = await registerUser(parsed.data);

    if ("error" in result) {
      res.status(409).json({
        error: result.error,
      });
      return;
    }

    res.status(201).json({
      message: "Account created successfully",
      user: result.user,
    });
  } catch (error) {
    next(error);
  }
}



export async function loginController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const parsed = loginSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        details: parsed.error.flatten(),
      });
      return;
    }

    const result = await loginUser(parsed.data);

    if ("error" in result) {
      res.status(
        result.error === "ACCOUNT_DISABLED" ? 403 : 401
      ).json({
        error: result.error,
      });
      return;
    }

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}



export function meController(
  _req: Request,
  res: Response
): void {
  res.status(200).json({
    user: res.locals.user,
  });
}

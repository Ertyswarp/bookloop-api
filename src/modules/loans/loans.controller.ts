import type { Request, Response, NextFunction } from "express";
import {
  createLoanSchema,
  loanIdSchema,
  startLoanSchema,
} from "./loans.schema";
import {
  LoanError,
  requestLoan,
  getMyLoans,
  acceptLoan,
  rejectLoan,
  cancelLoan,
  startLoan,
  returnLoan,
  getLoanContact,
} from "./loans.service";
import {
  notifyLoanEvent,
  type LoanEvent,
} from "../notifications/notification.service";

function userId(res: Response): string {
  return res.locals.user.id as string;
}

function handleLoanError(
  error: unknown,
  res: Response,
  next: NextFunction
) {
  if (!(error instanceof LoanError)) {
    next(error);
    return;
  }

  const status =
  error.code === "LOAN_NOT_FOUND" ? 404 :
  error.code === "FORBIDDEN" ? 403 :
  error.code === "INVALID_DUE_DATE" ? 400 : 409;

  res.status(status).json({ error: error.code });
}

export async function requestLoanController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const parsed = createLoanSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      details: parsed.error.flatten(),
    });
    return;
  }

  try {
    const loan = await requestLoan(userId(res), parsed.data);
    await notifyLoanEvent(loan.id, "REQUESTED");
    res.status(201).json({ loan });
  } catch (error) {
    handleLoanError(error, res, next);
  }
}

export async function getMyLoansController(
  _req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const loans = await getMyLoans(userId(res));
    res.status(200).json({ loans });
  } catch (error) {
    next(error);
  }
}

type LoanAction = (
  id: string,
  authenticatedUserId: string
) => Promise<{ id: string; status: string }>;

function loanActionController(
  action: LoanAction,
  event: (status: string) => LoanEvent | null
) {
  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ) => {
    const id = req.params.id;

    if (
      typeof id !== "string" ||
      !loanIdSchema.safeParse(id).success
    ) {
      res.status(400).json({ error: "INVALID_LOAN_ID" });
      return;
    }

    try {
      const loan = await action(id, userId(res));
      const notification = event(loan.status);

      if (notification) {
        await notifyLoanEvent(loan.id, notification);
      }

      res.status(200).json({ loan });
    } catch (error) {
      handleLoanError(error, res, next);
    }
  };
}


export async function getLoanContactController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const id = req.params.id;

  if (
    typeof id !== "string" ||
    !loanIdSchema.safeParse(id).success
  ) {
    res.status(400).json({ error: "INVALID_LOAN_ID" });
    return;
  }

  try {
    const contact = await getLoanContact(
      id,
      userId(res)
    );

    res.status(200).json({ contact });
  } catch (error) {
    handleLoanError(error, res, next);
  }
}


export async function startLoanController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const id = req.params.id;

  if (
    typeof id !== "string" ||
    !loanIdSchema.safeParse(id).success
  ) {
    res.status(400).json({ error: "INVALID_LOAN_ID" });
    return;
  }

  const parsed = startLoanSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      details: parsed.error.flatten(),
    });
    return;
  }

  try {
    const loan = await startLoan(
      id,
      userId(res),
      parsed.data
    );

    await notifyLoanEvent(loan.id, "STARTED");
    res.status(200).json({ loan });
  } catch (error) {
    handleLoanError(error, res, next);
  }
}

export const acceptLoanController =
  loanActionController(acceptLoan, () => "ACCEPTED");

export const rejectLoanController =
  loanActionController(rejectLoan, () => "REJECTED");

export const cancelLoanController =
  loanActionController(cancelLoan, () => "CANCELLED");

// Notifie uniquement quand les deux parties ont confirmé.
export const returnLoanController =
  loanActionController(returnLoan, (status) =>
    status === "RETURNED" ? "RETURNED" : null
  );
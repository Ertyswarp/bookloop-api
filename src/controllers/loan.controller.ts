import type { Request, Response } from "express";
import type { Types } from "mongoose";
import { Book } from "../models/book.model.js";
import { LOAN_POPULATE, Loan } from "../models/loan.model.js";
import { ACTIVE_USER_FILTER, User } from "../models/user.model.js";
import { notifyLoanEvent } from "../services/notification.service.js";
import { createLoanSchema, startLoanSchema } from "../validators/index.js";
import {
  badRequest,
  conflict,
  forbidden,
  isDuplicateKeyError,
  notFound,
  parse,
  requireObjectId,
} from "../utils/httpError.js";
import {
  canTransition,
  endOfDayUtc,
  isFutureIsoDate,
} from "../utils/loanRules.js";

/*
 * Cycle de prêt (SRS 3.1.3, SDD 6.1).
 *
 * MongoDB garantit l'atomicité d'une opération sur un document : chaque
 * transition est une mise à jour conditionnelle (« passe à ACCEPTED seulement
 * si le statut est encore REQUESTED »). Deux acceptations simultanées du même
 * livre ne peuvent donc pas réussir toutes les deux (SDD 6.3 : erreur 409).
 */

const currentUserId = (res: Response) => res.locals.user.id as string;

async function findLoanOr404(id: string) {
  const loan = await Loan.findById(id);
  if (!loan) throw notFound("LOAN_NOT_FOUND");
  return loan;
}

async function sendLoan(res: Response, loanId: Types.ObjectId | string, status = 200) {
  const loan = await Loan.findById(loanId).populate(LOAN_POPULATE);
  res.status(status).json({ loan });
}

/** POST /api/loans — demande d'emprunt (UC1). */
export async function requestLoan(req: Request, res: Response) {
  const data = parse(createLoanSchema, req.body);
  const borrowerId = currentUserId(res);

  const book = await Book.findById(data.bookId);

  const ownerIsActive =
    book !== null && (await User.exists({ _id: book.ownerId, ...ACTIVE_USER_FILTER })) !== null;

  if (!book || book.status !== "AVAILABLE" || !ownerIsActive) {
    throw conflict("BOOK_NOT_AVAILABLE");
  }

  if (book.ownerId.equals(borrowerId)) {
    throw conflict("CANNOT_BORROW_OWN_BOOK");
  }

  if (await Loan.exists({ bookId: book._id, borrowerId, isActive: true })) {
    throw conflict("LOAN_ALREADY_REQUESTED");
  }

  let loanId: Types.ObjectId;

  try {
    const loan = await Loan.create({
      bookId: book._id,
      borrowerId,
      lenderId: book.ownerId,
      message: data.message ?? null,
    });
    loanId = loan._id;
  } catch (error) {
    // L'index unique partiel a refusé une seconde demande simultanée.
    if (isDuplicateKeyError(error)) throw conflict("LOAN_ALREADY_REQUESTED");
    throw error;
  }

  await notifyLoanEvent(loanId, "REQUESTED");
  await sendLoan(res, loanId, 201);
}

/** GET /api/loans/mine — prêts et emprunts, du plus récent au plus ancien (historique). */
export async function listMyLoans(_req: Request, res: Response) {
  const loans = await Loan.find()
    .involving(currentUserId(res))
    .sort({ requestDate: -1 })
    .populate(LOAN_POPULATE);

  res.status(200).json({ loans });
}

/** PATCH /api/loans/:id/accept — le prêteur accepte ; les autres demandes sont refusées. */
export async function acceptLoan(req: Request, res: Response) {
  const id = requireObjectId(req.params.id, "INVALID_LOAN_ID");
  const lenderId = currentUserId(res);
  const loan = await findLoanOr404(id);

  if (!loan.lenderId.equals(lenderId)) throw forbidden();
  if (!canTransition(loan.status, "ACCEPTED")) throw conflict("INVALID_LOAN_STATUS");

  // 1. Réserver le livre, seulement s'il est encore disponible.
  const reserved = await Book.updateOne(
    { _id: loan.bookId, ownerId: lenderId, status: "AVAILABLE" },
    { status: "LOANED" }
  );

  if (reserved.modifiedCount !== 1) throw conflict("BOOK_NOT_AVAILABLE");

  // 2. Accepter la demande, seulement si elle est encore en attente.
  const accepted = await Loan.updateOne(
    { _id: loan._id, status: "REQUESTED" },
    { status: "ACCEPTED" }
  );

  if (accepted.modifiedCount !== 1) {
    // La demande a été annulée entre-temps : on libère le livre.
    await Book.updateOne({ _id: loan.bookId, status: "LOANED" }, { status: "AVAILABLE" });
    throw conflict("BOOK_CONFLICT");
  }

  // 3. Les autres demandes en attente sur ce livre ne peuvent plus aboutir.
  await Loan.updateMany(
    { bookId: loan.bookId, _id: { $ne: loan._id }, status: "REQUESTED" },
    { status: "REJECTED" }
  );

  await notifyLoanEvent(loan._id, "ACCEPTED");
  await sendLoan(res, loan._id);
}

async function closeRequest(
  req: Request,
  res: Response,
  nextStatus: "REJECTED" | "CANCELLED",
  actor: "lender" | "borrower"
) {
  const id = requireObjectId(req.params.id, "INVALID_LOAN_ID");
  const loan = await findLoanOr404(id);

  const allowedUserId = actor === "lender" ? loan.lenderId : loan.borrowerId;

  if (!allowedUserId.equals(currentUserId(res))) throw forbidden();
  if (!canTransition(loan.status, nextStatus)) throw conflict("INVALID_LOAN_STATUS");

  const updated = await Loan.updateOne(
    { _id: loan._id, status: "REQUESTED" },
    { status: nextStatus }
  );

  if (updated.modifiedCount !== 1) throw conflict("BOOK_CONFLICT");

  await notifyLoanEvent(loan._id, nextStatus);
  await sendLoan(res, loan._id);
}

/** PATCH /api/loans/:id/reject — le prêteur refuse. */
export function rejectLoan(req: Request, res: Response) {
  return closeRequest(req, res, "REJECTED", "lender");
}

/** PATCH /api/loans/:id/cancel — l'emprunteur annule sa demande. */
export function cancelLoan(req: Request, res: Response) {
  return closeRequest(req, res, "CANCELLED", "borrower");
}

/** PATCH /api/loans/:id/start — remise du livre ; le prêteur fixe l'échéance. */
export async function startLoan(req: Request, res: Response) {
  const id = requireObjectId(req.params.id, "INVALID_LOAN_ID");
  const data = parse(startLoanSchema, req.body);
  const loan = await findLoanOr404(id);

  if (!loan.lenderId.equals(currentUserId(res))) throw forbidden();
  if (!canTransition(loan.status, "ONGOING")) throw conflict("INVALID_LOAN_STATUS");

  // Revérifiée ici : la date a pu passer depuis la validation du corps.
  if (!isFutureIsoDate(data.dueDate)) throw badRequest("INVALID_DUE_DATE");

  const started = await Loan.updateOne(
    { _id: loan._id, status: "ACCEPTED" },
    {
      status: "ONGOING",
      startDate: new Date(),
      dueDate: endOfDayUtc(data.dueDate),
      borrowerConfirmed: false,
      lenderConfirmed: false,
    }
  );

  if (started.modifiedCount !== 1) throw conflict("BOOK_CONFLICT");

  await notifyLoanEvent(loan._id, "STARTED");
  await sendLoan(res, loan._id);
}

/** PATCH /api/loans/:id/return — chaque partie confirme ; le prêt se clôt à la seconde. */
export async function returnLoan(req: Request, res: Response) {
  const id = requireObjectId(req.params.id, "INVALID_LOAN_ID");
  const userId = currentUserId(res);
  const loan = await findLoanOr404(id);

  const isBorrower = loan.borrowerId.equals(userId);
  const isLender = loan.lenderId.equals(userId);

  if (!isBorrower && !isLender) throw forbidden();
  if (loan.status !== "ONGOING") throw conflict("INVALID_LOAN_STATUS");

  if ((isBorrower && loan.borrowerConfirmed) || (isLender && loan.lenderConfirmed)) {
    throw conflict("ALREADY_CONFIRMED");
  }

  const flag = isBorrower ? "borrowerConfirmed" : "lenderConfirmed";

  const confirmed = await Loan.updateOne(
    { _id: loan._id, status: "ONGOING", [flag]: false },
    { [flag]: true }
  );

  if (confirmed.modifiedCount !== 1) throw conflict("BOOK_CONFLICT");

  // Clôture atomique : une seule des deux confirmations peut la déclencher.
  const completed = await Loan.findOneAndUpdate(
    { _id: loan._id, status: "ONGOING", borrowerConfirmed: true, lenderConfirmed: true },
    { status: "RETURNED", returnDate: new Date() },
    { returnDocument: "after" }
  );

  if (completed) {
    await Book.updateOne({ _id: completed.bookId, status: "LOANED" }, { status: "AVAILABLE" });
    await notifyLoanEvent(loan._id, "RETURNED");
  }

  await sendLoan(res, loan._id);
}

/** GET /api/loans/:id/contact — coordonnées de l'autre partie, si elle les partage. */
export async function getLoanContact(req: Request, res: Response) {
  const id = requireObjectId(req.params.id, "INVALID_LOAN_ID");
  const userId = currentUserId(res);
  const loan = await findLoanOr404(id);

  const isBorrower = loan.borrowerId.equals(userId);

  if (!isBorrower && !loan.lenderId.equals(userId)) throw forbidden();

  if (loan.status !== "ACCEPTED" && loan.status !== "ONGOING") {
    throw conflict("INVALID_LOAN_STATUS");
  }

  const other = await User.findById(isBorrower ? loan.lenderId : loan.borrowerId).select(
    "name phoneNumber sharePhoneWithLoans"
  );

  res.status(200).json({
    contact: {
      name: other?.name ?? "",
      phoneNumber: other?.sharePhoneWithLoans ? other.phoneNumber : null,
    },
  });
}

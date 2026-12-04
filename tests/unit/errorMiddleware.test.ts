/**
 * Middleware de gestion des erreurs (cours : « Error-handling Middleware »,
 * 4 paramètres err, req, res, next) : chaque type d'erreur devient une réponse JSON.
 */
import type { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { errorMiddleware, notFoundMiddleware } from "../../src/middlewares/error.middleware.js";
import { conflict } from "../../src/utils/httpError.js";

function fakeResponse(headersSent = false) {
  const res = {
    headersSent,
    statusCode: 0,
    body: undefined as unknown,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(body: unknown) {
      res.body = body;
      return res;
    },
  };
  return res;
}

function handle(error: unknown, headersSent = false) {
  const res = fakeResponse(headersSent);
  const next = vi.fn();
  errorMiddleware(error, {} as Request, res as unknown as Response, next as NextFunction);
  return { res, next };
}

describe("errorMiddleware", () => {
  it("turns an HttpError into its status and code", () => {
    const { res } = handle(conflict("BOOK_NOT_AVAILABLE"));

    expect(res.statusCode).toBe(409);
    expect(res.body).toEqual({ error: "BOOK_NOT_AVAILABLE" });
  });

  it("turns a Zod error into 400 VALIDATION_ERROR with field details", () => {
    const result = z.object({ title: z.string() }).safeParse({ title: 42 });
    const { res } = handle(result.error);

    expect(res.statusCode).toBe(400);
    expect(res.body).toMatchObject({ error: "VALIDATION_ERROR", details: { fieldErrors: { title: expect.any(Array) } } });
  });

  it("turns a Mongoose validation error into 400 VALIDATION_ERROR", () => {
    const error = new mongoose.Error.ValidationError();
    error.addError("rating", new mongoose.Error.ValidatorError({ message: "rating must be an integer", path: "rating" }));

    const { res } = handle(error);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({
      error: "VALIDATION_ERROR",
      details: { fieldErrors: { rating: ["rating must be an integer"] } },
    });
  });

  it("turns a Mongoose cast error (bad id) into 400 INVALID_ID", () => {
    const { res } = handle(new mongoose.Error.CastError("ObjectId", "abc", "_id"));

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "INVALID_ID" });
  });

  it("turns a MongoDB duplicate key error into 409", () => {
    const { res } = handle(Object.assign(new Error("E11000 duplicate key"), { code: 11000 }));

    expect(res.statusCode).toBe(409);
    expect(res.body).toEqual({ error: "DUPLICATE_RESOURCE" });
  });

  it("turns a malformed JSON body into 400 INVALID_JSON", () => {
    const { res } = handle(Object.assign(new SyntaxError("Unexpected token"), { type: "entity.parse.failed" }));

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "INVALID_JSON" });
  });

  it("hides unexpected errors behind a generic 500", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { res } = handle(new Error("database exploded"));

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "INTERNAL_SERVER_ERROR", message: "An unexpected error occurred" });
    expect(JSON.stringify(res.body)).not.toContain("exploded");
    log.mockRestore();
  });

  it("delegates to Express when the response has already started", () => {
    const error = new Error("late");
    const { next } = handle(error, true);

    expect(next).toHaveBeenCalledWith(error);
  });
});

describe("notFoundMiddleware", () => {
  it("answers 404 ROUTE_NOT_FOUND", () => {
    const res = fakeResponse();
    notFoundMiddleware({} as Request, res as unknown as Response, vi.fn());

    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ error: "ROUTE_NOT_FOUND" });
  });
});

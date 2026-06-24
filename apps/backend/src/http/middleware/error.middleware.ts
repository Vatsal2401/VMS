import type { Context } from "hono";
import { ZodError } from "zod";
import { AppError } from "../../lib/errors.ts";

/** Single place that turns thrown errors into consistent JSON responses. */
export function onError(err: Error, c: Context): Response {
  if (err instanceof AppError) {
    return c.json({ error: { code: err.code, message: err.message } }, err.status as 400);
  }
  if (err instanceof ZodError) {
    return c.json(
      { error: { code: "validation_error", message: "Validation failed", issues: err.issues } },
      400,
    );
  }
  console.error("[unhandled]", err);
  return c.json({ error: { code: "internal_error", message: "Internal server error" } }, 500);
}

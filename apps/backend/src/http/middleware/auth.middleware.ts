import { createMiddleware } from "hono/factory";
import { UnauthorizedError } from "../../lib/errors.ts";
import type { AppEnv } from "../types.ts";

/** Requires a valid Bearer JWT; populates c.var.auth for downstream handlers. */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header("Authorization");
  if (!header?.startsWith("Bearer ")) throw new UnauthorizedError("Missing bearer token");

  const payload = await c.var.services.tokens.verify(header.slice("Bearer ".length).trim());
  c.set("auth", { userId: payload.sub, username: payload.username });
  await next();
});

import { Hono } from "hono";
import { z } from "zod";
import { requireAuth } from "../../http/middleware/auth.middleware.ts";
import type { AppEnv } from "../../http/types.ts";

const QuerySchema = z.object({
  cameraId: z.string().uuid().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export function alertRoutes(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.use("*", requireAuth);

  app.get("/", async (c) => {
    const q = QuerySchema.parse(c.req.query());
    const page = await c.var.services.alerts.list({ userId: c.var.auth.userId, ...q });
    return c.json(page);
  });

  return app;
}

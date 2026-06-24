import { Hono } from "hono";
import { z } from "zod";
import { requireAuth } from "../../http/middleware/auth.middleware.ts";
import type { AppEnv } from "../../http/types.ts";

const CreateSchema = z.object({
  name: z.string().min(1).max(120),
  rtspUrl: z.string().min(1).max(1024),
  location: z.string().max(200).optional().nullable(),
  enabled: z.boolean().optional(),
});

const UpdateSchema = CreateSchema.partial();

export function cameraRoutes(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.use("*", requireAuth);

  app.get("/", async (c) => c.json(await c.var.services.cameras.list(c.var.auth.userId)));

  app.post("/", async (c) => {
    const body = CreateSchema.parse(await c.req.json());
    const camera = await c.var.services.cameras.create(body, c.var.auth.userId);
    return c.json(camera, 201);
  });

  app.get("/:id", async (c) =>
    c.json(await c.var.services.cameras.get(c.req.param("id"), c.var.auth.userId)),
  );

  app.put("/:id", async (c) => {
    const body = UpdateSchema.parse(await c.req.json());
    return c.json(await c.var.services.cameras.update(c.req.param("id"), c.var.auth.userId, body));
  });

  app.delete("/:id", async (c) => {
    await c.var.services.cameras.remove(c.req.param("id"), c.var.auth.userId);
    return c.body(null, 204);
  });

  app.post("/:id/start", async (c) =>
    c.json(await c.var.services.cameras.start(c.req.param("id"), c.var.auth.userId)),
  );

  app.post("/:id/stop", async (c) =>
    c.json(await c.var.services.cameras.stop(c.req.param("id"), c.var.auth.userId)),
  );

  return app;
}

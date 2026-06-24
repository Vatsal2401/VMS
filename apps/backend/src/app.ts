import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { onError } from "./http/middleware/error.middleware.ts";
import type { AppEnv, Services } from "./http/types.ts";
import { authRoutes } from "./modules/auth/auth.routes.ts";
import { cameraRoutes } from "./modules/cameras/camera.routes.ts";
import { alertRoutes } from "./modules/alerts/alert.routes.ts";

/**
 * Assembles the HTTP app from already-constructed services (passed in, not
 * created here) — the composition root owns construction; this owns routing.
 */
export function buildApp(services: Services, wsRoutes: Hono<AppEnv>): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use("*", logger());
  app.use("*", cors());
  // Inject services so handlers read them off the context (no module-level singletons).
  app.use("*", async (c, next) => {
    c.set("services", services);
    await next();
  });

  app.get("/health", (c) => c.json({ status: "ok" }));

  app.route("/auth", authRoutes());
  app.route("/cameras", cameraRoutes());
  app.route("/alerts", alertRoutes());
  app.route("/ws", wsRoutes);

  app.onError(onError);
  app.notFound((c) => c.json({ error: { code: "not_found", message: "Route not found" } }, 404));

  return app;
}

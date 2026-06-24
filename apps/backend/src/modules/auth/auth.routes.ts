import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../../http/types.ts";

const CredentialsSchema = z.object({
  username: z.string().min(3).max(64),
  password: z.string().min(6).max(128),
});

export function authRoutes(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.post("/signup", async (c) => {
    const { username, password } = CredentialsSchema.parse(await c.req.json());
    const result = await c.var.services.auth.signup(username, password);
    return c.json(result, 201);
  });

  app.post("/login", async (c) => {
    const { username, password } = CredentialsSchema.parse(await c.req.json());
    const result = await c.var.services.auth.login(username, password);
    return c.json(result, 200);
  });

  return app;
}

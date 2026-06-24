import { Hono } from "hono";
import { createBunWebSocket } from "hono/bun";
import type { ServerWebSocket } from "bun";
import type { WSContext } from "hono/ws";
import type { RealtimeMessage } from "@vms/shared";
import type { AppEnv } from "../http/types.ts";
import type { RealtimePublisher } from "./ports.ts";

/**
 * WebSocket hub: holds authenticated dashboard connections and fans realtime
 * messages out to all of them. Implements RealtimePublisher so the rest of the
 * app depends on the port, not Bun's socket API.
 */
export function createWsHub() {
  const { upgradeWebSocket, websocket } = createBunWebSocket<ServerWebSocket>();
  const clients = new Set<WSContext<ServerWebSocket>>();

  const publisher: RealtimePublisher = {
    broadcast(message: RealtimeMessage) {
      const data = JSON.stringify(message);
      for (const ws of clients) {
        if (ws.readyState === 1 /* OPEN */) ws.send(data);
      }
    },
  };

  const routes = new Hono<AppEnv>();

  // Auth via ?token=… (browsers can't set headers on WebSocket upgrades).
  routes.get(
    "/",
    upgradeWebSocket((c) => {
      const token = c.req.query("token");
      return {
        async onOpen(_evt, ws) {
          try {
            if (!token) throw new Error("missing token");
            await c.var.services.tokens.verify(token);
          } catch {
            ws.close(1008, "unauthorized");
            return;
          }
          clients.add(ws);
        },
        onClose(_evt, ws) {
          clients.delete(ws);
        },
      };
    }),
  );

  return { publisher, routes, websocket };
}

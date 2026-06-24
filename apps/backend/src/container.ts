import { Redis } from "ioredis";
import type { AppConfig } from "./config.ts";
import { createDb } from "./db/client.ts";
import { buildApp } from "./app.ts";
import type { Services } from "./http/types.ts";
import { AuthService } from "./modules/auth/auth.service.ts";
import { JwtTokenService } from "./modules/auth/jwt.ts";
import { BunPasswordHasher } from "./modules/auth/password.ts";
import { DrizzleUserRepository } from "./modules/users/user.repository.ts";
import { DrizzleCameraRepository } from "./modules/cameras/camera.repository.ts";
import { CameraService } from "./modules/cameras/camera.service.ts";
import { DrizzleAlertRepository } from "./modules/alerts/alert.repository.ts";
import { AlertService } from "./modules/alerts/alert.service.ts";
import { RedisCommandBus, RedisEventConsumer } from "./realtime/redis.ts";
import { WorkerEventHandlerImpl } from "./realtime/event-handler.ts";
import { createWsHub } from "./realtime/ws.ts";

/**
 * Composition root: the single place where concrete implementations are
 * constructed and wired together. Everything else depends on abstractions.
 */
export async function createContainer(config: AppConfig) {
  const { db, sql } = createDb(config.DATABASE_URL);
  const redisPub = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });
  const redisSub = redisPub.duplicate();

  const userRepo = new DrizzleUserRepository(db);
  const cameraRepo = new DrizzleCameraRepository(db);
  const alertRepo = new DrizzleAlertRepository(db);

  const tokens = new JwtTokenService(config.JWT_SECRET, config.JWT_EXPIRES_IN_SECONDS);
  const commandBus = new RedisCommandBus(redisPub);

  const services: Services = {
    auth: new AuthService(userRepo, new BunPasswordHasher(), tokens),
    cameras: new CameraService(cameraRepo, commandBus),
    alerts: new AlertService(alertRepo, config.DETECTION_COOLDOWN_SECONDS * 1000),
    tokens,
  };

  // Realtime: fan worker events out to dashboards over WebSocket.
  const wsHub = createWsHub();
  const eventHandler = new WorkerEventHandlerImpl(services.alerts, cameraRepo, wsHub.publisher);
  const eventConsumer = new RedisEventConsumer(redisSub, eventHandler);
  await eventConsumer.start();

  const app = buildApp(services, wsHub.routes);

  async function dispose(): Promise<void> {
    redisPub.disconnect();
    redisSub.disconnect();
    await sql.end({ timeout: 5 });
  }

  return { app, websocket: wsHub.websocket, services, dispose };
}

import { beforeEach, describe, expect, it } from "bun:test";
import { buildApp } from "../src/app.ts";
import type { Services } from "../src/http/types.ts";
import { AuthService } from "../src/modules/auth/auth.service.ts";
import { JwtTokenService } from "../src/modules/auth/jwt.ts";
import { BunPasswordHasher } from "../src/modules/auth/password.ts";
import { CameraService } from "../src/modules/cameras/camera.service.ts";
import { AlertService } from "../src/modules/alerts/alert.service.ts";
import { createWsHub } from "../src/realtime/ws.ts";
import {
  InMemoryAlertRepository,
  InMemoryCameraRepository,
  InMemoryUserRepository,
  RecordingCommandBus,
} from "./fakes.ts";

function makeApp() {
  const tokens = new JwtTokenService("integration-secret-key", 3600);
  const commandBus = new RecordingCommandBus();
  const services: Services = {
    auth: new AuthService(new InMemoryUserRepository(), new BunPasswordHasher(), tokens),
    cameras: new CameraService(new InMemoryCameraRepository(), commandBus),
    alerts: new AlertService(new InMemoryAlertRepository(), 0),
    tokens,
  };
  const app = buildApp(services, createWsHub().routes);
  return { app, commandBus };
}

const json = (body: unknown) => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

describe("API integration (HTTP layer)", () => {
  let app: ReturnType<typeof makeApp>["app"];
  let commandBus: ReturnType<typeof makeApp>["commandBus"];
  let token: string;

  beforeEach(async () => {
    ({ app, commandBus } = makeApp());
    const res = await app.request("/auth/signup", json({ username: "darshan", password: "secret123" }));
    expect(res.status).toBe(201);
    token = (await res.json() as any).token;
  });

  const auth = () => ({ headers: { Authorization: `Bearer ${token}` } });

  it("blocks protected routes without a token", async () => {
    const res = await app.request("/cameras");
    expect(res.status).toBe(401);
  });

  it("creates, lists, starts and stops a camera (start publishes a worker command)", async () => {
    const create = await app.request("/cameras", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: "Front door", rtspUrl: "rtsp://mediamtx:8554/test", location: "Lobby" }),
    });
    expect(create.status).toBe(201);
    const camera = await create.json() as any;
    expect(camera.name).toBe("Front door");

    const list = await app.request("/cameras", auth());
    expect((await list.json() as any)).toHaveLength(1);

    const start = await app.request(`/cameras/${camera.id}/start`, { method: "POST", ...auth() });
    expect((await start.json() as any).state).toBe("connecting");
    expect(commandBus.commands.at(-1)).toMatchObject({ type: "camera.start", cameraId: camera.id });

    const stop = await app.request(`/cameras/${camera.id}/stop`, { method: "POST", ...auth() });
    expect((await stop.json() as any).state).toBe("stopped");
    expect(commandBus.commands.at(-1)).toMatchObject({ type: "camera.stop", cameraId: camera.id });
  });

  it("cannot access another user's camera", async () => {
    const create = await app.request("/cameras", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: "Mine", rtspUrl: "rtsp://x" }),
    });
    const camera = await create.json() as any;

    const other = await app.request("/auth/signup", json({ username: "intruder", password: "secret123" }));
    const otherToken = (await other.json() as any).token;
    const res = await app.request(`/cameras/${camera.id}`, {
      headers: { Authorization: `Bearer ${otherToken}` },
    });
    expect(res.status).toBe(404);
  });

  it("validates camera input", async () => {
    const res = await app.request("/cameras", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: "" }),
    });
    expect(res.status).toBe(400);
  });
});

import type { CameraRow } from "../../db/schema.ts";
import { NotFoundError } from "../../lib/errors.ts";
import type { CommandBus } from "../../realtime/ports.ts";
import type { CameraRepository, CameraUpdate, NewCamera } from "./camera.repository.ts";

/**
 * Camera use-cases. Ownership is enforced here (every read/write is scoped to userId),
 * and start/stop translates a request into a worker command via the CommandBus port.
 */
export class CameraService {
  constructor(
    private readonly cameras: CameraRepository,
    private readonly commands: CommandBus,
  ) {}

  list(userId: string): Promise<CameraRow[]> {
    return this.cameras.listByUser(userId);
  }

  async get(id: string, userId: string): Promise<CameraRow> {
    const camera = await this.cameras.findOwned(id, userId);
    if (!camera) throw new NotFoundError("Camera not found");
    return camera;
  }

  create(input: Omit<NewCamera, "userId">, userId: string): Promise<CameraRow> {
    return this.cameras.create({ ...input, userId });
  }

  async update(id: string, userId: string, patch: CameraUpdate): Promise<CameraRow> {
    const updated = await this.cameras.update(id, userId, patch);
    if (!updated) throw new NotFoundError("Camera not found");
    return updated;
  }

  async remove(id: string, userId: string): Promise<void> {
    const camera = await this.cameras.findOwned(id, userId);
    if (!camera) throw new NotFoundError("Camera not found");
    // Best-effort stop so the worker releases resources before the row disappears.
    await this.commands.publishCommand({ type: "camera.stop", cameraId: id });
    await this.cameras.delete(id, userId);
  }

  async start(id: string, userId: string): Promise<CameraRow> {
    const camera = await this.get(id, userId);
    await this.cameras.setState(id, "connecting");
    await this.commands.publishCommand({ type: "camera.start", cameraId: id, rtspUrl: camera.rtspUrl });
    return { ...camera, state: "connecting" };
  }

  async stop(id: string, userId: string): Promise<CameraRow> {
    const camera = await this.get(id, userId);
    await this.commands.publishCommand({ type: "camera.stop", cameraId: id });
    await this.cameras.setState(id, "stopped");
    return { ...camera, state: "stopped" };
  }
}

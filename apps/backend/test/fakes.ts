import type { CameraCommand, CameraState, DetectionEvent } from "@vms/shared";
import type { AlertRow, CameraRow, UserRow } from "../src/db/schema.ts";
import type { CommandBus } from "../src/realtime/ports.ts";
import type { NewUser, UserRepository } from "../src/modules/users/user.repository.ts";
import type {
  CameraRepository,
  CameraUpdate,
  NewCamera,
} from "../src/modules/cameras/camera.repository.ts";
import type {
  AlertFilter,
  AlertPage,
  AlertRepository,
} from "../src/modules/alerts/alert.repository.ts";

let seq = 0;
const id = (p: string) => `${p}-${++seq}`;

export class InMemoryUserRepository implements UserRepository {
  readonly rows: UserRow[] = [];
  async findByUsername(username: string) {
    return this.rows.find((u) => u.username === username) ?? null;
  }
  async findById(id: string) {
    return this.rows.find((u) => u.id === id) ?? null;
  }
  async create(user: NewUser) {
    const row: UserRow = {
      id: id("user"),
      username: user.username,
      passwordHash: user.passwordHash,
      createdAt: new Date(),
    };
    this.rows.push(row);
    return row;
  }
}

export class InMemoryCameraRepository implements CameraRepository {
  readonly rows: CameraRow[] = [];
  async listByUser(userId: string) {
    return this.rows.filter((c) => c.userId === userId);
  }
  async findOwned(cameraId: string, userId: string) {
    return this.rows.find((c) => c.id === cameraId && c.userId === userId) ?? null;
  }
  async create(camera: NewCamera) {
    const row: CameraRow = {
      id: id("cam"),
      userId: camera.userId,
      name: camera.name,
      rtspUrl: camera.rtspUrl,
      location: camera.location ?? null,
      enabled: camera.enabled ?? true,
      state: "stopped",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.rows.push(row);
    return row;
  }
  async update(cameraId: string, userId: string, patch: CameraUpdate) {
    const row = await this.findOwned(cameraId, userId);
    if (!row) return null;
    Object.assign(row, patch, { updatedAt: new Date() });
    return row;
  }
  async delete(cameraId: string, userId: string) {
    const i = this.rows.findIndex((c) => c.id === cameraId && c.userId === userId);
    if (i < 0) return false;
    this.rows.splice(i, 1);
    return true;
  }
  async setState(cameraId: string, state: CameraState) {
    const row = this.rows.find((c) => c.id === cameraId);
    if (row) row.state = state;
  }
}

export class InMemoryAlertRepository implements AlertRepository {
  readonly rows: AlertRow[] = [];
  async store(event: DetectionEvent) {
    const row: AlertRow = {
      id: event.id,
      cameraId: event.cameraId,
      type: event.type,
      confidence: event.confidence,
      payload: event,
      createdAt: new Date(event.timestamp),
    };
    this.rows.push(row);
    return row;
  }
  async query(filter: AlertFilter): Promise<AlertPage> {
    let items = this.rows.filter((a) => (filter.cameraId ? a.cameraId === filter.cameraId : true));
    items = items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const total = items.length;
    return {
      items: items.slice(filter.offset, filter.offset + filter.limit),
      total,
      limit: filter.limit,
      offset: filter.offset,
    };
  }
}

export class RecordingCommandBus implements CommandBus {
  readonly commands: CameraCommand[] = [];
  async publishCommand(command: CameraCommand) {
    this.commands.push(command);
  }
}

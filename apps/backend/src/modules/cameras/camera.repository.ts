import { and, desc, eq } from "drizzle-orm";
import type { Database } from "../../db/client.ts";
import { cameras, type CameraRow } from "../../db/schema.ts";
import type { CameraState } from "@vms/shared";

export interface NewCamera {
  userId: string;
  name: string;
  rtspUrl: string;
  location?: string | null;
  enabled?: boolean;
}

export interface CameraUpdate {
  name?: string;
  rtspUrl?: string;
  location?: string | null;
  enabled?: boolean;
}

export interface CameraRepository {
  listByUser(userId: string): Promise<CameraRow[]>;
  findOwned(id: string, userId: string): Promise<CameraRow | null>;
  create(camera: NewCamera): Promise<CameraRow>;
  update(id: string, userId: string, patch: CameraUpdate): Promise<CameraRow | null>;
  delete(id: string, userId: string): Promise<boolean>;
  setState(id: string, state: CameraState): Promise<void>;
}

export class DrizzleCameraRepository implements CameraRepository {
  constructor(private readonly db: Database) {}

  listByUser(userId: string): Promise<CameraRow[]> {
    return this.db.select().from(cameras).where(eq(cameras.userId, userId)).orderBy(desc(cameras.createdAt));
  }

  async findOwned(id: string, userId: string): Promise<CameraRow | null> {
    const [row] = await this.db
      .select()
      .from(cameras)
      .where(and(eq(cameras.id, id), eq(cameras.userId, userId)))
      .limit(1);
    return row ?? null;
  }

  async create(camera: NewCamera): Promise<CameraRow> {
    const [row] = await this.db
      .insert(cameras)
      .values({
        userId: camera.userId,
        name: camera.name,
        rtspUrl: camera.rtspUrl,
        location: camera.location ?? null,
        enabled: camera.enabled ?? true,
      })
      .returning();
    return row!;
  }

  async update(id: string, userId: string, patch: CameraUpdate): Promise<CameraRow | null> {
    const [row] = await this.db
      .update(cameras)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(cameras.id, id), eq(cameras.userId, userId)))
      .returning();
    return row ?? null;
  }

  async delete(id: string, userId: string): Promise<boolean> {
    const rows = await this.db
      .delete(cameras)
      .where(and(eq(cameras.id, id), eq(cameras.userId, userId)))
      .returning({ id: cameras.id });
    return rows.length > 0;
  }

  async setState(id: string, state: CameraState): Promise<void> {
    await this.db.update(cameras).set({ state, updatedAt: new Date() }).where(eq(cameras.id, id));
  }
}

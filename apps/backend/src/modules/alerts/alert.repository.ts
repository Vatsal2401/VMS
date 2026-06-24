import { and, count, desc, eq, gte, lte } from "drizzle-orm";
import type { Database } from "../../db/client.ts";
import { alerts, cameras, type AlertRow } from "../../db/schema.ts";
import type { DetectionEvent } from "@vms/shared";

export interface AlertFilter {
  userId: string;
  cameraId?: string;
  from?: Date;
  to?: Date;
  limit: number;
  offset: number;
}

export interface AlertPage {
  items: AlertRow[];
  total: number;
  limit: number;
  offset: number;
}

export interface AlertRepository {
  store(event: DetectionEvent): Promise<AlertRow>;
  query(filter: AlertFilter): Promise<AlertPage>;
}

export class DrizzleAlertRepository implements AlertRepository {
  constructor(private readonly db: Database) {}

  async store(event: DetectionEvent): Promise<AlertRow> {
    const [row] = await this.db
      .insert(alerts)
      .values({
        id: event.id,
        cameraId: event.cameraId,
        type: event.type,
        confidence: event.confidence,
        payload: event,
        createdAt: new Date(event.timestamp),
      })
      .returning();
    return row!;
  }

  async query(filter: AlertFilter): Promise<AlertPage> {
    // Join cameras so results are scoped to the owner — alerts have no userId of their own.
    const conditions = [eq(cameras.userId, filter.userId)];
    if (filter.cameraId) conditions.push(eq(alerts.cameraId, filter.cameraId));
    if (filter.from) conditions.push(gte(alerts.createdAt, filter.from));
    if (filter.to) conditions.push(lte(alerts.createdAt, filter.to));
    const where = and(...conditions);

    const rows = await this.db
      .select({ alert: alerts })
      .from(alerts)
      .innerJoin(cameras, eq(cameras.id, alerts.cameraId))
      .where(where)
      .orderBy(desc(alerts.createdAt))
      .limit(filter.limit)
      .offset(filter.offset);

    const [totals] = await this.db
      .select({ value: count() })
      .from(alerts)
      .innerJoin(cameras, eq(cameras.id, alerts.cameraId))
      .where(where);

    return {
      items: rows.map((r) => r.alert),
      total: totals?.value ?? 0,
      limit: filter.limit,
      offset: filter.offset,
    };
  }
}

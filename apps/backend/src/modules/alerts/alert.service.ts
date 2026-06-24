import type { AlertRow } from "../../db/schema.ts";
import type { DetectionEvent } from "@vms/shared";
import type { AlertFilter, AlertPage, AlertRepository } from "./alert.repository.ts";

export interface ListAlertsInput {
  userId: string;
  cameraId?: string;
  from?: Date;
  to?: Date;
  page: number;
  limit: number;
}

/**
 * Alert use-cases. Owns the dedup/rate-limit policy: detections from the same
 * camera within a cooldown window collapse into a single stored alert, so a
 * person standing in frame doesn't generate dozens of rows per second.
 */
export class AlertService {
  private readonly lastStoredAt = new Map<string, number>();

  constructor(
    private readonly alerts: AlertRepository,
    private readonly cooldownMs: number,
  ) {}

  /** Returns the stored alert, or null if suppressed by the cooldown. */
  async record(event: DetectionEvent): Promise<AlertRow | null> {
    const now = new Date(event.timestamp).getTime();
    const last = this.lastStoredAt.get(event.cameraId) ?? 0;
    if (now - last < this.cooldownMs) return null;

    this.lastStoredAt.set(event.cameraId, now);
    return this.alerts.store(event);
  }

  list(input: ListAlertsInput): Promise<AlertPage> {
    const limit = Math.min(Math.max(input.limit, 1), 100);
    const page = Math.max(input.page, 1);
    const filter: AlertFilter = {
      userId: input.userId,
      cameraId: input.cameraId,
      from: input.from,
      to: input.to,
      limit,
      offset: (page - 1) * limit,
    };
    return this.alerts.query(filter);
  }
}

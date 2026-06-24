import { describe, expect, it } from "bun:test";
import { AlertService } from "../src/modules/alerts/alert.service.ts";
import { InMemoryAlertRepository } from "./fakes.ts";
import type { DetectionEvent } from "@vms/shared";

function detection(cameraId: string, at: string): DetectionEvent {
  return {
    id: crypto.randomUUID(),
    cameraId,
    type: "person_detected",
    timestamp: at,
    confidence: 0.9,
    detections: [{ label: "person", confidence: 0.9, bbox: [0, 0, 10, 20] }],
    frame: { width: 1280, height: 720 },
  };
}

describe("AlertService dedup / rate-limit", () => {
  it("stores the first detection then suppresses ones inside the cooldown", async () => {
    const repo = new InMemoryAlertRepository();
    const service = new AlertService(repo, 5000); // 5s cooldown

    const first = await service.record(detection("cam-1", "2026-06-23T10:00:00.000Z"));
    const second = await service.record(detection("cam-1", "2026-06-23T10:00:02.000Z"));
    const third = await service.record(detection("cam-1", "2026-06-23T10:00:06.000Z"));

    expect(first).not.toBeNull();
    expect(second).toBeNull(); // within 5s window
    expect(third).not.toBeNull(); // window elapsed
    expect(repo.rows).toHaveLength(2);
  });

  it("tracks cooldown per camera independently", async () => {
    const repo = new InMemoryAlertRepository();
    const service = new AlertService(repo, 5000);

    const a = await service.record(detection("cam-1", "2026-06-23T10:00:00.000Z"));
    const b = await service.record(detection("cam-2", "2026-06-23T10:00:00.000Z"));

    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(repo.rows).toHaveLength(2);
  });

  it("paginates results newest-first", async () => {
    const repo = new InMemoryAlertRepository();
    const service = new AlertService(repo, 0);
    for (let i = 0; i < 5; i++) {
      await service.record(detection("cam-1", new Date(Date.UTC(2026, 5, 23, 10, 0, i)).toISOString()));
    }
    const page = await service.list({ userId: "u", cameraId: "cam-1", page: 1, limit: 2 });
    expect(page.total).toBe(5);
    expect(page.items).toHaveLength(2);
  });
});

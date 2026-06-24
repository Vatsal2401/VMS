import type { CameraState, DetectionEvent, StatsMessage } from "@vms/shared";
import type { AlertService } from "../modules/alerts/alert.service.ts";
import type { CameraRepository } from "../modules/cameras/camera.repository.ts";
import type { RealtimePublisher, WorkerEventHandler } from "./ports.ts";

/**
 * Glues worker events to the rest of the system:
 *  - detections → dedup + store (AlertService) → broadcast to dashboards
 *  - stats → broadcast, and persist camera state when it changes
 */
export class WorkerEventHandlerImpl implements WorkerEventHandler {
  private readonly lastState = new Map<string, CameraState>();

  constructor(
    private readonly alerts: AlertService,
    private readonly cameras: CameraRepository,
    private readonly publisher: RealtimePublisher,
  ) {}

  async onDetection(event: DetectionEvent): Promise<void> {
    const stored = await this.alerts.record(event);
    if (stored) this.publisher.broadcast({ type: "alert", payload: event });
  }

  onStats(stats: StatsMessage): void {
    this.publisher.broadcast(stats);
    if (this.lastState.get(stats.cameraId) !== stats.state) {
      this.lastState.set(stats.cameraId, stats.state);
      void this.cameras.setState(stats.cameraId, stats.state).catch((err) => {
        console.error("[events] failed to persist camera state", err);
      });
    }
  }
}

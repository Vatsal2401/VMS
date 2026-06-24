import type { CameraCommand, DetectionEvent, RealtimeMessage, StatsMessage } from "@vms/shared";

/** Outbound: the API tells the worker what to do. Implemented by the Redis adapter. */
export interface CommandBus {
  publishCommand(command: CameraCommand): Promise<void>;
}

/** Outbound: push a realtime message to all subscribed dashboard clients. */
export interface RealtimePublisher {
  broadcast(message: RealtimeMessage): void;
}

/** Inbound: worker → API events. The realtime layer subscribes and dispatches these. */
export interface WorkerEventHandler {
  onDetection(event: DetectionEvent): Promise<void>;
  onStats(stats: StatsMessage): void;
}

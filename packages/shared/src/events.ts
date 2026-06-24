// Single source of truth for the event/stats format.
// Used by the backend and frontend; mirrored by a Go struct in the worker
// (apps/worker/internal/events/events.go). Do NOT redefine these shapes elsewhere.

export type CameraState = "connecting" | "live" | "stopped" | "error";

export interface BoundingBox {
  /** [x, y, width, height] in pixels, relative to `frame`. */
  bbox: [number, number, number, number];
  label: "person";
  confidence: number;
}

export interface DetectionEvent {
  id: string;
  cameraId: string;
  type: "person_detected";
  /** ISO 8601 UTC. */
  timestamp: string;
  /** Max confidence across `detections`. */
  confidence: number;
  detections: BoundingBox[];
  frame: { width: number; height: number };
}

export interface StatsMessage {
  type: "stats";
  cameraId: string;
  fps: number;
  detectionsPerMinute: number;
  state: CameraState;
}

/** WebSocket envelope pushed to the frontend. */
export type RealtimeMessage =
  | ({ type: "alert" } & { payload: DetectionEvent })
  | StatsMessage;

/** Commands the API publishes to the worker over the message queue. */
export type CameraCommand =
  | { type: "camera.start"; cameraId: string; rtspUrl: string }
  | { type: "camera.stop"; cameraId: string };

// Redis channel/stream names — keep identical on both sides.
export const CHANNELS = {
  commands: "vms:commands",
  events: "vms:events",
} as const;

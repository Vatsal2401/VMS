export type { CameraState, DetectionEvent, StatsMessage, RealtimeMessage } from "@vms/shared";

export interface Camera {
  id: string;
  name: string;
  rtspUrl: string;
  location: string | null;
  enabled: boolean;
  state: import("@vms/shared").CameraState;
  createdAt: string;
  updatedAt: string;
}

export interface Alert {
  id: string;
  cameraId: string;
  type: string;
  confidence: number;
  payload: import("@vms/shared").DetectionEvent;
  createdAt: string;
}

export interface AlertPage {
  items: Alert[];
  total: number;
  limit: number;
  offset: number;
}

export interface AuthResult {
  token: string;
  user: { id: string; username: string };
}

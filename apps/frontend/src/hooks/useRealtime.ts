import { useEffect, useRef, useState } from "react";
import { config } from "../lib/config.ts";
import type { DetectionEvent, RealtimeMessage, StatsMessage } from "../lib/types.ts";

export interface CameraStats {
  fps: number;
  detectionsPerMinute: number;
  state: StatsMessage["state"];
}

interface RealtimeState {
  connected: boolean;
  /** Most-recent-first detections per camera (capped). */
  alertsByCamera: Record<string, DetectionEvent[]>;
  statsByCamera: Record<string, CameraStats>;
  /** Global newest-first detection feed across all cameras (capped). */
  recentAlerts: DetectionEvent[];
  /** Aggregate FPS samples over time, for the KPI sparkline. */
  fpsSeries: number[];
}

const MAX_ALERTS_PER_CAMERA = 20;
const MAX_GLOBAL_ALERTS = 80;
const MAX_SERIES = 48;

/**
 * Single WebSocket subscription for the whole dashboard. Demultiplexes alerts
 * and stats by cameraId, maintains a global activity feed and an aggregate FPS
 * time-series, and auto-reconnects with backoff.
 */
export function useRealtime(token: string | null): RealtimeState {
  const [state, setState] = useState<RealtimeState>({
    connected: false,
    alertsByCamera: {},
    statsByCamera: {},
    recentAlerts: [],
    fpsSeries: [],
  });
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!token) return;
    let closed = false;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout>;

    const connect = () => {
      const ws = new WebSocket(`${config.wsUrl}?token=${encodeURIComponent(token)}`);
      wsRef.current = ws;

      ws.onopen = () => {
        retry = 0;
        setState((s) => ({ ...s, connected: true }));
      };
      ws.onclose = () => {
        setState((s) => ({ ...s, connected: false }));
        if (!closed) {
          retry = Math.min(retry + 1, 6);
          timer = setTimeout(connect, 500 * 2 ** retry);
        }
      };
      ws.onmessage = (evt) => {
        let msg: RealtimeMessage;
        try {
          msg = JSON.parse(evt.data) as RealtimeMessage;
        } catch {
          return;
        }
        setState((s) => applyMessage(s, msg));
      };
    };

    connect();
    return () => {
      closed = true;
      clearTimeout(timer);
      wsRef.current?.close();
    };
  }, [token]);

  return state;
}

function applyMessage(s: RealtimeState, msg: RealtimeMessage): RealtimeState {
  if (msg.type === "alert") {
    const cameraId = msg.payload.cameraId;
    const prev = s.alertsByCamera[cameraId] ?? [];
    return {
      ...s,
      alertsByCamera: {
        ...s.alertsByCamera,
        [cameraId]: [msg.payload, ...prev].slice(0, MAX_ALERTS_PER_CAMERA),
      },
      recentAlerts: [msg.payload, ...s.recentAlerts].slice(0, MAX_GLOBAL_ALERTS),
    };
  }
  // stats
  const statsByCamera = {
    ...s.statsByCamera,
    [msg.cameraId]: {
      fps: msg.fps,
      detectionsPerMinute: msg.detectionsPerMinute,
      state: msg.state,
    },
  };
  const aggFps = Object.values(statsByCamera).reduce((sum, c) => sum + (c.state === "live" ? c.fps : 0), 0);
  return {
    ...s,
    statsByCamera,
    fpsSeries: [...s.fpsSeries, aggFps].slice(-MAX_SERIES),
  };
}

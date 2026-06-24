import { useState } from "react";
import { Activity, Gauge, MapPin, Maximize2, Play, Square, Trash2, Users } from "lucide-react";
import { useWebRTC } from "../hooks/useWebRTC.ts";
import type { CameraStats } from "../hooks/useRealtime.ts";
import { timeAgo } from "../lib/time.ts";
import type { Camera, CameraState, DetectionEvent } from "../lib/types.ts";

interface Props {
  camera: Camera;
  stats?: CameraStats;
  alerts: DetectionEvent[];
  busy: boolean;
  onStart: (id: string) => void;
  onStop: (id: string) => void;
  onDelete: (id: string) => void;
  onExpand: (camera: Camera) => void;
}

const STATE_LABEL: Record<CameraState, string> = {
  connecting: "Connecting",
  live: "Live",
  stopped: "Offline",
  error: "Error",
};

export function CameraTile({ camera, stats, alerts, busy, onStart, onStop, onDelete, onExpand }: Props) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const state: CameraState = stats?.state ?? camera.state;
  const isActive = state === "live" || state === "connecting";
  const { videoRef, status: rtc } = useWebRTC(camera.id, isActive);
  const latest = alerts[0];

  return (
    <article className={`tile tile-${state}`}>
      <div className="tile-video">
        <video ref={videoRef} autoPlay muted playsInline />

        {!isActive && (
          <div className="tile-overlay">
            <Square size={20} />
            <span>{state === "error" ? "Stream error" : "Camera offline"}</span>
          </div>
        )}
        {isActive && rtc !== "connected" && (
          <div className="tile-overlay">
            <span className="spinner" />
            <span>{rtc === "failed" ? "Reconnecting…" : "Connecting…"}</span>
          </div>
        )}

        {/* top row: status + live stats */}
        <div className="tile-top">
          <span className={`chip chip-${state}`}>
            <span className="chip-dot" />
            {STATE_LABEL[state]}
          </span>
          {state === "live" && (
            <div className="tile-badges">
              <span title="Frames per second">
                <Gauge size={12} /> {stats ? stats.fps.toFixed(0) : "—"}
              </span>
              <span title="Detections per minute">
                <Activity size={12} /> {stats?.detectionsPerMinute ?? 0}/m
              </span>
            </div>
          )}
        </div>

        {/* bottom gradient: identity */}
        <div className="tile-identity">
          <h3>{camera.name}</h3>
          {camera.location && (
            <span>
              <MapPin size={12} /> {camera.location}
            </span>
          )}
        </div>

        {/* hover controls */}
        <div className="tile-controls">
          {isActive ? (
            <button className="ctrl ctrl-stop" disabled={busy} title="Stop" onClick={() => onStop(camera.id)}>
              <Square size={15} />
            </button>
          ) : (
            <button className="ctrl ctrl-start" disabled={busy} title="Start" onClick={() => onStart(camera.id)}>
              <Play size={15} />
            </button>
          )}
          <button className="ctrl" title="Expand" onClick={() => onExpand(camera)}>
            <Maximize2 size={15} />
          </button>
          {confirmDelete ? (
            <button
              className="ctrl ctrl-danger"
              title="Confirm delete"
              onClick={() => onDelete(camera.id)}
            >
              Sure?
            </button>
          ) : (
            <button className="ctrl" title="Delete" onClick={() => setConfirmDelete(true)} onMouseLeave={() => setConfirmDelete(false)}>
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>

      <footer className="tile-foot">
        {latest ? (
          <span className="tile-last">
            <Users size={13} className="ico-danger" />
            Person · {(latest.confidence * 100).toFixed(0)}%
            <span className="muted">{timeAgo(latest.timestamp)}</span>
          </span>
        ) : (
          <span className="muted small">No detections</span>
        )}
        {alerts.length > 0 && <span className="tile-count">{alerts.length}</span>}
      </footer>
    </article>
  );
}

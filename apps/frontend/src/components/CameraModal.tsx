import { Activity, Gauge, MapPin, UserRound, X } from "lucide-react";
import { useWebRTC } from "../hooks/useWebRTC.ts";
import type { CameraStats } from "../hooks/useRealtime.ts";
import { timeAgo } from "../lib/time.ts";
import type { Camera, DetectionEvent } from "../lib/types.ts";

interface Props {
  camera: Camera;
  stats?: CameraStats;
  alerts: DetectionEvent[];
  onClose: () => void;
}

export function CameraModal({ camera, stats, alerts, onClose }: Props) {
  const state = stats?.state ?? camera.state;
  const isActive = state === "live" || state === "connecting";
  const { videoRef, status: rtc } = useWebRTC(camera.id, isActive);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="cam-modal" onClick={(e) => e.stopPropagation()}>
        <header className="cam-modal-head">
          <div>
            <h2>{camera.name}</h2>
            {camera.location && (
              <span className="muted">
                <MapPin size={13} /> {camera.location}
              </span>
            )}
          </div>
          <div className="cam-modal-stats">
            <span><Gauge size={14} /> {stats ? stats.fps.toFixed(0) : "—"} fps</span>
            <span><Activity size={14} /> {stats?.detectionsPerMinute ?? 0}/min</span>
            <button className="icon-btn" onClick={onClose} title="Close">
              <X size={18} />
            </button>
          </div>
        </header>
        <div className="cam-modal-body">
          <div className="cam-modal-video">
            <video ref={videoRef} autoPlay muted playsInline />
            {isActive && rtc !== "connected" && (
              <div className="tile-overlay">
                <span className="spinner" />
                <span>{rtc === "failed" ? "Reconnecting…" : "Connecting…"}</span>
              </div>
            )}
            {!isActive && <div className="tile-overlay">Camera offline</div>}
          </div>
          <div className="cam-modal-alerts">
            <h4>Recent detections</h4>
            {alerts.length === 0 ? (
              <p className="muted small">No detections yet</p>
            ) : (
              <ul>
                {alerts.map((a) => (
                  <li key={a.id}>
                    <UserRound size={14} className="ico-danger" />
                    <span>{a.detections.length} person(s)</span>
                    <span className="activity-conf">{(a.confidence * 100).toFixed(0)}%</span>
                    <span className="muted small">{timeAgo(a.timestamp)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

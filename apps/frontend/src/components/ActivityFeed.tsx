import { Bell, UserRound } from "lucide-react";
import { timeAgo } from "../lib/time.ts";
import type { DetectionEvent } from "../lib/types.ts";

interface Props {
  alerts: DetectionEvent[];
  cameraNames: Record<string, string>;
}

export function ActivityFeed({ alerts, cameraNames }: Props) {
  return (
    <aside className="activity">
      <header className="activity-head">
        <Bell size={16} />
        <span>Live Activity</span>
        {alerts.length > 0 && <span className="activity-count">{alerts.length}</span>}
      </header>
      <div className="activity-list">
        {alerts.length === 0 ? (
          <div className="activity-empty">
            <Bell size={22} />
            <p>No detections yet</p>
            <span>Person detections will appear here in real time.</span>
          </div>
        ) : (
          alerts.map((a) => {
            const count = a.detections.length;
            return (
              <div key={a.id} className="activity-item">
                <span className="activity-ico">
                  <UserRound size={15} />
                </span>
                <div className="activity-body">
                  <strong>
                    {count} {count === 1 ? "person" : "people"} detected
                  </strong>
                  <span className="muted">{cameraNames[a.cameraId] ?? "Unknown camera"}</span>
                </div>
                <div className="activity-meta">
                  <span className="activity-conf">{(a.confidence * 100).toFixed(0)}%</span>
                  <span className="muted small">{timeAgo(a.timestamp)}</span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}

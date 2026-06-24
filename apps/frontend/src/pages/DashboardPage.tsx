import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Cctv,
  Grid2x2,
  Grid3x3,
  LayoutGrid,
  LogOut,
  Plus,
  Radio,
  ShieldCheck,
  Video,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext.tsx";
import { useRealtime } from "../hooks/useRealtime.ts";
import { AddCameraModal } from "../components/AddCameraModal.tsx";
import { ActivityFeed } from "../components/ActivityFeed.tsx";
import { CameraModal } from "../components/CameraModal.tsx";
import { CameraTile } from "../components/CameraTile.tsx";
import { StatCard } from "../components/StatCard.tsx";
import type { Camera, CameraState } from "../lib/types.ts";

type Density = "lg" | "md" | "sm";

export function DashboardPage() {
  const { api, username, logout, token } = useAuth();
  const { connected, alertsByCamera, statsByCamera, recentAlerts, fpsSeries } = useRealtime(token);
  const [cameras, setCameras] = useState<Camera[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [expanded, setExpanded] = useState<Camera | null>(null);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const [density, setDensity] = useState<Density>("md");

  const refresh = useCallback(async () => {
    try {
      setCameras(await api.listCameras());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load cameras");
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const effState = (c: Camera): CameraState => statsByCamera[c.id]?.state ?? c.state;
  const patch = (u: Camera) => setCameras((cs) => cs.map((c) => (c.id === u.id ? u : c)));
  const withBusy = async (id: string, fn: () => Promise<void>) => {
    setBusyIds((s) => new Set(s).add(id));
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusyIds((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
    }
  };

  const onStart = (id: string) => withBusy(id, async () => patch(await api.startCamera(id)));
  const onStop = (id: string) => withBusy(id, async () => patch(await api.stopCamera(id)));
  const onDelete = (id: string) =>
    withBusy(id, async () => {
      await api.deleteCamera(id);
      setCameras((cs) => cs.filter((c) => c.id !== id));
    });
  const onCreate = async (input: { name: string; rtspUrl: string; location: string | null }) => {
    const created = await api.createCamera(input);
    setCameras((cs) => [created, ...cs]);
  };

  const cameraNames = useMemo(
    () => Object.fromEntries(cameras.map((c) => [c.id, c.name])),
    [cameras],
  );
  const liveCount = cameras.filter((c) => effState(c) === "live").length;
  const aggFps = Object.entries(statsByCamera)
    .filter(([, s]) => s.state === "live")
    .reduce((sum, [, s]) => sum + s.fps, 0);
  const detSeries = useMemo(() => bucketDetections(recentAlerts.map((a) => a.timestamp)), [recentAlerts]);

  const expandedStats = expanded ? statsByCamera[expanded.id] : undefined;
  const expandedAlerts = expanded ? alertsByCamera[expanded.id] ?? [] : [];

  return (
    <div className="shell">
      <nav className="sidebar">
        <div className="sidebar-brand">
          <span className="brand-mark"><ShieldCheck size={20} /></span>
          <span className="brand-name">Skylark<b>VMS</b></span>
        </div>
        <div className="nav">
          <a className="nav-item active"><LayoutGrid size={18} /> <span>Live Wall</span></a>
          <a className="nav-item"><Activity size={18} /> <span>Activity</span></a>
          <a className="nav-item"><Cctv size={18} /> <span>Cameras</span><span className="nav-badge">{cameras.length}</span></a>
        </div>
        <div className="sidebar-foot">
          <div className="user-chip">
            <span className="avatar">{(username ?? "?").slice(0, 1).toUpperCase()}</span>
            <span className="user-name">{username}</span>
          </div>
          <button className="icon-btn" title="Log out" onClick={logout}><LogOut size={18} /></button>
        </div>
      </nav>

      <div className="main">
        <header className="topbar">
          <div>
            <h1>Live Wall</h1>
            <p className="muted small">Real-time monitoring &amp; person detection</p>
          </div>
          <div className="topbar-right">
            <span className={`conn ${connected ? "conn-on" : "conn-off"}`}>
              <Radio size={13} /> {connected ? "Live" : "Reconnecting…"}
            </span>
            <div className="density">
              <button className={density === "lg" ? "on" : ""} title="Large" onClick={() => setDensity("lg")}><Video size={15} /></button>
              <button className={density === "md" ? "on" : ""} title="Medium" onClick={() => setDensity("md")}><Grid2x2 size={15} /></button>
              <button className={density === "sm" ? "on" : ""} title="Small" onClick={() => setDensity("sm")}><Grid3x3 size={15} /></button>
            </div>
            <button className="btn btn-primary" onClick={() => setShowAdd(true)}><Plus size={16} /> Add camera</button>
          </div>
        </header>

        <div className="content">
          <div className="content-main">
            <div className="stats-row">
              <StatCard label="Cameras" value={cameras.length} icon={Cctv} accent="#5b8cff" />
              <StatCard label="Live now" value={liveCount} hint={`of ${cameras.length}`} icon={Radio} accent="#22c55e" />
              <StatCard label="Detections" hint="recent" value={recentAlerts.length} icon={Activity} accent="#f59e0b" series={detSeries} />
              <StatCard label="Throughput" hint="agg fps" value={aggFps.toFixed(0)} icon={Video} accent="#a855f7" series={fpsSeries} />
            </div>

            {loading ? (
              <div className={`grid density-${density}`}>
                {Array.from({ length: 3 }).map((_, i) => <div key={i} className="tile tile-skeleton" />)}
              </div>
            ) : error ? (
              <div className="auth-error">{error}</div>
            ) : cameras.length === 0 ? (
              <div className="empty">
                <span className="empty-ico"><Cctv size={30} /></span>
                <h2>No cameras yet</h2>
                <p className="muted">Add your first camera to start monitoring.</p>
                <button className="btn btn-primary" onClick={() => setShowAdd(true)}><Plus size={16} /> Add camera</button>
              </div>
            ) : (
              <div className={`grid density-${density}`}>
                {cameras.map((c) => (
                  <CameraTile
                    key={c.id}
                    camera={c}
                    stats={statsByCamera[c.id]}
                    alerts={alertsByCamera[c.id] ?? []}
                    busy={busyIds.has(c.id)}
                    onStart={onStart}
                    onStop={onStop}
                    onDelete={onDelete}
                    onExpand={setExpanded}
                  />
                ))}
              </div>
            )}
          </div>

          <ActivityFeed alerts={recentAlerts} cameraNames={cameraNames} />
        </div>
      </div>

      {showAdd && <AddCameraModal onClose={() => setShowAdd(false)} onCreate={onCreate} />}
      {expanded && (
        <CameraModal camera={expanded} stats={expandedStats} alerts={expandedAlerts} onClose={() => setExpanded(null)} />
      )}
    </div>
  );
}

/** Bucket detection timestamps into a per-30s sparkline over the last ~6 minutes. */
function bucketDetections(timestamps: string[]): number[] {
  const buckets = 12;
  const windowMs = 6 * 60 * 1000;
  const now = Date.now();
  const out = new Array(buckets).fill(0);
  for (const ts of timestamps) {
    const age = now - new Date(ts).getTime();
    if (age < 0 || age > windowMs) continue;
    const idx = buckets - 1 - Math.floor((age / windowMs) * buckets);
    if (idx >= 0 && idx < buckets) out[idx]++;
  }
  return out;
}

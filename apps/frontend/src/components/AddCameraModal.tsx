import { useState, type FormEvent } from "react";
import { Camera, MapPin, Link2, X } from "lucide-react";

interface Props {
  onClose: () => void;
  onCreate: (input: { name: string; rtspUrl: string; location: string | null }) => Promise<void>;
}

export function AddCameraModal({ onClose, onCreate }: Props) {
  const [name, setName] = useState("");
  const [rtspUrl, setRtspUrl] = useState("rtsp://localhost:8554/test");
  const [location, setLocation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onCreate({ name, rtspUrl, location: location || null });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add camera");
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <header className="modal-title">
          <span className="modal-title-ico"><Camera size={18} /></span>
          <h2>Add camera</h2>
          <button type="button" className="icon-btn" onClick={onClose}><X size={18} /></button>
        </header>

        <label>
          Name
          <div className="field"><Camera size={15} /><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Front entrance" required /></div>
        </label>
        <label>
          RTSP URL
          <div className="field"><Link2 size={15} /><input value={rtspUrl} onChange={(e) => setRtspUrl(e.target.value)} placeholder="rtsp://…" required /></div>
        </label>
        <label>
          Location <span className="muted small">(optional)</span>
          <div className="field"><MapPin size={15} /><input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Lobby" /></div>
        </label>

        {error && <div className="auth-error">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Adding…" : "Add camera"}</button>
        </div>
      </form>
    </div>
  );
}

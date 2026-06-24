import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Lock, ShieldCheck, User } from "lucide-react";
import { useAuth } from "../auth/AuthContext.tsx";

export function LoginPage() {
  const { login, signup, token } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (token) navigate("/", { replace: true });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "login") await login(username, password);
      else await signup(username, password);
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-aside">
        <div className="brand">
          <span className="brand-mark"><ShieldCheck size={22} /></span>
          <span className="brand-name">Skylark<b>VMS</b></span>
        </div>
        <h2>Real-time camera surveillance with on-device person detection.</h2>
        <ul className="auth-points">
          <li>Live WebRTC video walls</li>
          <li>YOLOv8 person detection at the edge</li>
          <li>Instant alerts &amp; per-camera analytics</li>
        </ul>
      </div>

      <form className="auth-card" onSubmit={submit}>
        <h1>{mode === "login" ? "Welcome back" : "Create your account"}</h1>
        <p className="auth-sub">{mode === "login" ? "Sign in to your control room" : "Set up your monitoring workspace"}</p>

        <label>
          Username
          <div className="field"><User size={15} /><input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" minLength={3} required /></div>
        </label>
        <label>
          Password
          <div className="field"><Lock size={15} /><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={6} required /></div>
        </label>

        {error && <div className="auth-error">{error}</div>}

        <button className="btn btn-primary btn-block" disabled={busy} type="submit">
          {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
        </button>
        <button type="button" className="link-btn" onClick={() => { setMode((m) => (m === "login" ? "signup" : "login")); setError(null); }}>
          {mode === "login" ? "Need an account? Sign up" : "Have an account? Sign in"}
        </button>
      </form>
    </div>
  );
}

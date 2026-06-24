import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { ApiClient } from "../lib/api.ts";

interface AuthState {
  token: string | null;
  username: string | null;
}

interface AuthContextValue extends AuthState {
  api: ApiClient;
  login: (username: string, password: string) => Promise<void>;
  signup: (username: string, password: string) => Promise<void>;
  logout: () => void;
}

const STORAGE_KEY = "vms.auth";
const AuthContext = createContext<AuthContextValue | null>(null);

function load(): AuthState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AuthState) : { token: null, username: null };
  } catch {
    return { token: null, username: null };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(load);
  // One client instance, token kept in sync.
  const api = useMemo(() => new ApiClient(state.token), [state.token]);

  const persist = useCallback((next: AuthState) => {
    setState(next);
    if (next.token) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else localStorage.removeItem(STORAGE_KEY);
  }, []);

  const login = useCallback(
    async (username: string, password: string) => {
      const res = await new ApiClient().login(username, password);
      persist({ token: res.token, username: res.user.username });
    },
    [persist],
  );

  const signup = useCallback(
    async (username: string, password: string) => {
      const res = await new ApiClient().signup(username, password);
      persist({ token: res.token, username: res.user.username });
    },
    [persist],
  );

  const logout = useCallback(() => persist({ token: null, username: null }), [persist]);

  const value = useMemo<AuthContextValue>(
    () => ({ ...state, api, login, signup, logout }),
    [state, api, login, signup, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

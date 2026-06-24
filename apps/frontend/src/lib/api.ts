import { config } from "./config.ts";
import type { AlertPage, AuthResult, Camera } from "./types.ts";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Thin typed REST client. Token is injected per-instance so auth state stays explicit. */
export class ApiClient {
  constructor(private token: string | null = null) {}

  setToken(token: string | null) {
    this.token = token;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    if (init.body) headers.set("content-type", "application/json");
    if (this.token) headers.set("authorization", `Bearer ${this.token}`);

    const res = await fetch(`${config.apiBase}${path}`, { ...init, headers });
    if (res.status === 204) return undefined as T;

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ApiError(res.status, data?.error?.message ?? `Request failed (${res.status})`);
    }
    return data as T;
  }

  // Auth
  signup(username: string, password: string) {
    return this.request<AuthResult>("/auth/signup", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
  }
  login(username: string, password: string) {
    return this.request<AuthResult>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
  }

  // Cameras
  listCameras() {
    return this.request<Camera[]>("/cameras");
  }
  createCamera(input: Pick<Camera, "name" | "rtspUrl" | "location"> & { enabled?: boolean }) {
    return this.request<Camera>("/cameras", { method: "POST", body: JSON.stringify(input) });
  }
  updateCamera(id: string, patch: Partial<Pick<Camera, "name" | "rtspUrl" | "location" | "enabled">>) {
    return this.request<Camera>(`/cameras/${id}`, { method: "PUT", body: JSON.stringify(patch) });
  }
  deleteCamera(id: string) {
    return this.request<void>(`/cameras/${id}`, { method: "DELETE" });
  }
  startCamera(id: string) {
    return this.request<Camera>(`/cameras/${id}/start`, { method: "POST" });
  }
  stopCamera(id: string) {
    return this.request<Camera>(`/cameras/${id}/stop`, { method: "POST" });
  }

  // Alerts
  listAlerts(params: { cameraId?: string; page?: number; limit?: number } = {}) {
    const q = new URLSearchParams();
    if (params.cameraId) q.set("cameraId", params.cameraId);
    if (params.page) q.set("page", String(params.page));
    if (params.limit) q.set("limit", String(params.limit));
    const qs = q.toString();
    return this.request<AlertPage>(`/alerts${qs ? `?${qs}` : ""}`);
  }
}

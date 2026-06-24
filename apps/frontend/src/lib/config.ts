/** Runtime endpoints. Defaults assume the nginx/dev proxy at `/api`. */
const apiBase = import.meta.env.VITE_API_URL ?? "/api";

export const config = {
  apiBase,
  // WebSocket URL derived from the API base (http→ws, https→wss).
  wsUrl: (() => {
    const url = new URL(apiBase, window.location.origin);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.pathname = `${url.pathname.replace(/\/$/, "")}/ws`;
    return url.toString();
  })(),
  // Worker signaling base (browser ↔ worker WebRTC offer/answer).
  workerBase: import.meta.env.VITE_WORKER_URL ?? "http://localhost:8090",
};

# Skylark Labs — Real-Time Camera Surveillance Dashboard (Implementation Plan)

> Video Management System: register RTSP cameras → ingest & decode → run person
> detection at the edge → re-stream to the browser over WebRTC → push live alerts
> and per-camera stats to a React dashboard in real time.

This plan is the source of truth for the build. It maps every requirement and bonus
to a concrete design decision and a phased schedule.

---

## 0. Context — why this is built the way it is

Skylark Labs is an edge-AI surveillance/defense company (Scout AI Tower, Sentinel AI
Camera). This assignment is a miniature of their core product, so it is judged by
domain experts. The reviewers will weight, in order:

1. **Concurrency isolation** — "one stream failing must not affect the others."
   This is the single most emphasized requirement → it is the spine of the worker design.
2. **Real-time correctness & low latency** — WebRTC video + live stats with no refresh.
3. **A single, identical event format** across worker → API → DB → WebSocket.
4. **Real computer vision** on actually-decoded frames (not faked).

---

## 1. Decisions (locked)

| Area              | Decision                                          | Why |
|-------------------|---------------------------------------------------|-----|
| Worker language   | **Go**                                            | Matches their stated preference; Pion WebRTC is native Go; best signal to a CV company. |
| Detection model   | **YOLOv8n (nano), exported to ONNX**              | Open-source, COCO-pretrained (person = class 0), real-time on CPU, ~12 MB. |
| Inference runtime | **ONNX Runtime (onnxruntime-go bindings)**        | No Python in the worker; single static-ish binary + shared lib. |
| RTSP ingest       | **ffmpeg** (one process per camera)               | Battle-tested RTSP handling; decouples decode from Go. |
| WebRTC            | **Pion** (`pion/webrtc`)                          | Pure Go; ffmpeg emits H.264 RTP → Pion forwards onto a browser track. |
| Backend           | **Bun + Hono + Postgres**                         | Per spec. |
| Message queue     | **Redis** (Streams + pub/sub)                     | One lightweight container; handles commands (API→worker) and events (worker→API). Satisfies bonus. |
| Frontend          | **React + TypeScript + Vite**                     | Per spec. |
| Shared types      | **`packages/shared`** TS package                  | Enforces the "identical event format" in code, not by discipline. |
| Test RTSP source  | **mediamtx + ffmpeg loop of a sample clip**       | No real camera needed; runs as a compose service. |
| Orchestration     | **Docker Compose** (`docker compose up`)          | Per spec. |

Scope: **all required features + high-value bonuses** (Redis MQ, alert
dedup/rate-limit, backend unit + integration tests). Kubernetes is out of scope for v1
(folder reserved at `infra/k8s/`).

---

## 2. Architecture

```
                    ┌──────────────────────────────────────────────┐
  Browser (React) ──┤ HTTPS REST (JWT)  ──  WebSocket (alerts+stats) │
        │           └───────────────────────┬──────────────────────┘
        │ WebRTC (SDP/ICE signaled via API; media flows P2P)
        ▼                                    ▼
  ┌──────────┐   start/stop (Redis)  ┌──────────────────┐  events (Redis) ┌──────────┐
  │  Worker  │◄──────────────────────│  Backend (Bun/    │◄────────────────│  Worker  │
  │  (Go)    │                       │  Hono) + Postgres │                 │          │
  └────┬─────┘                       └──────────────────┘                 └──────────┘
       │ ffmpeg ← RTSP (mediamtx test source)
       │ ├─► H.264 RTP ─► Pion track ─► Browser (WebRTC video)
       │ └─► decoded frames ─► YOLOv8n (ONNX) ─► person? ─► event ─► Redis
```

### Per-camera lifecycle in the worker (the isolation guarantee)
- API publishes `camera.start {cameraId, rtspUrl}` on Redis.
- Worker's supervisor spawns **one goroutine per camera**, each with its own
  `context.Context`, ffmpeg process, Pion peer connection, and detection loop.
- Each goroutine is wrapped in `recover()`; any failure marks **only that camera**
  `error`, emits a state change, and tears down just its resources. Neighbors are untouched.
- `camera.stop` cancels that camera's context only.

---

## 3. The single event format (source of truth)

Defined once in `packages/shared` and mirrored by a Go struct in the worker.

**Detection event** (worker → Redis → API → DB → WebSocket — byte-identical shape):
```json
{
  "id": "uuid",
  "cameraId": "uuid",
  "type": "person_detected",
  "timestamp": "2026-06-23T10:00:00.000Z",
  "confidence": 0.94,
  "detections": [
    { "label": "person", "confidence": 0.94, "bbox": [x, y, w, h] }
  ],
  "frame": { "width": 1280, "height": 720 }
}
```

**Stats message** (worker → Redis → API → WebSocket):
```json
{ "type": "stats", "cameraId": "uuid", "fps": 24.8, "detectionsPerMinute": 12, "state": "live" }
```

**Camera state** enum: `connecting | live | stopped | error`.

---

## 4. Data model (Postgres)

- `users (id, username UNIQUE, password_hash, created_at)`
- `cameras (id, user_id FK, name, rtsp_url, location, enabled, state, created_at, updated_at)`
- `alerts (id, camera_id FK, type, confidence, payload JSONB, created_at)`
  - indexes on `(camera_id, created_at DESC)` for filtered + paginated reads.

---

## 5. API surface (Hono, all camera/alert routes JWT-protected)

```
POST   /auth/signup            POST /auth/login         → { token }
GET    /cameras                POST /cameras
GET    /cameras/:id            PUT  /cameras/:id        DELETE /cameras/:id
POST   /cameras/:id/start      POST /cameras/:id/stop   → publishes Redis command
GET    /alerts?cameraId=&from=&to=&page=&limit=         → filtered + paginated
WS     /ws                     → live alerts + per-camera stats

# WebRTC signaling lives on the WORKER (browser ↔ worker directly), not the API:
POST   :8090/webrtc/:id/offer  → SDP offer in, SDP answer out
```

---

## 6. Frontend (React + TS)

- JWT auth, protected routes, token in memory + refresh-on-load.
- Camera CRUD UI (name, RTSP URL, location, enabled).
- Dashboard = responsive grid of tiles. Each tile:
  - `<video>` fed by a WebRTC `RTCPeerConnection` (offer via API).
  - Recent alerts list for that camera.
  - Start/Stop button reflecting real state: `connecting | live | stopped | error`.
  - Live FPS + detections/min from the WebSocket.
- Single WS subscription multiplexed to tiles by `cameraId`.

---

## 7. Bonus features (in scope)

- **Message queue (Redis):** commands + events both flow through Redis → decoupled services.
- **Alert dedup + rate-limit:** per-camera cooldown window (e.g. collapse detections
  within N seconds into one alert) so we don't emit 30 alerts/sec; configurable via env.
- **Tests:** backend unit (auth, alert filtering/pagination) + integration
  (signup→login→create camera→start→ingest event→fetch alert) against a test Postgres.
- **Scalability writeup:** workers are stateless and shardable by `cameraId`
  (consistent-hash a camera to a worker replica); documented in README.

---

## 8. Docker / Compose services

`docker compose up` brings up:
1. `postgres` — db + healthcheck.
2. `redis` — message queue.
3. `backend` — Bun/Hono; runs migrations on boot; waits for pg+redis healthy.
4. `worker` — Go binary (ffmpeg + ONNX Runtime + YOLOv8n model baked into image).
5. `frontend` — built static assets served by nginx (multi-stage build).
6. `mediamtx` — test RTSP server.
7. `rtsp-seed` — ffmpeg loop publishing a sample clip to mediamtx (gives a stable
   `rtsp://mediamtx:8554/test` for demos).

---

## 9. Build phases (7-day schedule)

- **Phase 0 — Scaffold (done):** monorepo, Dockerfiles, compose skeleton, shared event schema, README.
- **Phase 1 — Backend core:** Postgres schema + migrations, auth/JWT, camera CRUD, alerts endpoint.
- **Phase 2 — Realtime backbone:** Redis wiring, WebSocket fan-out, alert dedup/rate-limit.
- **Phase 3 — Worker ingest + detection:** ffmpeg RTSP → frames → YOLOv8n ONNX → events to Redis; per-camera isolation + supervisor.
- **Phase 4 — WebRTC:** ffmpeg H.264 RTP → Pion track → browser; SDP/ICE signaling via API.
- **Phase 5 — Frontend:** auth/routes, camera CRUD, dashboard grid, WebRTC tiles, live stats.
- **Phase 6 — Bonuses + polish:** tests, dedup tuning, README (architecture, decisions, event format, model rationale, run steps), demo video.

---

## 10. Risks & mitigations

| Risk | Mitigation |
|------|-----------|
| Browser H.264 profile mismatch with Pion | Pin ffmpeg to `-profile:v baseline -level 3.1`; verify in Chrome first. |
| Double-pulling RTSP (one feed for detect, one for stream) | Single ffmpeg with two outputs (tee), or accept two pulls for the demo. |
| ONNX Runtime native lib in Docker | Bake the shared lib + `yolov8n.onnx` into the worker image at build time. |
| WebRTC NAT/ICE in Docker | Run with host networking / STUN; document local-demo assumptions. |
| Detection flood | Per-camera dedup cooldown (bonus) doubles as protection. |
```


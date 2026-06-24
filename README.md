# Skylark VMS — Real-Time Camera Surveillance Dashboard

A Video Management System: register RTSP cameras, watch their live feeds in the browser
over **WebRTC**, and receive **real-time person-detection alerts**. Built as a monorepo
with three services — a React frontend, a Bun + Hono backend, and a Go detection/streaming
worker — plus Postgres and Redis, orchestrated with Docker Compose.

```
docker compose up --build      # the whole system comes up with one command
```

- Frontend: http://localhost:8080
- Backend API: http://localhost:3000
- Worker WebRTC signaling: http://localhost:8090
- Built-in test camera (no hardware needed): `rtsp://localhost:8554/test`

---

## Table of contents
1. [Architecture](#architecture)
2. [How it works (end to end)](#how-it-works-end-to-end)
3. [The single event format](#the-single-event-format)
4. [Detection model — and why](#detection-model--and-why)
5. [Design decisions](#design-decisions)
6. [Running it](#running-it)
7. [Project structure](#project-structure)
8. [API reference](#api-reference)
9. [Testing](#testing)
10. [Bonus features](#bonus-features)
11. [Future improvements](#future-improvements)

---

## Architecture

```
                    ┌──────────────────────────────────────────────┐
  Browser (React) ──┤ REST (JWT)  ·  WebSocket (alerts + stats)      │
        │           └───────────────────────┬──────────────────────┘
        │ WebRTC video (SDP/ICE to worker, media P2P)
        ▼                                    ▼
  ┌──────────┐   start/stop (Redis)  ┌──────────────────┐  events (Redis) ┌──────────┐
  │  Worker  │◄──────────────────────│  Backend (Bun/    │◄────────────────│  Worker  │
  │  (Go)    │                       │  Hono) + Postgres │                 │          │
  └────┬─────┘                       └──────────────────┘                 └──────────┘
       │ ffmpeg ← RTSP (mediamtx test source)
       │ ├─► H.264 RTP ─► Pion track ─► browser (live video)
       │ └─► decoded frames ─► YOLOv8n (ONNX) ─► person? ─► event ─► Redis
```

**Three services, clear responsibilities:**

| Service | Stack | Responsibility |
|---------|-------|----------------|
| **frontend** | React + TypeScript + Vite | Auth, camera CRUD, dashboard grid, WebRTC video tiles, live alerts/stats |
| **backend** | Bun + Hono + Drizzle + Postgres | Auth/JWT, camera & alert APIs, Redis command/event bridge, WebSocket fan-out |
| **worker** | Go + Pion + ONNX Runtime + ffmpeg | RTSP ingest, person detection, WebRTC re-streaming, per-camera isolation |

**Two real-time channels (kept distinct on purpose):**
- **WebRTC** carries the *video pixels* (worker → browser, peer-to-peer).
- **WebSocket** carries *text data* — alerts and per-camera stats (backend → browser).

**WebRTC signaling decision:** the browser exchanges SDP offer/answer **directly with the
worker** (`POST /webrtc/:cameraId/offer` on port 8090), not through the backend. This keeps
signaling next to the media source (the standard Pion pattern) and leaves the backend
focused on auth, CRUD, alerts, and realtime data.

---

## How it works (end to end)

1. **Login** → backend issues a JWT; the frontend stores it and guards routes.
2. **Add a camera** (name + RTSP URL + location) → persisted in Postgres, scoped to the user.
3. **Start** → backend marks the camera `connecting` and publishes a `camera.start` command
   on Redis.
4. **Worker** receives it and spawns a **dedicated, isolated goroutine** for that camera. It
   launches ffmpeg to (a) re-encode the RTSP stream to browser-safe H.264 and forward it as
   RTP into a Pion WebRTC track, and (b) decode frames at a throttled rate for detection.
5. **Browser** sends an SDP offer to the worker and starts playing the live video track.
6. **YOLOv8n** runs on each decoded frame. On a person detection the worker publishes a
   `person_detected` event on Redis.
7. **Backend** consumes the event, applies dedup/rate-limiting, stores it in Postgres, and
   pushes it over the WebSocket. The tile updates instantly with the alert and live FPS /
   detections-per-minute.
8. **Stop** cancels only that camera's goroutine; every other camera keeps running.

---

## The single event format

Defined once in [`packages/shared/src/events.ts`](./packages/shared/src/events.ts) and
mirrored by a Go struct in [`apps/worker/internal/events/events.go`](./apps/worker/internal/events/events.go).
The same JSON shape is used by the worker, Redis, the API, the database (`alerts.payload`
JSONB), and the WebSocket payload — there is no second definition anywhere.

**Detection event** (`type: "person_detected"`):
```json
{
  "id": "uuid",
  "cameraId": "uuid",
  "type": "person_detected",
  "timestamp": "2026-06-23T10:00:00.000Z",
  "confidence": 0.94,
  "detections": [{ "label": "person", "confidence": 0.94, "bbox": [x, y, w, h] }],
  "frame": { "width": 640, "height": 360 }
}
```

**Stats message** (`type: "stats"`):
```json
{ "type": "stats", "cameraId": "uuid", "fps": 24.8, "detectionsPerMinute": 12, "state": "live" }
```

`bbox` is `[x, y, width, height]` in pixels relative to `frame`. Camera `state` is one of
`connecting | live | stopped | error`. A Go test and the shared TS types guard this contract.

---

## Detection model — and why

**YOLOv8n (nano), exported to ONNX, run in-process via ONNX Runtime in the Go worker.**

- **Open source & pretrained on COCO** — "person" is class 0, so no training is required.
- **Real-time on CPU** — the nano variant (~3M params, ~12 MB ONNX) is the fastest YOLOv8
  tier, which matters when running one model per camera at the edge.
- **No Python in the worker** — ONNX Runtime is loaded dynamically and called from Go, so the
  worker stays a single self-contained service.
- **Pluggable** — the `Detector` interface means the model is swappable; if the ONNX runtime
  or model file is missing, the worker logs it and falls back to a no-op detector so video and
  stats still work.

Pre/post-processing (letterbox to 640×640, sigmoid-free YOLOv8 head, confidence threshold,
non-max suppression) is implemented in [`apps/worker/internal/detector`](./apps/worker/internal/detector).
The model is exported to ONNX automatically during the worker Docker build (`ultralytics`),
so detection works out of the box.

---

## Design decisions

- **Monorepo, three services.** Shared event contract lives in `packages/shared`, imported by
  backend and frontend and mirrored in Go — a single source of truth.
- **Layered backend following SOLID.** Each module is `routes → service → repository`:
  - **SRP** — routes do HTTP, services hold use-cases/policy, repositories do persistence.
  - **DIP** — services depend on repository *interfaces* (`UserRepository`, `CameraRepository`,
    `AlertRepository`) and port interfaces (`CommandBus`, `RealtimePublisher`), never on
    Drizzle, Redis, or Bun directly. Concrete implementations are wired in one **composition
    root** ([`apps/backend/src/container.ts`](./apps/backend/src/container.ts)).
  - **OCP/ISP** — small, focused interfaces; swapping Postgres for an in-memory fake (used in
    tests) needs no service changes.
- **Go worker for isolation.** Each camera runs in its own goroutine with its own
  `context.Context`, ffmpeg processes, detector instance, and a `recover()` barrier
  ([`internal/supervisor`](./apps/worker/internal/supervisor)). One stream crashing, erroring,
  or being stopped cannot affect the others — the assignment's headline requirement.
- **Redis as the message queue.** Decouples API and worker for both commands (`vms:commands`)
  and events (`vms:events`); workers become stateless and horizontally shardable.
- **Alert dedup / rate-limit.** A per-camera cooldown window collapses detection bursts into a
  single stored alert, so a person standing in frame doesn't generate dozens of rows per second.

---

## Running it

### With Docker (recommended)
```bash
cp .env.example .env
docker compose up --build
```
Open http://localhost:8080, sign up, add a camera with RTSP URL `rtsp://localhost:8554/test`
(the worker runs on host networking, so the bundled test source is reached via `localhost`),
and press **Start**.

> **Seeing detections:** the bundled `rtsp-seed` service loops `infra/mediamtx/sample.mp4` if
> present, otherwise it publishes a synthetic test pattern (which contains no people, so no
> alerts fire). Drop any short clip with people at `infra/mediamtx/sample.mp4` to see the full
> detection → alert flow.

### Local development
```bash
# Backend (needs Postgres + Redis running)
cd apps/backend && bun install && bun run dev

# Frontend (proxies /api → localhost:3000)
cd apps/frontend && bun run dev      # http://localhost:5173

# Worker (needs Go 1.22+, ffmpeg, and optionally libonnxruntime.so + yolov8n.onnx)
cd apps/worker && go run ./cmd/worker
```

### Environment variables
| Var | Service | Default | Purpose |
|-----|---------|---------|---------|
| `DATABASE_URL` | backend | — | Postgres connection |
| `REDIS_URL` | backend, worker | — | Redis connection |
| `JWT_SECRET` | backend | `dev-secret-change-me` | JWT signing key |
| `DETECTION_COOLDOWN_SECONDS` | backend | `5` | Alert dedup window |
| `SIGNAL_ADDR` | worker | `:8090` | WebRTC signaling listen addr |
| `CONF_THRESHOLD` | worker | `0.45` | Detection confidence threshold |
| `DETECT_FPS` | worker | `5` | Frames/sec sampled for detection |

---

## Project structure
```
apps/
  frontend/   React + TS — auth, CRUD, dashboard grid, WebRTC tiles, realtime hooks
  backend/    Bun + Hono — modules/{auth,cameras,alerts}, realtime/{redis,ws}, db (Drizzle)
  worker/     Go — cmd/worker + internal/{config,events,bus,detector,wrtc,pipeline,supervisor}
packages/
  shared/     The single event/command schema (TS), mirrored in the worker (Go)
infra/
  mediamtx/   Test RTSP server config + seed loop
  k8s/        Reserved for Kubernetes manifests
db/migrations Backend SQL migrations (also kept in apps/backend/src/db/migrations)
```

## API reference
All camera/alert routes require `Authorization: Bearer <jwt>`.
```
POST   /auth/signup            POST /auth/login          → { token, user }
GET    /cameras                POST /cameras
GET    /cameras/:id            PUT  /cameras/:id         DELETE /cameras/:id
POST   /cameras/:id/start      POST /cameras/:id/stop
GET    /alerts?cameraId=&from=&to=&page=&limit=          → { items, total, limit, offset }
WS     /ws?token=<jwt>                                    → live alerts + stats
```
Worker (separate origin): `POST /webrtc/:cameraId/offer` → SDP answer.

## Testing
- **Backend** ([`apps/backend/test`](./apps/backend/test)): unit tests for the auth service and
  the alert dedup/pagination policy, plus HTTP-level integration tests (signup → login → camera
  CRUD → start/stop → ownership enforcement) using in-memory repository fakes. Run with
  `cd apps/backend && bun test`.
- **Worker** ([`apps/worker/internal`](./apps/worker/internal)): unit tests for IoU/NMS
  post-processing, the stub-detector fallback, and the event JSON contract. Run with
  `cd apps/worker && go test ./...`.

## Bonus features
- ✅ **Message queue** (Redis) for both commands and events.
- ✅ **Concurrency isolation** — one goroutine + context + panic barrier per camera.
- ✅ **Alert dedup + rate-limiting** — per-camera cooldown window.
- ✅ **Unit + integration tests** (backend and worker).
- ✅ **Scalable shape** — stateless workers, shardable by `cameraId`.

## Future improvements
- Kubernetes manifests + horizontal worker sharding by `cameraId` (folder reserved at `infra/k8s`).
- GPU inference via ONNX Runtime CUDA execution provider for higher camera density.
- TURN server for WebRTC across restrictive NATs (currently STUN only).
- Bounding-box overlay on the live video, recording/clip storage on detection, and richer analytics.
- Token refresh + role-based access; per-camera alert retention policies.
```

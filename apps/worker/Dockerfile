# Go worker: ffmpeg (RTSP ingest) + ONNX Runtime (YOLOv8n) + Pion (WebRTC)
# Build context is the repo root (see docker-compose.yml).

# 1) Export YOLOv8n → ONNX so person detection works out of the box.
#    Best-effort: if the export can't run (offline build), a placeholder is left
#    and the worker falls back to a no-op detector at runtime.
FROM python:3.11-slim AS model
WORKDIR /m
# ultralytics imports OpenCV (cv2), which needs these system libs at import time.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*
# CPU-only torch first (avoids ~2 GB of CUDA wheels), then ultralytics for the export.
# `test -s` makes a failed/empty export fail the build loudly rather than shipping
# a broken model.
RUN pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu \
    && pip install --no-cache-dir ultralytics==8.3.0 onnx onnxruntime onnxslim onnxscript \
    && yolo export model=yolov8n.pt format=onnx imgsz=640 \
    && test -s /m/yolov8n.onnx

# 2) Build the Go binary (ONNX Runtime is loaded dynamically at runtime, so the
#    shared library is NOT needed here).
FROM golang:1.24-bookworm AS build
WORKDIR /src
COPY apps/worker/go.mod apps/worker/go.sum ./
RUN go mod download
COPY apps/worker .
RUN CGO_ENABLED=1 go build -ldflags="-s -w" -o /out/worker ./cmd/worker

# 3) Runtime: ffmpeg + ONNX Runtime shared lib + the binary + model.
FROM debian:bookworm-slim AS runtime
# Must match the C-API headers bundled with onnxruntime_go (see its README).
ARG ORT_VERSION=1.26.0
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg ca-certificates curl \
    && curl -sSL -o /tmp/ort.tgz \
       https://github.com/microsoft/onnxruntime/releases/download/v${ORT_VERSION}/onnxruntime-linux-x64-${ORT_VERSION}.tgz \
    && tar -xzf /tmp/ort.tgz -C /opt \
    && mv /opt/onnxruntime-linux-x64-${ORT_VERSION} /opt/onnxruntime \
    && cp /opt/onnxruntime/lib/libonnxruntime.so* /usr/lib/ \
    && rm -rf /tmp/ort.tgz /var/lib/apt/lists/*

COPY --from=build /out/worker /usr/local/bin/worker
COPY --from=model /m/yolov8n.onnx /models/yolov8n.onnx

ENV YOLO_MODEL_PATH=/models/yolov8n.onnx
ENV ONNXRUNTIME_LIB_PATH=/usr/lib/libonnxruntime.so
ENV SIGNAL_ADDR=:8090
EXPOSE 8090
ENTRYPOINT ["/usr/local/bin/worker"]

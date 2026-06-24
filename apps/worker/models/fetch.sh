#!/bin/sh
# Export YOLOv8n to ONNX (person = COCO class 0). Run once before building the worker image.
# Requires python + ultralytics, OR download a prebuilt yolov8n.onnx.
set -e
cd "$(dirname "$0")"

if command -v yolo >/dev/null 2>&1; then
  yolo export model=yolov8n.pt format=onnx
else
  echo "Install ultralytics (pip install ultralytics) then run:"
  echo "  yolo export model=yolov8n.pt format=onnx"
  echo "or drop a prebuilt yolov8n.onnx into this directory."
  exit 1
fi

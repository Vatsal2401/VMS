#!/bin/sh
# Loop a sample clip forever and publish it to mediamtx as RTSP.
# If sample.mp4 is missing, fall back to a synthetic moving test pattern.
set -e

SRC="/media/sample.mp4"
TARGET="rtsp://mediamtx:8554/test"

if [ -f "$SRC" ]; then
  exec ffmpeg -re -stream_loop -1 -i "$SRC" \
    -c:v libx264 -profile:v baseline -level 3.1 -pix_fmt yuv420p \
    -tune zerolatency -g 30 -an -f rtsp "$TARGET"
else
  echo "sample.mp4 not found — publishing synthetic test pattern"
  exec ffmpeg -re -f lavfi -i testsrc=size=1280x720:rate=25 \
    -c:v libx264 -profile:v baseline -level 3.1 -pix_fmt yuv420p \
    -tune zerolatency -g 30 -an -f rtsp "$TARGET"
fi

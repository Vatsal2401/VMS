package config

import (
	"fmt"
	"os"
	"strconv"
)

type Config struct {
	RedisURL string
	// HTTP port for browser↔worker WebRTC signaling.
	SignalAddr string
	// Path to the YOLOv8n ONNX model.
	ModelPath string
	// Detection confidence threshold (0..1).
	ConfThreshold float64
	// Frames per second to sample for detection (decode is throttled to this).
	DetectFPS int
	// Public IP to advertise for WebRTC (set on cloud VMs so external browsers
	// can reach the media). Empty = local/host candidates only.
	PublicIP string
	// Bounded UDP port range for WebRTC ICE, so only these need opening in a
	// cloud firewall.
	UDPPortMin int
	UDPPortMax int
}

func Load() (Config, error) {
	c := Config{
		RedisURL:      env("REDIS_URL", "redis://localhost:6379"),
		SignalAddr:    env("SIGNAL_ADDR", ":8090"),
		ModelPath:     env("YOLO_MODEL_PATH", "/models/yolov8n.onnx"),
		ConfThreshold: envFloat("CONF_THRESHOLD", 0.45),
		DetectFPS:     envInt("DETECT_FPS", 5),
		PublicIP:      env("PUBLIC_IP", ""),
		UDPPortMin:    envInt("UDP_PORT_MIN", 50000),
		UDPPortMax:    envInt("UDP_PORT_MAX", 50100),
	}
	if c.RedisURL == "" {
		return c, fmt.Errorf("REDIS_URL is required")
	}
	return c, nil
}

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func envInt(k string, def int) int {
	if v := os.Getenv(k); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			return n
		}
	}
	return def
}

func envFloat(k string, def float64) float64 {
	if v := os.Getenv(k); v != "" {
		if n, err := strconv.ParseFloat(v, 64); err == nil {
			return n
		}
	}
	return def
}

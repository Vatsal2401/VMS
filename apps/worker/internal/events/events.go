// Package events is the Go mirror of packages/shared/src/events.ts.
// These JSON shapes MUST stay byte-identical to the TypeScript definitions —
// they are the single event format shared across worker, API, DB and WebSocket.
package events

const (
	ChannelCommands = "vms:commands"
	ChannelEvents   = "vms:events"
)

// CameraState mirrors the TS CameraState union.
type CameraState string

const (
	StateConnecting CameraState = "connecting"
	StateLive       CameraState = "live"
	StateStopped    CameraState = "stopped"
	StateError      CameraState = "error"
)

// BoundingBox: [x, y, width, height] in pixels relative to Frame.
type BoundingBox struct {
	BBox       [4]float64 `json:"bbox"`
	Label      string     `json:"label"`
	Confidence float64    `json:"confidence"`
}

type Frame struct {
	Width  int `json:"width"`
	Height int `json:"height"`
}

// DetectionEvent is published on ChannelEvents with type "person_detected".
type DetectionEvent struct {
	ID         string        `json:"id"`
	CameraID   string        `json:"cameraId"`
	Type       string        `json:"type"` // always "person_detected"
	Timestamp  string        `json:"timestamp"`
	Confidence float64       `json:"confidence"`
	Detections []BoundingBox `json:"detections"`
	Frame      Frame         `json:"frame"`
}

// StatsMessage is published on ChannelEvents with type "stats".
type StatsMessage struct {
	Type                string      `json:"type"` // always "stats"
	CameraID            string      `json:"cameraId"`
	FPS                 float64     `json:"fps"`
	DetectionsPerMinute int         `json:"detectionsPerMinute"`
	State               CameraState `json:"state"`
}

// Command is the envelope the API publishes on ChannelCommands.
// (camera.start carries RTSPURL; camera.stop does not.)
type Command struct {
	Type     string `json:"type"`
	CameraID string `json:"cameraId"`
	RTSPURL  string `json:"rtspUrl,omitempty"`
}

const (
	CommandStart = "camera.start"
	CommandStop  = "camera.stop"
)

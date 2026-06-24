package events

import (
	"encoding/json"
	"testing"
)

// Guards the single event format: these JSON keys must match
// packages/shared/src/events.ts exactly.
func TestDetectionEventJSONShape(t *testing.T) {
	ev := DetectionEvent{
		ID:         "id-1",
		CameraID:   "cam-1",
		Type:       "person_detected",
		Timestamp:  "2026-06-23T10:00:00.000Z",
		Confidence: 0.94,
		Detections: []BoundingBox{{BBox: [4]float64{1, 2, 3, 4}, Label: "person", Confidence: 0.94}},
		Frame:      Frame{Width: 640, Height: 360},
	}
	data, err := json.Marshal(ev)
	if err != nil {
		t.Fatal(err)
	}
	var m map[string]any
	if err := json.Unmarshal(data, &m); err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"id", "cameraId", "type", "timestamp", "confidence", "detections", "frame"} {
		if _, ok := m[key]; !ok {
			t.Errorf("missing key %q in detection event JSON", key)
		}
	}
	det := m["detections"].([]any)[0].(map[string]any)
	for _, key := range []string{"bbox", "label", "confidence"} {
		if _, ok := det[key]; !ok {
			t.Errorf("missing key %q in detection bbox JSON", key)
		}
	}
}

func TestStatsMessageJSONShape(t *testing.T) {
	data, _ := json.Marshal(StatsMessage{Type: "stats", CameraID: "cam-1", FPS: 24.8, DetectionsPerMinute: 3, State: StateLive})
	var m map[string]any
	_ = json.Unmarshal(data, &m)
	for _, key := range []string{"type", "cameraId", "fps", "detectionsPerMinute", "state"} {
		if _, ok := m[key]; !ok {
			t.Errorf("missing key %q in stats JSON", key)
		}
	}
}

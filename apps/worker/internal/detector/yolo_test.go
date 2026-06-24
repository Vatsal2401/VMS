package detector

import "testing"

func TestIoUOverlap(t *testing.T) {
	a := Box{X: 0, Y: 0, W: 10, H: 10}
	b := Box{X: 0, Y: 0, W: 10, H: 10}
	if got := iou(a, b); got != 1 {
		t.Fatalf("identical boxes IoU = %v, want 1", got)
	}
	disjoint := Box{X: 100, Y: 100, W: 10, H: 10}
	if got := iou(a, disjoint); got != 0 {
		t.Fatalf("disjoint boxes IoU = %v, want 0", got)
	}
}

func TestNMSSuppressesOverlaps(t *testing.T) {
	boxes := []Box{
		{X: 0, Y: 0, W: 10, H: 10, Confidence: 0.9},
		{X: 1, Y: 1, W: 10, H: 10, Confidence: 0.8}, // heavy overlap → suppressed
		{X: 50, Y: 50, W: 10, H: 10, Confidence: 0.7}, // distinct → kept
	}
	kept := nms(boxes, iouThresh)
	if len(kept) != 2 {
		t.Fatalf("nms kept %d boxes, want 2", len(kept))
	}
	if kept[0].Confidence != 0.9 {
		t.Fatalf("nms should keep highest-confidence box first, got %v", kept[0].Confidence)
	}
}

func TestStubDetectorReturnsNothing(t *testing.T) {
	d := New("/nonexistent/model.onnx", 0.5) // falls back to stub
	boxes, err := d.Detect(nil)
	if err != nil || boxes != nil {
		t.Fatalf("stub Detect = (%v, %v), want (nil, nil)", boxes, err)
	}
}

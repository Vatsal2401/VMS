// Package detector runs person detection on decoded frames.
//
// The Detector interface decouples the pipeline from any specific model, so the
// real YOLOv8/ONNX implementation and the no-op stub are interchangeable
// (Dependency Inversion). New() picks the real one and falls back to the stub
// if the ONNX runtime or model file is unavailable — the rest of the pipeline
// (ingest + WebRTC + stats) keeps working regardless.
package detector

import (
	"image"
	"log"
)

// Box is a detected person in original-image pixel coordinates.
type Box struct {
	X, Y, W, H float64
	Confidence float64
}

type Detector interface {
	Detect(img image.Image) ([]Box, error)
	Close() error
}

// New returns a YOLOv8 ONNX detector, or a stub if it can't be initialised.
func New(modelPath string, confThreshold float64) Detector {
	d, err := newYOLO(modelPath, confThreshold)
	if err != nil {
		log.Printf("[detector] ONNX unavailable (%v) — using stub detector (no detections)", err)
		return &stub{}
	}
	log.Printf("[detector] YOLOv8 ONNX loaded from %s", modelPath)
	return d
}

type stub struct{}

func (s *stub) Detect(image.Image) ([]Box, error) { return nil, nil }
func (s *stub) Close() error                       { return nil }

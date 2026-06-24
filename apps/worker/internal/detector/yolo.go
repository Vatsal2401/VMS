package detector

import (
	"fmt"
	"image"
	"os"
	"sort"

	ort "github.com/yalue/onnxruntime_go"
)

const (
	inputSize  = 640
	numAnchors = 8400 // YOLOv8 anchors for a 640×640 input
	numClasses = 80   // COCO; person = class 0
	personChan = 4    // channels: 0..3 = box, 4 = first class (person)
	iouThresh  = 0.45
)

// yolo runs YOLOv8n via ONNX Runtime (loaded dynamically at runtime).
type yolo struct {
	session *ort.AdvancedSession
	input   *ort.Tensor[float32]
	output  *ort.Tensor[float32]
	inData  []float32
	conf    float64
}

var ortInitialised bool

func newYOLO(modelPath string, conf float64) (Detector, error) {
	if _, err := os.Stat(modelPath); err != nil {
		return nil, fmt.Errorf("model not found: %w", err)
	}

	if !ortInitialised {
		if libPath := os.Getenv("ONNXRUNTIME_LIB_PATH"); libPath != "" {
			ort.SetSharedLibraryPath(libPath)
		} else {
			ort.SetSharedLibraryPath("/usr/lib/libonnxruntime.so")
		}
		if err := ort.InitializeEnvironment(); err != nil {
			return nil, fmt.Errorf("init onnxruntime: %w", err)
		}
		ortInitialised = true
	}

	inData := make([]float32, 1*3*inputSize*inputSize)
	inTensor, err := ort.NewTensor(ort.NewShape(1, 3, inputSize, inputSize), inData)
	if err != nil {
		return nil, err
	}
	outTensor, err := ort.NewEmptyTensor[float32](ort.NewShape(1, 4+numClasses, numAnchors))
	if err != nil {
		inTensor.Destroy()
		return nil, err
	}
	session, err := ort.NewAdvancedSession(
		modelPath,
		[]string{"images"}, []string{"output0"},
		[]ort.Value{inTensor}, []ort.Value{outTensor}, nil,
	)
	if err != nil {
		inTensor.Destroy()
		outTensor.Destroy()
		return nil, err
	}
	return &yolo{session: session, input: inTensor, output: outTensor, inData: inData, conf: conf}, nil
}

func (y *yolo) Close() error {
	if y.session != nil {
		y.session.Destroy()
	}
	if y.input != nil {
		y.input.Destroy()
	}
	if y.output != nil {
		y.output.Destroy()
	}
	return nil
}

func (y *yolo) Detect(img image.Image) ([]Box, error) {
	b := img.Bounds()
	srcW, srcH := b.Dx(), b.Dy()
	scale, padX, padY := letterbox(img, srcW, srcH, y.inData)

	if err := y.session.Run(); err != nil {
		return nil, err
	}
	out := y.output.GetData()

	var boxes []Box
	for i := 0; i < numAnchors; i++ {
		score := float64(out[personChan*numAnchors+i])
		if score < y.conf {
			continue
		}
		cx := float64(out[0*numAnchors+i])
		cy := float64(out[1*numAnchors+i])
		w := float64(out[2*numAnchors+i])
		h := float64(out[3*numAnchors+i])
		// Undo letterbox: 640-space → original-image pixels.
		x := (cx - w/2 - padX) / scale
		yv := (cy - h/2 - padY) / scale
		boxes = append(boxes, Box{
			X:          clamp(x, 0, float64(srcW)),
			Y:          clamp(yv, 0, float64(srcH)),
			W:          w / scale,
			H:          h / scale,
			Confidence: score,
		})
	}
	return nms(boxes, iouThresh), nil
}

// letterbox resizes (bilinear) into a centred 640×640 canvas and fills the
// CHW float32 input buffer (RGB, normalised 0..1). Returns scale + padding.
func letterbox(img image.Image, srcW, srcH int, dst []float32) (scale, padX, padY float64) {
	scale = min(float64(inputSize)/float64(srcW), float64(inputSize)/float64(srcH))
	newW := int(float64(srcW) * scale)
	newH := int(float64(srcH) * scale)
	padX = float64(inputSize-newW) / 2
	padY = float64(inputSize-newH) / 2

	const plane = inputSize * inputSize
	// Initialise to the standard 114/255 grey padding.
	for i := range dst {
		dst[i] = 114.0 / 255.0
	}
	bx := img.Bounds().Min.X
	by := img.Bounds().Min.Y
	for dy := 0; dy < newH; dy++ {
		sy := int(float64(dy) / scale)
		for dx := 0; dx < newW; dx++ {
			sx := int(float64(dx) / scale)
			r, g, bl, _ := img.At(bx+sx, by+sy).RGBA()
			px := int(padX) + dx
			py := int(padY) + dy
			off := py*inputSize + px
			dst[0*plane+off] = float32(r>>8) / 255.0
			dst[1*plane+off] = float32(g>>8) / 255.0
			dst[2*plane+off] = float32(bl>>8) / 255.0
		}
	}
	return scale, padX, padY
}

func nms(boxes []Box, thresh float64) []Box {
	sort.Slice(boxes, func(i, j int) bool { return boxes[i].Confidence > boxes[j].Confidence })
	var keep []Box
	suppressed := make([]bool, len(boxes))
	for i := range boxes {
		if suppressed[i] {
			continue
		}
		keep = append(keep, boxes[i])
		for j := i + 1; j < len(boxes); j++ {
			if !suppressed[j] && iou(boxes[i], boxes[j]) > thresh {
				suppressed[j] = true
			}
		}
	}
	return keep
}

func iou(a, b Box) float64 {
	x1 := max(a.X, b.X)
	y1 := max(a.Y, b.Y)
	x2 := min(a.X+a.W, b.X+b.W)
	y2 := min(a.Y+a.H, b.Y+b.H)
	inter := max(0, x2-x1) * max(0, y2-y1)
	union := a.W*a.H + b.W*b.H - inter
	if union <= 0 {
		return 0
	}
	return inter / union
}

func clamp(v, lo, hi float64) float64 { return max(lo, min(hi, v)) }

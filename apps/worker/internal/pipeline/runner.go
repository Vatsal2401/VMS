// Package pipeline runs one camera end-to-end: RTSP ingest (ffmpeg) → H.264 RTP
// into a WebRTC track, and a parallel decoded-frame feed → person detection →
// events. Each Runner is fully self-contained so one camera's failure can never
// affect another (see supervisor for the isolation wrapper).
package pipeline

import (
	"bufio"
	"context"
	"image"
	"image/color"
	"io"
	"log"
	"net"
	"os/exec"
	"time"

	"github.com/google/uuid"
	"github.com/pion/rtp"
	"github.com/skylark-vms/worker/internal/detector"
	"github.com/skylark-vms/worker/internal/events"
	"github.com/skylark-vms/worker/internal/wrtc"
)

// analysis frame geometry fed to the detector
const (
	analysisW = 640
	analysisH = 360
)

// EventSink is what the runner publishes through (implemented by the Redis bus).
type EventSink interface {
	Publish(ctx context.Context, payload any)
}

type Options struct {
	ModelPath     string
	ConfThreshold float64
	DetectFPS     int
}

type Runner struct {
	cameraID string
	rtspURL  string
	wrtc     *wrtc.Manager
	sink     EventSink
	opts     Options

	det        detector.Detector
	frames     int
	detTimes   []time.Time // detection timestamps within the last minute
	lastFPSAt  time.Time
	lastFrames int
}

func NewRunner(cameraID, rtspURL string, mgr *wrtc.Manager, sink EventSink, opts Options) *Runner {
	return &Runner{cameraID: cameraID, rtspURL: rtspURL, wrtc: mgr, sink: sink, opts: opts}
}

// Run blocks until ctx is cancelled or a fatal error occurs. It owns all of the
// camera's resources and releases them on return.
func (r *Runner) Run(ctx context.Context) {
	r.emitStats(ctx, events.StateConnecting)

	// Each camera gets its own detector (ONNX sessions are not shareable).
	r.det = detector.New(r.opts.ModelPath, r.opts.ConfThreshold)
	defer r.det.Close()

	track, err := r.wrtc.CreateTrack(r.cameraID)
	if err != nil {
		log.Printf("[cam %s] track: %v", r.cameraID, err)
		r.emitStats(ctx, events.StateError)
		return
	}
	defer r.wrtc.RemoveTrack(r.cameraID)

	if err := r.startVideoRTP(ctx, track); err != nil {
		log.Printf("[cam %s] video ingest: %v", r.cameraID, err)
		r.emitStats(ctx, events.StateError)
		return
	}

	frameCh, err := r.startFrameDecode(ctx)
	if err != nil {
		log.Printf("[cam %s] frame decode: %v", r.cameraID, err)
		r.emitStats(ctx, events.StateError)
		return
	}

	r.emitStats(ctx, events.StateLive)
	r.lastFPSAt = time.Now()
	statsTicker := time.NewTicker(2 * time.Second)
	defer statsTicker.Stop()

	for {
		select {
		case <-ctx.Done():
			r.emitStats(context.Background(), events.StateStopped)
			return
		case frame, ok := <-frameCh:
			if !ok {
				// Decode ended unexpectedly (stream dropped).
				r.emitStats(context.Background(), events.StateError)
				return
			}
			r.process(ctx, frame)
		case <-statsTicker.C:
			r.emitStats(ctx, events.StateLive)
		}
	}
}

// startVideoRTP launches ffmpeg to re-encode the RTSP stream to browser-safe
// H.264 and forward it as RTP to a local UDP socket, which we relay onto the
// WebRTC track.
func (r *Runner) startVideoRTP(ctx context.Context, track *rtpTrack) error {
	conn, err := net.ListenUDP("udp", &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1), Port: 0})
	if err != nil {
		return err
	}
	// A keyframe arrives as a burst of many RTP packets; a large receive buffer
	// prevents the kernel dropping packets mid-keyframe (which would leave the
	// browser unable to decode → black video + endless PLI).
	_ = conn.SetReadBuffer(8 << 20)
	port := conn.LocalAddr().(*net.UDPAddr).Port

	args := append(inputArgs(r.rtspURL),
		"-an",
		"-c:v", "libx264", "-profile:v", "baseline", "-level", "3.1",
		"-pix_fmt", "yuv420p", "-preset", "veryfast", "-tune", "zerolatency",
		// Cap bitrate so keyframes stay small enough to deliver reliably over
		// WebRTC; frequent keyframes + repeated SPS/PPS let a late-joining
		// browser initialise its decoder quickly.
		"-b:v", "1200k", "-maxrate", "1500k", "-bufsize", "1500k",
		"-g", "30", "-x264-params", "repeat-headers=1",
		"-f", "rtp", "-payload_type", "96",
		formatRTPURL(port),
	)
	cmd := exec.CommandContext(ctx, "ffmpeg", args...)
	cmd.Stderr = io.Discard
	if err := cmd.Start(); err != nil {
		conn.Close()
		return err
	}

	go func() {
		<-ctx.Done()
		conn.Close()
	}()
	go func() {
		buf := make([]byte, 1500)
		var count int64
		for {
			n, _, err := conn.ReadFrom(buf)
			if err != nil {
				return
			}
			pkt := &rtp.Packet{}
			if err := pkt.Unmarshal(buf[:n]); err != nil {
				continue
			}
			if err := track.WriteRTP(pkt); err != nil {
				log.Printf("[cam %s] rtp write error: %v", r.cameraID, err)
				return
			}
			count++
			if count == 1 {
				log.Printf("[cam %s] video RTP relay started", r.cameraID)
			}
		}
	}()
	return nil
}

// startFrameDecode launches ffmpeg to emit raw RGB frames at DetectFPS, parsed
// into images on a channel.
func (r *Runner) startFrameDecode(ctx context.Context) (<-chan image.Image, error) {
	dargs := append(inputArgs(r.rtspURL),
		"-an",
		"-vf", fpsFilter(r.opts.DetectFPS),
		"-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1",
	)
	cmd := exec.CommandContext(ctx, "ffmpeg", dargs...)
	cmd.Stderr = io.Discard
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, err
	}

	out := make(chan image.Image, 2)
	go func() {
		defer close(out)
		reader := bufio.NewReaderSize(stdout, analysisW*analysisH*3)
		frameSize := analysisW * analysisH * 3
		for {
			buf := make([]byte, frameSize)
			if _, err := io.ReadFull(reader, buf); err != nil {
				return
			}
			img := &rgbFrame{pix: buf, w: analysisW, h: analysisH}
			select {
			case out <- img:
			case <-ctx.Done():
				return
			default:
				// Drop frame if the detector is behind — keep latency low.
			}
		}
	}()
	return out, nil
}

func (r *Runner) process(ctx context.Context, frame image.Image) {
	r.frames++
	boxes, err := r.det.Detect(frame)
	if err != nil {
		log.Printf("[cam %s] detect: %v", r.cameraID, err)
		return
	}
	if len(boxes) == 0 {
		return
	}

	now := time.Now()
	r.detTimes = append(r.detTimes, now)

	dets := make([]events.BoundingBox, 0, len(boxes))
	maxConf := 0.0
	for _, b := range boxes {
		if b.Confidence > maxConf {
			maxConf = b.Confidence
		}
		dets = append(dets, events.BoundingBox{
			BBox:       [4]float64{b.X, b.Y, b.W, b.H},
			Label:      "person",
			Confidence: b.Confidence,
		})
	}

	r.sink.Publish(ctx, events.DetectionEvent{
		ID:         uuid.NewString(),
		CameraID:   r.cameraID,
		Type:       "person_detected",
		Timestamp:  now.UTC().Format("2006-01-02T15:04:05.000Z07:00"),
		Confidence: maxConf,
		Detections: dets,
		Frame:      events.Frame{Width: analysisW, Height: analysisH},
	})
}

func (r *Runner) emitStats(ctx context.Context, state events.CameraState) {
	now := time.Now()

	// FPS over the interval since the last emit.
	fps := 0.0
	if !r.lastFPSAt.IsZero() {
		elapsed := now.Sub(r.lastFPSAt).Seconds()
		if elapsed > 0 {
			fps = float64(r.frames-r.lastFrames) / elapsed
		}
	}
	r.lastFrames = r.frames
	r.lastFPSAt = now

	// Detections in the trailing 60s.
	cutoff := now.Add(-time.Minute)
	kept := r.detTimes[:0]
	for _, t := range r.detTimes {
		if t.After(cutoff) {
			kept = append(kept, t)
		}
	}
	r.detTimes = kept

	r.sink.Publish(ctx, events.StatsMessage{
		Type:                "stats",
		CameraID:            r.cameraID,
		FPS:                 round1(fps),
		DetectionsPerMinute: len(r.detTimes),
		State:               state,
	})
}

// rgbFrame adapts a packed RGB24 buffer to image.Image without copying.
type rgbFrame struct {
	pix  []byte
	w, h int
}

func (f *rgbFrame) ColorModel() color.Model { return color.RGBAModel }
func (f *rgbFrame) Bounds() image.Rectangle { return image.Rect(0, 0, f.w, f.h) }
func (f *rgbFrame) At(x, y int) color.Color {
	i := (y*f.w + x) * 3
	if i < 0 || i+2 >= len(f.pix) {
		return color.RGBA{}
	}
	return color.RGBA{R: f.pix[i], G: f.pix[i+1], B: f.pix[i+2], A: 255}
}

func round1(v float64) float64 { return float64(int(v*10+0.5)) / 10 }

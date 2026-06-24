// Package supervisor owns the fleet of running cameras. Each camera runs in its
// own goroutine with its own context and a panic barrier, so one camera failing
// or being stopped never affects the others — the core isolation requirement.
package supervisor

import (
	"context"
	"log"
	"sync"

	"github.com/skylark-vms/worker/internal/events"
	"github.com/skylark-vms/worker/internal/pipeline"
	"github.com/skylark-vms/worker/internal/wrtc"
)

type Supervisor struct {
	wrtc *wrtc.Manager
	sink pipeline.EventSink
	opts pipeline.Options

	mu      sync.Mutex
	running map[string]*camRun
}

// camRun identifies a single run of a camera, so a restarted camera's old
// goroutine can't remove the new run's entry (pointer identity guard).
type camRun struct {
	cancel context.CancelFunc
}

func New(mgr *wrtc.Manager, sink pipeline.EventSink, opts pipeline.Options) *Supervisor {
	return &Supervisor{wrtc: mgr, sink: sink, opts: opts, running: map[string]*camRun{}}
}

// Handle dispatches a command from the API.
func (s *Supervisor) Handle(cmd events.Command) {
	switch cmd.Type {
	case events.CommandStart:
		s.start(cmd.CameraID, cmd.RTSPURL)
	case events.CommandStop:
		s.stop(cmd.CameraID)
	default:
		log.Printf("[supervisor] unknown command %q", cmd.Type)
	}
}

func (s *Supervisor) start(cameraID, rtspURL string) {
	s.mu.Lock()
	if prev, ok := s.running[cameraID]; ok {
		// Restart: tear down the previous instance first.
		prev.cancel()
		delete(s.running, cameraID)
	}
	ctx, cancel := context.WithCancel(context.Background())
	run := &camRun{cancel: cancel}
	s.running[cameraID] = run
	s.mu.Unlock()

	log.Printf("[supervisor] starting camera %s", cameraID)
	go s.supervise(ctx, cameraID, rtspURL, run)
}

// supervise runs one camera with a recover barrier so a panic is contained.
func (s *Supervisor) supervise(ctx context.Context, cameraID, rtspURL string, run *camRun) {
	defer func() {
		if rec := recover(); rec != nil {
			log.Printf("[supervisor] camera %s panicked: %v", cameraID, rec)
			s.sink.Publish(context.Background(), events.StatsMessage{
				Type: "stats", CameraID: cameraID, State: events.StateError,
			})
		}
		s.mu.Lock()
		// Only clear the map if this run is still the current one.
		if s.running[cameraID] == run {
			delete(s.running, cameraID)
		}
		s.mu.Unlock()
		log.Printf("[supervisor] camera %s exited", cameraID)
	}()

	runner := pipeline.NewRunner(cameraID, rtspURL, s.wrtc, s.sink, s.opts)
	runner.Run(ctx)
}

func (s *Supervisor) stop(cameraID string) {
	s.mu.Lock()
	run, ok := s.running[cameraID]
	if ok {
		delete(s.running, cameraID)
	}
	s.mu.Unlock()
	if ok {
		log.Printf("[supervisor] stopping camera %s", cameraID)
		run.cancel()
	}
}

// Shutdown cancels every running camera.
func (s *Supervisor) Shutdown() {
	s.mu.Lock()
	defer s.mu.Unlock()
	for id, run := range s.running {
		run.cancel()
		delete(s.running, id)
	}
}

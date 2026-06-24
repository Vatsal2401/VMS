// Command worker ingests RTSP cameras, detects people with YOLOv8, re-streams
// video to browsers over WebRTC, and exchanges commands/events with the API
// over Redis. Cameras run independently and in isolation (see supervisor).
package main

import (
	"context"
	"log"
	"net/http"
	"os/signal"
	"syscall"
	"time"

	"github.com/skylark-vms/worker/internal/bus"
	"github.com/skylark-vms/worker/internal/config"
	"github.com/skylark-vms/worker/internal/pipeline"
	"github.com/skylark-vms/worker/internal/supervisor"
	"github.com/skylark-vms/worker/internal/wrtc"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("config: %v", err)
	}

	b, err := bus.New(cfg.RedisURL)
	if err != nil {
		log.Fatalf("bus: %v", err)
	}
	defer b.Close()

	mgr, err := wrtc.NewManager(wrtc.Options{
		PublicIP:   cfg.PublicIP,
		UDPPortMin: cfg.UDPPortMin,
		UDPPortMax: cfg.UDPPortMax,
	})
	if err != nil {
		log.Fatalf("webrtc: %v", err)
	}

	sup := supervisor.New(mgr, b, pipeline.Options{
		ModelPath:     cfg.ModelPath,
		ConfThreshold: cfg.ConfThreshold,
		DetectFPS:     cfg.DetectFPS,
	})

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	// HTTP signaling server.
	srv := &http.Server{Addr: cfg.SignalAddr, Handler: mgr.Handler()}
	go func() {
		log.Printf("[worker] signaling on %s", cfg.SignalAddr)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("signaling server: %v", err)
		}
	}()

	// Consume camera commands until shutdown.
	go func() {
		if err := b.SubscribeCommands(ctx, sup.Handle); err != nil && ctx.Err() == nil {
			log.Printf("[worker] command subscription ended: %v", err)
		}
	}()

	log.Printf("[worker] ready (model=%s, detectFPS=%d)", cfg.ModelPath, cfg.DetectFPS)
	<-ctx.Done()

	log.Printf("[worker] shutting down…")
	sup.Shutdown()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
}

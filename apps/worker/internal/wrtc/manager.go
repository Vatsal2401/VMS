// Package wrtc manages browser-facing WebRTC: one shared video track per camera
// that the pipeline writes H.264 RTP into, plus SDP offer/answer signaling.
package wrtc

import (
	"fmt"
	"sync"

	"github.com/pion/webrtc/v4"
)

// h264Capability MUST match what ffmpeg produces. packetization-mode=1 is the
// critical bit: ffmpeg fragments NAL units (FU-A), so the browser must negotiate
// mode 1 or it can't reassemble frames (black video, framesReceived=0).
var h264Capability = webrtc.RTPCodecCapability{
	MimeType:    webrtc.MimeTypeH264,
	ClockRate:   90000,
	SDPFmtpLine: "level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42e01f",
}

// Options configures cloud-facing WebRTC behaviour.
type Options struct {
	// PublicIP, when set, is advertised as a host ICE candidate so browsers on
	// the internet can reach a VM behind 1:1 NAT (e.g. a GCP external IP).
	PublicIP string
	// UDPPortMin/Max bound the ICE UDP ports so a cloud firewall only needs to
	// open this range.
	UDPPortMin int
	UDPPortMax int
}

type Manager struct {
	api    *webrtc.API
	mu     sync.RWMutex
	tracks map[string]*webrtc.TrackLocalStaticRTP
}

func NewManager(opts Options) (*Manager, error) {
	m := &webrtc.MediaEngine{}
	// Register exactly one H.264 codec so the track can only bind to a
	// packetization-mode=1 variant that matches the ffmpeg output.
	if err := m.RegisterCodec(webrtc.RTPCodecParameters{
		RTPCodecCapability: h264Capability,
		PayloadType:        102,
	}, webrtc.RTPCodecTypeVideo); err != nil {
		return nil, err
	}

	se := webrtc.SettingEngine{}
	if opts.PublicIP != "" {
		se.SetNAT1To1IPs([]string{opts.PublicIP}, webrtc.ICECandidateTypeHost)
	}
	if opts.UDPPortMin > 0 && opts.UDPPortMax >= opts.UDPPortMin {
		if err := se.SetEphemeralUDPPortRange(uint16(opts.UDPPortMin), uint16(opts.UDPPortMax)); err != nil {
			return nil, err
		}
	}

	api := webrtc.NewAPI(webrtc.WithMediaEngine(m), webrtc.WithSettingEngine(se))
	return &Manager{api: api, tracks: map[string]*webrtc.TrackLocalStaticRTP{}}, nil
}

// CreateTrack registers an H.264 track for a camera and returns it so the
// pipeline can write RTP packets into it. Idempotent per camera.
func (mgr *Manager) CreateTrack(cameraID string) (*webrtc.TrackLocalStaticRTP, error) {
	mgr.mu.Lock()
	defer mgr.mu.Unlock()
	if t, ok := mgr.tracks[cameraID]; ok {
		return t, nil
	}
	track, err := webrtc.NewTrackLocalStaticRTP(h264Capability, "video", "cam-"+cameraID)
	if err != nil {
		return nil, err
	}
	mgr.tracks[cameraID] = track
	return track, nil
}

func (mgr *Manager) RemoveTrack(cameraID string) {
	mgr.mu.Lock()
	delete(mgr.tracks, cameraID)
	mgr.mu.Unlock()
}

func (mgr *Manager) track(cameraID string) *webrtc.TrackLocalStaticRTP {
	mgr.mu.RLock()
	defer mgr.mu.RUnlock()
	return mgr.tracks[cameraID]
}

// HandleOffer answers a browser SDP offer for a camera, attaching its video
// track. Uses non-trickle ICE (waits for gathering) to keep the browser simple.
func (mgr *Manager) HandleOffer(cameraID string, offer webrtc.SessionDescription) (*webrtc.SessionDescription, error) {
	track := mgr.track(cameraID)
	if track == nil {
		return nil, fmt.Errorf("camera %s is not streaming", cameraID)
	}

	pc, err := mgr.api.NewPeerConnection(webrtc.Configuration{
		ICEServers: []webrtc.ICEServer{{URLs: []string{"stun:stun.l.google.com:19302"}}},
	})
	if err != nil {
		return nil, err
	}

	if _, err := pc.AddTrack(track); err != nil {
		_ = pc.Close()
		return nil, err
	}

	// Close the peer connection once it leaves the connected state.
	pc.OnConnectionStateChange(func(s webrtc.PeerConnectionState) {
		if s == webrtc.PeerConnectionStateFailed || s == webrtc.PeerConnectionStateClosed ||
			s == webrtc.PeerConnectionStateDisconnected {
			_ = pc.Close()
		}
	})

	if err := pc.SetRemoteDescription(offer); err != nil {
		_ = pc.Close()
		return nil, err
	}
	answer, err := pc.CreateAnswer(nil)
	if err != nil {
		_ = pc.Close()
		return nil, err
	}
	gatherComplete := webrtc.GatheringCompletePromise(pc)
	if err := pc.SetLocalDescription(answer); err != nil {
		_ = pc.Close()
		return nil, err
	}
	<-gatherComplete

	local := pc.LocalDescription()
	return local, nil
}

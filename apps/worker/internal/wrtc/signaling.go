package wrtc

import (
	"encoding/json"
	"log"
	"net/http"

	"github.com/pion/webrtc/v4"
)

// Handler returns the HTTP routes for browser↔worker WebRTC signaling.
// Browsers POST an SDP offer to /webrtc/{id}/offer and receive an SDP answer.
func (mgr *Manager) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /webrtc/{id}/offer", mgr.handleOffer)
	mux.HandleFunc("OPTIONS /webrtc/{id}/offer", func(w http.ResponseWriter, _ *http.Request) {
		writeCORS(w)
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ok"))
	})
	return mux
}

func (mgr *Manager) handleOffer(w http.ResponseWriter, req *http.Request) {
	writeCORS(w)
	cameraID := req.PathValue("id")

	var offer webrtc.SessionDescription
	if err := json.NewDecoder(req.Body).Decode(&offer); err != nil {
		http.Error(w, "invalid offer", http.StatusBadRequest)
		return
	}

	answer, err := mgr.HandleOffer(cameraID, offer)
	if err != nil {
		log.Printf("[wrtc] offer for %s failed: %v", cameraID, err)
		http.Error(w, err.Error(), http.StatusConflict)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(answer)
}

func writeCORS(w http.ResponseWriter) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "POST, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
}

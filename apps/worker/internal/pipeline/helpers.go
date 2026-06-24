package pipeline

import (
	"fmt"
	"strings"

	"github.com/pion/webrtc/v4"
)

// rtpTrack is the WebRTC track the pipeline writes H.264 RTP packets into.
type rtpTrack = webrtc.TrackLocalStaticRTP

// inputArgs returns the ffmpeg input flags for a source URL. RTSP gets TCP
// transport; HTTP/HLS gets auto-reconnect. Passing -rtsp_transport on a
// non-RTSP input makes some ffmpeg builds error out, so it's scheme-gated.
func inputArgs(url string) []string {
	if strings.HasPrefix(url, "rtsp://") {
		return []string{"-rtsp_transport", "tcp", "-i", url}
	}
	if strings.HasPrefix(url, "http://") || strings.HasPrefix(url, "https://") {
		return []string{
			"-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "5",
			"-i", url,
		}
	}
	return []string{"-i", url}
}

func formatRTPURL(port int) string {
	return fmt.Sprintf("rtp://127.0.0.1:%d?pkt_size=1200", port)
}

// fpsFilter throttles decode to the detection rate and scales to the analysis size.
func fpsFilter(fps int) string {
	if fps < 1 {
		fps = 5
	}
	return fmt.Sprintf("fps=%d,scale=%d:%d", fps, analysisW, analysisH)
}

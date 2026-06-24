import { useEffect, useRef, useState } from "react";
import { config } from "../lib/config.ts";

export type RtcStatus = "idle" | "connecting" | "connected" | "failed";

/**
 * Pulls a camera's WebRTC video from the worker. When `active` is true it sends
 * an SDP offer to the worker's signaling endpoint and attaches the returned
 * track to a <video>. Tearing down is automatic when `active` goes false.
 */
export function useWebRTC(cameraId: string, active: boolean) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [status, setStatus] = useState<RtcStatus>("idle");

  useEffect(() => {
    if (!active) {
      setStatus("idle");
      return;
    }

    let pc: RTCPeerConnection | null = null;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout>;

    // The worker needs ~1s after a start command to create the video track, so
    // the first offer(s) may be rejected with "not streaming". Retry with backoff.
    const connect = async (attempt: number) => {
      if (cancelled) return;
      setStatus("connecting");
      pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      pc.addTransceiver("video", { direction: "recvonly" });

      pc.ontrack = (evt) => {
        if (videoRef.current && evt.streams[0]) videoRef.current.srcObject = evt.streams[0];
      };
      pc.onconnectionstatechange = () => {
        if (!pc) return;
        if (pc.connectionState === "connected") setStatus("connected");
        else if (["failed", "disconnected", "closed"].includes(pc.connectionState)) setStatus("failed");
      };

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        const res = await fetch(`${config.workerBase}/webrtc/${cameraId}/offer`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ type: offer.type, sdp: offer.sdp }),
        });
        if (!res.ok) throw new Error(`signaling failed (${res.status})`);
        const answer = (await res.json()) as RTCSessionDescriptionInit;
        if (cancelled) return;
        await pc.setRemoteDescription(answer);
      } catch {
        if (cancelled) return;
        pc?.close();
        pc = null;
        if (attempt < 8) {
          retryTimer = setTimeout(() => void connect(attempt + 1), 1500);
        } else {
          setStatus("failed");
        }
      }
    };

    void connect(0);
    return () => {
      cancelled = true;
      clearTimeout(retryTimer);
      pc?.close();
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [cameraId, active]);

  return { videoRef, status };
}

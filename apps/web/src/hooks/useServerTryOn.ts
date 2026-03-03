import { useCallback, useEffect, useRef, useState } from "react";

const WS_URL = `ws://${window.location.hostname}:5173/ws/tryon`;

/**
 * Manages the WebSocket connection to the inference backend.
 * Sends JPEG frames and receives processed frames.
 */
export function useServerTryOn(enabled: boolean) {
  const wsRef = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [roundTripMs, setRoundTripMs] = useState(0);
  const [sendFps, setSendFps] = useState(0);
  const sendCount = useRef(0);
  const sendTimer = useRef(performance.now());
  const lastResultRef = useRef<Blob | null>(null);

  // Track send FPS
  const trackSend = useCallback(() => {
    sendCount.current++;
    const now = performance.now();
    if (now - sendTimer.current >= 1000) {
      setSendFps(sendCount.current);
      sendCount.current = 0;
      sendTimer.current = now;
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      wsRef.current?.close();
      wsRef.current = null;
      setConnected(false);
      return;
    }

    const ws = new WebSocket(WS_URL);
    ws.binaryType = "blob";
    ws.onopen = () => setConnected(true);
    ws.onclose = () => setConnected(false);
    ws.onerror = () => setConnected(false);
    ws.onmessage = (e) => {
      lastResultRef.current = e.data as Blob;
    };
    wsRef.current = ws;

    return () => {
      ws.close();
    };
  }, [enabled]);

  /** Send a canvas frame to the server. Rate-limit externally. */
  const sendFrame = useCallback(
    (canvas: HTMLCanvasElement) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;

      const start = performance.now();
      canvas.toBlob(
        (blob) => {
          if (!blob || !ws || ws.readyState !== WebSocket.OPEN) return;
          ws.send(blob);
          trackSend();
          // measure round-trip on next message
          const onMsg = () => {
            setRoundTripMs(Math.round(performance.now() - start));
            ws.removeEventListener("message", onMsg);
          };
          ws.addEventListener("message", onMsg);
        },
        "image/jpeg",
        0.7,
      );
    },
    [trackSend],
  );

  return { connected, sendFrame, roundTripMs, sendFps, lastResultRef };
}

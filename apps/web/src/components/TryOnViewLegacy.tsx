import { useCallback, useEffect, useRef, useState } from "react";
import { useWebcam } from "../hooks/useWebcam";
import { useFpsCounter } from "../hooks/useFpsCounter";
import { useServerTryOn } from "../hooks/useServerTryOn";
import { DebugOverlay } from "./DebugOverlay";
import { useARStore } from "../stores/arStore";
import type { FrameStats } from "../types";

interface Props {
  garmentUrl: string | null;
  serverMode: boolean;
}

/** Target FPS for the render loop */
const TARGET_FPS = 30;
/** Max frames/sec to send to server */
const MAX_SEND_FPS = 15;

export function TryOnViewLegacy({ garmentUrl, serverMode }: Props) {
  const { mockVideo } = useARStore();
  const { videoRef, ready, error } = useWebcam({
    mockVideoSrc: mockVideo ? "/mock-video.mp4" : null,
  });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const garmentImgRef = useRef<HTMLImageElement | null>(null);
  const [garmentLoaded, setGarmentLoaded] = useState(false);

  const captureFps = useFpsCounter();
  const renderFps = useFpsCounter();

  const { connected, sendFrame, roundTripMs, sendFps, lastResultRef } =
    useServerTryOn(serverMode);

  // Load garment image when URL changes
  useEffect(() => {
    if (!garmentUrl) {
      garmentImgRef.current = null;
      setGarmentLoaded(false);
      return;
    }
    const img = new Image();
    img.onload = () => {
      garmentImgRef.current = img;
      setGarmentLoaded(true);
    };
    img.src = garmentUrl;
  }, [garmentUrl]);

  // Render loop
  const lastSendTime = useRef(0);
  const rafRef = useRef(0);

  const renderLoop = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) {
      rafRef.current = requestAnimationFrame(renderLoop);
      return;
    }

    const ctx = canvas.getContext("2d")!;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    captureFps.tick();

    // Draw video frame (mirrored for selfie view)
    ctx.save();
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0);
    ctx.restore();

    // Client-only mode: overlay garment
    if (!serverMode && garmentImgRef.current && garmentLoaded) {
      const garment = garmentImgRef.current;
      const scale = Math.min(
        (canvas.width * 0.5) / garment.width,
        (canvas.height * 0.6) / garment.height,
      );
      const gw = garment.width * scale;
      const gh = garment.height * scale;
      const gx = (canvas.width - gw) / 2;
      const gy = canvas.height * 0.15;

      ctx.globalAlpha = 0.75;
      ctx.drawImage(garment, gx, gy, gw, gh);
      ctx.globalAlpha = 1.0;
    }

    // Server mode: send frame at limited rate
    if (serverMode) {
      const now = performance.now();
      if (now - lastSendTime.current > 1000 / MAX_SEND_FPS) {
        sendFrame(canvas);
        lastSendTime.current = now;
      }

      // Draw server result if available
      if (lastResultRef.current) {
        // TODO: draw server-returned frame on canvas
      }
    }

    renderFps.tick();
    rafRef.current = requestAnimationFrame(renderLoop);
  }, [
    videoRef,
    serverMode,
    garmentLoaded,
    captureFps,
    renderFps,
    sendFrame,
    lastResultRef,
  ]);

  useEffect(() => {
    if (!ready) return;
    // Throttle to target FPS
    const interval = setInterval(() => {
      cancelAnimationFrame(rafRef.current);
      renderLoop();
    }, 1000 / TARGET_FPS);

    return () => {
      clearInterval(interval);
      cancelAnimationFrame(rafRef.current);
    };
  }, [ready, renderLoop]);

  const stats: FrameStats = {
    captureFps: captureFps.fps,
    renderFps: renderFps.fps,
    sendFps,
    roundTripMs,
  };

  return (
    <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>
      {/* Hidden video element — always rendered so ref is stable */}
      <video
        ref={videoRef}
        playsInline
        muted
        style={{ display: "none" }}
      />

      {/* Main canvas */}
      <canvas
        ref={canvasRef}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          background: "#111",
        }}
      />

      <DebugOverlay
        stats={stats}
        serverMode={serverMode}
        connected={connected}
      />

      {error && (
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            fontSize: 16,
            color: "#f44",
          }}
        >
          Camera Error: {error}
        </div>
      )}

      {!garmentUrl && (
        <div
          style={{
            position: "absolute",
            bottom: 20,
            left: "50%",
            transform: "translateX(-50%)",
            background: "rgba(0,0,0,0.7)",
            padding: "8px 16px",
            borderRadius: 6,
            fontSize: 14,
          }}
        >
          Upload a garment image to start try-on
        </div>
      )}
    </div>
  );
}

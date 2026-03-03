import { useEffect, useRef, useState } from "react";

interface UseWebcamOptions {
  mockVideoSrc?: string | null;
}

export function useWebcam(options?: UseWebcamOptions) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mockVideoSrc = options?.mockVideoSrc ?? null;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let stream: MediaStream | null = null;
    let cancelled = false;

    setReady(false);
    setError(null);

    if (mockVideoSrc) {
      // Mock video mode: load a local video file instead of webcam
      video.srcObject = null;
      video.loop = true;
      video.muted = true;
      video.playsInline = true;

      video.onloadeddata = () => {
        if (cancelled) return;
        video.play().then(() => {
          if (!cancelled) setReady(true);
        }).catch((err) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "Video playback failed");
        });
      };

      video.onerror = () => {
        if (!cancelled) setError("Failed to load mock video");
      };

      video.src = mockVideoSrc;
      video.load();

      return () => {
        cancelled = true;
        video.onloadeddata = null;
        video.onerror = null;
        video.pause();
        video.removeAttribute("src");
        video.load();
      };
    }

    // Webcam mode
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: 640, height: 480 },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (video) {
          video.src = "";
          video.srcObject = stream;
          try {
            await video.play();
          } catch (playErr) {
            if (cancelled) return;
            throw playErr;
          }
          if (!cancelled) setReady(true);
        }
      } catch (err) {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Camera access denied",
        );
      }
    }

    start();

    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [mockVideoSrc]);

  return { videoRef, ready, error };
}

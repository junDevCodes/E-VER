"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MutableRefObject, RefObject } from "react";

export interface UseWebcamOptions {
  width?: number;
  height?: number;
  facingMode?: "user" | "environment";
  enabled?: boolean;
  mockMode?: boolean;
  videoRef?: RefObject<HTMLVideoElement | null>;
  onReadyChange?: (ready: boolean) => void;
  onErrorChange?: (message: string | null) => void;
}

export interface UseWebcamResult {
  videoRef: MutableRefObject<HTMLVideoElement | null>;
  isReady: boolean;
  error: string | null;
  start: () => Promise<void>;
  stop: () => void;
}

function getWebcamErrorMessage(error: unknown): string {
  if (!(error instanceof DOMException)) {
    return "Failed to start the camera.";
  }

  switch (error.name) {
    case "NotAllowedError":
      return "Camera permission was denied.";
    case "NotFoundError":
      return "No available camera was found.";
    case "NotReadableError":
      return "The camera is already in use by another app.";
    case "OverconstrainedError":
      return "The requested camera settings are not supported.";
    default:
      return "Failed to start the camera.";
  }
}

export function useWebcam(options: UseWebcamOptions = {}): UseWebcamResult {
  const {
    width = 1280,
    height = 720,
    facingMode = "user",
    enabled = true,
    mockMode = false,
    videoRef: externalVideoRef,
    onReadyChange,
    onErrorChange,
  } = options;
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const videoRef = useMemo<MutableRefObject<HTMLVideoElement | null>>(
    () => ({
      get current() {
        return localVideoRef.current;
      },
      set current(value) {
        localVideoRef.current = value;

        if (externalVideoRef) {
          (
            externalVideoRef as MutableRefObject<HTMLVideoElement | null>
          ).current = value;
        }
      },
    }),
    [externalVideoRef],
  );
  const streamRef = useRef<MediaStream | null>(null);
  const mountedRef = useRef(false);
  const requestIdRef = useRef(0);
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const publishReady = useCallback(
    (ready: boolean): void => {
      setIsReady(ready);
      onReadyChange?.(ready);
    },
    [onReadyChange],
  );

  const publishError = useCallback(
    (message: string | null): void => {
      setError(message);
      onErrorChange?.(message);
    },
    [onErrorChange],
  );

  const stopActiveStream = useCallback((): void => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }

    publishReady(false);
  }, [publishReady, videoRef]);

  const stop = useCallback((): void => {
    requestIdRef.current += 1;
    stopActiveStream();
  }, [stopActiveStream]);

  const ensureVideoElement = useCallback((): HTMLVideoElement => {
    if (videoRef.current) {
      return videoRef.current;
    }

    const video = document.createElement("video");
    video.playsInline = true;
    video.autoplay = true;
    video.muted = true;
    video.setAttribute("playsinline", "true");
    videoRef.current = video;

    return video;
  }, [videoRef]);

  const start = useCallback(async (): Promise<void> => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    stopActiveStream();
    publishError(null);

    if (mockMode) {
      ensureVideoElement();
      publishReady(true);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      publishError("This browser does not support camera access.");
      return;
    }

    try {
      const video = ensureVideoElement();

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width,
          height,
          facingMode,
        },
        audio: false,
      });

      if (!mountedRef.current || requestIdRef.current !== requestId) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      video.srcObject = stream;
      await video.play();

      if (!mountedRef.current || requestIdRef.current !== requestId) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      publishReady(true);
    } catch (caughtError: unknown) {
      if (requestIdRef.current !== requestId) {
        return;
      }

      stopActiveStream();
      publishError(getWebcamErrorMessage(caughtError));
    }
  }, [
    ensureVideoElement,
    facingMode,
    height,
    mockMode,
    publishError,
    publishReady,
    stopActiveStream,
    width,
  ]);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      stop();
    };
  }, [stop]);

  useEffect(() => {
    if (!mountedRef.current) {
      return;
    }

    if (!enabled) {
      stop();
      return;
    }

    void start();
  }, [enabled, start, stop]);

  return {
    videoRef,
    isReady,
    error,
    start,
    stop,
  };
}

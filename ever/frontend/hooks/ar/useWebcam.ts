'use client';

import { useCallback, useEffect, useRef } from 'react';
import { isE2EMockMode } from '@/lib/ar/testing/e2e';
import { useAppStore } from '@/lib/ar/store';

interface UseWebcamOptions {
  width?: number;
  height?: number;
  facingMode?: 'user' | 'environment';
  enabled?: boolean;
}

function getWebcamErrorMessage(error: unknown): string {
  if (!(error instanceof DOMException)) {
    return '카메라를 시작하지 못했습니다.';
  }

  switch (error.name) {
    case 'NotAllowedError':
      return '카메라 권한이 거부되었습니다.';
    case 'NotFoundError':
      return '사용 가능한 카메라를 찾을 수 없습니다.';
    case 'NotReadableError':
      return '카메라가 이미 다른 앱에서 사용 중입니다.';
    case 'OverconstrainedError':
      return '요청한 카메라 설정을 지원하지 않습니다.';
    default:
      return '카메라를 시작하지 못했습니다.';
  }
}

export function useWebcam(options: UseWebcamOptions = {}) {
  const { width = 1280, height = 720, facingMode = 'user', enabled = true } = options;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mountedRef = useRef(false);
  const requestIdRef = useRef(0);
  const setWebcamReady = useAppStore((state) => state.setWebcamReady);
  const setWebcamError = useAppStore((state) => state.setWebcamError);

  const stopActiveStream = useCallback((): void => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }

    setWebcamReady(false);
  }, [setWebcamReady]);

  const stop = useCallback((): void => {
    requestIdRef.current += 1;
    stopActiveStream();
  }, [stopActiveStream]);

  const ensureVideoElement = useCallback((): HTMLVideoElement => {
    if (videoRef.current) {
      return videoRef.current;
    }

    const video = document.createElement('video');
    video.playsInline = true;
    video.autoplay = true;
    video.muted = true;
    video.setAttribute('playsinline', 'true');
    videoRef.current = video;

    return video;
  }, []);

  const start = useCallback(async (): Promise<void> => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    stopActiveStream();
    setWebcamError(null);

    if (isE2EMockMode()) {
      ensureVideoElement();
      setWebcamReady(true);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      const message = '이 브라우저는 카메라 접근을 지원하지 않습니다.';
      console.error(`[웹캠] ${message}`);
      setWebcamError(message);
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

      setWebcamReady(true);
    } catch (error: unknown) {
      if (requestIdRef.current !== requestId) {
        return;
      }

      const message = getWebcamErrorMessage(error);
      console.error(`[웹캠] ${message}`, error);
      stopActiveStream();
      setWebcamError(message);
    }
  }, [ensureVideoElement, facingMode, height, setWebcamError, setWebcamReady, stopActiveStream, width]);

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

  return { videoRef, start, stop };
}

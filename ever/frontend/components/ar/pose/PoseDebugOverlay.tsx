'use client';

import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { useEffect, useRef, type RefObject } from 'react';

import {
  drawProjectedPoseDebug,
  projectPoseLandmarksToCanvas,
  syncPoseDebugCanvas,
} from '@/lib/ar/compositing/poseDebugCanvas';

interface PoseDebugOverlayProps {
  landmarks: NormalizedLandmark[] | null;
  videoRef: RefObject<HTMLVideoElement | null>;
  visible: boolean;
}

export function PoseDebugOverlay({
  landmarks,
  videoRef,
  visible,
}: PoseDebugOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const landmarksRef = useRef<NormalizedLandmark[] | null>(landmarks);

  useEffect(() => {
    landmarksRef.current = landmarks;
  }, [landmarks]);

  useEffect(() => {
    if (!visible || !canvasRef.current) {
      return;
    }

    let animationFrameId = 0;

    const render = (): void => {
      const canvas = canvasRef.current;
      const video = videoRef.current;

      if (canvas) {
        const canvasState = syncPoseDebugCanvas(canvas);

        if (canvasState) {
          const { context, width, height } = canvasState;
          context.clearRect(0, 0, width, height);

          const currentLandmarks = landmarksRef.current;

          if (
            currentLandmarks &&
            currentLandmarks.length > 0 &&
            video &&
            video.videoWidth > 0 &&
            video.videoHeight > 0
          ) {
            const projectedLandmarks = projectPoseLandmarksToCanvas(
              currentLandmarks,
              width,
              height,
              video.videoWidth,
              video.videoHeight,
            );
            drawProjectedPoseDebug(context, projectedLandmarks);
          }
        }
      }

      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [videoRef, visible]);

  useEffect(() => {
    if (visible) {
      return;
    }

    const canvas = canvasRef.current;

    if (!canvas) {
      return;
    }

    const canvasState = syncPoseDebugCanvas(canvas);
    canvasState?.context.clearRect(0, 0, canvasState.width, canvasState.height);
  }, [visible]);

  if (!visible) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 z-20 h-full w-full"
    />
  );
}

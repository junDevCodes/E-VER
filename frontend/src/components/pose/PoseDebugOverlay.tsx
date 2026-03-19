'use client';

import { useEffect, useRef } from 'react';

interface PoseDebugOverlayProps {
  drawLandmarks: (canvas: HTMLCanvasElement) => void;
  visible: boolean;
  fps: number;
  confidence: number;
  isTracking: boolean;
}

export function PoseDebugOverlay({
  drawLandmarks,
  visible,
}: PoseDebugOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!visible || !canvasRef.current) {
      return;
    }

    let animationFrameId = 0;

    const render = (): void => {
      if (canvasRef.current) {
        drawLandmarks(canvasRef.current);
      }

      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [drawLandmarks, visible]);

  if (!visible) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 z-10 h-full w-full"
      style={{ transform: 'scaleX(-1)' }}
    />
  );
}

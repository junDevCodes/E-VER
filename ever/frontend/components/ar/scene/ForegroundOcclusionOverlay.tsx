'use client';

import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { useEffect, useRef, type RefObject } from 'react';

import { useForegroundSegmentation } from '@/hooks/ar/useForegroundSegmentation';
import {
  drawHandForegroundClip,
  drawHeadForegroundClip,
  drawMirroredSource,
  hasVisibleHandForeground,
  syncCanvasSize,
} from '@/lib/ar/compositing/foregroundCanvas';
import { computeHeadForegroundMask } from '@/lib/ar/compositing/headMask';
import { computeHandForegroundMask } from '@/lib/ar/compositing/handMask';
import type { ForegroundOcclusionProfile } from '@/lib/ar/compositing/occlusionProfile';
import {
  buildForegroundMaskImageData,
} from '@/lib/ar/compositing/partSegmentation';
import { computeCoverRect } from '@/lib/ar/compositing/videoCover';

interface ForegroundOcclusionOverlayProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  landmarks: NormalizedLandmark[] | null;
  profile: ForegroundOcclusionProfile;
}

/** 얼굴과 손 영역을 실제 비디오 전경으로 복원한다. */
export function ForegroundOcclusionOverlay({
  videoRef,
  landmarks,
  profile,
}: ForegroundOcclusionOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskImageDataRef = useRef<ImageData | null>(null);
  const { partMaskRef, selectedCategoryIndexesRef, segmentVideoFrame } =
    useForegroundSegmentation({
      enabled: profile.restoreForeground,
      preferPartSegmentation: profile.preferPartSegmentation,
    });

  useEffect(() => {
    let animationFrameId = 0;

    const render = (): void => {
      const canvas = canvasRef.current;
      const video = videoRef.current;

      if (!canvas) {
        animationFrameId = requestAnimationFrame(render);
        return;
      }

      const context = canvas.getContext('2d');

      if (!context) {
        animationFrameId = requestAnimationFrame(render);
        return;
      }

      const { width, height, dpr } = syncCanvasSize(canvas);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, width, height);

      if (
        !video ||
        !landmarks ||
        landmarks.length < 33 ||
        video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
      ) {
        animationFrameId = requestAnimationFrame(render);
        return;
      }

      const sourceWidth = video.videoWidth || width;
      const sourceHeight = video.videoHeight || height;
      const coverRect = computeCoverRect(width, height, sourceWidth, sourceHeight);
      const now = performance.now();

      segmentVideoFrame(video, now);

      const partMask = partMaskRef.current;
      const canUsePartMask =
        profile.restoreHead &&
        partMask !== null &&
        partMask.data.length === partMask.width * partMask.height &&
        selectedCategoryIndexesRef.current.length > 0;

      if (canUsePartMask) {
        if (!maskCanvasRef.current) {
          maskCanvasRef.current = document.createElement('canvas');
        }

        const maskCanvas = maskCanvasRef.current;
        const maskContext = maskCanvas.getContext('2d');

        if (maskContext) {
          if (
            maskCanvas.width !== partMask.width ||
            maskCanvas.height !== partMask.height
          ) {
            maskCanvas.width = partMask.width;
            maskCanvas.height = partMask.height;
          }

          const alphaMask = buildForegroundMaskImageData(
            partMask,
            selectedCategoryIndexesRef.current,
          );

          // 사이즈 변경 시에만 ImageData를 재할당하여 GC 압력을 줄인다
          const expectedLen = partMask.width * partMask.height * 4;
          let imageData = maskImageDataRef.current;
          if (!imageData || imageData.data.length !== expectedLen) {
            imageData = new ImageData(partMask.width, partMask.height);
            maskImageDataRef.current = imageData;
          }
          imageData.data.set(alphaMask);

          maskContext.putImageData(imageData, 0, 0);

          drawMirroredSource(context, video, coverRect, width);
          context.globalCompositeOperation = 'destination-in';
          context.save();
          context.translate(width, 0);
          context.scale(-1, 1);
          context.drawImage(
            maskCanvas,
            coverRect.x,
            coverRect.y,
            coverRect.width,
            coverRect.height,
          );
          context.restore();
          context.globalCompositeOperation = 'source-over';
        }
      } else if (profile.restoreHead) {
        const headMask = computeHeadForegroundMask(landmarks, coverRect, true);

        if (headMask) {
          context.save();
          drawHeadForegroundClip(context, headMask);
          context.clip();
          drawMirroredSource(context, video, coverRect, width);
          context.restore();
        }
      }

      if (profile.restoreHands) {
        const handMask = computeHandForegroundMask(landmarks, coverRect, true);

        if (hasVisibleHandForeground(handMask)) {
          context.save();
          drawHandForegroundClip(context, handMask);
          context.clip();
          drawMirroredSource(context, video, coverRect, width);
          context.restore();
        }
      }

      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [landmarks, profile, partMaskRef, segmentVideoFrame, selectedCategoryIndexesRef, videoRef]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 z-10 h-full w-full"
      aria-hidden="true"
    />
  );
}

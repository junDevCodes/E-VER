'use client';

import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { useEffect, useRef, type RefObject } from 'react';

import { useForegroundSegmentation } from '@/hooks/ar/useForegroundSegmentation';
import {
  drawHeadForegroundClip,
  drawMirroredSource,
  syncCanvasSize,
} from '@/lib/ar/compositing/foregroundCanvas';
import { computeHeadForegroundMask } from '@/lib/ar/compositing/headMask';
import type { ForegroundOcclusionProfile } from '@/lib/ar/compositing/occlusionProfile';
import {
  buildForegroundMaskImageData,
  buildRegionLimitedForegroundMaskImageData,
  type NormalizedMaskRegion,
} from '@/lib/ar/compositing/partSegmentation';
import { computeCoverRect } from '@/lib/ar/compositing/videoCover';

interface ForegroundOcclusionOverlayProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  landmarks: NormalizedLandmark[] | null;
  profile: ForegroundOcclusionProfile;
}

const MIN_LANDMARK_VISIBILITY = 0.45;
const HAND_FOREARM_BLEND = 0.42;
const MIN_HAND_REGION_PADDING = 0.02;
const HAND_REGION_PADDING_RATIO = 0.18;
const MAX_HAND_REGION_AREA_RATIO = 0.055;
const MIN_HAND_OPAQUE_PIXELS = 18;
const MAX_HAND_REGION_FILL_RATIO = 0.84;
const BASE_MASK_FEATHER_PX = 1.6;
const HAND_MASK_FEATHER_PX = 2.4;

function isVisibleLandmark(
  landmark: NormalizedLandmark | undefined,
): landmark is NormalizedLandmark {
  if (!landmark) {
    return false;
  }

  return (landmark.visibility ?? 0) >= MIN_LANDMARK_VISIBILITY;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function appendMaxAlpha(
  target: Uint8ClampedArray,
  source: Uint8ClampedArray,
): boolean {
  let changed = false;

  for (let index = 0; index < target.length; index += 4) {
    if (source[index + 3] <= target[index + 3]) {
      continue;
    }

    target[index] = 255;
    target[index + 1] = 255;
    target[index + 2] = 255;
    target[index + 3] = source[index + 3];
    changed = true;
  }

  return changed;
}

function hasOpaquePixels(alphaMask: Uint8ClampedArray): boolean {
  for (let index = 3; index < alphaMask.length; index += 4) {
    if (alphaMask[index] > 0) {
      return true;
    }
  }

  return false;
}

function resolveShoulderSpan(landmarks: NormalizedLandmark[]): number {
  const leftShoulder = landmarks[11];
  const rightShoulder = landmarks[12];

  if (!isVisibleLandmark(leftShoulder) || !isVisibleLandmark(rightShoulder)) {
    return 0.18;
  }

  return Math.hypot(
    rightShoulder.x - leftShoulder.x,
    rightShoulder.y - leftShoulder.y,
  );
}

function createHandRegion(
  landmarks: NormalizedLandmark[],
  shoulderSpan: number,
  {
    elbowIndex,
    wristIndex,
    thumbIndex,
    indexIndex,
    pinkyIndex,
  }: {
    elbowIndex: number;
    wristIndex: number;
    thumbIndex: number;
    indexIndex: number;
    pinkyIndex: number;
  },
): NormalizedMaskRegion | null {
  const wrist = landmarks[wristIndex];

  if (!isVisibleLandmark(wrist)) {
    return null;
  }

  const handPoints = [
    wrist,
    landmarks[thumbIndex],
    landmarks[indexIndex],
    landmarks[pinkyIndex],
  ].filter(isVisibleLandmark);

  if (handPoints.length < 2) {
    return null;
  }

  const elbow = landmarks[elbowIndex];
  const points = handPoints.map((point) => ({ x: point.x, y: point.y }));

  if (isVisibleLandmark(elbow)) {
    points.push({
      x: wrist.x + (elbow.x - wrist.x) * HAND_FOREARM_BLEND,
      y: wrist.y + (elbow.y - wrist.y) * HAND_FOREARM_BLEND,
    });
  }

  const xValues = points.map((point) => point.x);
  const yValues = points.map((point) => point.y);
  const padding = Math.max(
    MIN_HAND_REGION_PADDING,
    shoulderSpan * HAND_REGION_PADDING_RATIO,
  );
  const region = {
    xMin: clamp01(Math.min(...xValues) - padding),
    yMin: clamp01(Math.min(...yValues) - padding),
    xMax: clamp01(Math.max(...xValues) + padding),
    yMax: clamp01(Math.max(...yValues) + padding),
  };
  const area = (region.xMax - region.xMin) * (region.yMax - region.yMin);

  if (area <= 0 || area > MAX_HAND_REGION_AREA_RATIO) {
    return null;
  }

  return region;
}

function resolveHandRegions(
  landmarks: NormalizedLandmark[],
): NormalizedMaskRegion[] {
  const shoulderSpan = resolveShoulderSpan(landmarks);

  return [
    createHandRegion(landmarks, shoulderSpan, {
      elbowIndex: 13,
      wristIndex: 15,
      thumbIndex: 21,
      indexIndex: 19,
      pinkyIndex: 17,
    }),
    createHandRegion(landmarks, shoulderSpan, {
      elbowIndex: 14,
      wristIndex: 16,
      thumbIndex: 22,
      indexIndex: 20,
      pinkyIndex: 18,
    }),
  ].filter((region): region is NormalizedMaskRegion => region !== null);
}

function shouldUseHandRegionMask(
  alphaMask: Uint8ClampedArray,
  region: NormalizedMaskRegion,
  maskWidth: number,
  maskHeight: number,
): boolean {
  const xStart = Math.max(0, Math.floor(region.xMin * maskWidth));
  const yStart = Math.max(0, Math.floor(region.yMin * maskHeight));
  const xEnd = Math.min(maskWidth, Math.ceil(region.xMax * maskWidth));
  const yEnd = Math.min(maskHeight, Math.ceil(region.yMax * maskHeight));
  const totalPixels = Math.max(1, (xEnd - xStart) * (yEnd - yStart));
  let opaquePixels = 0;

  for (let y = yStart; y < yEnd; y += 1) {
    for (let x = xStart; x < xEnd; x += 1) {
      const alphaOffset = (y * maskWidth + x) * 4 + 3;
      if (alphaMask[alphaOffset] > 0) {
        opaquePixels += 1;
      }
    }
  }

  if (opaquePixels < MIN_HAND_OPAQUE_PIXELS) {
    return false;
  }

  return opaquePixels / totalPixels <= MAX_HAND_REGION_FILL_RATIO;
}

function drawHeadFallback(
  context: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  landmarks: NormalizedLandmark[],
  coverRect: ReturnType<typeof computeCoverRect>,
  width: number,
): void {
  const headMask = computeHeadForegroundMask(landmarks, coverRect, true);

  if (!headMask) {
    return;
  }

  context.save();
  drawHeadForegroundClip(context, headMask);
  context.clip();
  drawMirroredSource(context, video, coverRect, width);
  context.restore();
}

function resolveMaskFeatherPx(profile: ForegroundOcclusionProfile): number {
  return profile.restoreHands ? HAND_MASK_FEATHER_PX : BASE_MASK_FEATHER_PX;
}

function applyForegroundMask(
  context: CanvasRenderingContext2D,
  maskCanvas: HTMLCanvasElement,
  coverRect: ReturnType<typeof computeCoverRect>,
  width: number,
  featherPx: number,
): void {
  context.globalCompositeOperation = 'destination-in';
  context.save();

  // 마스크 경계를 약하게 흐려 합성 단차를 줄인다.
  context.filter = featherPx > 0 ? `blur(${featherPx}px)` : 'none';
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
  context.filter = 'none';
  context.globalCompositeOperation = 'source-over';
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
  const {
    partMaskRef,
    categorySelectionRef,
    segmentVideoFrame,
  } =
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
      const categorySelection = categorySelectionRef.current;
      const canUsePartMask =
        partMask !== null &&
        partMask.data.length === partMask.width * partMask.height &&
        (categorySelection.headCategoryIndexes.length > 0 ||
          categorySelection.bodyCategoryIndexes.length > 0);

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

          const alphaMask = new Uint8ClampedArray(partMask.data.length * 4);
          let hasForegroundMask = false;

          if (profile.restoreHead && categorySelection.headCategoryIndexes.length > 0) {
            hasForegroundMask =
              appendMaxAlpha(
                alphaMask,
                buildForegroundMaskImageData(
                  partMask,
                  categorySelection.headCategoryIndexes,
                ),
              ) || hasForegroundMask;
          }

          if (profile.restoreHands && categorySelection.bodyCategoryIndexes.length > 0) {
            const handRegions = resolveHandRegions(landmarks);

            handRegions.forEach((region) => {
              const handMask = buildRegionLimitedForegroundMaskImageData(
                partMask,
                categorySelection.bodyCategoryIndexes,
                [region],
              );

              if (
                shouldUseHandRegionMask(
                  handMask,
                  region,
                  partMask.width,
                  partMask.height,
                )
              ) {
                hasForegroundMask = appendMaxAlpha(alphaMask, handMask) || hasForegroundMask;
              }
            });
          }

          if (!hasForegroundMask || !hasOpaquePixels(alphaMask)) {
            if (profile.restoreHead) {
              drawHeadFallback(context, video, landmarks, coverRect, width);
            }
            animationFrameId = requestAnimationFrame(render);
            return;
          }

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
          applyForegroundMask(
            context,
            maskCanvas,
            coverRect,
            width,
            resolveMaskFeatherPx(profile),
          );
        }
      } else if (profile.restoreHead) {
        drawHeadFallback(context, video, landmarks, coverRect, width);
      }

      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [landmarks, profile, partMaskRef, categorySelectionRef, segmentVideoFrame, videoRef]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 z-10 h-full w-full"
      aria-hidden="true"
    />
  );
}

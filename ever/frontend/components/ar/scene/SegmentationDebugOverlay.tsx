'use client';

import type { ImageSegmenter } from '@mediapipe/tasks-vision';
import { useCallback, useEffect, useRef, type RefObject } from 'react';

import { createImageSegmenter } from '@/lib/ar/compositing/segmenterFactory';
import { computeCoverRect } from '@/lib/ar/compositing/videoCover';

interface SegmentationDebugOverlayProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  enabled: boolean;
}

// vision-harness OverlayRenderer와 동일한 초록 실루엣 색상
const MASK_R = 40;
const MASK_G = 200;
const MASK_B = 120;
const MASK_ALPHA_SCALE = 120;
const CONFIDENCE_THRESHOLD = 0.3;
// 추론 간격 (ms) — 디버그 시각화이므로 여유 있게
const SEGMENTATION_INTERVAL_MS = 150;

/**
 * 디버그용 초록 실루엣 오버레이.
 *
 * 자체 ImageSegmenter를 초기화하여 사람 영역을 감지하고
 * vision-harness와 동일한 초록색(40,200,120) 반투명 실루엣을 렌더링한다.
 *
 * useForegroundSegmentation과 달리 자동 비활성화(성능 초과 시 dispose) 로직이 없어
 * 디버그 모드에서 안정적으로 동작한다.
 */
export function SegmentationDebugOverlay({
  videoRef,
  enabled,
}: SegmentationDebugOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const imageDataRef = useRef<ImageData | null>(null);
  const segmenterRef = useRef<ImageSegmenter | null>(null);
  const lastSegmentedAtRef = useRef(0);
  const lastVideoTimeRef = useRef(-1);
  const maskRef = useRef<{ data: Uint8Array; width: number; height: number } | null>(null);

  // ImageSegmenter 정리
  const dispose = useCallback((): void => {
    segmenterRef.current?.close();
    segmenterRef.current = null;
    maskRef.current = null;
    lastSegmentedAtRef.current = 0;
    lastVideoTimeRef.current = -1;
  }, []);

  // 활성화 시 ImageSegmenter 초기화
  useEffect(() => {
    if (!enabled) {
      dispose();
      return;
    }

    let cancelled = false;

    async function init(): Promise<void> {
      try {
        const segmenter = await createImageSegmenter();
        if (cancelled) {
          segmenter.close();
          return;
        }
        segmenterRef.current = segmenter;
        console.info('[실루엣 디버그] ImageSegmenter 초기화 완료');
      } catch (error) {
        console.warn('[실루엣 디버그] ImageSegmenter 초기화 실패:', error);
      }
    }

    void init();

    return () => {
      cancelled = true;
    };
  }, [enabled, dispose]);

  // 컴포넌트 언마운트 시 정리
  useEffect(() => () => dispose(), [dispose]);

  // 렌더 루프
  useEffect(() => {
    if (!enabled) {
      return;
    }

    let frameId = 0;

    const render = (): void => {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      const segmenter = segmenterRef.current;

      if (
        !canvas ||
        !video ||
        video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
      ) {
        frameId = requestAnimationFrame(render);
        return;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        frameId = requestAnimationFrame(render);
        return;
      }

      // 캔버스 크기 동기화
      const dpr = window.devicePixelRatio || 1;
      const displayW = canvas.clientWidth;
      const displayH = canvas.clientHeight;
      const bufferW = Math.round(displayW * dpr);
      const bufferH = Math.round(displayH * dpr);

      if (canvas.width !== bufferW || canvas.height !== bufferH) {
        canvas.width = bufferW;
        canvas.height = bufferH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, displayW, displayH);

      // 세그멘테이션 추론 (스로틀링)
      const now = performance.now();
      if (
        segmenter &&
        video.currentTime !== lastVideoTimeRef.current &&
        now - lastSegmentedAtRef.current >= SEGMENTATION_INTERVAL_MS
      ) {
        try {
          segmenter.segmentForVideo(video, now, (result) => {
            const categoryMask = result.categoryMask;
            if (categoryMask) {
              maskRef.current = {
                data: new Uint8Array(categoryMask.getAsUint8Array()),
                width: categoryMask.width,
                height: categoryMask.height,
              };
            }
          });
          lastSegmentedAtRef.current = now;
          lastVideoTimeRef.current = video.currentTime;
        } catch {
          // 추론 실패 시 무시하고 다음 프레임에 재시도
        }
      }

      // 마스크 렌더링
      const mask = maskRef.current;
      if (mask && mask.data.length > 0) {
        const maskW = mask.width;
        const maskH = mask.height;

        if (!offscreenRef.current) {
          offscreenRef.current = document.createElement('canvas');
        }

        const offscreen = offscreenRef.current;
        if (offscreen.width !== maskW || offscreen.height !== maskH) {
          offscreen.width = maskW;
          offscreen.height = maskH;
        }

        const offCtx = offscreen.getContext('2d');
        if (offCtx) {
          let imgData = imageDataRef.current;
          if (!imgData || imgData.width !== maskW || imgData.height !== maskH) {
            imgData = new ImageData(maskW, maskH);
            imageDataRef.current = imgData;
          }

          const pixels = imgData.data;
          pixels.fill(0);

          // 배경(0)이 아닌 모든 픽셀을 초록 실루엣으로 채움
          for (let i = 0; i < mask.data.length; i += 1) {
            if (mask.data[i] !== 0) {
              const offset = i * 4;
              pixels[offset] = MASK_R;
              pixels[offset + 1] = MASK_G;
              pixels[offset + 2] = MASK_B;
              pixels[offset + 3] = MASK_ALPHA_SCALE;
            }
          }

          offCtx.putImageData(imgData, 0, 0);

          // cover 배치 + 셀피 미러
          const sourceW = video.videoWidth || displayW;
          const sourceH = video.videoHeight || displayH;
          const coverRect = computeCoverRect(displayW, displayH, sourceW, sourceH);

          ctx.save();
          ctx.translate(displayW, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(
            offscreen,
            coverRect.x,
            coverRect.y,
            coverRect.width,
            coverRect.height,
          );
          ctx.restore();
        }
      }

      frameId = requestAnimationFrame(render);
    };

    frameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(frameId);
    };
  }, [enabled, videoRef]);

  // 비활성 시 캔버스 클리어
  useEffect(() => {
    if (enabled) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  }, [enabled]);

  if (!enabled) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 z-[15] h-full w-full"
      aria-hidden="true"
    />
  );
}

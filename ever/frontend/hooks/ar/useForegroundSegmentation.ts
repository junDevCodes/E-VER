import type { ImageSegmenter } from '@mediapipe/tasks-vision';
import { useCallback, useEffect, useRef, type MutableRefObject } from 'react';

import {
  resolveForegroundCategorySelection,
  resolveForegroundCategoryIndexes,
  type CategoryMaskSnapshot,
  type ForegroundCategorySelection,
} from '@/lib/ar/compositing/partSegmentation';
import { createImageSegmenter } from '@/lib/ar/compositing/segmenterFactory';

interface UseForegroundSegmentationOptions {
  enabled: boolean;
  preferPartSegmentation: boolean;
}

interface UseForegroundSegmentationResult {
  partMaskRef: MutableRefObject<CategoryMaskSnapshot | null>;
  selectedCategoryIndexesRef: MutableRefObject<number[]>;
  categorySelectionRef: MutableRefObject<ForegroundCategorySelection>;
  segmentVideoFrame: (video: HTMLVideoElement, now: number) => void;
}

const SEGMENTATION_INTERVAL_MS = 120;
const SEGMENTATION_SPIKE_LIMIT_MS = 45;
const SEGMENTATION_EWMA_LIMIT_MS = 24;
const SEGMENTATION_EWMA_ALPHA = 0.35;
const MIN_SEGMENTATION_SAMPLES = 3;

/** part segmentation 초기화와 프레임 추론 상태를 관리한다. */
export function useForegroundSegmentation({
  enabled,
  preferPartSegmentation,
}: UseForegroundSegmentationOptions): UseForegroundSegmentationResult {
  const segmenterRef = useRef<ImageSegmenter | null>(null);
  const segmenterReadyRef = useRef(false);
  const lastSegmentedAtRef = useRef(0);
  const lastSegmentedVideoTimeRef = useRef(-1);
  const selectedCategoryIndexesRef = useRef<number[]>([]);
  const categorySelectionRef = useRef<ForegroundCategorySelection>({
    headCategoryIndexes: [],
    bodyCategoryIndexes: [],
    combinedCategoryIndexes: [],
  });
  const partMaskRef = useRef<CategoryMaskSnapshot | null>(null);
  const initVersionRef = useRef(0);
  const averageSegmentationLatencyRef = useRef(0);
  const segmentationSampleCountRef = useRef(0);

  const disposeSegmenter = useCallback((): void => {
    segmenterRef.current?.close();
    segmenterRef.current = null;
    segmenterReadyRef.current = false;
    partMaskRef.current = null;
    selectedCategoryIndexesRef.current = [];
    categorySelectionRef.current = {
      headCategoryIndexes: [],
      bodyCategoryIndexes: [],
      combinedCategoryIndexes: [],
    };
    lastSegmentedAtRef.current = 0;
    lastSegmentedVideoTimeRef.current = -1;
    averageSegmentationLatencyRef.current = 0;
    segmentationSampleCountRef.current = 0;
  }, []);

  useEffect(() => {
    if (!enabled || !preferPartSegmentation) {
      disposeSegmenter();
      return;
    }

    if (segmenterRef.current || segmenterReadyRef.current) {
      return;
    }

    let cancelled = false;
    const initVersion = initVersionRef.current + 1;
    initVersionRef.current = initVersion;

    async function initialize(): Promise<void> {
      try {
        const segmenter = await createImageSegmenter();
        const labels = segmenter.getLabels();

        if (cancelled || initVersionRef.current !== initVersion) {
          segmenter.close();
          return;
        }

        const categorySelection = resolveForegroundCategorySelection(labels);
        const selectedCategoryIndexes = resolveForegroundCategoryIndexes(labels);

        if (selectedCategoryIndexes.length === 0) {
          console.warn(
            '[전경 복원] ImageSegmenter 라벨에서 전경 복원 대상 카테고리를 찾지 못했습니다.',
          );
        } else {
          console.info('[전경 복원] ImageSegmenter 활성화:', labels);
        }

        selectedCategoryIndexesRef.current = selectedCategoryIndexes;
        categorySelectionRef.current = categorySelection;
        segmenterRef.current = segmenter;
        segmenterReadyRef.current = true;
      } catch (error) {
        console.warn('[전경 복원] ImageSegmenter 초기화에 실패해 정밀 전경 복원을 비활성화합니다.', error);
        disposeSegmenter();
      }
    }

    void initialize();

    return () => {
      cancelled = true;
    };
  }, [disposeSegmenter, enabled, preferPartSegmentation]);

  useEffect(() => () => disposeSegmenter(), [disposeSegmenter]);

  const segmentVideoFrame = useCallback(
    (video: HTMLVideoElement, now: number): void => {
      if (
        !segmenterRef.current ||
        selectedCategoryIndexesRef.current.length === 0 ||
        video.currentTime === lastSegmentedVideoTimeRef.current ||
        now - lastSegmentedAtRef.current < SEGMENTATION_INTERVAL_MS
      ) {
        return;
      }

      try {
        const startedAt = performance.now();
        segmenterRef.current.segmentForVideo(video, now, (result) => {
          const categoryMask = result.categoryMask;
          const durationMs = performance.now() - startedAt;

          segmentationSampleCountRef.current += 1;
          averageSegmentationLatencyRef.current =
            segmentationSampleCountRef.current === 1
              ? durationMs
              : averageSegmentationLatencyRef.current * (1 - SEGMENTATION_EWMA_ALPHA) +
                durationMs * SEGMENTATION_EWMA_ALPHA;

          if (categoryMask) {
            partMaskRef.current = {
              data: new Uint8Array(categoryMask.getAsUint8Array()),
              width: categoryMask.width,
              height: categoryMask.height,
            };
          }

          lastSegmentedAtRef.current = now;
          lastSegmentedVideoTimeRef.current = video.currentTime;

          if (
            durationMs >= SEGMENTATION_SPIKE_LIMIT_MS ||
            (segmentationSampleCountRef.current >= MIN_SEGMENTATION_SAMPLES &&
              averageSegmentationLatencyRef.current >= SEGMENTATION_EWMA_LIMIT_MS)
          ) {
            console.info(
              '[전경 복원] 정밀 part segmentation이 프레임 예산을 초과해 비활성화합니다.',
              {
                durationMs: Math.round(durationMs * 10) / 10,
                averageDurationMs:
                  Math.round(averageSegmentationLatencyRef.current * 10) / 10,
              },
            );
            disposeSegmenter();
          }
        });
      } catch (error) {
        console.warn('[전경 복원] ImageSegmenter 추론에 실패해 정밀 전경 복원을 비활성화합니다.', error);
        disposeSegmenter();
      }
    },
    [disposeSegmenter],
  );

  return {
    partMaskRef,
    selectedCategoryIndexesRef,
    categorySelectionRef,
    segmentVideoFrame,
  };
}

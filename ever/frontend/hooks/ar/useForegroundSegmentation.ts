import type { ImageSegmenter } from '@mediapipe/tasks-vision';
import { useCallback, useEffect, useRef, type MutableRefObject } from 'react';

import {
  resolveForegroundCategoryIndexes,
  type CategoryMaskSnapshot,
} from '@/lib/ar/compositing/partSegmentation';
import { createImageSegmenter } from '@/lib/ar/compositing/segmenterFactory';

interface UseForegroundSegmentationOptions {
  enabled: boolean;
  preferPartSegmentation: boolean;
}

interface UseForegroundSegmentationResult {
  partMaskRef: MutableRefObject<CategoryMaskSnapshot | null>;
  selectedCategoryIndexesRef: MutableRefObject<number[]>;
  segmentVideoFrame: (video: HTMLVideoElement, now: number) => void;
}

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
  const partMaskRef = useRef<CategoryMaskSnapshot | null>(null);
  const initVersionRef = useRef(0);

  const disposeSegmenter = useCallback((): void => {
    segmenterRef.current?.close();
    segmenterRef.current = null;
    segmenterReadyRef.current = false;
    partMaskRef.current = null;
    selectedCategoryIndexesRef.current = [];
    lastSegmentedAtRef.current = 0;
    lastSegmentedVideoTimeRef.current = -1;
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

        if (cancelled || initVersionRef.current !== initVersion) {
          segmenter.close();
          return;
        }

        const selectedCategoryIndexes = resolveForegroundCategoryIndexes(
          segmenter.getLabels(),
        );

        if (selectedCategoryIndexes.length === 0) {
          console.warn(
            '[전경 복원] ImageSegmenter 라벨에서 전경 복원 대상 카테고리를 찾지 못했습니다.',
          );
        } else {
          console.info('[전경 복원] ImageSegmenter 활성화:', segmenter.getLabels());
        }

        selectedCategoryIndexesRef.current = selectedCategoryIndexes;
        segmenterRef.current = segmenter;
        segmenterReadyRef.current = true;
      } catch (error) {
        console.warn('[전경 복원] ImageSegmenter 초기화에 실패해 기하 마스크로 폴백합니다.', error);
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
        now - lastSegmentedAtRef.current < 120
      ) {
        return;
      }

      try {
        const result = segmenterRef.current.segmentForVideo(video, now);
        const categoryMask = result.categoryMask;

        if (categoryMask) {
          partMaskRef.current = {
            data: new Uint8Array(categoryMask.getAsUint8Array()),
            width: categoryMask.width,
            height: categoryMask.height,
          };
        }

        result.close();
        lastSegmentedAtRef.current = now;
        lastSegmentedVideoTimeRef.current = video.currentTime;
      } catch (error) {
        console.warn('[전경 복원] ImageSegmenter 추론에 실패해 기하 마스크를 유지합니다.', error);
        disposeSegmenter();
      }
    },
    [disposeSegmenter],
  );

  return {
    partMaskRef,
    selectedCategoryIndexesRef,
    segmentVideoFrame,
  };
}

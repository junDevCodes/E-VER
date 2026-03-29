"use client";

import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { measureBody } from "@ssafy-mhk/e-ver";
import { useAppStore } from "@/lib/ar/store";
import {
  hasCoreMeasurements,
  LIVE_FIT_MOTION_THRESHOLD,
  LIVE_FIT_REEVALUATION_INTERVAL_MS,
  LIVE_FIT_STABLE_FRAME_COUNT,
} from "@/lib/showcase/fitRecommendation";
import { resolveShowcaseSizeRecommendation } from "@/lib/showcase/sizeRecommender";
import type { BodyMeasurements, SizeRecommendation } from "@/types/ar-measurement";

type LiveFitStatus =
  | "disabled"
  | "camera_pending"
  | "tracking_pending"
  | "stabilizing"
  | "evaluating"
  | "ready";

interface UseLiveFitRecommendationOptions {
  enabled?: boolean;
  referenceHeightCm: number;
  weightKg: number | null;
  reevaluationIntervalMs?: number;
  stableFrameCount?: number;
  motionThreshold?: number;
}

interface UseLiveFitRecommendationResult {
  measurements: BodyMeasurements | null;
  sizeRecommendation: SizeRecommendation | null;
  updatedAt: string | null;
  stableProgress: number;
  status: LiveFitStatus;
  statusLabel: string;
  isEvaluating: boolean;
}

function cloneLandmarks(
  landmarks: NormalizedLandmark[],
): NormalizedLandmark[] {
  return landmarks.map((landmark) => ({ ...landmark }));
}

function calculateAverageMotion(
  previousLandmarks: NormalizedLandmark[],
  currentLandmarks: NormalizedLandmark[],
): number {
  const sampleCount = Math.min(previousLandmarks.length, currentLandmarks.length, 33);

  if (sampleCount <= 0) {
    return Number.POSITIVE_INFINITY;
  }

  let totalMotion = 0;

  for (let index = 0; index < sampleCount; index += 1) {
    const previous = previousLandmarks[index];
    const current = currentLandmarks[index];

    totalMotion += Math.abs(current.x - previous.x) + Math.abs(current.y - previous.y);
  }

  return totalMotion / sampleCount;
}

export function useLiveFitRecommendation({
  enabled = true,
  referenceHeightCm,
  weightKg,
  reevaluationIntervalMs = LIVE_FIT_REEVALUATION_INTERVAL_MS,
  stableFrameCount = LIVE_FIT_STABLE_FRAME_COUNT,
  motionThreshold = LIVE_FIT_MOTION_THRESHOLD,
}: UseLiveFitRecommendationOptions): UseLiveFitRecommendationResult {
  const landmarks = useAppStore((state) => state.landmarks);
  const silhouetteWidths = useAppStore((state) => state.silhouetteWidths);
  const poseFrameWidth = useAppStore((state) => state.poseFrameWidth);
  const poseFrameHeight = useAppStore((state) => state.poseFrameHeight);
  const webcamReady = useAppStore((state) => state.webcamReady);
  const webcamError = useAppStore((state) => state.webcamError);
  const isTracking = useAppStore((state) => state.isTracking);
  const [measurements, setMeasurements] = useState<BodyMeasurements | null>(null);
  const [sizeRecommendation, setSizeRecommendation] =
    useState<SizeRecommendation | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [stableProgress, setStableProgress] = useState(0);
  const [status, setStatus] = useState<LiveFitStatus>(
    enabled ? "camera_pending" : "disabled",
  );
  const [isEvaluating, setIsEvaluating] = useState(false);

  const previousLandmarksRef = useRef<NormalizedLandmark[] | null>(null);
  const stableCountRef = useRef(0);
  const lastEvaluatedAtRef = useRef(0);
  const evaluationTimerRef = useRef<number | null>(null);

  const clearScheduledEvaluation = useCallback((): void => {
    if (evaluationTimerRef.current !== null) {
      window.clearTimeout(evaluationTimerRef.current);
      evaluationTimerRef.current = null;
    }
  }, []);

  const resetStabilityRefs = useCallback((): void => {
    previousLandmarksRef.current = null;
    stableCountRef.current = 0;
  }, []);

  useEffect(() => {
    return () => {
      clearScheduledEvaluation();
    };
  }, [clearScheduledEvaluation]);

  useEffect(() => {
    clearScheduledEvaluation();
    resetStabilityRefs();
    lastEvaluatedAtRef.current = 0;
  }, [clearScheduledEvaluation, referenceHeightCm, resetStabilityRefs, weightKg]);

  useEffect(() => {
    // 포즈 추적 프레임 루프: 매 프레임 스토어 변경에 대응하여 안정화 진행도·상태를 갱신한다.
    // 모든 setState를 startTransition으로 감싸 effect 본문 내 동기 setState를 방지하고,
    // React가 프레임별 상태 갱신을 non-urgent transition으로 배칭할 수 있도록 한다.

    if (!enabled) {
      clearScheduledEvaluation();
      resetStabilityRefs();
      startTransition(() => {
        setIsEvaluating(false);
        setStableProgress(0);
        setStatus("disabled");
      });
      return;
    }

    if (webcamError || !webcamReady) {
      clearScheduledEvaluation();
      resetStabilityRefs();
      startTransition(() => {
        setIsEvaluating(false);
        setStableProgress(0);
        setStatus("camera_pending");
      });
      return;
    }

    if (!isTracking || !landmarks || landmarks.length < 33) {
      clearScheduledEvaluation();
      resetStabilityRefs();
      startTransition(() => {
        setIsEvaluating(false);
        setStableProgress(0);
        setStatus("tracking_pending");
      });
      return;
    }

    const nextSnapshot = cloneLandmarks(landmarks);
    const previousSnapshot = previousLandmarksRef.current;
    previousLandmarksRef.current = nextSnapshot;

    if (!previousSnapshot) {
      stableCountRef.current = 1;
      startTransition(() => {
        setStableProgress(1 / stableFrameCount);
        setStatus(measurements ? "ready" : "stabilizing");
      });
      return;
    }

    const motion = calculateAverageMotion(previousSnapshot, nextSnapshot);
    stableCountRef.current =
      motion < motionThreshold ? Math.min(stableFrameCount, stableCountRef.current + 1) : 1;
    const nextProgress = stableCountRef.current / stableFrameCount;

    if (stableCountRef.current < stableFrameCount) {
      startTransition(() => {
        setStableProgress(nextProgress);
        if (!measurements) {
          setStatus("stabilizing");
        }
      });
      return;
    }

    const elapsed = Date.now() - lastEvaluatedAtRef.current;
    if (
      elapsed < reevaluationIntervalMs ||
      evaluationTimerRef.current !== null ||
      isEvaluating
    ) {
      startTransition(() => {
        setStableProgress(nextProgress);
        setStatus(measurements ? "ready" : "stabilizing");
      });
      return;
    }

    const landmarkSnapshot = nextSnapshot;
    const silhouetteSnapshot = silhouetteWidths ? { ...silhouetteWidths } : null;
    const frameWidth = poseFrameWidth || 1280;
    const frameHeight = poseFrameHeight || 720;

    lastEvaluatedAtRef.current = Date.now();
    startTransition(() => {
      setStableProgress(nextProgress);
      setIsEvaluating(true);
      setStatus("evaluating");
    });

    evaluationTimerRef.current = window.setTimeout(() => {
      evaluationTimerRef.current = null;

      try {
        const nextMeasurements = measureBody(
          landmarkSnapshot,
          referenceHeightCm,
          weightKg,
          silhouetteSnapshot,
          frameWidth,
          frameHeight,
        );
        const nextMeasuredAt = new Date().toISOString();
        const nextRecommendation = resolveShowcaseSizeRecommendation(nextMeasurements);
        const hasValidResult = hasCoreMeasurements(nextMeasurements);

        startTransition(() => {
          if (hasValidResult) {
            setMeasurements({
              ...nextMeasurements,
              measuredAt: nextMeasuredAt,
            });
            setUpdatedAt(nextMeasuredAt);

            if (nextRecommendation) {
              setSizeRecommendation(nextRecommendation);
              setStatus("ready");
            } else {
              setStatus("stabilizing");
            }
          } else {
            setStatus("tracking_pending");
          }

          setIsEvaluating(false);
        });
      } catch {
        startTransition(() => {
          setIsEvaluating(false);
          setStatus(sizeRecommendation ? "ready" : "stabilizing");
        });
      }

      previousLandmarksRef.current = null;
      stableCountRef.current = 0;
      startTransition(() => {
        setStableProgress(0);
      });
    }, 0);
  }, [
    clearScheduledEvaluation,
    enabled,
    isEvaluating,
    isTracking,
    landmarks,
    measurements,
    motionThreshold,
    poseFrameHeight,
    poseFrameWidth,
    referenceHeightCm,
    reevaluationIntervalMs,
    resetStabilityRefs,
    silhouetteWidths,
    stableFrameCount,
    webcamError,
    webcamReady,
    weightKg,
  ]);

  const statusLabel = useMemo(() => {
    if (webcamError) {
      return webcamError;
    }

    switch (status) {
      case "disabled":
        return "카메라가 꺼져 있어 실시간 핏 추천을 잠시 멈췄습니다.";
      case "camera_pending":
        return "카메라가 준비되면 실시간 핏 추천을 시작합니다.";
      case "tracking_pending":
        return "정면을 보고 상반신이 프레임 안에 오도록 맞춰 주세요.";
      case "stabilizing":
        return "움직임이 줄어들면 다음 추천 사이즈를 계산합니다.";
      case "evaluating":
        return "최신 프레임 기준으로 추천 사이즈를 계산하는 중입니다.";
      case "ready":
        return "라이브 프레임을 기준으로 주기적으로 추천 사이즈를 다시 계산합니다.";
      default:
        return "실시간 핏 추천을 준비하는 중입니다.";
    }
  }, [status, webcamError]);

  return {
    measurements,
    sizeRecommendation,
    updatedAt,
    stableProgress,
    status,
    statusLabel,
    isEvaluating,
  };
}

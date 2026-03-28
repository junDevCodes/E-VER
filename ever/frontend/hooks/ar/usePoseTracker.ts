"use client";

/**
 * 포즈 추적 훅.
 * MediaPipe PoseLandmarker로 웹캠 프레임에서 포즈를 감지하고,
 * 보간/스무딩을 적용하여 안정적인 포즈 상태를 제공한다.
 */
import {
  DrawingUtils,
  PoseLandmarker,
} from "@mediapipe/tasks-vision";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";

import {
  createInitialPoseSnapshot,
  interpolatePoseSnapshot,
} from "@/lib/ar/pose/interpolation";
import type { PoseFrameSnapshot } from "@/lib/ar/pose/interpolation";
import {
  createPoseLandmarker,
  DEFAULT_NUM_POSES,
  INTERPOLATION_ALPHA,
  MODEL_ASSET_PATHS,
  POSE_DETECTION_INTERVAL,
} from "@/lib/ar/pose/landmarkerFactory";
import type { ModelComplexity } from "@/lib/ar/pose/landmarkerFactory";
import {
  createPoseDetectionCadenceState,
  shouldRunPoseDetection,
  updatePoseDetectionCadence,
} from "@/lib/ar/pose/detectionCadence";
import {
  closeSegmentationMasks,
  getSegmentationMaskData,
  scaleSilhouetteWidths,
} from "@/lib/ar/pose/segmentation";
import { extractSilhouetteWidths } from "@/lib/ar/measurement/silhouetteExtractor";
import {
  LandmarkSmoother,
  normalizeLandmarks,
  smoothPoseRig,
} from "@/lib/ar/pose/smoothing";
import { solvePose } from "@/lib/ar/pose/poseSolver";
import { useAppStore } from "@/lib/ar/store";
import {
  createMockPoseLandmarks,
  createMockPoseRig,
  createMockSilhouetteWidths,
  isE2EMockMode,
} from "@/lib/ar/testing/e2e";
import {
  createInitialTrackingRuntimeState,
  createTrackingRuntimeState,
} from "@/lib/ar/tracking/trackingState";
import {
  createHeldTrackingSnapshot,
  createTrackingLostRuntimeState,
  shouldHoldTrackingSnapshot,
} from "@/lib/ar/tracking/trackingStability";
import {
  createPoseCandidates,
  filterCandidatesByVisibleRegion,
  selectLockedPoseCandidate,
  toLockedPoseCandidate,
} from "@/lib/ar/tracking/personLock";
import { computeVisibleNormalizedRegion } from "@/lib/ar/compositing/videoCover";
import type { VisibleNormalizedRegion } from "@/lib/ar/compositing/videoCover";
import type { SilhouetteWidths } from "@/types/ar-measurement";
import { DEFAULT_SMOOTHING } from "@/types/pose";
import type { PoseRig, PoseState } from "@/types/pose";
import { DEFAULT_LOCKED_PERSON_ID, type TrackingRuntimeState } from "@/types/tracking";

interface UsePoseTrackerOptions {
  enabled?: boolean;
  modelComplexity?: ModelComplexity;
  numPoses?: number;
  minDetectionConfidence?: number;
  minTrackingConfidence?: number;
  outputSegmentationMasks?: boolean;
  /** 뷰포트(컨테이너) 픽셀 너비. 가시 영역 필터링에 사용. */
  viewportWidth?: number;
  /** 뷰포트(컨테이너) 픽셀 높이. 가시 영역 필터링에 사용. */
  viewportHeight?: number;
}

interface PoseTrackerResult extends PoseState {
  drawLandmarks: (canvas: HTMLCanvasElement) => void;
}

function createInitialPoseState(): PoseState {
  return {
    landmarks: null,
    worldLandmarks: null,
    poseRig: null,
    confidence: 0,
    fps: 0,
    isTracking: false,
  };
}

export function usePoseTracker(
  videoRef: RefObject<HTMLVideoElement | null>,
  options: UsePoseTrackerOptions = {},
): PoseTrackerResult {
  const {
    enabled = true,
    modelComplexity = "lite",
    numPoses = DEFAULT_NUM_POSES,
    minDetectionConfidence = 0.5,
    minTrackingConfidence = 0.5,
    outputSegmentationMasks = true,
    viewportWidth = 0,
    viewportHeight = 0,
  } = options;

  // === Refs ===
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const smootherRef = useRef(new LandmarkSmoother(DEFAULT_SMOOTHING));
  const prevPoseRigRef = useRef<PoseRig | null>(null);
  const latestLandmarksRef = useRef<NormalizedLandmark[] | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const lastVideoTimeRef = useRef(-1);
  const lastFrameSizeRef = useRef({ width: 0, height: 0 });
  const latestDetectedPoseRef = useRef<PoseFrameSnapshot | null>(null);
  /** 마지막으로 발행한 (보간된) 스냅샷. 스킵 프레임에서 원시값 대신 재사용한다. */
  const lastPublishedSnapshotRef = useRef<PoseFrameSnapshot | null>(null);
  const lastStablePoseSnapshotRef = useRef<PoseFrameSnapshot | null>(null);
  const lastTrackedAtRef = useRef<number | null>(null);
  const lockedPoseCandidateRef = useRef<ReturnType<typeof toLockedPoseCandidate> | null>(null);
  const latestTrackingRuntimeStateRef = useRef<TrackingRuntimeState>(
    createInitialTrackingRuntimeState(),
  );
  const fpsCounterRef = useRef({ frames: 0, lastMeasuredAt: 0 });
  const visibleRegionRef = useRef<VisibleNormalizedRegion | null>(null);
  const viewportSizeRef = useRef({ width: 0, height: 0 });
  const detectionCadenceRef = useRef(
    createPoseDetectionCadenceState(POSE_DETECTION_INTERVAL),
  );

  // === State ===
  const [isInitialized, setIsInitialized] = useState(false);
  const [poseState, setPoseState] = useState<PoseState>(createInitialPoseState);

  const setStorePoseTrackingState = useAppStore(
    (state) => state.setPoseTrackingState,
  );
  const e2eMockMode = isE2EMockMode();

  // === 스냅샷 발행: 로컬 상태 + 글로벌 스토어 동시 업데이트 ===
  const publishPoseSnapshot = useCallback(
    (
      snapshot: PoseFrameSnapshot,
      trackingRuntimeState: TrackingRuntimeState = latestTrackingRuntimeStateRef.current,
    ): void => {
      latestLandmarksRef.current = snapshot.landmarks;
      latestTrackingRuntimeStateRef.current = trackingRuntimeState;
      setPoseState((prev) => ({
        ...prev,
        landmarks: snapshot.landmarks,
        worldLandmarks: snapshot.worldLandmarks,
        poseRig: snapshot.poseRig,
        confidence: snapshot.confidence,
        isTracking: snapshot.isTracking,
      }));
      setStorePoseTrackingState({
        landmarks: snapshot.landmarks,
        poseRig: snapshot.poseRig,
        poseConfidence: snapshot.confidence,
        isTracking: snapshot.isTracking,
        silhouetteWidths: snapshot.silhouetteWidths,
        detectedPersonCount: trackingRuntimeState.detectedPersonCount,
        lockedPersonId: trackingRuntimeState.lockedPersonId,
        trackingQuality: trackingRuntimeState.trackingQuality,
      });
    },
    [setStorePoseTrackingState],
  );

  // === 포즈 상태 초기화 ===
  const resetPoseState = useCallback(() => {
    smootherRef.current.reset();
    prevPoseRigRef.current = null;
    latestLandmarksRef.current = null;
    lastVideoTimeRef.current = -1;
    lastFrameSizeRef.current = { width: 0, height: 0 };
    latestDetectedPoseRef.current = null;
    lastPublishedSnapshotRef.current = null;
    lastStablePoseSnapshotRef.current = null;
    lastTrackedAtRef.current = null;
    lockedPoseCandidateRef.current = null;
    latestTrackingRuntimeStateRef.current = createInitialTrackingRuntimeState();
    fpsCounterRef.current = { frames: 0, lastMeasuredAt: 0 };
    detectionCadenceRef.current = createPoseDetectionCadenceState(
      POSE_DETECTION_INTERVAL,
    );
    setPoseState(createInitialPoseState());
    setStorePoseTrackingState({
      landmarks: null,
      poseRig: null,
      poseConfidence: 0,
      poseFps: 0,
      isTracking: false,
      silhouetteWidths: null,
      poseFrameWidth: 0,
      poseFrameHeight: 0,
      ...createInitialTrackingRuntimeState(),
    });
  }, [setStorePoseTrackingState]);

  // === E2E 목 모드 ===
  useEffect(() => {
    if (!enabled || !e2eMockMode) {
      return;
    }

    const publishMockFrame = (): void => {
      const mockLandmarks = createMockPoseLandmarks();
      const mockPoseRig = createMockPoseRig();
      const mockSilhouetteWidths = createMockSilhouetteWidths();
      const trackingRuntimeState = createTrackingRuntimeState({
        detectedPersonCount: 1,
        isTracking: true,
        lockedPersonId: 'pose-0',
        frameWidth: 1280,
        frameHeight: 720,
      });

      latestLandmarksRef.current = mockLandmarks;
      latestTrackingRuntimeStateRef.current = trackingRuntimeState;
      setPoseState({
        landmarks: mockLandmarks,
        worldLandmarks: mockLandmarks,
        poseRig: mockPoseRig,
        confidence: 0.98,
        fps: 30,
        isTracking: true,
      });
      setStorePoseTrackingState({
        landmarks: mockLandmarks,
        poseRig: mockPoseRig,
        poseConfidence: 0.98,
        poseFps: 30,
        isTracking: true,
        silhouetteWidths: mockSilhouetteWidths,
        poseFrameWidth: 1280,
        poseFrameHeight: 720,
        detectedPersonCount: trackingRuntimeState.detectedPersonCount,
        lockedPersonId: trackingRuntimeState.lockedPersonId,
        trackingQuality: trackingRuntimeState.trackingQuality,
      });
    };

    publishMockFrame();
    const intervalId = window.setInterval(publishMockFrame, 50);

    return () => {
      window.clearInterval(intervalId);
      resetPoseState();
    };
  }, [e2eMockMode, enabled, resetPoseState, setStorePoseTrackingState]);

  // === MediaPipe 초기화 ===
  useEffect(() => {
    if (e2eMockMode) {
      return;
    }

    if (!enabled) {
      setIsInitialized(false);
      resetPoseState();
      return;
    }

    let cancelled = false;

    async function initialize(): Promise<void> {
      const landmarker = await createPoseLandmarker(
        MODEL_ASSET_PATHS[modelComplexity],
        minDetectionConfidence,
        minTrackingConfidence,
        outputSegmentationMasks,
        numPoses,
      ).catch(() => null);

      if (!landmarker || cancelled) {
        landmarker?.close();
        return;
      }

      landmarkerRef.current = landmarker;
      fpsCounterRef.current.lastMeasuredAt = performance.now();
      setIsInitialized(true);
    }

    void initialize();

    return () => {
      cancelled = true;
      setIsInitialized(false);
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
      resetPoseState();
    };
  }, [
    e2eMockMode,
    enabled,
    minDetectionConfidence,
    minTrackingConfidence,
    modelComplexity,
    numPoses,
    outputSegmentationMasks,
    resetPoseState,
  ]);

  // 뷰포트 크기를 ref로 동기화 (감지 루프 재시작 없이 최신값 참조)
  viewportSizeRef.current = { width: viewportWidth, height: viewportHeight };

  // === 프레임 감지 루프 ===
  useEffect(() => {
    if (e2eMockMode) {
      return;
    }

    if (!enabled || !isInitialized) {
      return;
    }

    const detectFrame = (): void => {
      const video = videoRef.current;
      const landmarker = landmarkerRef.current;

      if (!video || !landmarker || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
        animationFrameRef.current = requestAnimationFrame(detectFrame);
        return;
      }

      if (video.currentTime === lastVideoTimeRef.current) {
        animationFrameRef.current = requestAnimationFrame(detectFrame);
        return;
      }

      lastVideoTimeRef.current = video.currentTime;

      const frameWidth = video.videoWidth || video.clientWidth || 1280;
      const frameHeight = video.videoHeight || video.clientHeight || 720;

      if (
        frameWidth !== lastFrameSizeRef.current.width ||
        frameHeight !== lastFrameSizeRef.current.height
      ) {
        lastFrameSizeRef.current = { width: frameWidth, height: frameHeight };
        setStorePoseTrackingState({
          poseFrameWidth: frameWidth,
          poseFrameHeight: frameHeight,
        });
      }

      // 가시 영역 갱신 (뷰포트 또는 비디오 크기 변경 시)
      const vp = viewportSizeRef.current;
      visibleRegionRef.current =
        vp.width > 0 && vp.height > 0
          ? computeVisibleNormalizedRegion(
              vp.width,
              vp.height,
              frameWidth,
              frameHeight,
            )
          : null;

      const now = performance.now();

      try {
        const shouldDetect =
          shouldRunPoseDetection(
            detectionCadenceRef.current,
            latestDetectedPoseRef.current !== null,
          );

        if (shouldDetect) {
          const detectionStartedAt = performance.now();
          const result = landmarker.detectForVideo(video, now);
          updatePoseDetectionCadence(
            detectionCadenceRef.current,
            performance.now() - detectionStartedAt,
            POSE_DETECTION_INTERVAL,
          );
          try {
            const allCandidates = createPoseCandidates(
              result.landmarks,
              result.worldLandmarks,
            );
            // 화면에 보이는 영역 밖의 사람을 제외한다
            const poseCandidates = filterCandidatesByVisibleRegion(
              allCandidates,
              visibleRegionRef.current,
            );
            // 가시 영역 내 인원 수를 기준으로 사용 (화면 밖 사람의 다중 인원 경고 방지)
            const detectedPersonCount = poseCandidates.length;
            const allowRelock = !shouldHoldTrackingSnapshot(lastTrackedAtRef.current, now);
            const selectedCandidate = selectLockedPoseCandidate(poseCandidates, {
              previousCandidate: lockedPoseCandidateRef.current,
              allowRelock,
            });
            const rawLandmarks = selectedCandidate?.landmarks ?? null;
            const rawWorldLandmarks = selectedCandidate?.worldLandmarks ?? null;
            const lockedPersonId =
              selectedCandidate || lockedPoseCandidateRef.current
                ? DEFAULT_LOCKED_PERSON_ID
                : null;
            let nextSnapshot = createInitialPoseSnapshot();
            let nextTrackingRuntimeState = createTrackingRuntimeState({
              detectedPersonCount,
              isTracking: false,
              lockedPersonId,
              frameWidth,
              frameHeight,
              updatedAt: now,
            });
            const heldSnapshot = shouldHoldTrackingSnapshot(lastTrackedAtRef.current, now)
              ? createHeldTrackingSnapshot(lastStablePoseSnapshotRef.current)
              : null;

            if (!rawLandmarks) {
              if (heldSnapshot) {
                nextSnapshot = heldSnapshot;
                nextTrackingRuntimeState = createTrackingLostRuntimeState(
                  detectedPersonCount,
                  now,
                  lockedPersonId,
                );
              } else {
                smootherRef.current.reset();
                prevPoseRigRef.current = null;
                lastStablePoseSnapshotRef.current = null;
                lastTrackedAtRef.current = null;
                lockedPoseCandidateRef.current = null;
                nextTrackingRuntimeState = createTrackingRuntimeState({
                  detectedPersonCount,
                  isTracking: false,
                  lockedPersonId: null,
                  frameWidth,
                  frameHeight,
                  updatedAt: now,
                });
              }
            } else {
              if (allowRelock && selectedCandidate) {
                smootherRef.current.reset();
                prevPoseRigRef.current = null;
              }

              const smoothedLandmarks = smootherRef.current.smooth(
                normalizeLandmarks(rawLandmarks),
              );
              const worldLandmarks = rawWorldLandmarks
                ? normalizeLandmarks(rawWorldLandmarks)
                : null;
              const solvedPose = solvePose(smoothedLandmarks, worldLandmarks);
              const confidence =
                smoothedLandmarks.reduce(
                  (sum, landmark) => sum + (landmark.visibility ?? 0),
                  0,
                ) / smoothedLandmarks.length;
              const poseRig =
                confidence >= minTrackingConfidence
                  ? solvedPose
                    ? smoothPoseRig(
                        prevPoseRigRef.current,
                        solvedPose,
                        DEFAULT_SMOOTHING.rotationAlpha,
                      )
                    : prevPoseRigRef.current
                  : null;
              const isTracking = poseRig !== null;
              let silhouetteWidths: SilhouetteWidths | null = null;

              lockedPoseCandidateRef.current = selectedCandidate
                ? toLockedPoseCandidate(selectedCandidate)
                : lockedPoseCandidateRef.current;

              if (outputSegmentationMasks) {
                const segmentationMask = getSegmentationMaskData(
                  selectedCandidate
                    ? result.segmentationMasks?.[selectedCandidate.poseIndex]
                    : undefined,
                );

                if (segmentationMask) {
                  const segmentationMaskPixels = new Float32Array(
                    segmentationMask.getAsFloat32Array(),
                  );
                  const extractedSilhouetteWidths = extractSilhouetteWidths(
                    segmentationMaskPixels,
                    segmentationMask.width,
                    segmentationMask.height,
                    smoothedLandmarks,
                  );

                  if (extractedSilhouetteWidths) {
                    silhouetteWidths = scaleSilhouetteWidths(
                      extractedSilhouetteWidths,
                      frameWidth,
                      segmentationMask.width,
                    );
                  }
                }
              }

              if (isTracking && poseRig) {
                prevPoseRigRef.current = poseRig;
                nextSnapshot = {
                  landmarks: smoothedLandmarks,
                  worldLandmarks,
                  poseRig,
                  confidence,
                  isTracking,
                  silhouetteWidths,
                };
                lastStablePoseSnapshotRef.current = nextSnapshot;
                lastTrackedAtRef.current = now;
                nextTrackingRuntimeState = createTrackingRuntimeState({
                  detectedPersonCount,
                  isTracking,
                  lockedPersonId: DEFAULT_LOCKED_PERSON_ID,
                  meanVisibility: selectedCandidate?.meanVisibility ?? confidence,
                  frameWidth,
                  frameHeight,
                  updatedAt: now,
                });
              } else if (heldSnapshot) {
                nextSnapshot = heldSnapshot;
                nextTrackingRuntimeState = createTrackingLostRuntimeState(
                  detectedPersonCount,
                  now,
                  lockedPersonId,
                );
              } else {
                prevPoseRigRef.current = null;
                lastStablePoseSnapshotRef.current = null;
                lastTrackedAtRef.current = null;
                nextSnapshot = {
                  landmarks: smoothedLandmarks,
                  worldLandmarks,
                  poseRig: null,
                  confidence,
                  isTracking: false,
                  silhouetteWidths,
                };
                nextTrackingRuntimeState = createTrackingRuntimeState({
                  detectedPersonCount,
                  isTracking: false,
                  lockedPersonId: selectedCandidate ? DEFAULT_LOCKED_PERSON_ID : null,
                  meanVisibility: selectedCandidate?.meanVisibility ?? confidence,
                  frameWidth,
                  frameHeight,
                  updatedAt: now,
                });
              }
            }

            const previousSnapshot = latestDetectedPoseRef.current;
            latestDetectedPoseRef.current = nextSnapshot;
            latestTrackingRuntimeStateRef.current = nextTrackingRuntimeState;
            const publishedSnapshot = interpolatePoseSnapshot(
              previousSnapshot,
              nextSnapshot,
              INTERPOLATION_ALPHA,
            );
            lastPublishedSnapshotRef.current = publishedSnapshot;
            publishPoseSnapshot(publishedSnapshot, nextTrackingRuntimeState);
          } finally {
            closeSegmentationMasks(result.segmentationMasks);
          }
        } else if (lastPublishedSnapshotRef.current) {
          // 스킵 프레임: 보간된 스냅샷을 재사용한다.
          // 원시 감지값(latestDetectedPoseRef)을 발행하면
          // 보간값↔원시값 진동이 발생하여 본 SLERP 타겟이 흔들린다.
          publishPoseSnapshot(
            lastPublishedSnapshotRef.current,
            latestTrackingRuntimeStateRef.current,
          );
        }
      } catch {
        // 추적 예외가 발생하면 다음 프레임에서 다시 시도한다.
      }

      // FPS 카운터 갱신
      const counter = fpsCounterRef.current;
      counter.frames += 1;

      if (counter.lastMeasuredAt === 0) {
        counter.lastMeasuredAt = now;
      }

      if (now - counter.lastMeasuredAt >= 1000) {
        const nextFps = counter.frames;
        counter.frames = 0;
        counter.lastMeasuredAt = now;

        setPoseState((prev) => ({ ...prev, fps: nextFps }));
        setStorePoseTrackingState({ poseFps: nextFps });
      }

      animationFrameRef.current = requestAnimationFrame(detectFrame);
    };

    animationFrameRef.current = requestAnimationFrame(detectFrame);

    return () => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
  }, [
    e2eMockMode,
    enabled,
    isInitialized,
    minTrackingConfidence,
    outputSegmentationMasks,
    publishPoseSnapshot,
    setStorePoseTrackingState,
    videoRef,
  ]);

  // === 랜드마크 시각화 ===
  const drawLandmarks = useCallback(
    (canvas: HTMLCanvasElement): void => {
      const video = videoRef.current;
      const context = canvas.getContext("2d");

      if (!video || !context) {
        return;
      }

      canvas.width = video.videoWidth || canvas.clientWidth || 1280;
      canvas.height = video.videoHeight || canvas.clientHeight || 720;
      context.clearRect(0, 0, canvas.width, canvas.height);

      const landmarks = latestLandmarksRef.current;

      if (!landmarks) {
        return;
      }

      const drawingUtils = new DrawingUtils(context);

      drawingUtils.drawLandmarks(landmarks, {
        radius: 3,
        color: "#00FF88",
        fillColor: "#00FF88",
      });

      drawingUtils.drawConnectors(landmarks, PoseLandmarker.POSE_CONNECTIONS, {
        color: "#00C8FF",
        lineWidth: 2,
      });
    },
    [videoRef],
  );

  return {
    ...poseState,
    drawLandmarks,
  };
}

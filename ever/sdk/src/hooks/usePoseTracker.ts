import { DrawingUtils, PoseLandmarker } from "@mediapipe/tasks-vision";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { useCallback, useEffect, useRef, useState } from "react";

import { computeVisibleNormalizedRegion, type VisibleNormalizedRegion } from "../compositing/videoCover";
import { extractSilhouetteWidths } from "../measurement/silhouetteExtractor";
import { createInitialPoseSnapshot, interpolatePoseSnapshot, type PoseFrameSnapshot } from "../pose/interpolation";
import {
  createPoseLandmarker,
  DEFAULT_NUM_POSES,
  INTERPOLATION_ALPHA,
  MODEL_ASSET_PATHS,
  POSE_DETECTION_INTERVAL,
  type ModelComplexity,
} from "../pose/landmarkerFactory";
import { solvePose } from "../pose/poseSolver";
import { closeSegmentationMasks, getSegmentationMaskData, scaleSilhouetteWidths } from "../pose/segmentation";
import { stabilizeTorsoLandmarks } from "../pose/torsoLandmarkStability";
import { resolvePoseTrackingConfidence } from "../pose/trackingConfidence";
import { DEFAULT_SMOOTHING, type PoseLandmarkLike, type PoseRig, type PoseState } from "../types/pose";
import { DEFAULT_LOCKED_PERSON_ID, type TrackingRuntimeState } from "../types/tracking";
import { LandmarkSmoother, normalizeLandmarks, smoothPoseRig } from "../pose/smoothing";
import {
  createPoseCandidates,
  filterCandidatesByVisibleRegion,
  selectLockedPoseCandidate,
  toLockedPoseCandidate,
} from "../tracking/personLock";
import { createInitialTrackingRuntimeState, createTrackingRuntimeState } from "../tracking/trackingState";
import {
  createHeldTrackingSnapshot,
  createTrackingLostRuntimeState,
  shouldHoldTrackingSnapshot,
} from "../tracking/trackingStability";
import type { SilhouetteWidths } from "../types/measurement";

export interface PoseTrackerOptions {
  enabled?: boolean;
  modelComplexity?: ModelComplexity;
  numPoses?: number;
  minDetectionConfidence?: number;
  minTrackingConfidence?: number;
  outputSegmentationMasks?: boolean;
  viewportWidth?: number;
  viewportHeight?: number;
}

/** PoseLandmarker의 세그멘테이션 마스크 스냅샷. */
export interface SegmentationMaskSnapshot {
  data: Float32Array;
  width: number;
  height: number;
}

export interface PoseTrackerResult extends PoseState {
  isTrackerReady: boolean;
  drawLandmarks: (canvas: HTMLCanvasElement) => void;
  silhouetteWidths: SilhouetteWidths | null;
  /** 최신 세그멘테이션 마스크 (outputSegmentationMasks 활성 시). */
  segmentationMaskRef: React.RefObject<SegmentationMaskSnapshot | null>;
  poseFrameWidth: number;
  poseFrameHeight: number;
  detectedPersonCount: number;
  lockedPersonId: string | null;
  trackingQuality: TrackingRuntimeState["trackingQuality"];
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

export const usePoseTracker = (
  videoRef: React.RefObject<HTMLVideoElement | null>,
  options: PoseTrackerOptions = {},
): PoseTrackerResult => {
  const {
    enabled = true,
    modelComplexity = "lite",
    numPoses = DEFAULT_NUM_POSES,
    minDetectionConfidence = 0.5,
    minTrackingConfidence = 0.5,
    outputSegmentationMasks = false,
    viewportWidth = 0,
    viewportHeight = 0,
  } = options;

  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const smootherRef = useRef(new LandmarkSmoother(DEFAULT_SMOOTHING));
  const prevPoseRigRef = useRef<PoseRig | null>(null);
  const latestLandmarksRef = useRef<PoseLandmarkLike[] | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const videoFrameCallbackIdRef = useRef<number | null>(null);
  const lastVideoTimeRef = useRef(-1);
  const lastFrameSizeRef = useRef({ width: 0, height: 0 });
  const frameSkipCounterRef = useRef(0);
  const latestDetectedPoseRef = useRef<PoseFrameSnapshot | null>(null);
  const lastPublishedSnapshotRef = useRef<PoseFrameSnapshot | null>(null);
  const lastStablePoseSnapshotRef = useRef<PoseFrameSnapshot | null>(null);
  const lastTrackedAtRef = useRef<number | null>(null);
  const lockedPoseCandidateRef = useRef<ReturnType<typeof toLockedPoseCandidate> | null>(null);
  const latestTrackingRuntimeStateRef = useRef<TrackingRuntimeState>(
    createInitialTrackingRuntimeState(),
  );
  const fpsCounterRef = useRef({ frames: 0, lastMeasuredAt: 0 });
  const segmentationMaskRef = useRef<SegmentationMaskSnapshot | null>(null);
  const visibleRegionRef = useRef<VisibleNormalizedRegion | null>(null);
  const viewportSizeRef = useRef({ width: 0, height: 0 });

  const [isInitialized, setIsInitialized] = useState(false);
  const [poseState, setPoseState] = useState<PoseState>(createInitialPoseState);
  const [silhouetteWidths, setSilhouetteWidths] = useState<SilhouetteWidths | null>(null);
  const [poseFrameSize, setPoseFrameSize] = useState({ width: 0, height: 0 });
  const [trackingRuntimeState, setTrackingRuntimeState] = useState<TrackingRuntimeState>(
    createInitialTrackingRuntimeState(),
  );

  const publishPoseSnapshot = useCallback(
    (
      snapshot: PoseFrameSnapshot,
      runtimeState: TrackingRuntimeState = latestTrackingRuntimeStateRef.current,
    ): void => {
      latestLandmarksRef.current = snapshot.landmarks;
      latestTrackingRuntimeStateRef.current = runtimeState;
      setPoseState((prev) => ({
        ...prev,
        landmarks: snapshot.landmarks,
        worldLandmarks: snapshot.worldLandmarks,
        poseRig: snapshot.poseRig,
        confidence: snapshot.confidence,
        isTracking: snapshot.isTracking,
      }));
      setSilhouetteWidths(snapshot.silhouetteWidths);
      setTrackingRuntimeState(runtimeState);
    },
    [],
  );

  const resetPoseState = useCallback(() => {
    smootherRef.current.reset();
    prevPoseRigRef.current = null;
    latestLandmarksRef.current = null;
    lastVideoTimeRef.current = -1;
    lastFrameSizeRef.current = { width: 0, height: 0 };
    frameSkipCounterRef.current = 0;
    latestDetectedPoseRef.current = null;
    lastPublishedSnapshotRef.current = null;
    lastStablePoseSnapshotRef.current = null;
    lastTrackedAtRef.current = null;
    lockedPoseCandidateRef.current = null;
    latestTrackingRuntimeStateRef.current = createInitialTrackingRuntimeState();
    fpsCounterRef.current = { frames: 0, lastMeasuredAt: 0 };
    segmentationMaskRef.current = null;
    setPoseState(createInitialPoseState());
    setSilhouetteWidths(null);
    setPoseFrameSize({ width: 0, height: 0 });
    setTrackingRuntimeState(createInitialTrackingRuntimeState());
  }, []);

  useEffect(() => {
    if (!enabled) {
      setIsInitialized(false);
      resetPoseState();
      return;
    }

    let cancelled = false;

    async function initialize(): Promise<void> {
      try {
        const landmarker = await createPoseLandmarker(
          MODEL_ASSET_PATHS[modelComplexity],
          minDetectionConfidence,
          minTrackingConfidence,
          outputSegmentationMasks,
          numPoses,
        );

        if (cancelled) {
          landmarker.close();
          return;
        }

        landmarkerRef.current = landmarker;
        fpsCounterRef.current.lastMeasuredAt = performance.now();
        setIsInitialized(true);
      } catch (error) {
        console.error("Failed to initialize MediaPipe Pose Landmarker:", error);
      }
    }

    void initialize();

    return () => {
      cancelled = true;
      setIsInitialized(false);
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      const video = videoRef.current as
        | (HTMLVideoElement & {
            cancelVideoFrameCallback?: (handle: number) => void;
          })
        | null;
      if (
        videoFrameCallbackIdRef.current !== null &&
        video &&
        typeof video.cancelVideoFrameCallback === "function"
      ) {
        video.cancelVideoFrameCallback(videoFrameCallbackIdRef.current);
        videoFrameCallbackIdRef.current = null;
      }
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
      resetPoseState();
    };
  }, [
    enabled,
    minDetectionConfidence,
    minTrackingConfidence,
    modelComplexity,
    numPoses,
    outputSegmentationMasks,
    resetPoseState,
  ]);

  viewportSizeRef.current = { width: viewportWidth, height: viewportHeight };

  useEffect(() => {
    if (!enabled || !isInitialized) {
      return;
    }

    const cancelScheduledFrame = (): void => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }

      const video = videoRef.current as
        | (HTMLVideoElement & {
            cancelVideoFrameCallback?: (handle: number) => void;
          })
        | null;
      if (
        videoFrameCallbackIdRef.current !== null &&
        video &&
        typeof video.cancelVideoFrameCallback === "function"
      ) {
        video.cancelVideoFrameCallback(videoFrameCallbackIdRef.current);
        videoFrameCallbackIdRef.current = null;
      }
    };

    const scheduleNextFrame = (): void => {
      const video = videoRef.current as
        | (HTMLVideoElement & {
            requestVideoFrameCallback?: (
              callback: (now: number, metadata: VideoFrameCallbackMetadata) => void,
            ) => number;
          })
        | null;

      if (video && typeof video.requestVideoFrameCallback === "function") {
        videoFrameCallbackIdRef.current = video.requestVideoFrameCallback((timestampMs) => {
          videoFrameCallbackIdRef.current = null;
          detectFrame(timestampMs);
        });
        return;
      }

      animationFrameRef.current = requestAnimationFrame((timestampMs) => {
        animationFrameRef.current = null;
        detectFrame(timestampMs);
      });
    };

    const detectFrame = (scheduledAtMs?: number): void => {
      const video = videoRef.current;
      const landmarker = landmarkerRef.current;

      if (!video || !landmarker || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
        scheduleNextFrame();
        return;
      }

      if (video.currentTime === lastVideoTimeRef.current) {
        scheduleNextFrame();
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
        setPoseFrameSize({ width: frameWidth, height: frameHeight });
      }

      const viewport = viewportSizeRef.current;
      visibleRegionRef.current =
        viewport.width > 0 && viewport.height > 0
          ? computeVisibleNormalizedRegion(
              viewport.width,
              viewport.height,
              frameWidth,
              frameHeight,
            )
          : null;

      const now =
        typeof scheduledAtMs === "number" && Number.isFinite(scheduledAtMs)
          ? scheduledAtMs
          : performance.now();

      try {
        const shouldDetect =
          latestDetectedPoseRef.current === null ||
          frameSkipCounterRef.current === 0;

        frameSkipCounterRef.current =
          (frameSkipCounterRef.current + 1) % POSE_DETECTION_INTERVAL;

        if (shouldDetect) {
          let callbackError: unknown = null;

          landmarker.detectForVideo(video, now, (result) => {
            try {
              const allCandidates = createPoseCandidates(
                result.landmarks as PoseLandmarkLike[][],
                result.worldLandmarks as PoseLandmarkLike[][],
              );
              const poseCandidates = filterCandidatesByVisibleRegion(
                allCandidates,
                visibleRegionRef.current,
              );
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

                // smooth() 내부에서 normalizeLandmarks를 수행하므로 이중 정규화 방지
                const smoothedLandmarks = smootherRef.current.smooth(rawLandmarks);
                const stabilizedLandmarks = stabilizeTorsoLandmarks(
                  smoothedLandmarks,
                  lastStablePoseSnapshotRef.current?.landmarks ?? null,
                );
                const normalizedWorldLandmarks = rawWorldLandmarks
                  ? normalizeLandmarks(rawWorldLandmarks)
                  : null;
                const stabilizedWorldLandmarks = normalizedWorldLandmarks
                  ? stabilizeTorsoLandmarks(
                      normalizedWorldLandmarks,
                      lastStablePoseSnapshotRef.current?.worldLandmarks ?? null,
                    )
                  : null;
                const solvedPose = solvePose(stabilizedLandmarks, stabilizedWorldLandmarks);
                const confidence = resolvePoseTrackingConfidence(stabilizedLandmarks);
                const poseRig =
                  confidence >= minTrackingConfidence && solvedPose
                    ? smoothPoseRig(
                        prevPoseRigRef.current,
                        solvedPose,
                        DEFAULT_SMOOTHING.rotationAlpha,
                      )
                    : null;
                const isTracking = poseRig !== null;
                let nextSilhouetteWidths: SilhouetteWidths | null = null;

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

                    // 디버그 시각화를 위해 마스크 스냅샷 저장
                    segmentationMaskRef.current = {
                      data: segmentationMaskPixels,
                      width: segmentationMask.width,
                      height: segmentationMask.height,
                    };

                    const extractedSilhouetteWidths = extractSilhouetteWidths(
                      segmentationMaskPixels,
                      segmentationMask.width,
                      segmentationMask.height,
                      smoothedLandmarks,
                    );

                    if (extractedSilhouetteWidths) {
                      nextSilhouetteWidths = scaleSilhouetteWidths(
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
                    landmarks: stabilizedLandmarks,
                    worldLandmarks: stabilizedWorldLandmarks,
                    poseRig,
                    confidence,
                    isTracking,
                    silhouetteWidths: nextSilhouetteWidths,
                  };
                  lastStablePoseSnapshotRef.current = nextSnapshot;
                  lastTrackedAtRef.current = now;
                  nextTrackingRuntimeState = createTrackingRuntimeState({
                    detectedPersonCount,
                    isTracking,
                    lockedPersonId: DEFAULT_LOCKED_PERSON_ID,
                    meanVisibility: confidence,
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
                    landmarks: stabilizedLandmarks,
                    worldLandmarks: stabilizedWorldLandmarks,
                    poseRig: null,
                    confidence,
                    isTracking: false,
                    silhouetteWidths: nextSilhouetteWidths,
                  };
                  nextTrackingRuntimeState = createTrackingRuntimeState({
                    detectedPersonCount,
                    isTracking: false,
                    lockedPersonId: selectedCandidate ? DEFAULT_LOCKED_PERSON_ID : null,
                    meanVisibility: confidence,
                    frameWidth,
                    frameHeight,
                    updatedAt: now,
                  });
                }
              }

              const previousSnapshot = latestDetectedPoseRef.current;
              latestDetectedPoseRef.current = nextSnapshot;
              latestTrackingRuntimeStateRef.current = nextTrackingRuntimeState;
              const publishedSnapshot =
                POSE_DETECTION_INTERVAL > 1
                  ? interpolatePoseSnapshot(
                      previousSnapshot,
                      nextSnapshot,
                      INTERPOLATION_ALPHA,
                    )
                  : nextSnapshot;
              lastPublishedSnapshotRef.current = publishedSnapshot;
              publishPoseSnapshot(publishedSnapshot, nextTrackingRuntimeState);
            } catch (error) {
              callbackError = error;
            } finally {
              closeSegmentationMasks(result.segmentationMasks);
            }
          });

          if (callbackError) {
            throw callbackError;
          }
        } else if (latestDetectedPoseRef.current && lastPublishedSnapshotRef.current) {
          // 스킵 프레임: 보간만 수행하고 실제 데이터 변경이 있을 때만 상태 업데이트
          const interpolated = interpolatePoseSnapshot(
            lastPublishedSnapshotRef.current,
            latestDetectedPoseRef.current,
            INTERPOLATION_ALPHA,
          );
          lastPublishedSnapshotRef.current = interpolated;
          publishPoseSnapshot(
            interpolated,
            latestTrackingRuntimeStateRef.current,
          );
        }
      } catch {
        // ignore and retry on next frame
      }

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
      }

      scheduleNextFrame();
    };

    scheduleNextFrame();

    return () => {
      cancelScheduledFrame();
    };
  }, [
    enabled,
    isInitialized,
    minTrackingConfidence,
    outputSegmentationMasks,
    publishPoseSnapshot,
    videoRef,
  ]);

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

      const drawableLandmarks = normalizeLandmarks(landmarks) as NormalizedLandmark[];
      const drawingUtils = new DrawingUtils(context);
      drawingUtils.drawLandmarks(drawableLandmarks, {
        radius: 3,
        color: "#00FF88",
        fillColor: "#00FF88",
      });
      drawingUtils.drawConnectors(drawableLandmarks, PoseLandmarker.POSE_CONNECTIONS, {
        color: "#00C8FF",
        lineWidth: 2,
      });
    },
    [videoRef],
  );

  return {
    ...poseState,
    isTrackerReady: isInitialized,
    drawLandmarks,
    silhouetteWidths,
    segmentationMaskRef,
    poseFrameWidth: poseFrameSize.width,
    poseFrameHeight: poseFrameSize.height,
    detectedPersonCount: trackingRuntimeState.detectedPersonCount,
    lockedPersonId: trackingRuntimeState.lockedPersonId,
    trackingQuality: trackingRuntimeState.trackingQuality,
  };
};

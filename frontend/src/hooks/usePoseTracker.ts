"use client";

import {
  DrawingUtils,
  FilesetResolver,
  PoseLandmarker,
} from "@mediapipe/tasks-vision";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";

import { extractSilhouetteWidths } from "@/lib/measurement/silhouetteExtractor";
import {
  LandmarkSmoother,
  normalizeLandmarks,
  smoothPoseRig,
} from "@/lib/pose/smoothing";
import { solvePose } from "@/lib/pose/poseSolver";
import { useAppStore } from "@/lib/store";
import {
  createMockPoseLandmarks,
  createMockPoseRig,
  createMockSilhouetteWidths,
  isE2EMockMode,
} from "@/lib/testing/e2e";
import type { SilhouetteWidths } from "@/types/measurement";
import { DEFAULT_SMOOTHING } from "@/types/pose";
import type { JointRotation, PoseRig, PoseState } from "@/types/pose";

const WASM_FILES_URL =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm";
const POSE_DETECTION_INTERVAL = 2;
const INTERPOLATION_ALPHA = 0.5;

const MODEL_ASSET_PATHS = {
  lite: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task",
  full: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task",
  heavy:
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task",
} as const;

interface UsePoseTrackerOptions {
  enabled?: boolean;
  modelComplexity?: keyof typeof MODEL_ASSET_PATHS;
  minDetectionConfidence?: number;
  minTrackingConfidence?: number;
  outputSegmentationMasks?: boolean;
}

interface PoseTrackerResult extends PoseState {
  drawLandmarks: (canvas: HTMLCanvasElement) => void;
}

interface SegmentationMaskLike {
  width: number;
  height: number;
  getAsFloat32Array: () => Float32Array;
}

interface PoseFrameSnapshot {
  landmarks: NormalizedLandmark[] | null;
  worldLandmarks: NormalizedLandmark[] | null;
  poseRig: PoseRig | null;
  confidence: number;
  isTracking: boolean;
  silhouetteWidths: SilhouetteWidths | null;
}

function lerpValue(start: number, end: number, alpha: number): number {
  return start + (end - start) * alpha;
}

function interpolateLandmarks(
  previous: NormalizedLandmark[] | null,
  next: NormalizedLandmark[] | null,
  alpha: number,
): NormalizedLandmark[] | null {
  if (!next) {
    return null;
  }

  if (!previous || previous.length !== next.length) {
    return next;
  }

  return previous.map((landmark, index) => {
    const nextLandmark = next[index];

    return {
      x: lerpValue(landmark.x, nextLandmark.x, alpha),
      y: lerpValue(landmark.y, nextLandmark.y, alpha),
      z: lerpValue(landmark.z ?? 0, nextLandmark.z ?? 0, alpha),
      visibility: lerpValue(
        landmark.visibility ?? 0,
        nextLandmark.visibility ?? 0,
        alpha,
      ),
    };
  });
}

function interpolateJointRotation(
  previous: JointRotation,
  next: JointRotation,
  alpha: number,
): JointRotation {
  return {
    x: lerpValue(previous.x, next.x, alpha),
    y: lerpValue(previous.y, next.y, alpha),
    z: lerpValue(previous.z, next.z, alpha),
  };
}

function interpolateOptionalRotation(
  previous: JointRotation | undefined,
  next: JointRotation | undefined,
  alpha: number,
): JointRotation | undefined {
  if (!previous || !next) {
    return next ?? previous;
  }

  return interpolateJointRotation(previous, next, alpha);
}

function interpolatePoseRig(
  previous: PoseRig | null,
  next: PoseRig | null,
  alpha: number,
): PoseRig | null {
  if (!next) {
    return null;
  }

  if (!previous) {
    return next;
  }

  return {
    hips: {
      position: {
        x: lerpValue(previous.hips.position.x, next.hips.position.x, alpha),
        y: lerpValue(previous.hips.position.y, next.hips.position.y, alpha),
        z: lerpValue(previous.hips.position.z, next.hips.position.z, alpha),
      },
      rotation: interpolateJointRotation(
        previous.hips.rotation,
        next.hips.rotation,
        alpha,
      ),
    },
    spine: interpolateJointRotation(previous.spine, next.spine, alpha),
    chest: interpolateJointRotation(previous.chest, next.chest, alpha),
    leftUpperArm: interpolateJointRotation(
      previous.leftUpperArm,
      next.leftUpperArm,
      alpha,
    ),
    leftLowerArm: interpolateJointRotation(
      previous.leftLowerArm,
      next.leftLowerArm,
      alpha,
    ),
    rightUpperArm: interpolateJointRotation(
      previous.rightUpperArm,
      next.rightUpperArm,
      alpha,
    ),
    rightLowerArm: interpolateJointRotation(
      previous.rightLowerArm,
      next.rightLowerArm,
      alpha,
    ),
    leftUpperLeg: interpolateOptionalRotation(
      previous.leftUpperLeg,
      next.leftUpperLeg,
      alpha,
    ),
    leftLowerLeg: interpolateOptionalRotation(
      previous.leftLowerLeg,
      next.leftLowerLeg,
      alpha,
    ),
    rightUpperLeg: interpolateOptionalRotation(
      previous.rightUpperLeg,
      next.rightUpperLeg,
      alpha,
    ),
    rightLowerLeg: interpolateOptionalRotation(
      previous.rightLowerLeg,
      next.rightLowerLeg,
      alpha,
    ),
  };
}

function interpolateSilhouetteWidths(
  previous: SilhouetteWidths | null,
  next: SilhouetteWidths | null,
  alpha: number,
): SilhouetteWidths | null {
  if (!next) {
    return null;
  }

  if (!previous) {
    return next;
  }

  return {
    shoulderWidthPx: lerpValue(previous.shoulderWidthPx, next.shoulderWidthPx, alpha),
    chestWidthPx: lerpValue(previous.chestWidthPx, next.chestWidthPx, alpha),
    waistWidthPx: lerpValue(previous.waistWidthPx, next.waistWidthPx, alpha),
    hipWidthPx: lerpValue(previous.hipWidthPx, next.hipWidthPx, alpha),
  };
}

function createInitialPoseSnapshot(): PoseFrameSnapshot {
  return {
    landmarks: null,
    worldLandmarks: null,
    poseRig: null,
    confidence: 0,
    isTracking: false,
    silhouetteWidths: null,
  };
}

function interpolatePoseSnapshot(
  previous: PoseFrameSnapshot | null,
  next: PoseFrameSnapshot,
  alpha: number,
): PoseFrameSnapshot {
  if (!previous || !previous.isTracking || !next.isTracking || !next.landmarks) {
    return next;
  }

  return {
    landmarks: interpolateLandmarks(previous.landmarks, next.landmarks, alpha),
    worldLandmarks: interpolateLandmarks(
      previous.worldLandmarks,
      next.worldLandmarks,
      alpha,
    ),
    poseRig: interpolatePoseRig(previous.poseRig, next.poseRig, alpha),
    confidence: lerpValue(previous.confidence, next.confidence, alpha),
    isTracking: next.isTracking,
    silhouetteWidths: interpolateSilhouetteWidths(
      previous.silhouetteWidths,
      next.silhouetteWidths,
      alpha,
    ),
  };
}

function getSegmentationMaskData(mask: unknown): SegmentationMaskLike | null {
  if (!mask || typeof mask !== "object") {
    return null;
  }

  const candidate = mask as Partial<SegmentationMaskLike>;

  if (
    typeof candidate.width !== "number" ||
    typeof candidate.height !== "number" ||
    typeof candidate.getAsFloat32Array !== "function"
  ) {
    return null;
  }

  return candidate as SegmentationMaskLike;
}

function scaleSilhouetteWidths(
  silhouetteWidths: SilhouetteWidths,
  frameWidth: number,
  maskWidth: number,
): SilhouetteWidths {
  const scaleX = frameWidth / maskWidth;

  return {
    shoulderWidthPx: silhouetteWidths.shoulderWidthPx * scaleX,
    chestWidthPx: silhouetteWidths.chestWidthPx * scaleX,
    waistWidthPx: silhouetteWidths.waistWidthPx * scaleX,
    hipWidthPx: silhouetteWidths.hipWidthPx * scaleX,
  };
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

async function createPoseLandmarker(
  modelAssetPath: string,
  minDetectionConfidence: number,
  minTrackingConfidence: number,
  outputSegmentationMasks: boolean,
): Promise<PoseLandmarker> {
  const vision = await FilesetResolver.forVisionTasks(WASM_FILES_URL);

  const sharedOptions = {
    baseOptions: {
      modelAssetPath,
    },
    runningMode: "VIDEO" as const,
    numPoses: 1,
    outputSegmentationMasks,
    minPoseDetectionConfidence: minDetectionConfidence,
    minPosePresenceConfidence: minTrackingConfidence,
    minTrackingConfidence,
  };

  try {
    return await PoseLandmarker.createFromOptions(vision, {
      ...sharedOptions,
      baseOptions: {
        ...sharedOptions.baseOptions,
        delegate: "GPU",
      },
    });
  } catch {
    return PoseLandmarker.createFromOptions(vision, {
      ...sharedOptions,
      baseOptions: {
        ...sharedOptions.baseOptions,
        delegate: "CPU",
      },
    });
  }
}

export function usePoseTracker(
  videoRef: RefObject<HTMLVideoElement | null>,
  options: UsePoseTrackerOptions = {},
): PoseTrackerResult {
  const {
    enabled = true,
    modelComplexity = "lite",
    minDetectionConfidence = 0.5,
    minTrackingConfidence = 0.5,
    outputSegmentationMasks = true,
  } = options;

  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const smootherRef = useRef(new LandmarkSmoother(DEFAULT_SMOOTHING));
  const prevPoseRigRef = useRef<PoseRig | null>(null);
  const latestLandmarksRef = useRef<NormalizedLandmark[] | null>(null);
  const animationFrameRef = useRef<number>();
  const lastVideoTimeRef = useRef(-1);
  const lastFrameSizeRef = useRef({ width: 0, height: 0 });
  const frameSkipCounterRef = useRef(0);
  const latestDetectedPoseRef = useRef<PoseFrameSnapshot | null>(null);
  const fpsCounterRef = useRef({ frames: 0, lastMeasuredAt: 0 });
  const [isInitialized, setIsInitialized] = useState(false);
  const [poseState, setPoseState] = useState<PoseState>(createInitialPoseState);

  const setStorePoseTrackingState = useAppStore(
    (state) => state.setPoseTrackingState,
  );
  const e2eMockMode = isE2EMockMode();

  const publishPoseSnapshot = useCallback(
    (snapshot: PoseFrameSnapshot): void => {
      latestLandmarksRef.current = snapshot.landmarks;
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
      });
    },
    [setStorePoseTrackingState],
  );

  const resetPoseState = useCallback(() => {
    smootherRef.current.reset();
    prevPoseRigRef.current = null;
    latestLandmarksRef.current = null;
    lastVideoTimeRef.current = -1;
    lastFrameSizeRef.current = { width: 0, height: 0 };
    frameSkipCounterRef.current = 0;
    latestDetectedPoseRef.current = null;
    fpsCounterRef.current = { frames: 0, lastMeasuredAt: 0 };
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
    });
  }, [setStorePoseTrackingState]);

  useEffect(() => {
    if (!enabled || !e2eMockMode) {
      return;
    }

    const publishMockFrame = (): void => {
      const mockLandmarks = createMockPoseLandmarks();
      const mockPoseRig = createMockPoseRig();
      const mockSilhouetteWidths = createMockSilhouetteWidths();

      latestLandmarksRef.current = mockLandmarks;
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
      });
    };

    publishMockFrame();
    const intervalId = window.setInterval(publishMockFrame, 50);

    return () => {
      window.clearInterval(intervalId);
      resetPoseState();
    };
  }, [e2eMockMode, enabled, resetPoseState, setStorePoseTrackingState]);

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
      if (animationFrameRef.current !== undefined) {
        cancelAnimationFrame(animationFrameRef.current);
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
    outputSegmentationMasks,
    resetPoseState,
  ]);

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

      const now = performance.now();

      try {
        const shouldDetect =
          latestDetectedPoseRef.current === null ||
          frameSkipCounterRef.current === 0;

        frameSkipCounterRef.current =
          (frameSkipCounterRef.current + 1) % POSE_DETECTION_INTERVAL;

        if (shouldDetect) {
          const result = landmarker.detectForVideo(video, now);
          const rawLandmarks = result.landmarks[0] ?? null;
          let nextSnapshot = createInitialPoseSnapshot();

          if (!rawLandmarks) {
            smootherRef.current.reset();
            prevPoseRigRef.current = null;
          } else {
            const smoothedLandmarks = smootherRef.current.smooth(
              normalizeLandmarks(rawLandmarks),
            );
            const worldLandmarks = result.worldLandmarks[0]
              ? normalizeLandmarks(result.worldLandmarks[0])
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

            if (outputSegmentationMasks) {
              const segmentationMask = getSegmentationMaskData(
                result.segmentationMasks?.[0],
              );

              if (segmentationMask) {
                const extractedSilhouetteWidths = extractSilhouetteWidths(
                  segmentationMask.getAsFloat32Array(),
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

            prevPoseRigRef.current = poseRig;
            nextSnapshot = {
              landmarks: smoothedLandmarks,
              worldLandmarks,
              poseRig,
              confidence,
              isTracking,
              silhouetteWidths,
            };
          }

          const previousSnapshot = latestDetectedPoseRef.current;
          latestDetectedPoseRef.current = nextSnapshot;
          publishPoseSnapshot(
            interpolatePoseSnapshot(
              previousSnapshot,
              nextSnapshot,
              INTERPOLATION_ALPHA,
            ),
          );
        } else if (latestDetectedPoseRef.current) {
          publishPoseSnapshot(latestDetectedPoseRef.current);
        }
      } catch {
        // 추적 예외가 발생하면 다음 프레임에서 다시 시도한다.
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
        setStorePoseTrackingState({ poseFps: nextFps });
      }

      animationFrameRef.current = requestAnimationFrame(detectFrame);
    };

    animationFrameRef.current = requestAnimationFrame(detectFrame);

    return () => {
      if (animationFrameRef.current !== undefined) {
        cancelAnimationFrame(animationFrameRef.current);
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

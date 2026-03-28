"use client";

import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import {
  type PoseLandmarkLike,
  usePoseTracker as useSdkPoseTracker,
  type PoseRig,
  type TrackingQuality,
} from "@ssafy-mhk/e-ver";
import { useCallback, useEffect, useState } from "react";
import type { RefObject } from "react";

import { useAppStore } from "@/lib/ar/store";
import {
  createMockPoseLandmarks,
  createMockPoseRig,
  createMockSilhouetteWidths,
  isE2EMockMode,
} from "@/lib/ar/testing/e2e";

interface UsePoseTrackerOptions {
  enabled?: boolean;
  modelComplexity?: "lite" | "full" | "heavy";
  numPoses?: number;
  minDetectionConfidence?: number;
  minTrackingConfidence?: number;
  outputSegmentationMasks?: boolean;
  viewportWidth?: number;
  viewportHeight?: number;
}

interface PoseTrackerResult {
  landmarks: NormalizedLandmark[] | null;
  worldLandmarks: NormalizedLandmark[] | null;
  poseRig: PoseRig | null;
  confidence: number;
  fps: number;
  isTracking: boolean;
  drawLandmarks: (canvas: HTMLCanvasElement) => void;
}

function createInitialPoseState(): Omit<PoseTrackerResult, "drawLandmarks"> {
  return {
    landmarks: null,
    worldLandmarks: null,
    poseRig: null,
    confidence: 0,
    fps: 0,
    isTracking: false,
  };
}

function createMockTrackingQuality(updatedAt: number | null = Date.now()): TrackingQuality {
  return {
    level: "good",
    reasons: [],
    updatedAt,
  };
}

function toNormalizedLandmarks(
  landmarks: PoseLandmarkLike[] | null,
): NormalizedLandmark[] | null {
  if (!landmarks) {
    return null;
  }

  return landmarks.map((landmark) => ({
    x: landmark.x,
    y: landmark.y,
    z: landmark.z,
    visibility: typeof landmark.visibility === "number" ? landmark.visibility : 0,
  }));
}

export function usePoseTracker(
  videoRef: RefObject<HTMLVideoElement | null>,
  options: UsePoseTrackerOptions = {},
): PoseTrackerResult {
  const {
    enabled = true,
    modelComplexity = "lite",
    numPoses,
    minDetectionConfidence,
    minTrackingConfidence,
    outputSegmentationMasks = true,
    viewportWidth = 0,
    viewportHeight = 0,
  } = options;

  const e2eMockMode = isE2EMockMode();
  const setStorePoseTrackingState = useAppStore(
    (state) => state.setPoseTrackingState,
  );
  const [mockPoseState, setMockPoseState] = useState<Omit<PoseTrackerResult, "drawLandmarks">>(
    createInitialPoseState,
  );

  const tracker = useSdkPoseTracker(videoRef, {
    enabled: enabled && !e2eMockMode,
    modelComplexity,
    numPoses,
    minDetectionConfidence,
    minTrackingConfidence,
    outputSegmentationMasks,
    viewportWidth,
    viewportHeight,
  });
  const normalizedLandmarks = toNormalizedLandmarks(tracker.landmarks);
  const normalizedWorldLandmarks = toNormalizedLandmarks(tracker.worldLandmarks);

  useEffect(() => {
    if (!enabled || e2eMockMode) {
      return;
    }

    setStorePoseTrackingState({
      landmarks: normalizedLandmarks,
      poseRig: tracker.poseRig as PoseRig | null,
      poseConfidence: tracker.confidence,
      poseFps: tracker.fps,
      isTracking: tracker.isTracking,
      silhouetteWidths: tracker.silhouetteWidths,
      poseFrameWidth: tracker.poseFrameWidth,
      poseFrameHeight: tracker.poseFrameHeight,
      detectedPersonCount: tracker.detectedPersonCount,
      lockedPersonId: tracker.lockedPersonId,
      trackingQuality: tracker.trackingQuality,
    });
  }, [
    e2eMockMode,
    enabled,
    setStorePoseTrackingState,
    tracker.confidence,
    tracker.detectedPersonCount,
    tracker.fps,
    tracker.isTracking,
    normalizedLandmarks,
    tracker.lockedPersonId,
    tracker.poseFrameHeight,
    tracker.poseFrameWidth,
    tracker.poseRig,
    tracker.silhouetteWidths,
    tracker.trackingQuality,
  ]);

  useEffect(() => {
    if (e2eMockMode || enabled) {
      return;
    }

    setStorePoseTrackingState({
      landmarks: null,
      poseRig: null,
      poseConfidence: 0,
      poseFps: 0,
      isTracking: false,
      silhouetteWidths: null,
      poseFrameWidth: 0,
      poseFrameHeight: 0,
      detectedPersonCount: 0,
      lockedPersonId: null,
      trackingQuality: {
        level: "idle",
        reasons: ["no_person_detected"],
        updatedAt: Date.now(),
      },
    });
  }, [e2eMockMode, enabled, setStorePoseTrackingState]);

  useEffect(() => {
    if (!enabled || !e2eMockMode) {
      setMockPoseState(createInitialPoseState());
      return;
    }

    const publishMockFrame = (): void => {
      const mockLandmarks = createMockPoseLandmarks();
      const mockPoseRig = createMockPoseRig();
      const mockSilhouetteWidths = createMockSilhouetteWidths();

      setMockPoseState({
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
        detectedPersonCount: 1,
        lockedPersonId: "pose-0",
        trackingQuality: createMockTrackingQuality(),
      });
    };

    publishMockFrame();
    const intervalId = window.setInterval(publishMockFrame, 50);

    return () => {
      window.clearInterval(intervalId);
      setMockPoseState(createInitialPoseState());
    };
  }, [e2eMockMode, enabled, setStorePoseTrackingState]);

  const drawLandmarks = useCallback(
    (canvas: HTMLCanvasElement): void => {
      if (e2eMockMode) {
        const context = canvas.getContext("2d");
        if (!context || !mockPoseState.landmarks) {
          return;
        }

        canvas.width = 1280;
        canvas.height = 720;
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = "#00FF88";

        for (const landmark of mockPoseState.landmarks) {
          context.beginPath();
          context.arc(landmark.x * canvas.width, landmark.y * canvas.height, 3, 0, Math.PI * 2);
          context.fill();
        }
        return;
      }

      tracker.drawLandmarks(canvas);
    },
    [e2eMockMode, mockPoseState.landmarks, tracker],
  );

  if (e2eMockMode) {
    return {
      ...mockPoseState,
      drawLandmarks,
    };
  }

  return {
    landmarks: normalizedLandmarks,
    worldLandmarks: normalizedWorldLandmarks,
    poseRig: tracker.poseRig as PoseRig | null,
    confidence: tracker.confidence,
    fps: tracker.fps,
    isTracking: tracker.isTracking,
    drawLandmarks,
  };
}

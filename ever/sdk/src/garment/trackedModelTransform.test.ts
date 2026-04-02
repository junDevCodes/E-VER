import { describe, expect, it } from "vitest";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import * as THREE from "three";

import { LANDMARK } from "../types/pose";
import type { GarmentFitProfile } from "./garmentFitProfile";
import {
  createTrackedModelTransformScratch,
  updateTrackedModelTransform,
} from "./trackedModelTransform";

const VIEWPORT_WIDTH = 100;
const VIEWPORT_HEIGHT = 100;

function createFitProfile(): GarmentFitProfile {
  return {
    anchor: new THREE.Vector3(0, 0, 0),
    shoulderCenter: new THREE.Vector3(0, 10, 0),
    hipCenter: new THREE.Vector3(0, -10, 0),
    referenceWidth: 30,
    referenceTorsoHeight: 20,
    trackingHeight: 60,
    boundsCenter: new THREE.Vector3(0, 0, 0),
    boundsSize: new THREE.Vector3(40, 60, 20),
    hasBoneAnchors: true,
  };
}

function createOffsetFitProfile(): GarmentFitProfile {
  return {
    ...createFitProfile(),
    anchor: new THREE.Vector3(2, 3, 4),
  };
}

function createBaseLandmarks(): NormalizedLandmark[] {
  return Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1,
  }));
}

function setLandmark(
  landmarks: NormalizedLandmark[],
  index: number,
  x: number,
  y: number,
  z: number = 0,
): void {
  landmarks[index] = { x, y, z, visibility: 1 };
}

function createLandmarks({
  leftShoulderX,
  rightShoulderX,
  noseY,
  ankleY,
}: {
  leftShoulderX: number;
  rightShoulderX: number;
  noseY: number;
  ankleY: number;
}): NormalizedLandmark[] {
  const landmarks = createBaseLandmarks();
  setLandmark(landmarks, LANDMARK.NOSE, 0.5, noseY);
  setLandmark(landmarks, LANDMARK.LEFT_EAR, 0.46, noseY, 0);
  setLandmark(landmarks, LANDMARK.RIGHT_EAR, 0.54, noseY, 0);
  setLandmark(landmarks, LANDMARK.LEFT_SHOULDER, leftShoulderX, 0.4);
  setLandmark(landmarks, LANDMARK.RIGHT_SHOULDER, rightShoulderX, 0.4);
  setLandmark(landmarks, LANDMARK.LEFT_HIP, 0.46, 0.6);
  setLandmark(landmarks, LANDMARK.RIGHT_HIP, 0.54, 0.6);
  setLandmark(landmarks, LANDMARK.LEFT_ANKLE, 0.46, ankleY);
  setLandmark(landmarks, LANDMARK.RIGHT_ANKLE, 0.54, ankleY);
  return landmarks;
}

describe("trackedModelTransform", () => {
  it("동일 torso 길이에서는 shoulder 폭 보정이 X축에만 제한 반영되어야 한다", () => {
    const fitProfile = createFitProfile();
    const wideBody = createLandmarks({
      leftShoulderX: 0.3,
      rightShoulderX: 0.7,
      noseY: 0.08,
      ankleY: 0.94,
    });
    const narrowBody = createLandmarks({
      leftShoulderX: 0.42,
      rightShoulderX: 0.58,
      noseY: 0.16,
      ankleY: 0.8,
    });
    const wideScratch = createTrackedModelTransformScratch();
    const narrowScratch = createTrackedModelTransformScratch();

    updateTrackedModelTransform(
      fitProfile,
      wideBody,
      VIEWPORT_WIDTH,
      VIEWPORT_HEIGHT,
      wideScratch,
      { deltaSeconds: 1 / 60 },
    );
    updateTrackedModelTransform(
      fitProfile,
      narrowBody,
      VIEWPORT_WIDTH,
      VIEWPORT_HEIGHT,
      narrowScratch,
      { deltaSeconds: 1 / 60 },
    );

    expect(wideScratch.scale.x).toBeGreaterThan(narrowScratch.scale.x);
    expect(wideScratch.scale.y).toBeCloseTo(narrowScratch.scale.y, 6);
    expect(wideScratch.scale.z).toBeCloseTo(narrowScratch.scale.z, 6);
    expect(wideScratch.scale.x).toBeLessThanOrEqual(1.08);
    expect(narrowScratch.scale.x).toBeGreaterThanOrEqual(0.88);
  });

  it("어깨 폭의 미세한 jitter는 X축 보정을 즉시 흔들지 않아야 한다", () => {
    const fitProfile = createFitProfile();
    const baseLandmarks = createLandmarks({
      leftShoulderX: 0.35,
      rightShoulderX: 0.65,
      noseY: 0.1,
      ankleY: 0.92,
    });
    const jitteredLandmarks = createLandmarks({
      leftShoulderX: 0.351,
      rightShoulderX: 0.649,
      noseY: 0.1,
      ankleY: 0.92,
    });
    const scratch = createTrackedModelTransformScratch();

    updateTrackedModelTransform(
      fitProfile,
      baseLandmarks,
      VIEWPORT_WIDTH,
      VIEWPORT_HEIGHT,
      scratch,
      { deltaSeconds: 1 / 60 },
    );
    const stableScaleX = scratch.scale.x;

    updateTrackedModelTransform(
      fitProfile,
      jitteredLandmarks,
      VIEWPORT_WIDTH,
      VIEWPORT_HEIGHT,
      scratch,
      { deltaSeconds: 1 / 60 },
    );

    expect(scratch.scale.x).toBeCloseTo(stableScaleX, 6);
  });

  it("동일 projected torso 길이에서는 z 노이즈가 있어도 scale이 커지지 않아야 한다", () => {
    const fitProfile = createFitProfile();
    const stableLandmarks = createLandmarks({
      leftShoulderX: 0.35,
      rightShoulderX: 0.65,
      noseY: 0.1,
      ankleY: 0.92,
    });
    const noisyDepthLandmarks = createLandmarks({
      leftShoulderX: 0.35,
      rightShoulderX: 0.65,
      noseY: 0.1,
      ankleY: 0.92,
    });
    noisyDepthLandmarks[LANDMARK.LEFT_SHOULDER].z = -0.28;
    noisyDepthLandmarks[LANDMARK.RIGHT_SHOULDER].z = -0.28;
    noisyDepthLandmarks[LANDMARK.LEFT_HIP].z = 0.22;
    noisyDepthLandmarks[LANDMARK.RIGHT_HIP].z = 0.22;

    const stableScratch = createTrackedModelTransformScratch();
    const noisyScratch = createTrackedModelTransformScratch();

    updateTrackedModelTransform(
      fitProfile,
      stableLandmarks,
      VIEWPORT_WIDTH,
      VIEWPORT_HEIGHT,
      stableScratch,
      { deltaSeconds: 1 / 60 },
    );
    updateTrackedModelTransform(
      fitProfile,
      noisyDepthLandmarks,
      VIEWPORT_WIDTH,
      VIEWPORT_HEIGHT,
      noisyScratch,
      { deltaSeconds: 1 / 60 },
    );

    expect(noisyScratch.scale.x).toBeCloseTo(stableScratch.scale.x, 6);
    expect(noisyScratch.scale.y).toBeCloseTo(stableScratch.scale.y, 6);
    expect(noisyScratch.scale.z).toBeCloseTo(stableScratch.scale.z, 6);
  });

  it("보정된 garment scale 파라미터를 루트 scale에 반영해야 한다", () => {
    const fitProfile = createFitProfile();
    const landmarks = createLandmarks({
      leftShoulderX: 0.35,
      rightShoulderX: 0.65,
      noseY: 0.1,
      ankleY: 0.92,
    });
    const baseScratch = createTrackedModelTransformScratch();
    const scaledScratch = createTrackedModelTransformScratch();

    updateTrackedModelTransform(
      fitProfile,
      landmarks,
      VIEWPORT_WIDTH,
      VIEWPORT_HEIGHT,
      baseScratch,
      { deltaSeconds: 1 / 60 },
    );
    updateTrackedModelTransform(
      fitProfile,
      landmarks,
      VIEWPORT_WIDTH,
      VIEWPORT_HEIGHT,
      scaledScratch,
      {
        scaleX: 1.12,
        scaleY: 0.96,
        scaleZ: 1.08,
        scaleMultiplier: 1.05,
        deltaSeconds: 1 / 60,
      },
    );

    expect(scaledScratch.scale.x).toBeCloseTo(baseScratch.scale.x * 1.12 * 1.05, 6);
    expect(scaledScratch.scale.y).toBeCloseTo(baseScratch.scale.y * 0.96 * 1.05, 6);
    expect(scaledScratch.scale.z).toBeCloseTo(baseScratch.scale.z * 1.08 * 1.05, 6);
  });

  it("축별 scale이 적용될 때 anchor도 축별로 보정해야 한다", () => {
    const fitProfile = createOffsetFitProfile();
    const landmarks = createLandmarks({
      leftShoulderX: 0.35,
      rightShoulderX: 0.65,
      noseY: 0.1,
      ankleY: 0.92,
    });
    const scratch = createTrackedModelTransformScratch();

    updateTrackedModelTransform(
      fitProfile,
      landmarks,
      VIEWPORT_WIDTH,
      VIEWPORT_HEIGHT,
      scratch,
      {
        scaleX: 1.1,
        scaleY: 0.95,
        scaleZ: 1.08,
        deltaSeconds: 1 / 60,
      },
    );

    expect(scratch.position.x).toBeCloseTo(-fitProfile.anchor.x * scratch.scale.x, 6);
    expect(scratch.position.y).toBeCloseTo(-fitProfile.anchor.y * scratch.scale.y, 6);
    expect(scratch.position.z).toBeCloseTo(-fitProfile.anchor.z * scratch.scale.z, 6);
  });

  it("render offset이 설정되면 최종 위치에 추가 보정되어야 한다", () => {
    const fitProfile = createFitProfile();
    const landmarks = createLandmarks({
      leftShoulderX: 0.35,
      rightShoulderX: 0.65,
      noseY: 0.1,
      ankleY: 0.92,
    });
    const baseScratch = createTrackedModelTransformScratch();
    const adjustedScratch = createTrackedModelTransformScratch();

    updateTrackedModelTransform(
      fitProfile,
      landmarks,
      VIEWPORT_WIDTH,
      VIEWPORT_HEIGHT,
      baseScratch,
      { deltaSeconds: 1 / 60 },
    );
    updateTrackedModelTransform(
      fitProfile,
      landmarks,
      VIEWPORT_WIDTH,
      VIEWPORT_HEIGHT,
      adjustedScratch,
      {
        offsetX: 0.12,
        offsetY: -0.08,
        depthOffset: 0.2,
        deltaSeconds: 1 / 60,
      },
    );

    expect(adjustedScratch.position.x).toBeCloseTo(baseScratch.position.x + 0.12, 6);
    expect(adjustedScratch.position.y).toBeCloseTo(baseScratch.position.y - 0.08, 6);
    expect(adjustedScratch.position.z).toBeCloseTo(baseScratch.position.z + 0.2, 6);
  });

  it("deadband 안의 미세한 torso 변화는 즉시 scale에 반영되지 않아야 한다", () => {
    const fitProfile = createFitProfile();
    const baseLandmarks = createLandmarks({
      leftShoulderX: 0.35,
      rightShoulderX: 0.65,
      noseY: 0.1,
      ankleY: 0.92,
    });
    const jitteredLandmarks = createLandmarks({
      leftShoulderX: 0.35,
      rightShoulderX: 0.65,
      noseY: 0.1,
      ankleY: 0.92,
    });
    jitteredLandmarks[LANDMARK.LEFT_SHOULDER].y = 0.4006;
    jitteredLandmarks[LANDMARK.RIGHT_SHOULDER].y = 0.4006;

    const scratch = createTrackedModelTransformScratch();

    updateTrackedModelTransform(
      fitProfile,
      baseLandmarks,
      VIEWPORT_WIDTH,
      VIEWPORT_HEIGHT,
      scratch,
      { deltaSeconds: 1 / 60 },
    );
    const stableScaleY = scratch.scale.y;

    updateTrackedModelTransform(
      fitProfile,
      jitteredLandmarks,
      VIEWPORT_WIDTH,
      VIEWPORT_HEIGHT,
      scratch,
      { deltaSeconds: 1 / 60 },
    );

    expect(scratch.scale.y).toBeCloseTo(stableScaleY, 6);
  });
});

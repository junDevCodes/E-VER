import { describe, expect, it } from "vitest";
import * as THREE from "three";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

import type { GarmentBoneBinding, GarmentBoneBindingMap, GarmentFitProfile } from "./garmentFitProfile";
import type { PoseApplicationRefs } from "./poseApplication";
import { LANDMARK } from "../types/pose";
import {
  createTrackedGarmentMotionState,
  updateTrackedGarmentMotion,
} from "./trackedGarmentMotion";

function captureBinding(bone: THREE.Bone): GarmentBoneBinding {
  const restWorldPosition = new THREE.Vector3();
  const restWorldQuaternion = new THREE.Quaternion();
  const restParentWorldQuaternion = new THREE.Quaternion();

  bone.updateWorldMatrix(true, false);
  bone.getWorldPosition(restWorldPosition);
  bone.getWorldQuaternion(restWorldQuaternion);

  if (bone.parent) {
    bone.parent.getWorldQuaternion(restParentWorldQuaternion);
  } else {
    restParentWorldQuaternion.identity();
  }

  return {
    bone,
    restQuaternion: bone.quaternion.clone(),
    restScale: bone.scale.clone(),
    restWorldPosition,
    restWorldQuaternion,
    restParentWorldQuaternion,
  };
}

function createPoseRefs(): PoseApplicationRefs {
  const clock = new THREE.Timer();
  clock.update(0);
  clock.getDelta = () => 0.2;

  return {
    clockRef: { current: clock },
    prevRotationsRef: { current: new Map<string, THREE.Quaternion>() },
  };
}

function createLandmarks(): NormalizedLandmark[] {
  const landmarks = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1,
  }));

  landmarks[LANDMARK.NOSE] = { x: 0.5, y: 0.16, z: 0, visibility: 1 };
  landmarks[LANDMARK.LEFT_EAR] = { x: 0.44, y: 0.16, z: 0, visibility: 0.9 };
  landmarks[LANDMARK.RIGHT_EAR] = { x: 0.56, y: 0.16, z: 0, visibility: 0.9 };
  landmarks[LANDMARK.LEFT_SHOULDER] = { x: 0.42, y: 0.32, z: 0, visibility: 1 };
  landmarks[LANDMARK.RIGHT_SHOULDER] = { x: 0.58, y: 0.4, z: 0, visibility: 1 };
  landmarks[LANDMARK.LEFT_ELBOW] = { x: 0.30, y: 0.48, z: 0, visibility: 1 };
  landmarks[LANDMARK.RIGHT_ELBOW] = { x: 0.74, y: 0.62, z: 0, visibility: 1 };
  landmarks[LANDMARK.LEFT_WRIST] = { x: 0.22, y: 0.62, z: 0, visibility: 1 };
  landmarks[LANDMARK.RIGHT_WRIST] = { x: 0.78, y: 0.82, z: 0, visibility: 1 };
  landmarks[LANDMARK.LEFT_HIP] = { x: 0.46, y: 0.60, z: 0, visibility: 1 };
  landmarks[LANDMARK.RIGHT_HIP] = { x: 0.54, y: 0.60, z: 0, visibility: 1 };

  return landmarks;
}

function createFitProfile(): GarmentFitProfile {
  return {
    anchor: new THREE.Vector3(0, 0.95, 0),
    shoulderCenter: new THREE.Vector3(0, 1.35, 0),
    hipCenter: new THREE.Vector3(0, 0.55, 0),
    referenceWidth: 0.6,
    referenceTorsoHeight: 0.8,
    trackingHeight: 1.7,
    boundsCenter: new THREE.Vector3(0, 0.95, 0),
    boundsSize: new THREE.Vector3(1, 1.8, 0.4),
    hasBoneAnchors: true,
  };
}

describe("trackedGarmentMotion", () => {
  it("root가 torso를 담당하더라도 어깨와 팔의 제한된 추종감은 유지해야 한다", () => {
    const garmentRoot = new THREE.Group();
    const hipsBone = new THREE.Bone();
    hipsBone.name = "Hips";
    hipsBone.position.set(0, 0.96, 0);
    garmentRoot.add(hipsBone);

    const spineBone = new THREE.Bone();
    spineBone.name = "Spine";
    spineBone.position.set(0, 0.18, 0);
    hipsBone.add(spineBone);

    const chestBone = new THREE.Bone();
    chestBone.name = "Chest";
    chestBone.position.set(0, 0.18, 0);
    spineBone.add(chestBone);

    const shoulderBone = new THREE.Bone();
    shoulderBone.name = "LeftShoulder";
    shoulderBone.position.set(0.18, 0.12, 0);
    chestBone.add(shoulderBone);

    const upperArmBone = new THREE.Bone();
    upperArmBone.name = "LeftUpperArm";
    upperArmBone.position.set(0.32, 0, 0);
    shoulderBone.add(upperArmBone);

    const lowerArmBone = new THREE.Bone();
    lowerArmBone.name = "LeftLowerArm";
    lowerArmBone.position.set(0.34, -0.02, 0);
    upperArmBone.add(lowerArmBone);

    garmentRoot.updateWorldMatrix(true, true);

    const hipsBinding = captureBinding(hipsBone);
    const spineBinding = captureBinding(spineBone);
    const chestBinding = captureBinding(chestBone);
    const shoulderBinding = captureBinding(shoulderBone);
    const upperArmBinding = captureBinding(upperArmBone);
    const boneBindingMap: GarmentBoneBindingMap = new Map([
      ["Hips", [hipsBinding]],
      ["Spine", [spineBinding]],
      ["Chest", [chestBinding]],
      ["LeftShoulder", [shoulderBinding]],
      ["LeftUpperArm", [upperArmBinding]],
      ["LeftLowerArm", [captureBinding(lowerArmBone)]],
    ]);

    const facingState = updateTrackedGarmentMotion({
      fitProfile: createFitProfile(),
      garmentRoot,
      boneBindingMap,
      poseRefs: createPoseRefs(),
      motionState: createTrackedGarmentMotionState(),
      landmarks: createLandmarks(),
      worldLandmarks: null,
      viewportWidth: 720,
      viewportHeight: 1280,
      poseFrameWidth: 720,
      poseFrameHeight: 1280,
      delta: 1 / 60,
    });

    expect(facingState?.zone).toBe("front");
    expect(hipsBone.quaternion.angleTo(hipsBinding.restQuaternion)).toBeLessThan(1e-6);
    expect(spineBone.quaternion.angleTo(spineBinding.restQuaternion)).toBeLessThan(1e-6);
    expect(chestBone.quaternion.angleTo(chestBinding.restQuaternion)).toBeLessThan(1e-6);
    const shoulderAngle = shoulderBone.quaternion.angleTo(shoulderBinding.restQuaternion);
    const upperArmAngle = upperArmBone.quaternion.angleTo(upperArmBinding.restQuaternion);
    expect(shoulderAngle).toBeGreaterThan(1e-3);
    expect(upperArmAngle).toBeGreaterThan(shoulderAngle);
  });
});

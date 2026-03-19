import * as THREE from 'three';
import { LANDMARK } from '@/types/pose';
import type { CapsuleCollider } from '@/types/physics';

interface PointLike {
  x: number;
  y: number;
  z: number;
}

const COLLIDER_COUNT = 13;
const tempStart = new THREE.Vector3();
const tempEnd = new THREE.Vector3();
const tempShoulderCenter = new THREE.Vector3();
const tempHipCenter = new THREE.Vector3();
const tempChestCenter = new THREE.Vector3();
const tempAbdomenCenter = new THREE.Vector3();
const tempHeadCenter = new THREE.Vector3();
const tempHeadTop = new THREE.Vector3();
const tempDirection = new THREE.Vector3();

function ensureCollider(target?: CapsuleCollider[]): CapsuleCollider[] {
  const colliders = target ? target.slice(0, COLLIDER_COUNT) : [];

  while (colliders.length < COLLIDER_COUNT) {
    colliders.push({
      start: new Float32Array(3),
      end: new Float32Array(3),
      radius: 0,
    });
  }

  return colliders;
}

function writePoint(buffer: Float32Array, point: THREE.Vector3): void {
  buffer[0] = point.x;
  buffer[1] = point.y;
  buffer[2] = point.z;
}

function setMidpoint(target: THREE.Vector3, left: PointLike, right: PointLike): THREE.Vector3 {
  return target.set(
    (left.x + right.x) * 0.5,
    (left.y + right.y) * 0.5,
    (left.z + right.z) * 0.5,
  );
}

function setLerpPoint(
  target: THREE.Vector3,
  start: THREE.Vector3,
  end: THREE.Vector3,
  alpha: number,
): THREE.Vector3 {
  return target.copy(start).lerp(end, alpha);
}

function setHeadPoints(
  headCenter: THREE.Vector3,
  headTop: THREE.Vector3,
  shoulderCenter: THREE.Vector3,
  landmarks: readonly PointLike[],
  baseRadius: number,
): void {
  const leftEar = landmarks[LANDMARK.LEFT_EAR];
  const rightEar = landmarks[LANDMARK.RIGHT_EAR];
  const nose = landmarks[LANDMARK.NOSE];

  if (leftEar && rightEar) {
    setMidpoint(headCenter, leftEar, rightEar);
  } else if (nose) {
    headCenter.set(nose.x, nose.y, nose.z);
  } else {
    headCenter.copy(shoulderCenter).addScaledVector(THREE.Object3D.DEFAULT_UP, baseRadius * 4);
  }

  tempDirection.copy(headCenter).sub(shoulderCenter);
  if (tempDirection.lengthSq() <= 1e-8) {
    tempDirection.set(0, baseRadius * 2.4, 0);
  } else {
    tempDirection.setLength(Math.max(baseRadius * 1.8, tempDirection.length() * 0.24));
  }

  headTop.copy(headCenter).add(tempDirection);
}

function writeCapsule(
  collider: CapsuleCollider,
  start: PointLike,
  end: PointLike,
  radius: number,
  inverseMatrix?: THREE.Matrix4,
): void {
  tempStart.set(start.x, start.y, start.z);
  tempEnd.set(end.x, end.y, end.z);

  if (inverseMatrix) {
    tempStart.applyMatrix4(inverseMatrix);
    tempEnd.applyMatrix4(inverseMatrix);
  }

  writePoint(collider.start, tempStart);
  writePoint(collider.end, tempEnd);
  collider.radius = radius;
}

export function createBodyColliders(
  landmarks: readonly PointLike[],
  baseRadius: number = 0.04,
  target?: CapsuleCollider[],
  inverseMatrix?: THREE.Matrix4,
): CapsuleCollider[] {
  if (landmarks.length < 33) {
    return target ?? [];
  }

  const colliders = ensureCollider(target);
  const leftShoulder = landmarks[LANDMARK.LEFT_SHOULDER];
  const rightShoulder = landmarks[LANDMARK.RIGHT_SHOULDER];
  const leftElbow = landmarks[LANDMARK.LEFT_ELBOW];
  const rightElbow = landmarks[LANDMARK.RIGHT_ELBOW];
  const leftWrist = landmarks[LANDMARK.LEFT_WRIST];
  const rightWrist = landmarks[LANDMARK.RIGHT_WRIST];
  const leftHip = landmarks[LANDMARK.LEFT_HIP];
  const rightHip = landmarks[LANDMARK.RIGHT_HIP];
  const leftKnee = landmarks[LANDMARK.LEFT_KNEE];
  const rightKnee = landmarks[LANDMARK.RIGHT_KNEE];
  const leftAnkle = landmarks[LANDMARK.LEFT_ANKLE];
  const rightAnkle = landmarks[LANDMARK.RIGHT_ANKLE];

  setMidpoint(tempShoulderCenter, leftShoulder, rightShoulder);
  setMidpoint(tempHipCenter, leftHip, rightHip);
  setLerpPoint(tempChestCenter, tempShoulderCenter, tempHipCenter, 0.36);
  setLerpPoint(tempAbdomenCenter, tempShoulderCenter, tempHipCenter, 0.78);
  setHeadPoints(
    tempHeadCenter,
    tempHeadTop,
    tempShoulderCenter,
    landmarks,
    baseRadius,
  );

  writeCapsule(colliders[0], tempHeadCenter, tempHeadTop, baseRadius * 1.7, inverseMatrix);
  writeCapsule(
    colliders[1],
    tempShoulderCenter,
    tempChestCenter,
    baseRadius * 2.2,
    inverseMatrix,
  );
  writeCapsule(
    colliders[2],
    tempChestCenter,
    tempHipCenter,
    baseRadius * 2,
    inverseMatrix,
  );
  writeCapsule(
    colliders[3],
    leftShoulder,
    rightShoulder,
    baseRadius * 1.35,
    inverseMatrix,
  );
  writeCapsule(colliders[4], leftHip, rightHip, baseRadius * 1.25, inverseMatrix);
  writeCapsule(colliders[5], leftShoulder, leftElbow, baseRadius * 1.2, inverseMatrix);
  writeCapsule(colliders[6], leftElbow, leftWrist, baseRadius, inverseMatrix);
  writeCapsule(colliders[7], rightShoulder, rightElbow, baseRadius * 1.2, inverseMatrix);
  writeCapsule(colliders[8], rightElbow, rightWrist, baseRadius, inverseMatrix);
  writeCapsule(colliders[9], leftHip, leftKnee, baseRadius * 1.3, inverseMatrix);
  writeCapsule(colliders[10], leftKnee, leftAnkle, baseRadius * 1.08, inverseMatrix);
  writeCapsule(colliders[11], rightHip, rightKnee, baseRadius * 1.3, inverseMatrix);
  writeCapsule(colliders[12], rightKnee, rightAnkle, baseRadius * 1.08, inverseMatrix);

  return colliders;
}

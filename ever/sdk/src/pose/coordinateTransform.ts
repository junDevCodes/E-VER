import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import * as THREE from "three";

import { computeCoverRect } from "../compositing/videoCover";

export interface CoordinateTransformOptions {
  mirrorX?: boolean;
  sourceWidth?: number;
  sourceHeight?: number;
  target?: THREE.Vector3;
}

function resolveCoordinateTransformOptions(
  mirrorXOrOptions: boolean | CoordinateTransformOptions,
  target?: THREE.Vector3,
): Required<CoordinateTransformOptions> {
  if (typeof mirrorXOrOptions === "boolean") {
    return {
      mirrorX: mirrorXOrOptions,
      sourceWidth: 0,
      sourceHeight: 0,
      target: target ?? new THREE.Vector3(),
    };
  }

  return {
    mirrorX: mirrorXOrOptions.mirrorX ?? false,
    sourceWidth: mirrorXOrOptions.sourceWidth ?? 0,
    sourceHeight: mirrorXOrOptions.sourceHeight ?? 0,
    target: mirrorXOrOptions.target ?? target ?? new THREE.Vector3(),
  };
}

export function landmarkToThreePosition(
  landmark: NormalizedLandmark,
  viewportWidth: number,
  viewportHeight: number,
  mirrorXOrOptions: boolean | CoordinateTransformOptions = false,
  target?: THREE.Vector3,
): THREE.Vector3 {
  const options = resolveCoordinateTransformOptions(mirrorXOrOptions, target);
  const sourceWidth = options.sourceWidth || viewportWidth;
  const sourceHeight = options.sourceHeight || viewportHeight;
  const coverRect = computeCoverRect(
    viewportWidth,
    viewportHeight,
    sourceWidth,
    sourceHeight,
  );
  const normalizedX = options.mirrorX ? 1 - landmark.x : landmark.x;
  const coverX = coverRect.x + normalizedX * coverRect.width;
  const coverY = coverRect.y + landmark.y * coverRect.height;
  const x = coverX - viewportWidth * 0.5;
  const y = viewportHeight * 0.5 - coverY;
  const z = -(landmark.z ?? 0) * coverRect.width * 0.5;

  return options.target.set(x, y, z);
}

export function midpointToThree(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
  viewportWidth: number,
  viewportHeight: number,
  mirrorXOrOptions: boolean | CoordinateTransformOptions = false,
  target?: THREE.Vector3,
): THREE.Vector3 {
  const mid: NormalizedLandmark = {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    z: ((a.z ?? 0) + (b.z ?? 0)) / 2,
    visibility: Math.min(a.visibility ?? 0, b.visibility ?? 0),
  };

  return landmarkToThreePosition(
    mid,
    viewportWidth,
    viewportHeight,
    mirrorXOrOptions,
    target,
  );
}

export function landmarkDistance(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
  viewportWidth: number,
  viewportHeight: number,
): number {
  const dx = (a.x - b.x) * viewportWidth;
  const dy = (a.y - b.y) * viewportHeight;

  return Math.sqrt(dx * dx + dy * dy);
}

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

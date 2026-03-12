import * as Kalidokit from "kalidokit";
import type {
  IHips,
  TFVectorPose,
  TPose,
  XYZ,
} from "kalidokit";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

import { normalizeLandmarks } from "@/lib/pose/smoothing";
import { LANDMARK } from "@/types/pose";
import type { JointRotation, PoseRig } from "@/types/pose";

type KalidokitRotationInput = Partial<Record<keyof JointRotation, number>>;

function toKalidokitFormat(landmarks: NormalizedLandmark[]): TFVectorPose {
  return normalizeLandmarks(landmarks).map((landmark) => ({
    x: landmark.x,
    y: landmark.y,
    z: landmark.z,
    visibility: landmark.visibility,
  }));
}

function isRotationLike(value: unknown): value is KalidokitRotationInput {
  return typeof value === "object" && value !== null;
}

function toJointRotation(input: unknown): JointRotation {
  if (!isRotationLike(input)) {
    return { x: 0, y: 0, z: 0 };
  }

  return {
    x: typeof input.x === "number" ? input.x : 0,
    y: typeof input.y === "number" ? input.y : 0,
    z: typeof input.z === "number" ? input.z : 0,
  };
}

function toOptionalJointRotation(input: unknown): JointRotation | undefined {
  if (!isRotationLike(input)) {
    return undefined;
  }

  return {
    x: typeof input.x === "number" ? input.x : 0,
    y: typeof input.y === "number" ? input.y : 0,
    z: typeof input.z === "number" ? input.z : 0,
  };
}

function isVectorLike(value: unknown): value is XYZ {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as XYZ).x === "number" &&
    typeof (value as XYZ).y === "number" &&
    typeof (value as XYZ).z === "number"
  );
}

function getHipCenter(landmarks: NormalizedLandmark[]): XYZ {
  const leftHip = landmarks[LANDMARK.LEFT_HIP];
  const rightHip = landmarks[LANDMARK.RIGHT_HIP];

  return {
    x: (leftHip.x + rightHip.x) / 2,
    y: (leftHip.y + rightHip.y) / 2,
    z: (leftHip.z + rightHip.z) / 2,
  };
}

function getHipsPosition(landmarks: NormalizedLandmark[], hips: IHips): XYZ {
  if (isVectorLike(hips.position)) {
    return hips.position;
  }

  return getHipCenter(landmarks);
}

function getChestRotation(result: TPose): JointRotation {
  return toJointRotation(result.Spine);
}

export function solvePose(
  landmarks: NormalizedLandmark[],
  worldLandmarks?: NormalizedLandmark[] | null,
): PoseRig | null {
  if (landmarks.length < 33 || !worldLandmarks || worldLandmarks.length < 33) {
    return null;
  }

  const pose2d = toKalidokitFormat(landmarks);
  const pose3d = toKalidokitFormat(worldLandmarks);

  try {
    const result = Kalidokit.Pose.solve(pose3d, pose2d, {
      runtime: "mediapipe",
      enableLegs: true,
    });

    if (!result) {
      return null;
    }

    return {
      hips: {
        position: getHipsPosition(landmarks, result.Hips),
        rotation: toJointRotation(result.Hips.rotation),
      },
      spine: toJointRotation(result.Spine),
      chest: getChestRotation(result),
      leftUpperArm: toJointRotation(result.LeftUpperArm),
      leftLowerArm: toJointRotation(result.LeftLowerArm),
      rightUpperArm: toJointRotation(result.RightUpperArm),
      rightLowerArm: toJointRotation(result.RightLowerArm),
      leftUpperLeg: toOptionalJointRotation(result.LeftUpperLeg),
      leftLowerLeg: toOptionalJointRotation(result.LeftLowerLeg),
      rightUpperLeg: toOptionalJointRotation(result.RightUpperLeg),
      rightLowerLeg: toOptionalJointRotation(result.RightLowerLeg),
    };
  } catch {
    return null;
  }
}

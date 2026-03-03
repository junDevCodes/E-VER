/**
 * Computes blend factors for wrinkle normal maps based on joint angles.
 *
 * 3 normal map layers:
 *   - flat (relaxed, angle < 30°)
 *   - mid (moderate flex, 30°-90°)
 *   - deep (heavy flex, 90°-150°)
 *
 * The blend factors interpolate linearly between thresholds.
 */

/** Angle thresholds in degrees */
const THRESHOLD_FLAT = 30;
const THRESHOLD_MID = 90;
const THRESHOLD_DEEP = 150;

export interface WrinkleBlendFactors {
  /** Blend from flat → mid (0 = all flat, 1 = all mid) */
  blendAB: number;
  /** Blend from mid → deep (0 = all mid, 1 = all deep) */
  blendBC: number;
}

/**
 * Compute wrinkle blend factors from a joint angle (in degrees).
 */
export function computeWrinkleBlend(angleDeg: number): WrinkleBlendFactors {
  const clamped = Math.max(0, Math.min(angleDeg, THRESHOLD_DEEP));

  let blendAB = 0;
  let blendBC = 0;

  if (clamped <= THRESHOLD_FLAT) {
    blendAB = 0;
    blendBC = 0;
  } else if (clamped <= THRESHOLD_MID) {
    blendAB = (clamped - THRESHOLD_FLAT) / (THRESHOLD_MID - THRESHOLD_FLAT);
    blendBC = 0;
  } else {
    blendAB = 1;
    blendBC = (clamped - THRESHOLD_MID) / (THRESHOLD_DEEP - THRESHOLD_MID);
  }

  return { blendAB, blendBC };
}

/**
 * Compute the angle (in degrees) between three 3D points.
 * The angle is measured at point B (the joint).
 */
export function computeJointAngle(
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
  c: { x: number; y: number; z: number },
): number {
  const ba = { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
  const bc = { x: c.x - b.x, y: c.y - b.y, z: c.z - b.z };

  const dot = ba.x * bc.x + ba.y * bc.y + ba.z * bc.z;
  const magBA = Math.sqrt(ba.x * ba.x + ba.y * ba.y + ba.z * ba.z);
  const magBC = Math.sqrt(bc.x * bc.x + bc.y * bc.y + bc.z * bc.z);

  if (magBA < 1e-8 || magBC < 1e-8) return 0;

  const cosAngle = Math.max(-1, Math.min(1, dot / (magBA * magBC)));
  return (Math.acos(cosAngle) * 180) / Math.PI;
}

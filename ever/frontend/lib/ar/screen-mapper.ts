/**
 * Screen Mapper: PoseMapper normalized coordinates → orthographic screen coordinates.
 *
 * Converts PoseMapper's normalized root position and shoulder width into
 * pixel-space position and scale for the poseRootGroup in the Three.js scene.
 *
 * Used by PoseDriver (ARScene) every frame.
 */

// ─── GLB constants (rigged_avatar.glb bind-pose analysis) ────────────
// GLB is in meters (avatar height ~1.73m, confirmed by runtime bbox)

/** Distance between l_uparm and r_uparm in GLB bind pose (meters) */
export const GLB_SHOULDER_DISTANCE = 0.3518

/** Root bone Y position in GLB bind pose (meters) */
export const GLB_ROOT_REST_Y = 0.9240

// Aliases — unit is meters (not cm despite the name)
export const GLB_SHOULDER_DISTANCE_CM = GLB_SHOULDER_DISTANCE
export const GLB_ROOT_REST_Y_CM = GLB_ROOT_REST_Y

// ─── Scale limits ─────────────────────────────────────────────────────

export const MIN_SCALE = 0.5
export const MAX_SCALE = 2000.0
export const SCALE_SMOOTHING_ALPHA = 0.1

// ─── Types ─────────────────────────────────────────────────────────────

export interface ScreenMapParams {
  /** PoseMapper root position (normalized, centered at 0) */
  rootPosition: { x: number; y: number; z: number }
  /** |lm[11].x - lm[12].x| in MediaPipe normalized (0~1) */
  shoulderWidthNorm: number
  /** Viewport width in pixels */
  viewportWidth: number
  /** Viewport height in pixels */
  viewportHeight: number
  /** GLB shoulder distance override (cm, default 35.18) */
  glbShoulderDistance?: number
  /** GLB root bone rest Y override (cm, default 92.40) */
  glbRootRestY?: number
}

export interface ScreenMapResult {
  /** Position in orthographic camera space (pixels) */
  position: { x: number; y: number; z: number }
  /** Uniform scale factor (cm → pixels) */
  scale: number
}

// ─── Core computation ──────────────────────────────────────────────────

/**
 * Compute screen-space position and scale for the poseRootGroup.
 *
 * Scale: shoulder width in pixels / GLB shoulder distance in cm.
 * Position: normalized root → screen pixels, with GLB origin correction.
 *
 * Pure function — no internal state. Use createScaleSmoother() for jitter reduction.
 */
export function computeScreenTransform(params: ScreenMapParams): ScreenMapResult {
  const {
    rootPosition,
    shoulderWidthNorm,
    viewportWidth,
    viewportHeight,
    glbShoulderDistance = GLB_SHOULDER_DISTANCE_CM,
    glbRootRestY = GLB_ROOT_REST_Y_CM,
  } = params

  // ── Scale: shoulder pixels / GLB shoulder cm
  const shoulderWidthPx = shoulderWidthNorm * viewportWidth
  let scale = shoulderWidthPx > 0 ? shoulderWidthPx / glbShoulderDistance : 1.0
  scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale))

  // ── Position: normalized → orthographic pixels
  const screenX = rootPosition.x * viewportWidth
  const screenY = rootPosition.y * viewportHeight

  // GLB origin correction: model origin is at feet, root bone at Y=92.4cm.
  // We want hip (root bone) at screenY, so shift group down by rootRestY × scale.
  const correctedY = screenY - glbRootRestY * scale

  return {
    position: { x: screenX, y: correctedY, z: 0 },
    scale,
  }
}

// ─── Scale smoother ────────────────────────────────────────────────────

/**
 * EMA smoother for scale to reduce jitter from noisy shoulder width detection.
 * Call smooth() each frame with the raw scale value.
 */
export function createScaleSmoother(): {
  smooth: (rawScale: number) => number
  reset: () => void
} {
  let prev = 0
  let initialized = false

  function smooth(rawScale: number): number {
    if (!initialized) {
      prev = rawScale
      initialized = true
      return rawScale
    }
    const s = prev + (rawScale - prev) * SCALE_SMOOTHING_ALPHA
    prev = s
    return s
  }

  function reset(): void {
    prev = 0
    initialized = false
  }

  return { smooth, reset }
}

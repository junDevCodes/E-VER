/**
 * Luma extraction and ROI computation utilities for backlight detection.
 *
 * extractLuma(videoElement, width, height) -> Uint8Array of per-pixel luma
 * computeRoiLuma(lumaBuffer, width, height, roi) -> { mean, pixelCount }
 * computeFaceBoundingBox(landmarks, videoWidth, videoHeight) -> { x, y, w, h } | null
 */

import type { Landmark } from './contracts'

export interface Roi {
  x: number
  y: number
  w: number
  h: number
}

export interface LumaResult {
  mean: number
  pixelCount: number
}

const FACE_LANDMARK_INDICES: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

const LUMA_R = 0.299
const LUMA_G = 0.587
const LUMA_B = 0.114

const FACE_ROI_PADDING = 0.15

/**
 * Extract per-pixel luma (grayscale brightness) from a video element.
 * Uses an OffscreenCanvas when available, falls back to a regular canvas.
 */
export function extractLuma(
  videoElement: HTMLVideoElement | CanvasImageSource | null,
  width: number,
  height: number,
): Uint8Array | null {
  if (!videoElement || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null
  }

  try {
    const w = Math.floor(width)
    const h = Math.floor(height)

    let canvas: OffscreenCanvas | HTMLCanvasElement
    let ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null
    if (typeof OffscreenCanvas !== 'undefined') {
      canvas = new OffscreenCanvas(w, h)
      ctx = canvas.getContext('2d')
    } else if (typeof document !== 'undefined') {
      canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      ctx = canvas.getContext('2d')
    } else {
      return null
    }

    if (!ctx) {
      return null
    }

    ctx.drawImage(videoElement as CanvasImageSource, 0, 0, w, h)
    const imageData = ctx.getImageData(0, 0, w, h)
    const rgba = imageData.data
    const pixelCount = w * h
    const luma = new Uint8Array(pixelCount)

    for (let i = 0; i < pixelCount; i++) {
      const offset = i * 4
      luma[i] = Math.round(rgba[offset] * LUMA_R + rgba[offset + 1] * LUMA_G + rgba[offset + 2] * LUMA_B)
    }

    return luma
  } catch {
    return null
  }
}

/**
 * Compute the mean luma for a rectangular ROI within a luma buffer.
 */
export function computeRoiLuma(
  lumaBuffer: Uint8Array | null,
  bufferWidth: number,
  bufferHeight: number,
  roi: Roi | null,
): LumaResult {
  const fallback: LumaResult = { mean: 0, pixelCount: 0 }

  if (!lumaBuffer || !roi) {
    return fallback
  }

  const x0 = Math.max(0, Math.floor(roi.x))
  const y0 = Math.max(0, Math.floor(roi.y))
  const x1 = Math.min(bufferWidth, Math.ceil(roi.x + roi.w))
  const y1 = Math.min(bufferHeight, Math.ceil(roi.y + roi.h))

  if (x1 <= x0 || y1 <= y0) {
    return fallback
  }

  let sum = 0
  let count = 0

  for (let y = y0; y < y1; y++) {
    const rowOffset = y * bufferWidth
    for (let x = x0; x < x1; x++) {
      sum += lumaBuffer[rowOffset + x]
      count++
    }
  }

  if (count === 0) {
    return fallback
  }

  return { mean: sum / count, pixelCount: count }
}

/**
 * Compute the mean luma for pixels outside a rectangular ROI.
 */
export function computeBackgroundLuma(
  lumaBuffer: Uint8Array | null,
  bufferWidth: number,
  bufferHeight: number,
  roi: Roi | null,
): LumaResult {
  const fallback: LumaResult = { mean: 0, pixelCount: 0 }

  if (!lumaBuffer || !roi) {
    return fallback
  }

  const x0 = Math.max(0, Math.floor(roi.x))
  const y0 = Math.max(0, Math.floor(roi.y))
  const x1 = Math.min(bufferWidth, Math.ceil(roi.x + roi.w))
  const y1 = Math.min(bufferHeight, Math.ceil(roi.y + roi.h))

  const totalPixels = bufferWidth * bufferHeight
  const roiPixels = Math.max(0, (x1 - x0) * (y1 - y0))
  const bgPixelEstimate = totalPixels - roiPixels

  if (bgPixelEstimate <= 0) {
    return fallback
  }

  let sum = 0
  let count = 0

  for (let y = 0; y < bufferHeight; y++) {
    const rowOffset = y * bufferWidth
    const inRoiY = y >= y0 && y < y1
    for (let x = 0; x < bufferWidth; x++) {
      if (inRoiY && x >= x0 && x < x1) {
        continue
      }
      sum += lumaBuffer[rowOffset + x]
      count++
    }
  }

  if (count === 0) {
    return fallback
  }

  return { mean: sum / count, pixelCount: count }
}

/**
 * Compute face bounding box from landmarks 0-10 (face landmarks).
 * Returns pixel-space coordinates with padding.
 */
export function computeFaceBoundingBox(
  landmarks: Landmark[] | null,
  videoWidth: number,
  videoHeight: number,
): Roi | null {
  if (!Array.isArray(landmarks) || landmarks.length === 0 || !videoWidth || !videoHeight) {
    return null
  }

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let validCount = 0

  for (const idx of FACE_LANDMARK_INDICES) {
    const lm = landmarks[idx]
    if (!lm || !Number.isFinite(lm.x) || !Number.isFinite(lm.y)) {
      continue
    }
    const px = lm.x * videoWidth
    const py = lm.y * videoHeight
    if (px < minX) minX = px
    if (py < minY) minY = py
    if (px > maxX) maxX = px
    if (py > maxY) maxY = py
    validCount++
  }

  if (validCount < 2) {
    return null
  }

  const rawW = maxX - minX
  const rawH = maxY - minY
  const padX = rawW * FACE_ROI_PADDING
  const padY = rawH * FACE_ROI_PADDING

  const x = Math.max(0, minX - padX)
  const y = Math.max(0, minY - padY)
  const w = Math.min(videoWidth - x, rawW + 2 * padX)
  const h = Math.min(videoHeight - y, rawH + 2 * padY)

  if (w <= 0 || h <= 0) {
    return null
  }

  return { x, y, w, h }
}

/**
 * Estimate a body bounding box from landmarks for use as foreground ROI
 * when segmentation mask is unavailable (landmark fallback).
 *
 * Uses landmarks 0 (nose), 11-12 (shoulders), 23-24 (hips), 27-28 (ankles)
 * to approximate body region.
 */
export function computeBodyBoundingBox(
  landmarks: Landmark[] | null,
  videoWidth: number,
  videoHeight: number,
): Roi | null {
  if (!Array.isArray(landmarks) || landmarks.length === 0 || !videoWidth || !videoHeight) {
    return null
  }

  const bodyIndices = [0, 11, 12, 23, 24, 27, 28]
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let validCount = 0

  for (const idx of bodyIndices) {
    const lm = landmarks[idx]
    if (!lm || !Number.isFinite(lm.x) || !Number.isFinite(lm.y)) {
      continue
    }
    const px = lm.x * videoWidth
    const py = lm.y * videoHeight
    if (px < minX) minX = px
    if (py < minY) minY = py
    if (px > maxX) maxX = px
    if (py > maxY) maxY = py
    validCount++
  }

  if (validCount < 2) {
    return null
  }

  const rawW = maxX - minX
  const rawH = maxY - minY
  const padX = rawW * 0.2
  const padY = rawH * 0.05

  const x = Math.max(0, minX - padX)
  const y = Math.max(0, minY - padY)
  const w = Math.min(videoWidth - x, rawW + 2 * padX)
  const h = Math.min(videoHeight - y, rawH + 2 * padY)

  if (w <= 0 || h <= 0) {
    return null
  }

  return { x, y, w, h }
}

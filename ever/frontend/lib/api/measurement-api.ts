/**
 * Measurement API — payload builder + submit function
 *
 * Builds the request body from MeasurementResult and submits to
 * POST /api/v1/body-measurements with JWT Bearer auth.
 */
import type { MeasurementResult } from '../vision/body-measurement/contracts'
import { CONFIDENCE_MAX, MEASUREMENT_METHODS } from '../vision/body-measurement/constants'

// ─── Constants ───

/** Core 11 measurement fields (always included). */
export const API_MEASUREMENT_FIELDS = [
  'shoulder_width_cm',
  'chest_circumference_cm',
  'waist_circumference_cm',
  'hip_circumference_cm',
  'height_cm',
  'arm_length_left_cm',
  'arm_length_right_cm',
  'inseam_left_cm',
  'inseam_right_cm',
  'torso_length_cm',
  'neck_to_hip_cm',
] as const

export type ApiMeasurementField = (typeof API_MEASUREMENT_FIELDS)[number]

/** Extended 7 fields — included when depth data exists (opt-in). */
export const API_EXTENDED_FIELDS = [
  'chest_depth_cm',
  'waist_depth_cm',
  'hip_depth_cm',
  'chest_width_cm',
  'waist_width_cm',
  'hip_width_cm',
  'shoulder_slope_deg',
] as const

export type ApiExtendedField = (typeof API_EXTENDED_FIELDS)[number]

const SUBMIT_TIMEOUT_MS = 15_000
const RETRY_DELAY_MS = 1_000
const RETRYABLE_STATUS_CODES = new Set([500, 502, 503, 504])

// ─── Types ───

export interface MeasurementApiPayload {
  session_id: string
  measurement_method: string
  accuracy_grade: string
  confidence_score: number
  // Core 11 fields
  shoulder_width_cm: number | null
  chest_circumference_cm: number | null
  waist_circumference_cm: number | null
  hip_circumference_cm: number | null
  height_cm: number | null
  arm_length_left_cm: number | null
  arm_length_right_cm: number | null
  inseam_left_cm: number | null
  inseam_right_cm: number | null
  torso_length_cm: number | null
  neck_to_hip_cm: number | null
  // Extended 7 fields (opt-in, present when depth data available)
  chest_depth_cm?: number | null
  waist_depth_cm?: number | null
  hip_depth_cm?: number | null
  chest_width_cm?: number | null
  waist_width_cm?: number | null
  hip_width_cm?: number | null
  shoulder_slope_deg?: number | null
}

export interface MeasurementApiResponse {
  id: string
  session_id: string
  measurement_method: string
  // Core 11
  shoulder_width_cm: number | null
  chest_circumference_cm: number | null
  waist_circumference_cm: number | null
  hip_circumference_cm: number | null
  height_cm: number | null
  arm_length_left_cm: number | null
  arm_length_right_cm: number | null
  inseam_left_cm: number | null
  inseam_right_cm: number | null
  torso_length_cm: number | null
  neck_to_hip_cm: number | null
  // Extended 7 (may be absent if backend doesn't support yet)
  chest_depth_cm?: number | null
  waist_depth_cm?: number | null
  hip_depth_cm?: number | null
  chest_width_cm?: number | null
  waist_width_cm?: number | null
  hip_width_cm?: number | null
  shoulder_slope_deg?: number | null
  // Meta
  accuracy_grade: string
  confidence_score: number
  created_at: string
}

export type SubmitErrorClass =
  | 'AUTH_FAILED'
  | 'CONSENT_REQUIRED'
  | 'VALIDATION_ERROR'
  | 'UNPROCESSABLE'
  | 'SESSION_NOT_FOUND'
  | 'SERVER_ERROR'
  | 'NETWORK_ERROR'

export interface MeasurementApiError {
  errorClass: SubmitErrorClass
  httpStatus: number | null
  message: string
  details?: unknown
}

export type SubmitResult =
  | { ok: true; data: MeasurementApiResponse }
  | { ok: false; error: MeasurementApiError }

// ─── Mapper ───

/**
 * Maps internal measurement_method to API-compatible value.
 * All methods are passed through directly (silhouette_depth included).
 */
export function mapMethodForApi(method: string | null): string {
  return method || MEASUREMENT_METHODS.user_input
}

/**
 * Rounds a measurement value to 1 decimal place, or null if invalid.
 */
function roundOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(value * 10) / 10
    : null
}

/**
 * Builds the API request payload from a MeasurementResult.
 * Core 11 fields are always included.
 * Extended 7 fields are included opt-in when any depth value is present.
 */
export function buildMeasurementPayload(
  result: MeasurementResult,
  sessionId: string,
): MeasurementApiPayload {
  const payload: MeasurementApiPayload = {
    session_id: sessionId,
    measurement_method: mapMethodForApi(result.measurement_method),
    accuracy_grade: result.accuracy_grade || 'estimate',
    confidence_score: Math.min(result.confidence_score ?? 0, CONFIDENCE_MAX),
    shoulder_width_cm: null,
    chest_circumference_cm: null,
    waist_circumference_cm: null,
    hip_circumference_cm: null,
    height_cm: null,
    arm_length_left_cm: null,
    arm_length_right_cm: null,
    inseam_left_cm: null,
    inseam_right_cm: null,
    torso_length_cm: null,
    neck_to_hip_cm: null,
  }

  // Core 11 fields
  for (const field of API_MEASUREMENT_FIELDS) {
    const value = result[field as keyof MeasurementResult]
    payload[field] = roundOrNull(value)
  }

  // Extended 7 fields — opt-in when any depth/width data exists
  const hasExtendedData = API_EXTENDED_FIELDS.some((field) => {
    const v = result[field as keyof MeasurementResult]
    return typeof v === 'number' && Number.isFinite(v) && v > 0
  })

  if (hasExtendedData) {
    for (const field of API_EXTENDED_FIELDS) {
      const value = result[field as keyof MeasurementResult]
      payload[field] = roundOrNull(value)
    }
  }

  return payload
}

// ─── Error classifier ───

export function classifyError(status: number | null): SubmitErrorClass {
  if (status === null) return 'NETWORK_ERROR'
  if (status === 401) return 'AUTH_FAILED'
  if (status === 403) return 'CONSENT_REQUIRED'
  if (status === 400) return 'VALIDATION_ERROR'
  if (status === 422) return 'UNPROCESSABLE'
  if (status === 404) return 'SESSION_NOT_FOUND'
  if (status >= 500) return 'SERVER_ERROR'
  return 'NETWORK_ERROR'
}

// ─── Submit ───

/**
 * Submits measurement to POST /api/v1/body-measurements.
 * - JWT Bearer auth
 * - AbortController 15s timeout
 * - 5xx auto-retry once (1s delay)
 */
export async function submitMeasurement(
  endpoint: string,
  payload: MeasurementApiPayload,
  token: string,
): Promise<SubmitResult> {
  const doFetch = async (): Promise<SubmitResult> => {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), SUBMIT_TIMEOUT_MS)

    try {
      const response = await fetch(`${endpoint}/api/v1/body-measurements`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      })

      clearTimeout(timeoutId)

      if (response.status === 201 || response.status === 200) {
        const data: MeasurementApiResponse = await response.json()
        return { ok: true, data }
      }

      let details: unknown = null
      try {
        details = await response.json()
      } catch {
        // ignore parse error
      }

      return {
        ok: false,
        error: {
          errorClass: classifyError(response.status),
          httpStatus: response.status,
          message: `HTTP ${response.status}`,
          details,
        },
      }
    } catch (err: unknown) {
      clearTimeout(timeoutId)
      const isAbort = err instanceof DOMException && err.name === 'AbortError'
      return {
        ok: false,
        error: {
          errorClass: 'NETWORK_ERROR',
          httpStatus: null,
          message: isAbort ? 'Request timed out (15s)' : String(err),
        },
      }
    }
  }

  const firstResult = await doFetch()

  // 5xx: retry once after 1s delay
  if (
    !firstResult.ok &&
    firstResult.error.httpStatus !== null &&
    RETRYABLE_STATUS_CODES.has(firstResult.error.httpStatus)
  ) {
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
    return doFetch()
  }

  return firstResult
}

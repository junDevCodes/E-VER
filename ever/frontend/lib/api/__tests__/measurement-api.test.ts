import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  API_MEASUREMENT_FIELDS,
  buildMeasurementPayload,
  classifyError,
  mapMethodForApi,
  submitMeasurement,
} from '../measurement-api'
import type { MeasurementApiPayload } from '../measurement-api'
import { CONFIDENCE_MAX, MEASUREMENT_METHODS, EXTENDED_MEASUREMENT_FIELDS } from '../../vision/body-measurement/constants'

// ─── Helpers ───

function makeResult(overrides: Record<string, unknown> = {}) {
  return {
    shoulder_width_cm: 44.2,
    chest_circumference_cm: 96.5,
    waist_circumference_cm: 80.3,
    hip_circumference_cm: 95.8,
    height_cm: 175.5,
    arm_length_left_cm: 60.2,
    arm_length_right_cm: 60.5,
    inseam_left_cm: 78.5,
    inseam_right_cm: 78.3,
    torso_length_cm: 42.8,
    neck_to_hip_cm: 58.1,
    // extended fields (should be excluded)
    chest_depth_cm: 20.0,
    waist_depth_cm: 18.0,
    hip_depth_cm: 22.0,
    chest_width_cm: 30.0,
    waist_width_cm: 25.0,
    hip_width_cm: 32.0,
    shoulder_slope_deg: 15.0,
    // metadata
    measurement_method: 'silhouette_bmi',
    accuracy_grade: 'standard',
    confidence_score: 0.92,
    timestamp_ms: 1000,
    ...overrides,
  } as any
}

const SESSION_ID = '880e8400-e29b-41d4-a716-446655440099'

// ─── mapMethodForApi ───

describe('mapMethodForApi', () => {
  it('maps silhouette_depth to silhouette_bmi', () => {
    expect(mapMethodForApi('silhouette_depth')).toBe('silhouette_bmi')
  })

  it('passes silhouette_bmi through', () => {
    expect(mapMethodForApi('silhouette_bmi')).toBe('silhouette_bmi')
  })

  it('passes keypoint through', () => {
    expect(mapMethodForApi('keypoint')).toBe('keypoint')
  })

  it('passes user_input through', () => {
    expect(mapMethodForApi('user_input')).toBe('user_input')
  })

  it('returns user_input for null', () => {
    expect(mapMethodForApi(null)).toBe('user_input')
  })
})

// ─── buildMeasurementPayload ───

describe('buildMeasurementPayload', () => {
  it('includes all 11 whitelisted fields', () => {
    const payload = buildMeasurementPayload(makeResult(), SESSION_ID)
    for (const field of API_MEASUREMENT_FIELDS) {
      expect(payload).toHaveProperty(field)
      expect(typeof payload[field]).toBe('number')
    }
  })

  it('excludes extended 7 fields', () => {
    const payload = buildMeasurementPayload(makeResult(), SESSION_ID) as any
    for (const field of EXTENDED_MEASUREMENT_FIELDS) {
      expect(payload[field]).toBeUndefined()
    }
  })

  it('excludes camera_distance_m and depth_model_version', () => {
    const result = makeResult({ camera_distance_m: 1.5, depth_model_version: 'v2.0' })
    const payload = buildMeasurementPayload(result, SESSION_ID) as any
    expect(payload.camera_distance_m).toBeUndefined()
    expect(payload.depth_model_version).toBeUndefined()
  })

  it('maps silhouette_depth to silhouette_bmi', () => {
    const result = makeResult({ measurement_method: 'silhouette_depth' })
    const payload = buildMeasurementPayload(result, SESSION_ID)
    expect(payload.measurement_method).toBe('silhouette_bmi')
  })

  it('clamps confidence_score to CONFIDENCE_MAX', () => {
    const result = makeResult({ confidence_score: 1.5 })
    const payload = buildMeasurementPayload(result, SESSION_ID)
    expect(payload.confidence_score).toBe(CONFIDENCE_MAX)
  })

  it('uses CONFIDENCE_MAX constant (no magic number)', () => {
    expect(CONFIDENCE_MAX).toBe(0.99)
  })

  it('rounds measurement values to 1 decimal', () => {
    const result = makeResult({ shoulder_width_cm: 44.256789 })
    const payload = buildMeasurementPayload(result, SESSION_ID)
    expect(payload.shoulder_width_cm).toBe(44.3)
  })

  it('sets null for NaN/Infinity values', () => {
    const result = makeResult({ shoulder_width_cm: NaN, chest_circumference_cm: Infinity })
    const payload = buildMeasurementPayload(result, SESSION_ID)
    expect(payload.shoulder_width_cm).toBeNull()
    expect(payload.chest_circumference_cm).toBeNull()
  })

  it('includes session_id', () => {
    const payload = buildMeasurementPayload(makeResult(), SESSION_ID)
    expect(payload.session_id).toBe(SESSION_ID)
  })

  it('defaults accuracy_grade to estimate', () => {
    const result = makeResult({ accuracy_grade: null })
    const payload = buildMeasurementPayload(result, SESSION_ID)
    expect(payload.accuracy_grade).toBe('estimate')
  })
})

// ─── classifyError ───

describe('classifyError', () => {
  it('classifies 401 as AUTH_FAILED', () => {
    expect(classifyError(401)).toBe('AUTH_FAILED')
  })

  it('classifies 403 as CONSENT_REQUIRED', () => {
    expect(classifyError(403)).toBe('CONSENT_REQUIRED')
  })

  it('classifies 400 as VALIDATION_ERROR', () => {
    expect(classifyError(400)).toBe('VALIDATION_ERROR')
  })

  it('classifies 422 as UNPROCESSABLE', () => {
    expect(classifyError(422)).toBe('UNPROCESSABLE')
  })

  it('classifies 404 as SESSION_NOT_FOUND', () => {
    expect(classifyError(404)).toBe('SESSION_NOT_FOUND')
  })

  it('classifies 500 as SERVER_ERROR', () => {
    expect(classifyError(500)).toBe('SERVER_ERROR')
  })

  it('classifies 502 as SERVER_ERROR', () => {
    expect(classifyError(502)).toBe('SERVER_ERROR')
  })

  it('classifies null as NETWORK_ERROR', () => {
    expect(classifyError(null)).toBe('NETWORK_ERROR')
  })
})

// ─── submitMeasurement ───

describe('submitMeasurement', () => {
  const mockPayload: MeasurementApiPayload = {
    session_id: SESSION_ID,
    measurement_method: 'silhouette_bmi',
    accuracy_grade: 'standard',
    confidence_score: 0.92,
    shoulder_width_cm: 44.2,
    chest_circumference_cm: 96.5,
    waist_circumference_cm: 80.3,
    hip_circumference_cm: 95.8,
    height_cm: 175.5,
    arm_length_left_cm: 60.2,
    arm_length_right_cm: 60.5,
    inseam_left_cm: 78.5,
    inseam_right_cm: 78.3,
    torso_length_cm: 42.8,
    neck_to_hip_cm: 58.1,
  }

  const mockResponse = {
    id: '990e8400-e29b-41d4-a716-446655440001',
    ...mockPayload,
    created_at: '2026-03-01T10:00:00Z',
  }

  let originalFetch: typeof globalThis.fetch

  beforeEach(() => {
    originalFetch = globalThis.fetch
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('returns ok on 201', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      status: 201,
      json: () => Promise.resolve(mockResponse),
    })

    const result = await submitMeasurement('https://api.example.com', mockPayload, 'token123')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.id).toBe(mockResponse.id)
    }
  })

  it('sends Authorization Bearer header', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      status: 201,
      json: () => Promise.resolve(mockResponse),
    })

    await submitMeasurement('https://api.example.com', mockPayload, 'my-jwt-token')
    const call = (globalThis.fetch as any).mock.calls[0]
    expect(call[1].headers.Authorization).toBe('Bearer my-jwt-token')
  })

  it('classifies 401 as AUTH_FAILED', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      status: 401,
      json: () => Promise.resolve({ detail: 'Unauthorized' }),
    })

    const result = await submitMeasurement('https://api.example.com', mockPayload, 'bad-token')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.errorClass).toBe('AUTH_FAILED')
      expect(result.error.httpStatus).toBe(401)
    }
  })

  it('retries once on 500', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ status: 500, json: () => Promise.resolve({}) })
      .mockResolvedValueOnce({ status: 201, json: () => Promise.resolve(mockResponse) })
    globalThis.fetch = fetchMock

    const result = await submitMeasurement('https://api.example.com', mockPayload, 'token')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(result.ok).toBe(true)
  })

  it('does not retry on 400', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 400,
      json: () => Promise.resolve({ detail: 'Bad request' }),
    })
    globalThis.fetch = fetchMock

    const result = await submitMeasurement('https://api.example.com', mockPayload, 'token')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(result.ok).toBe(false)
  })

  it('handles network error', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Network failure'))

    const result = await submitMeasurement('https://api.example.com', mockPayload, 'token')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.errorClass).toBe('NETWORK_ERROR')
      expect(result.error.httpStatus).toBeNull()
    }
  })
})

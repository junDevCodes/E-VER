/**
 * 상품 상세 / 변형 관리 API 클라이언트 테스트.
 *
 * Feature: 상품 상세 조회 및 변형 관리
 *   Scenario: 상품 상세를 조회하면 실제 API 변형 목록을 반환한다
 *     Given 인증된 상태
 *     When 상품 상세 API를 호출
 *     Then 백엔드에서 반환된 variants를 포함해야 한다
 *     And localStorage를 사용하지 않아야 한다
 *
 *   Scenario: 변형을 생성하면 백엔드 API를 호출한다
 *     Given 인증된 관리자 상태
 *     When 색상, 사이즈, 핏 타입, 실측 치수를 전달하여 변형 생성 API를 호출
 *     Then POST /garment/{id}/variants로 요청이 전송되어야 한다
 *
 *   Scenario: 변형을 삭제하면 백엔드 API를 호출한다
 *     Given 인증된 관리자 상태
 *     When 변형 삭제 API를 호출
 *     Then DELETE /garment/{id}/variants/{variantId}로 요청이 전송되어야 한다
 *
 *   Scenario: 변형을 수정하면 백엔드 API를 호출한다
 *     Given 인증된 관리자 상태
 *     When 변형 수정 API를 호출
 *     Then PUT /garment/{id}/variants/{variantId}로 요청이 전송되어야 한다
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockGet = vi.fn()
const mockPost = vi.fn()
const mockPut = vi.fn()
const mockDelete = vi.fn()

vi.mock('../src/api/client', () => ({
  apiClient: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
    put: (...args: unknown[]) => mockPut(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}))

import * as garmentsApi from '../src/api/garments'
import type { VariantCreatePayload } from '../src/types/garment'

const sampleDetailResponse = {
  id: 'g-1',
  name: '테스트 셔츠',
  description: '테스트용',
  category: 'top',
  occlusion_hint: null,
  asset_status: 'ready',
  thumbnail_url: '/static/uploads/test.png',
  model_url: '/static/rigged/test.glb',
  material: '면 100%',
  price: '39000',
  external_url: null,
  brand_id: 'b-1',
  is_active: true,
  created_at: '2026-03-17T00:00:00Z',
  updated_at: '2026-03-17T00:00:00Z',
  brand: { id: 'b-1', name: '테스트 브랜드', logo_url: null, website_url: null },
  images: [],
  variants: [
    {
      id: 'v-1',
      color: '화이트',
      pattern: 'solid',
      is_default: true,
      model_url: null,
      size: 'M',
      fit_type: 'regular',
      shoulder_width_cm: 44.0,
      chest_cm: 98.0,
      total_length_cm: 70.0,
      waist_cm: null,
      hip_cm: null,
      sleeve_length_cm: 60.0,
      inseam_cm: null,
      rise_cm: null,
    },
  ],
}

describe('상품 상세 API (실제 API 기반)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('상세 조회 시 백엔드 variants를 사용해야 한다', async () => {
    mockGet.mockResolvedValue({ data: sampleDetailResponse })

    const detail = await garmentsApi.get('g-1')

    expect(mockGet).toHaveBeenCalledWith('/api/v1/garment/g-1')
    expect(detail.variants).toHaveLength(1)
    expect(detail.variants[0].color).toBe('화이트')
    expect(detail.variants[0].pattern).toBe('solid')
    expect(detail.variants[0].size).toBe('M')
    expect(detail.variants[0].fitType).toBe('regular')
    expect(detail.variants[0].shoulderWidthCm).toBe(44.0)
    expect(detail.variants[0].chestCm).toBe(98.0)
    expect(detail.variants[0].isDefault).toBe(true)
  })

  it('변형 생성 시 POST API를 호출해야 한다', async () => {
    mockPost.mockResolvedValue({
      data: {
        id: 'v-2',
        color: '블랙',
        pattern: 'solid',
        is_default: false,
        model_url: null,
        size: 'L',
        fit_type: 'regular',
        shoulder_width_cm: 46.0,
        chest_cm: 102.0,
        total_length_cm: 72.0,
        waist_cm: null,
        hip_cm: null,
        sleeve_length_cm: 62.0,
        inseam_cm: null,
        rise_cm: null,
      },
    })

    const payload: VariantCreatePayload = {
      color: '블랙',
      pattern: 'solid',
      size: 'L',
      fitType: 'regular',
      isDefault: false,
      shoulderWidthCm: 46.0,
      chestCm: 102.0,
      totalLengthCm: 72.0,
      waistCm: null,
      hipCm: null,
      sleeveLengthCm: 62.0,
      inseamCm: null,
      riseCm: null,
    }

    const result = await garmentsApi.createVariant('g-1', payload)

    expect(mockPost).toHaveBeenCalledWith('/api/v1/garment/g-1/variants', {
      color: '블랙',
      pattern: 'solid',
      size: 'L',
      fit_type: 'regular',
      is_default: false,
      shoulder_width_cm: 46.0,
      chest_cm: 102.0,
      total_length_cm: 72.0,
      waist_cm: null,
      hip_cm: null,
      sleeve_length_cm: 62.0,
      inseam_cm: null,
      rise_cm: null,
    })
    expect(result.id).toBe('v-2')
    expect(result.color).toBe('블랙')
  })

  it('변형 삭제 시 DELETE API를 호출해야 한다', async () => {
    mockDelete.mockResolvedValue({ status: 204 })

    await garmentsApi.deleteVariant('g-1', 'v-1')

    expect(mockDelete).toHaveBeenCalledWith('/api/v1/garment/g-1/variants/v-1')
  })

  it('변형 수정 시 PUT API를 호출해야 한다', async () => {
    mockPut.mockResolvedValue({
      data: {
        id: 'v-1',
        color: '화이트',
        pattern: 'solid',
        is_default: true,
        model_url: null,
        size: 'M',
        fit_type: 'regular',
        shoulder_width_cm: 44.0,
        chest_cm: 98.0,
        total_length_cm: 70.0,
        waist_cm: null,
        hip_cm: null,
        sleeve_length_cm: 60.0,
        inseam_cm: null,
        rise_cm: null,
      },
    })

    const result = await garmentsApi.updateVariant('g-1', 'v-1', { isDefault: true })

    expect(mockPut).toHaveBeenCalledWith('/api/v1/garment/g-1/variants/v-1', {
      is_default: true,
    })
    expect(result.isDefault).toBe(true)
  })
})

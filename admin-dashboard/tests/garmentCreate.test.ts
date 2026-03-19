/**
 * 상품 생성 API 클라이언트 테스트.
 *
 * Feature: 상품 생성
 *   Scenario: 관리자가 기본 정보로 상품을 생성한다
 *     Given 인증된 관리자 상태
 *     When 브랜드, 이름, 카테고리, 이미지를 포함하여 생성 API를 호출
 *     Then FormData에 필수 필드가 포함되어야 한다
 *     And 생성된 상품 ID와 파이프라인 상태를 반환해야 한다
 *
 *   Scenario: 관리자가 확장 정보로 상품을 생성한다
 *     Given 인증된 관리자 상태
 *     When 소재, 가격, 외부 링크를 포함하여 생성 API를 호출
 *     Then FormData에 확장 필드가 포함되어야 한다
 *
 *   Scenario: 선택적 필드가 비어있으면 FormData에 포함하지 않는다
 *     Given 인증된 관리자 상태
 *     When 소재와 가격 없이 생성 API를 호출
 *     Then FormData에 material, price, external_url이 포함되지 않아야 한다
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockPost = vi.fn()

vi.mock('../src/api/client', () => ({
  apiClient: {
    get: vi.fn(),
    post: (...args: unknown[]) => mockPost(...args),
    put: vi.fn(),
    delete: vi.fn(),
  },
}))

import * as garmentsApi from '../src/api/garments'
import type { GarmentCreatePayload } from '../src/types/garment'

describe('상품 생성 API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('필수 필드만 포함된 FormData로 상품을 생성해야 한다', async () => {
    const mockFile = new File(['image-data'], 'test.png', { type: 'image/png' })
    mockPost.mockResolvedValue({
      data: { id: 'garment-1', asset_status: 'rigging_pending' },
    })

    const payload: GarmentCreatePayload = {
      brandId: 'brand-1',
      name: '테스트 셔츠',
      category: 'top',
      occlusionHint: null,
      description: '테스트 설명',
      image: mockFile,
      material: '',
      price: '',
      externalUrl: '',
    }

    const result = await garmentsApi.create(payload)

    expect(mockPost).toHaveBeenCalledOnce()
    const [url, formData] = mockPost.mock.calls[0] as [string, FormData]
    expect(url).toBe('/api/v1/garment/upload')
    expect(formData).toBeInstanceOf(FormData)
    expect(formData.get('brand_id')).toBe('brand-1')
    expect(formData.get('name')).toBe('테스트 셔츠')
    expect(formData.get('category')).toBe('top')
    expect(formData.get('description')).toBe('테스트 설명')
    expect(formData.get('image')).toBe(mockFile)

    // 빈 문자열 필드는 전송하지 않아야 한다
    expect(formData.has('material')).toBe(false)
    expect(formData.has('price')).toBe(false)
    expect(formData.has('external_url')).toBe(false)
    expect(formData.has('occlusion_hint')).toBe(false)

    expect(result).toEqual({ id: 'garment-1', stage: 'rigging_pending' })
  })

  it('확장 필드를 포함한 FormData로 상품을 생성해야 한다', async () => {
    mockPost.mockResolvedValue({
      data: { id: 'garment-2', asset_status: 'rigging_pending' },
    })

    const payload: GarmentCreatePayload = {
      brandId: 'brand-1',
      name: '프리미엄 자켓',
      category: 'outer',
      occlusionHint: 'hooded_outer',
      description: '고급 소재 자켓',
      image: null,
      material: '울 80%, 폴리에스터 20%',
      price: '129000',
      externalUrl: 'https://shop.example.com/jacket-1',
    }

    await garmentsApi.create(payload)

    const [, formData] = mockPost.mock.calls[0] as [string, FormData]
    expect(formData.get('material')).toBe('울 80%, 폴리에스터 20%')
    expect(formData.get('price')).toBe('129000')
    expect(formData.get('external_url')).toBe('https://shop.example.com/jacket-1')
    expect(formData.get('occlusion_hint')).toBe('hooded_outer')

    // 이미지가 없으면 image 필드 미전송
    expect(formData.has('image')).toBe(false)
  })

  it('파이프라인 상태를 정상 폴링해야 한다', async () => {
    mockPost.mockImplementation(async () => ({
      data: { id: 'garment-3', asset_status: 'rigging_pending' },
    }))

    const payload: GarmentCreatePayload = {
      brandId: 'brand-1',
      name: '기본 티셔츠',
      category: 'top',
      occlusionHint: null,
      description: '',
      image: null,
      material: '',
      price: '',
      externalUrl: '',
    }

    const result = await garmentsApi.create(payload)
    expect(result.id).toBe('garment-3')
    expect(result.stage).toBe('rigging_pending')
  })
})

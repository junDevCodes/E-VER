/**
 * 상품 이미지 관리 API 클라이언트 테스트.
 *
 * Feature: 상품 이미지 관리
 *   Scenario: 상품에 이미지를 업로드한다
 *     Given 인증된 관리자 상태
 *     When 이미지 파일과 image_type을 전달하여 업로드 API를 호출
 *     Then POST /garment/{id}/images로 FormData 요청이 전송되어야 한다
 *     And 업로드된 이미지 목록을 반환해야 한다
 *
 *   Scenario: 이미지의 대표 이미지 상태를 변경한다
 *     Given 인증된 관리자 상태
 *     When is_primary=true로 이미지 수정 API를 호출
 *     Then PUT /garment/{id}/images/{imageId}로 요청이 전송되어야 한다
 *
 *   Scenario: 이미지의 정렬 순서를 변경한다
 *     Given 인증된 관리자 상태
 *     When sort_order를 변경하여 이미지 수정 API를 호출
 *     Then PUT 요청에 sort_order가 포함되어야 한다
 *
 *   Scenario: 이미지를 삭제한다
 *     Given 인증된 관리자 상태
 *     When 이미지 삭제 API를 호출
 *     Then DELETE /garment/{id}/images/{imageId}로 요청이 전송되어야 한다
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

describe('상품 이미지 관리 API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('이미지 업로드 시 FormData로 POST 요청을 보내야 한다', async () => {
    const mockFile = new File(['image-data'], 'front.png', { type: 'image/png' })
    mockPost.mockResolvedValue({
      data: [
        {
          id: 'img-1',
          image_url: '/static/uploads/front.png',
          image_type: 'front',
          sort_order: 0,
          is_primary: true,
        },
      ],
    })

    const result = await garmentsApi.uploadImages('g-1', [mockFile], 'front')

    expect(mockPost).toHaveBeenCalledOnce()
    const [url, formData] = mockPost.mock.calls[0] as [string, FormData]
    expect(url).toBe('/api/v1/garment/g-1/images')
    expect(formData).toBeInstanceOf(FormData)
    expect(formData.get('image_type')).toBe('front')
    expect(formData.getAll('files')).toHaveLength(1)
    expect(result).toHaveLength(1)
    expect(result[0].id).toBe('img-1')
    expect(result[0].isPrimary).toBe(true)
  })

  it('대표 이미지 지정 시 PUT 요청을 보내야 한다', async () => {
    mockPut.mockResolvedValue({
      data: {
        id: 'img-1',
        image_url: '/static/uploads/front.png',
        image_type: 'front',
        sort_order: 0,
        is_primary: true,
      },
    })

    const result = await garmentsApi.updateImage('g-1', 'img-1', { isPrimary: true })

    expect(mockPut).toHaveBeenCalledWith('/api/v1/garment/g-1/images/img-1', {
      is_primary: true,
    })
    expect(result.isPrimary).toBe(true)
  })

  it('정렬 순서 변경 시 PUT 요청에 sort_order가 포함되어야 한다', async () => {
    mockPut.mockResolvedValue({
      data: {
        id: 'img-1',
        image_url: '/static/uploads/front.png',
        image_type: 'front',
        sort_order: 2,
        is_primary: false,
      },
    })

    const result = await garmentsApi.updateImage('g-1', 'img-1', { sortOrder: 2 })

    expect(mockPut).toHaveBeenCalledWith('/api/v1/garment/g-1/images/img-1', {
      sort_order: 2,
    })
    expect(result.sortOrder).toBe(2)
  })

  it('이미지 삭제 시 DELETE 요청을 보내야 한다', async () => {
    mockDelete.mockResolvedValue({ status: 204 })

    await garmentsApi.deleteImage('g-1', 'img-1')

    expect(mockDelete).toHaveBeenCalledWith('/api/v1/garment/g-1/images/img-1')
  })
})

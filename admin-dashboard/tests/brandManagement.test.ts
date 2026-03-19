/**
 * 브랜드 관리 API 클라이언트 테스트.
 *
 * Feature: 브랜드 관리
 *   Scenario: 관리자가 브랜드 목록을 조회한다
 *     Given 인증된 상태
 *     When 브랜드 목록 API를 호출
 *     Then 페이지네이션된 브랜드 목록을 반환해야 한다
 *
 *   Scenario: 관리자가 브랜드를 생성한다
 *     Given 관리자 권한으로 인증된 상태
 *     When 브랜드명과 선택 필드를 전달하여 생성 API를 호출
 *     Then 생성된 브랜드 정보를 반환해야 한다
 *
 *   Scenario: 관리자가 브랜드를 수정한다
 *     Given 관리자 권한으로 인증된 상태
 *     When 변경할 필드와 브랜드 ID를 전달하여 수정 API를 호출
 *     Then 수정된 브랜드 정보를 반환해야 한다
 *
 *   Scenario: 관리자가 브랜드를 비활성화한다
 *     Given 관리자 권한으로 인증된 상태
 *     When 브랜드 ID로 삭제 API를 호출
 *     Then 브랜드가 소프트 삭제(비활성화)되어야 한다
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Brand, BrandListResponse } from '../src/types/brand'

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

import * as brandsApi from '../src/api/brands'

const sampleBrand: Brand = {
  id: 'b-1',
  name: '테스트 브랜드',
  logo_url: null,
  website_url: 'https://example.com',
  contact_email: 'contact@example.com',
  is_active: true,
  created_at: '2026-03-17T00:00:00Z',
  updated_at: '2026-03-17T00:00:00Z',
}

describe('브랜드 관리 API', () => {
  beforeEach(() => {
    mockGet.mockReset()
    mockPost.mockReset()
    mockPut.mockReset()
    mockDelete.mockReset()
  })

  it('브랜드 목록 조회 시 페이지네이션 응답을 반환해야 한다', async () => {
    const listResponse: BrandListResponse = {
      items: [sampleBrand],
      total: 1,
      page: 1,
      per_page: 20,
    }
    mockGet.mockResolvedValue({ data: listResponse })

    const result = await brandsApi.list({ page: 1, per_page: 20 })

    expect(mockGet).toHaveBeenCalledWith('/api/v1/brands', { params: { page: 1, per_page: 20 } })
    expect(result.items).toHaveLength(1)
    expect(result.items[0].name).toBe('테스트 브랜드')
  })

  it('브랜드 상세 조회 시 브랜드 정보를 반환해야 한다', async () => {
    mockGet.mockResolvedValue({ data: sampleBrand })

    const result = await brandsApi.get('b-1')

    expect(mockGet).toHaveBeenCalledWith('/api/v1/brands/b-1')
    expect(result.id).toBe('b-1')
    expect(result.name).toBe('테스트 브랜드')
  })

  it('브랜드 생성 시 필수 필드를 전달하고 생성된 브랜드를 반환해야 한다', async () => {
    mockPost.mockResolvedValue({ data: sampleBrand })

    const result = await brandsApi.create({
      name: '테스트 브랜드',
      website_url: 'https://example.com',
      contact_email: 'contact@example.com',
    })

    expect(mockPost).toHaveBeenCalledWith('/api/v1/brands', {
      name: '테스트 브랜드',
      website_url: 'https://example.com',
      contact_email: 'contact@example.com',
    })
    expect(result.name).toBe('테스트 브랜드')
  })

  it('브랜드 수정 시 변경된 필드만 전달해야 한다', async () => {
    const updatedBrand: Brand = { ...sampleBrand, name: '수정된 브랜드' }
    mockPut.mockResolvedValue({ data: updatedBrand })

    const result = await brandsApi.update('b-1', { name: '수정된 브랜드' })

    expect(mockPut).toHaveBeenCalledWith('/api/v1/brands/b-1', { name: '수정된 브랜드' })
    expect(result.name).toBe('수정된 브랜드')
  })

  it('브랜드 비활성화 시 DELETE 요청을 보내야 한다', async () => {
    mockDelete.mockResolvedValue({ data: null })

    await brandsApi.remove('b-1')

    expect(mockDelete).toHaveBeenCalledWith('/api/v1/brands/b-1')
  })

  it('검색어를 전달하면 파라미터에 포함되어야 한다', async () => {
    const listResponse: BrandListResponse = { items: [], total: 0, page: 1, per_page: 20 }
    mockGet.mockResolvedValue({ data: listResponse })

    await brandsApi.list({ search: '나이키' })

    expect(mockGet).toHaveBeenCalledWith('/api/v1/brands', { params: { search: '나이키' } })
  })
})

// 브랜드 API 클라이언트

import type { Brand, BrandCreatePayload, BrandListResponse, BrandUpdatePayload } from '../types/brand'
import { apiClient } from './client'

/** 브랜드 목록을 조회한다. */
export async function list(params?: { page?: number; per_page?: number; search?: string }): Promise<BrandListResponse> {
  const response = await apiClient.get<BrandListResponse>('/api/v1/brands', { params })
  return response.data
}

/** 브랜드 상세를 조회한다. */
export async function get(brandId: string): Promise<Brand> {
  const response = await apiClient.get<Brand>(`/api/v1/brands/${brandId}`)
  return response.data
}

/** 브랜드를 생성한다. (관리자 전용) */
export async function create(payload: BrandCreatePayload): Promise<Brand> {
  const response = await apiClient.post<Brand>('/api/v1/brands', payload)
  return response.data
}

/** 브랜드를 수정한다. (관리자 전용) */
export async function update(brandId: string, payload: BrandUpdatePayload): Promise<Brand> {
  const response = await apiClient.put<Brand>(`/api/v1/brands/${brandId}`, payload)
  return response.data
}

/** 브랜드를 비활성화한다. (관리자 전용, 소프트 삭제) */
export async function remove(brandId: string): Promise<void> {
  await apiClient.delete(`/api/v1/brands/${brandId}`)
}

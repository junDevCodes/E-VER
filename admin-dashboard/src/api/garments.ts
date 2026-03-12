import type {
  GarmentCreatePayload,
  GarmentDetail,
  GarmentDetailResponse,
  GarmentListItem,
  GarmentListResponse,
  GarmentResponse,
  PipelineStatus,
} from '../types/garment'

import {
  createVariant,
  deleteVariant,
  getCategoryMap,
  listVariants,
  saveCategory,
  updateVariant,
} from '../lib/garmentLocalData'
import { apiClient } from './client'

function mapGarment(item: GarmentResponse): GarmentListItem {
  const categoryMap = getCategoryMap()

  return {
    id: item.id,
    name: item.name,
    description: item.description ?? '',
    category: categoryMap[item.id] ?? 'uncategorized',
    stage: item.stage,
    originalImageUrl: item.original_image_url,
    glbUrl: item.glb_url,
    riggedGlbUrl: item.rigged_glb_url,
    createdAt: item.created_at,
    updatedAt: item.updated_at,
    variantCount: listVariants(item.id).length,
  }
}

export async function list(): Promise<GarmentListResponse> {
  const response = await apiClient.get<{ items: GarmentResponse[]; total: number }>('/api/v1/garment/')
  const items = response.data.items.map(mapGarment)

  return {
    items,
    total: response.data.total,
  }
}

export async function get(id: string): Promise<GarmentDetail> {
  const response = await apiClient.get<GarmentDetailResponse>(`/api/v1/garment/${id}`)
  const garment = mapGarment(response.data)

  return {
    ...garment,
    variants: listVariants(id),
  }
}

export async function create(payload: GarmentCreatePayload): Promise<{ id: string; stage: GarmentDetail['stage'] }> {
  const formData = new FormData()
  formData.append('name', payload.name)
  formData.append('description', payload.description)

  if (payload.image !== null) {
    formData.append('image', payload.image)
  }

  const response = await apiClient.post<{ id: string; stage: GarmentDetail['stage'] }>('/api/v1/garment/upload', formData)
  saveCategory(response.data.id, payload.category)

  return response.data
}

export async function updateStage(id: string, useBlender: boolean): Promise<{ status: string; message: string }> {
  const response = await apiClient.post<{ status: string; message: string }>(`/api/v1/garment/${id}/rig`, {
    use_blender: useBlender,
  })

  return response.data
}

export async function getPipelineStatus(id: string): Promise<PipelineStatus> {
  const response = await apiClient.get<PipelineStatus>(`/api/v1/garment/${id}/status`)
  return response.data
}

export const variantRepository = {
  list: listVariants,
  create: createVariant,
  update: updateVariant,
  delete: deleteVariant,
}

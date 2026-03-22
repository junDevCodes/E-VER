import type {
  GarmentCreatePayload,
  GarmentDetail,
  GarmentDetailApiResponse,
  GarmentImage,
  GarmentImageResponse,
  GarmentListItem,
  GarmentListResponse,
  GarmentResponse,
  GarmentVariant,
  GarmentVariantResponse,
  ImageUpdatePayload,
  PipelineStatus,
  VariantCreatePayload,
  VariantUpdatePayload,
} from '../types/garment'

import { apiClient } from './client'

// ── 유틸리티 ──

function normalizeStage(stage?: string | null): GarmentDetail['stage'] {
  switch (stage) {
    case 'uploaded':
    case 'trellis_pending':
    case 'trellis_complete':
    case 'rigging_pending':
    case 'rigging_in_progress':
    case 'rigging_complete':
    case 'rigging_failed':
    case 'rigging_fallback':
    case 'ready':
      return stage
    default:
      return 'uploaded'
  }
}

/** 백엔드 image 응답을 프론트엔드 camelCase 구조로 변환 */
function mapImage(img: GarmentImageResponse): GarmentImage {
  return {
    id: img.id,
    imageUrl: img.image_url,
    imageType: img.image_type,
    sortOrder: img.sort_order,
    isPrimary: img.is_primary,
  }
}

/** 백엔드 variant 응답을 프론트엔드 camelCase 구조로 변환 */
function mapVariant(v: GarmentVariantResponse): GarmentVariant {
  return {
    id: v.id,
    color: v.color,
    pattern: v.pattern,
    isDefault: v.is_default,
    modelUrl: v.model_url,
    size: v.size,
    fitType: v.fit_type,
    shoulderWidthCm: v.shoulder_width_cm,
    chestCm: v.chest_cm,
    totalLengthCm: v.total_length_cm,
    waistCm: v.waist_cm,
    hipCm: v.hip_cm,
    sleeveLengthCm: v.sleeve_length_cm,
    inseamCm: v.inseam_cm,
    riseCm: v.rise_cm,
  }
}

function mapGarmentListItem(item: GarmentResponse, variantCount: number = 0): GarmentListItem {
  return {
    id: item.id,
    name: item.name,
    description: item.description ?? '',
    category: item.category ?? 'uncategorized',
    occlusionHint: item.occlusion_hint ?? null,
    stage: normalizeStage(item.asset_status),
    originalImageUrl: item.thumbnail_url,
    glbUrl: item.model_url,
    riggedGlbUrl: item.model_url,
    createdAt: item.created_at,
    updatedAt: item.updated_at,
    variantCount,
  }
}

// ── 의류 CRUD ──

export async function list(): Promise<GarmentListResponse> {
  const response = await apiClient.get<{ items: GarmentResponse[]; total: number }>('/api/v1/garment/')
  const items = response.data.items.map((item) => mapGarmentListItem(item))

  return {
    items,
    total: response.data.total,
  }
}

export async function get(id: string): Promise<GarmentDetail> {
  const response = await apiClient.get<GarmentDetailApiResponse>(`/api/v1/garment/${id}`)
  const data = response.data
  const listItem = mapGarmentListItem(data, data.variants?.length ?? 0)
  const variants = (data.variants ?? []).map(mapVariant)

  return {
    ...listItem,
    variantCount: variants.length,
    material: data.material ?? null,
    price: data.price ?? null,
    externalUrl: data.external_url ?? null,
    brandName: data.brand?.name ?? null,
    images: (data.images ?? []).map(mapImage),
    variants,
  }
}

export async function create(payload: GarmentCreatePayload): Promise<{ id: string; stage: GarmentDetail['stage'] }> {
  const formData = new FormData()
  formData.append('brand_id', payload.brandId)
  formData.append('name', payload.name)
  formData.append('category', payload.category)
  formData.append('description', payload.description)

  if (payload.occlusionHint !== null) {
    formData.append('occlusion_hint', payload.occlusionHint)
  }

  if (payload.material.trim()) {
    formData.append('material', payload.material.trim())
  }

  if (payload.price.trim()) {
    formData.append('price', payload.price.trim())
  }

  if (payload.externalUrl.trim()) {
    formData.append('external_url', payload.externalUrl.trim())
  }

  if (payload.image !== null) {
    formData.append('image', payload.image)
  }

  const response = await apiClient.post<{ id: string; asset_status: string }>('/api/v1/garment/upload', formData)

  return {
    id: response.data.id,
    stage: normalizeStage(response.data.asset_status),
  }
}

export async function updateStage(id: string, useBlender: boolean): Promise<{ status: string; message: string }> {
  const response = await apiClient.post<{ status: string; message: string }>(`/api/v1/garment/${id}/rig`, {
    use_blender: useBlender,
  })

  return response.data
}

export async function getPipelineStatus(id: string): Promise<PipelineStatus> {
  const response = await apiClient.get<{
    garment_id: string
    asset_status: string
    progress: number
    message: string
  }>(`/api/v1/garment/${id}/status`)

  return {
    garment_id: response.data.garment_id,
    stage: normalizeStage(response.data.asset_status),
    progress: response.data.progress,
    message: response.data.message,
  }
}

// ── 변형(variant) CRUD ── 실제 API 기반 ──

export async function createVariant(garmentId: string, payload: VariantCreatePayload): Promise<GarmentVariant> {
  const response = await apiClient.post<GarmentVariantResponse>(
    `/api/v1/garment/${garmentId}/variants`,
    {
      color: payload.color,
      pattern: payload.pattern,
      size: payload.size,
      fit_type: payload.fitType,
      is_default: payload.isDefault,
      shoulder_width_cm: payload.shoulderWidthCm,
      chest_cm: payload.chestCm,
      total_length_cm: payload.totalLengthCm,
      waist_cm: payload.waistCm,
      hip_cm: payload.hipCm,
      sleeve_length_cm: payload.sleeveLengthCm,
      inseam_cm: payload.inseamCm,
      rise_cm: payload.riseCm,
    },
  )

  return mapVariant(response.data)
}

export async function updateVariant(
  garmentId: string,
  variantId: string,
  payload: VariantUpdatePayload,
): Promise<GarmentVariant> {
  // camelCase → snake_case 변환, undefined 필드는 전송하지 않음
  const body: Record<string, unknown> = {}

  if (payload.color !== undefined) body.color = payload.color
  if (payload.pattern !== undefined) body.pattern = payload.pattern
  if (payload.size !== undefined) body.size = payload.size
  if (payload.fitType !== undefined) body.fit_type = payload.fitType
  if (payload.isDefault !== undefined) body.is_default = payload.isDefault
  if (payload.shoulderWidthCm !== undefined) body.shoulder_width_cm = payload.shoulderWidthCm
  if (payload.chestCm !== undefined) body.chest_cm = payload.chestCm
  if (payload.totalLengthCm !== undefined) body.total_length_cm = payload.totalLengthCm
  if (payload.waistCm !== undefined) body.waist_cm = payload.waistCm
  if (payload.hipCm !== undefined) body.hip_cm = payload.hipCm
  if (payload.sleeveLengthCm !== undefined) body.sleeve_length_cm = payload.sleeveLengthCm
  if (payload.inseamCm !== undefined) body.inseam_cm = payload.inseamCm
  if (payload.riseCm !== undefined) body.rise_cm = payload.riseCm

  const response = await apiClient.put<GarmentVariantResponse>(
    `/api/v1/garment/${garmentId}/variants/${variantId}`,
    body,
  )

  return mapVariant(response.data)
}

export async function deleteVariant(garmentId: string, variantId: string): Promise<void> {
  await apiClient.delete(`/api/v1/garment/${garmentId}/variants/${variantId}`)
}

// ── 이미지 CRUD ── 실제 API 기반 ──

export async function uploadImages(
  garmentId: string,
  files: File[],
  imageType: string,
): Promise<GarmentImage[]> {
  const formData = new FormData()
  formData.append('image_type', imageType)
  for (const file of files) {
    formData.append('files', file)
  }

  const response = await apiClient.post<GarmentImageResponse[]>(
    `/api/v1/garment/${garmentId}/images`,
    formData,
  )

  return response.data.map(mapImage)
}

export async function updateImage(
  garmentId: string,
  imageId: string,
  payload: ImageUpdatePayload,
): Promise<GarmentImage> {
  const body: Record<string, unknown> = {}
  if (payload.sortOrder !== undefined) body.sort_order = payload.sortOrder
  if (payload.isPrimary !== undefined) body.is_primary = payload.isPrimary

  const response = await apiClient.put<GarmentImageResponse>(
    `/api/v1/garment/${garmentId}/images/${imageId}`,
    body,
  )

  return mapImage(response.data)
}

export async function deleteImage(garmentId: string, imageId: string): Promise<void> {
  await apiClient.delete(`/api/v1/garment/${garmentId}/images/${imageId}`)
}

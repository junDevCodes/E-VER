export type PipelineStage =
  | 'uploaded'
  | 'trellis_pending'
  | 'trellis_complete'
  | 'rigging_pending'
  | 'rigging_in_progress'
  | 'rigging_complete'
  | 'rigging_failed'
  | 'rigging_fallback'
  | 'ready'

export type GarmentCategory = 'top' | 'bottom' | 'dress' | 'outer' | 'accessory' | 'uncategorized'

export interface GarmentResponse {
  id: string
  name: string
  description: string | null
  stage: PipelineStage
  original_image_url: string | null
  glb_url: string | null
  rigged_glb_url: string | null
  created_at: string
  updated_at: string
}

export interface GarmentListItem {
  id: string
  name: string
  description: string
  category: GarmentCategory
  stage: PipelineStage
  originalImageUrl: string | null
  glbUrl: string | null
  riggedGlbUrl: string | null
  createdAt: string
  updatedAt: string
  variantCount: number
}

export interface GarmentVariant {
  id: string
  garmentId: string
  color: string
  size: string
  fitType: 'slim' | 'regular' | 'oversize'
  isDefault: boolean
  memo: string
  updatedAt: string
}

export interface GarmentDetail extends GarmentListItem {
  variants: GarmentVariant[]
}

export type GarmentDetailResponse = GarmentResponse

export interface GarmentListResponse {
  items: GarmentListItem[]
  total: number
}

export interface PipelineStatus {
  garment_id: string
  stage: PipelineStage
  progress: number
  message: string
}

export interface GarmentCreatePayload {
  name: string
  category: GarmentCategory
  description: string
  image: File | null
}

export interface VariantFormValue {
  color: string
  size: string
  fitType: GarmentVariant['fitType']
  isDefault: boolean
  memo: string
}

export const GARMENT_CATEGORIES = [
  { value: 'top', label: '상의' },
  { value: 'bottom', label: '하의' },
  { value: 'dress', label: '드레스' },
  { value: 'outer', label: '아우터' },
  { value: 'accessory', label: '액세서리' },
] satisfies Array<{ value: Exclude<GarmentCategory, 'uncategorized'>; label: string }>

export const GARMENT_SIZE_OPTIONS = ['XS', 'S', 'M', 'L', 'XL', 'FREE'] as const

export const GARMENT_FIT_OPTIONS = [
  { value: 'slim', label: '슬림' },
  { value: 'regular', label: '레귤러' },
  { value: 'oversize', label: '오버사이즈' },
] as const

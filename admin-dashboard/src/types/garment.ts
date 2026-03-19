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
export type GarmentOcclusionHint =
  | 'auto'
  | 'none'
  | 'upper_body'
  | 'hooded_outer'
  | 'headwear'
  | 'accessory'

export type FitType = 'slim' | 'regular' | 'oversize'

/** 백엔드 GarmentResponse (목록 조회용) */
export interface GarmentResponse {
  id: string
  name: string
  description: string | null
  category: Exclude<GarmentCategory, 'uncategorized'>
  occlusion_hint: Exclude<GarmentOcclusionHint, 'auto'> | null
  asset_status: PipelineStage
  thumbnail_url: string | null
  model_url: string | null
  material: string | null
  price: string | null
  external_url: string | null
  brand_id: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

/** 백엔드 GarmentVariantResponse (variant + garment_size 평탄화) */
export interface GarmentVariantResponse {
  id: string
  color: string
  pattern: string
  is_default: boolean
  model_url: string | null
  size: string
  fit_type: FitType
  shoulder_width_cm: number | null
  chest_cm: number | null
  total_length_cm: number | null
  waist_cm: number | null
  hip_cm: number | null
  sleeve_length_cm: number | null
  inseam_cm: number | null
  rise_cm: number | null
}

/** 백엔드 GarmentImageResponse */
export interface GarmentImageResponse {
  id: string
  image_url: string
  image_type: string
  sort_order: number
  is_primary: boolean
}

/** 프론트엔드용 이미지 (camelCase 변환) */
export interface GarmentImage {
  id: string
  imageUrl: string
  imageType: string
  sortOrder: number
  isPrimary: boolean
}

/** 이미지 수정 페이로드 */
export interface ImageUpdatePayload {
  sortOrder?: number
  isPrimary?: boolean
}

/** 백엔드 BrandSummary */
export interface BrandSummary {
  id: string
  name: string
  logo_url: string | null
  website_url: string | null
}

/** 백엔드 GarmentDetailResponse (상세 조회용) */
export interface GarmentDetailApiResponse extends GarmentResponse {
  brand: BrandSummary | null
  images: GarmentImageResponse[]
  variants: GarmentVariantResponse[]
}

/** 프론트엔드용 의류 목록 아이템 */
export interface GarmentListItem {
  id: string
  name: string
  description: string
  category: GarmentCategory
  occlusionHint: Exclude<GarmentOcclusionHint, 'auto'> | null
  stage: PipelineStage
  originalImageUrl: string | null
  glbUrl: string | null
  riggedGlbUrl: string | null
  createdAt: string
  updatedAt: string
  variantCount: number
}

/** 프론트엔드용 변형 (camelCase 변환) */
export interface GarmentVariant {
  id: string
  color: string
  pattern: string
  isDefault: boolean
  modelUrl: string | null
  size: string
  fitType: FitType
  shoulderWidthCm: number | null
  chestCm: number | null
  totalLengthCm: number | null
  waistCm: number | null
  hipCm: number | null
  sleeveLengthCm: number | null
  inseamCm: number | null
  riseCm: number | null
}

/** 프론트엔드용 상세 */
export interface GarmentDetail extends GarmentListItem {
  material: string | null
  price: string | null
  externalUrl: string | null
  brandName: string | null
  images: GarmentImage[]
  variants: GarmentVariant[]
}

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
  brandId: string
  name: string
  category: Exclude<GarmentCategory, 'uncategorized'>
  occlusionHint: Exclude<GarmentOcclusionHint, 'auto'> | null
  description: string
  image: File | null
  material: string
  price: string
  externalUrl: string
}

/** 변형 생성 페이로드 (프론트엔드 → API 변환 전) */
export interface VariantCreatePayload {
  color: string
  pattern: string
  size: string
  fitType: FitType
  isDefault: boolean
  shoulderWidthCm: number | null
  chestCm: number | null
  totalLengthCm: number | null
  waistCm: number | null
  hipCm: number | null
  sleeveLengthCm: number | null
  inseamCm: number | null
  riseCm: number | null
}

/** 변형 수정 페이로드 (부분 업데이트) */
export interface VariantUpdatePayload {
  color?: string
  pattern?: string
  size?: string
  fitType?: FitType
  isDefault?: boolean
  shoulderWidthCm?: number | null
  chestCm?: number | null
  totalLengthCm?: number | null
  waistCm?: number | null
  hipCm?: number | null
  sleeveLengthCm?: number | null
  inseamCm?: number | null
  riseCm?: number | null
}

/** 변형 폼 입력값 (UI 상태) */
export interface VariantFormValue {
  color: string
  pattern: string
  size: string
  fitType: FitType
  isDefault: boolean
  shoulderWidthCm: string
  chestCm: string
  totalLengthCm: string
  waistCm: string
  hipCm: string
  sleeveLengthCm: string
  inseamCm: string
  riseCm: string
}

export const GARMENT_CATEGORIES = [
  { value: 'top', label: '상의' },
  { value: 'bottom', label: '하의' },
  { value: 'dress', label: '드레스' },
  { value: 'outer', label: '아우터' },
  { value: 'accessory', label: '액세서리' },
] satisfies Array<{ value: Exclude<GarmentCategory, 'uncategorized'>; label: string }>

export const GARMENT_OCCLUSION_HINT_OPTIONS = [
  {
    value: 'auto',
    label: '자동 판단',
    description: '카테고리와 이름을 기반으로 자동 판정합니다.',
  },
  {
    value: 'none',
    label: '전경 복원 없음',
    description: '사람 전경 복원을 강제로 비활성화합니다.',
  },
  {
    value: 'upper_body',
    label: '상반신 손 복원',
    description: '손과 손목만 전경으로 복원합니다.',
  },
  {
    value: 'hooded_outer',
    label: '후드/아우터',
    description: '얼굴과 손을 함께 전경으로 복원합니다.',
  },
  {
    value: 'headwear',
    label: '모자/머리장식',
    description: '얼굴과 머리 영역 복원을 우선 적용합니다.',
  },
  {
    value: 'accessory',
    label: '액세서리 전경',
    description: '액세서리성 전경 복원을 적용합니다.',
  },
] as const

export const GARMENT_SIZE_OPTIONS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'FREE'] as const

export const GARMENT_FIT_OPTIONS = [
  { value: 'slim', label: '슬림' },
  { value: 'regular', label: '레귤러' },
  { value: 'oversize', label: '오버사이즈' },
] as const

/** 실측 치수 필드 정의 */
export const MEASUREMENT_FIELDS = [
  { key: 'shoulderWidthCm', label: '어깨 너비', unit: 'cm' },
  { key: 'chestCm', label: '가슴 둘레', unit: 'cm' },
  { key: 'totalLengthCm', label: '총장', unit: 'cm' },
  { key: 'waistCm', label: '허리 둘레', unit: 'cm' },
  { key: 'hipCm', label: '엉덩이 둘레', unit: 'cm' },
  { key: 'sleeveLengthCm', label: '소매 길이', unit: 'cm' },
  { key: 'inseamCm', label: '인심', unit: 'cm' },
  { key: 'riseCm', label: '밑위', unit: 'cm' },
] as const

/** 이미지 타입 옵션 (백엔드 ALLOWED_IMAGE_TYPES와 동기화) */
export const IMAGE_TYPE_OPTIONS = [
  { value: 'front', label: '정면' },
  { value: 'back', label: '후면' },
  { value: 'side_left', label: '좌측' },
  { value: 'side_right', label: '우측' },
  { value: 'detail', label: '디테일' },
  { value: 'multi_angle', label: '다각도' },
  { value: 'flat_lay', label: '플랫레이' },
] as const

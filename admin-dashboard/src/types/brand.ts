// 브랜드 도메인 타입 정의

export interface Brand {
  id: string
  name: string
  logo_url: string | null
  website_url: string | null
  contact_email: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface BrandListResponse {
  items: Brand[]
  total: number
  page: number
  per_page: number
}

export interface BrandCreatePayload {
  name: string
  logo_url?: string | null
  website_url?: string | null
  contact_email?: string | null
}

export interface BrandUpdatePayload {
  name?: string
  logo_url?: string | null
  website_url?: string | null
  contact_email?: string | null
  is_active?: boolean
}

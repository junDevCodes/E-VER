import { formatDateTime } from '../lib/format'
import type { SessionListResult, TryOnSession } from '../types/session'

import { apiClient } from './client'

// 관리자용 세션 API 응답 타입
interface ApiSessionGarmentSummary {
  id: string
  name: string
}

interface ApiSessionItem {
  id: string
  user_id: string | null
  garment: ApiSessionGarmentSummary | null
  variant_id: string | null
  duration_seconds: number | null
  body_data_consent: boolean
  created_at: string
  updated_at: string
}

interface ApiSessionListResponse {
  items: ApiSessionItem[]
  total: number
  page: number
  per_page: number
}

function mapApiSessions(response: ApiSessionListResponse): SessionListResult {
  const items: TryOnSession[] = response.items.map((item) => {
    const startedAt = item.created_at

    return {
      id: item.id,
      garmentId: item.garment?.id ?? 'unknown',
      garmentName: item.garment?.name ?? '알 수 없는 의류',
      stage: 'ready' as const,
      durationSeconds: item.duration_seconds ?? 0,
      startedAt,
      startedAtLabel: formatDateTime(startedAt),
      status: item.duration_seconds === null ? '진행 중' : '종료',
      source: 'api' as const,
    }
  })

  return {
    items,
    total: response.total,
    source: 'api',
  }
}

export async function list(): Promise<SessionListResult> {
  const response = await apiClient.get<ApiSessionListResponse>(
    '/api/v1/fitting-sessions/admin',
  )
  return mapApiSessions(response.data)
}

import axios from 'axios'

import { formatDateTime } from '../lib/format'
import type { GarmentListItem } from '../types/garment'
import type { SessionListResult, TryOnSession } from '../types/session'

import { list as listGarments } from './garments'
import { apiClient } from './client'

interface ApiSessionItem {
  id: string
  garment?: {
    id: string
    name: string
  }
  duration_seconds?: number | null
  created_at?: string
}

interface ApiSessionListResponse {
  items: ApiSessionItem[]
  total: number
}

function buildFallbackSessions(garments: GarmentListItem[]): SessionListResult {
  const source = garments.slice(0, 4)
  const sessions: TryOnSession[] = source.map((garment, index) => {
    const startedAt = new Date(Date.now() - index * 1000 * 60 * 48).toISOString()
    const durationSeconds = 90 + index * 34

    return {
      id: `${garment.id}-fallback-${index + 1}`,
      garmentId: garment.id,
      garmentName: garment.name,
      stage: garment.stage,
      durationSeconds,
      startedAt,
      startedAtLabel: formatDateTime(startedAt),
      status: index === 0 ? '진행 중' : '종료',
      source: 'fallback',
    }
  })

  return {
    items: sessions,
    total: sessions.length,
    source: 'fallback',
  }
}

function mapApiSessions(response: ApiSessionListResponse): SessionListResult {
  const items = response.items.map((item) => {
    const startedAt = item.created_at ?? new Date().toISOString()

    return {
      id: item.id,
      garmentId: item.garment?.id ?? 'unknown',
      garmentName: item.garment?.name ?? '알 수 없는 의류',
      stage: 'ready',
      durationSeconds: item.duration_seconds ?? 0,
      startedAt,
      startedAtLabel: formatDateTime(startedAt),
      status: item.duration_seconds === null ? '진행 중' : '종료',
      source: 'api',
    } as TryOnSession
  })

  return {
    items,
    total: response.total,
    source: 'api',
  }
}

export async function list(): Promise<SessionListResult> {
  try {
    const response = await apiClient.get<ApiSessionListResponse>('/api/v1/fitting-sessions')
    return mapApiSessions(response.data)
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status !== 404) {
      throw error
    }

    const garments = await listGarments()
    return buildFallbackSessions(garments.items)
  }
}

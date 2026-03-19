import type { GarmentListItem, PipelineStage } from './garment'

export interface TryOnSession {
  id: string
  garmentId: string
  garmentName: string
  stage: PipelineStage
  durationSeconds: number
  startedAt: string
  startedAtLabel: string
  status: '진행 중' | '종료'
  source: 'api'
}

export interface SessionListResult {
  items: TryOnSession[]
  total: number
  source: 'api'
}

export interface DashboardStats {
  totalGarments: number
  todaySessions: number
  readyGarments: number
  inProgressGarments: number
  stageCounts: Record<PipelineStage, number>
  recentGarments: GarmentListItem[]
}

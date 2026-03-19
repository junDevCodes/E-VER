import type { GarmentListItem, PipelineStage } from '../types/garment'
import type { DashboardStats, TryOnSession } from '../types/session'

export function buildDashboardStats(garments: GarmentListItem[], sessions: TryOnSession[]): DashboardStats {
  const today = new Date().toDateString()
  const stageCounts = garments.reduce<Record<PipelineStage, number>>(
    (accumulator, garment) => {
      accumulator[garment.stage] += 1
      return accumulator
    },
    {
      uploaded: 0,
      trellis_pending: 0,
      trellis_complete: 0,
      rigging_pending: 0,
      rigging_in_progress: 0,
      rigging_complete: 0,
      rigging_failed: 0,
      rigging_fallback: 0,
      ready: 0,
    },
  )

  const todaySessions = sessions.filter((session) => new Date(session.startedAt).toDateString() === today).length

  return {
    totalGarments: garments.length,
    todaySessions,
    readyGarments: stageCounts.ready + stageCounts.rigging_fallback,
    inProgressGarments:
      stageCounts.uploaded +
      stageCounts.trellis_pending +
      stageCounts.trellis_complete +
      stageCounts.rigging_pending +
      stageCounts.rigging_in_progress,
    stageCounts,
    recentGarments: garments.slice(0, 5),
  }
}

import { getStageMeta } from '../lib/garmentStage'
import type { PipelineStage } from '../types/garment'

interface StatusBadgeProps {
  stage: PipelineStage
}

export function StatusBadge({ stage }: StatusBadgeProps) {
  const meta = getStageMeta(stage)

  return (
    <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ${meta.tone}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {meta.label}
    </span>
  )
}

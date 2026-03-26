'use client'

import type { StageView } from '../_lib/types'

const STATUS_ICON: Record<string, string> = {
  pending: '⏳',
  running: '🔄',
  completed: '✅',
  failed: '❌',
  skipped: '⏭️',
}

const STATUS_COLOR: Record<string, string> = {
  pending: '#617182',
  running: '#226f70',
  completed: '#2f7d4d',
  failed: '#b33a3a',
  skipped: '#617182',
}

export default function StageTimeline({ stages }: { stages: StageView[] }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {stages.map((s) => (
        <div key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
          <span>{STATUS_ICON[s.status] || '?'}</span>
          <span style={{ fontWeight: s.status === 'running' ? 700 : 400, color: STATUS_COLOR[s.status] }}>
            {s.label}
          </span>
          {s.message && <span style={{ color: '#617182', fontSize: 12 }}> — {s.message}</span>}
        </div>
      ))}
    </div>
  )
}

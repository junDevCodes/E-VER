import type { PipelineStage } from '../types/garment'

const stageMetaMap: Record<PipelineStage, { label: string; description: string; tone: string }> = {
  uploaded: {
    label: '업로드 완료',
    description: '이미지 업로드만 완료된 상태입니다.',
    tone: 'bg-slate-100 text-slate-700',
  },
  trellis_pending: {
    label: '3D 생성 대기',
    description: '기본 메쉬 생성 순서를 기다리고 있습니다.',
    tone: 'bg-amber-100 text-amber-800',
  },
  trellis_complete: {
    label: '기본 GLB 준비',
    description: '기본 GLB가 준비되어 다음 단계로 넘어갈 수 있습니다.',
    tone: 'bg-sky-100 text-sky-800',
  },
  rigging_pending: {
    label: '리깅 대기',
    description: '리깅 작업이 곧 시작됩니다.',
    tone: 'bg-amber-100 text-amber-800',
  },
  rigging_in_progress: {
    label: '리깅 진행 중',
    description: '리깅 파이프라인이 실행되고 있습니다.',
    tone: 'bg-blue-100 text-blue-800',
  },
  rigging_complete: {
    label: '리깅 완료',
    description: '리깅 결과가 준비되었습니다.',
    tone: 'bg-emerald-100 text-emerald-800',
  },
  rigging_failed: {
    label: '리깅 실패',
    description: '파이프라인 오류로 수동 확인이 필요합니다.',
    tone: 'bg-rose-100 text-rose-800',
  },
  rigging_fallback: {
    label: '폴백 제공',
    description: '원본 GLB로 서비스 가능한 상태입니다.',
    tone: 'bg-orange-100 text-orange-800',
  },
  ready: {
    label: '서비스 준비',
    description: '대시보드와 시착 앱에서 사용할 수 있습니다.',
    tone: 'bg-emerald-100 text-emerald-800',
  },
}

const terminalStages = new Set<PipelineStage>(['rigging_failed', 'rigging_fallback', 'ready'])

export function getStageMeta(stage: PipelineStage) {
  return stageMetaMap[stage]
}

export function isTerminalStage(stage: PipelineStage): boolean {
  return terminalStages.has(stage)
}

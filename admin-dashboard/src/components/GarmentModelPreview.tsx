import { useEffect, useState } from 'react'

import { ModelViewerSurface } from './ModelViewerSurface'
import { ensureModelViewerLoaded } from '../lib/modelViewer'
import type { GarmentVariant, PipelineStage } from '../types/garment'

const SELECT_CLASS =
  'w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 text-sm outline-none transition focus:border-[var(--brand)]'

interface PreviewOption {
  id: string
  label: string
  helper: string
  modelUrl: string
}

interface Props {
  garmentName: string
  stage: PipelineStage
  modelUrl: string | null
  variants: GarmentVariant[]
}

export function buildPreviewOptions(
  modelUrl: string | null,
  variants: GarmentVariant[],
): PreviewOption[] {
  const options: PreviewOption[] = []
  const seenUrls = new Set<string>()

  if (modelUrl !== null) {
    options.push({
      id: 'garment-default',
      label: '기본 에셋',
      helper: '상품 기본 GLB',
      modelUrl,
    })
    seenUrls.add(modelUrl)
  }

  for (const variant of variants) {
    if (variant.modelUrl === null || seenUrls.has(variant.modelUrl)) {
      continue
    }

    options.push({
      id: variant.id,
      label: `${variant.color} / ${variant.size} / ${variant.fitType}`,
      helper: variant.isDefault ? '기본 변형 에셋' : '변형 전용 GLB',
      modelUrl: variant.modelUrl,
    })
    seenUrls.add(variant.modelUrl)
  }

  return options
}

export function getStageHint(stage: PipelineStage): string {
  if (stage === 'ready') {
    return '마우스 또는 터치로 회전/확대해 에셋 상태를 바로 검수할 수 있습니다.'
  }

  if (stage.includes('failed')) {
    return '현재 파이프라인이 실패 상태입니다. 에셋 연결 또는 재시도를 먼저 확인해 주세요.'
  }

  return '파이프라인이 완료되면 연결된 GLB를 이 패널에서 바로 확인할 수 있습니다.'
}

export function GarmentModelPreview({
  garmentName,
  stage,
  modelUrl,
  variants,
}: Props): React.ReactElement {
  const options = buildPreviewOptions(modelUrl, variants)
  const [selectedId, setSelectedId] = useState<string>(options[0]?.id ?? '')
  const [viewerError, setViewerError] = useState<string | null>(null)

  useEffect(() => {
    if (options.length === 0) {
      setSelectedId('')
      return
    }

    setSelectedId((current) => {
      if (current !== '' && options.some((option) => option.id === current)) {
        return current
      }
      return options[0].id
    })
  }, [options])

  useEffect(() => {
    let disposed = false

    if (typeof customElements !== 'undefined' && customElements.get('model-viewer') !== undefined) {
      setViewerError(null)
      return
    }

    void ensureModelViewerLoaded()
      .then(() => {
        if (!disposed) {
          setViewerError(null)
        }
      })
      .catch(() => {
        if (!disposed) {
          setViewerError('3D 뷰어 로드에 실패했습니다. 브라우저와 네트워크 상태를 확인해 주세요.')
        }
      })

    return () => {
      disposed = true
    }
  }, [])

  const selectedOption =
    options.find((option) => option.id === selectedId) ??
    options[0] ??
    null

  return (
    <article className="rounded-[30px] border border-[var(--line)] bg-[var(--surface-strong)] p-6 shadow-[0_16px_40px_rgba(24,49,65,0.08)]">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.28em] text-[var(--muted)]">3D 미리보기</p>
          <h3 className="mt-2 text-2xl font-semibold text-[var(--ink)]">{garmentName} 에셋 검수</h3>
          <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{getStageHint(stage)}</p>
        </div>

        {options.length > 1 ? (
          <label className="block min-w-[280px]">
            <span className="mb-1 block text-sm font-medium text-[var(--ink)]">미리보기 에셋 선택</span>
            <select
              aria-label="미리보기 에셋 선택"
              className={SELECT_CLASS}
              onChange={(event) => setSelectedId(event.target.value)}
              value={selectedOption?.id ?? ''}
            >
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      <div className="mt-5 grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="overflow-hidden rounded-[28px] border border-[var(--line)] bg-[radial-gradient(circle_at_top,#e6f0ef_0%,#d4dfdc_35%,#f4f6f5_100%)]">
          {selectedOption !== null ? (
            <ModelViewerSurface src={selectedOption.modelUrl} />
          ) : (
            <div className="flex h-[420px] items-center justify-center px-8 text-center text-sm text-[var(--muted)]">
              연결된 GLB가 아직 없습니다. 먼저 기본 에셋 또는 변형 에셋을 연결해 주세요.
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="rounded-[24px] border border-[var(--line)] bg-white/72 p-5">
            <p className="text-xs uppercase tracking-[0.24em] text-[var(--muted)]">선택 정보</p>
            <p className="mt-3 text-lg font-semibold text-[var(--ink)]">
              {selectedOption?.label ?? '미리보기 가능한 에셋 없음'}
            </p>
            <p className="mt-2 text-sm text-[var(--muted)]">
              {selectedOption?.helper ?? '파이프라인 완료 후 에셋을 연결하면 여기에서 바로 확인할 수 있습니다.'}
            </p>
            {selectedOption !== null ? (
              <p className="mt-3 break-all rounded-2xl bg-[#f7faf9] px-3 py-3 text-xs text-[var(--muted)]">
                {selectedOption.modelUrl}
              </p>
            ) : null}
          </div>

          <div className="rounded-[24px] border border-[var(--line)] bg-white/72 p-5">
            <p className="text-xs uppercase tracking-[0.24em] text-[var(--muted)]">검수 포인트</p>
            <ul className="mt-3 space-y-2 text-sm leading-6 text-[var(--muted)]">
              <li>실루엣 왜곡, 뒤집힌 면, 텍스처 누락 여부를 먼저 확인합니다.</li>
              <li>기본 에셋과 variant 에셋이 다르면 선택기를 바꿔가며 비교합니다.</li>
              <li>파이프라인이 `ready`가 아니면 실제 시착용 품질 확정 전에 재검수를 권장합니다.</li>
            </ul>
          </div>

          {viewerError !== null ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {viewerError}
            </div>
          ) : null}
        </div>
      </div>
    </article>
  )
}

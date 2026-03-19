import { describe, expect, it } from 'vitest'

import { buildPreviewOptions, getStageHint } from '../src/components/GarmentModelPreview'
import type { GarmentVariant } from '../src/types/garment'

const variants: GarmentVariant[] = [
  {
    id: 'variant-1',
    color: '화이트',
    pattern: 'solid',
    isDefault: true,
    modelUrl: '/assets/garments/variant-default.glb',
    size: 'M',
    fitType: 'regular',
    shoulderWidthCm: 44,
    chestCm: 98,
    totalLengthCm: 70,
    waistCm: null,
    hipCm: null,
    sleeveLengthCm: 60,
    inseamCm: null,
    riseCm: null,
  },
  {
    id: 'variant-2',
    color: '블랙',
    pattern: 'solid',
    isDefault: false,
    modelUrl: '/assets/garments/variant-black.glb',
    size: 'L',
    fitType: 'oversize',
    shoulderWidthCm: 48,
    chestCm: 110,
    totalLengthCm: 75,
    waistCm: null,
    hipCm: null,
    sleeveLengthCm: 62,
    inseamCm: null,
    riseCm: null,
  },
  {
    id: 'variant-3',
    color: '화이트',
    pattern: 'solid',
    isDefault: false,
    modelUrl: '/assets/garments/variant-default.glb',
    size: 'S',
    fitType: 'slim',
    shoulderWidthCm: 42,
    chestCm: 92,
    totalLengthCm: 68,
    waistCm: null,
    hipCm: null,
    sleeveLengthCm: 58,
    inseamCm: null,
    riseCm: null,
  },
]

describe('GarmentModelPreview', () => {
  it('기본 에셋과 variant 에셋을 중복 없이 선택지로 구성해야 한다', () => {
    const options = buildPreviewOptions('/assets/garments/base.glb', variants)

    expect(options).toHaveLength(3)
    expect(options[0]).toMatchObject({
      id: 'garment-default',
      label: '기본 에셋',
      helper: '상품 기본 GLB',
      modelUrl: '/assets/garments/base.glb',
    })
    expect(options[1]).toMatchObject({
      id: 'variant-1',
      label: '화이트 / M / regular',
      helper: '기본 변형 에셋',
    })
    expect(options[2]).toMatchObject({
      id: 'variant-2',
      label: '블랙 / L / oversize',
      helper: '변형 전용 GLB',
    })
  })

  it('기본 에셋이 없어도 variant 에셋 선택지는 유지해야 한다', () => {
    const options = buildPreviewOptions(null, variants)

    expect(options).toHaveLength(2)
    expect(options[0].id).toBe('variant-1')
    expect(options[1].id).toBe('variant-2')
  })

  it('파이프라인 상태에 따라 다른 검수 힌트를 반환해야 한다', () => {
    expect(getStageHint('ready')).toContain('회전/확대')
    expect(getStageHint('rigging_failed')).toContain('실패 상태')
    expect(getStageHint('uploaded')).toContain('파이프라인이 완료되면')
  })
}

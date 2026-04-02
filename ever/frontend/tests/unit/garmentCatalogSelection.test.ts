import { describe, expect, it } from 'vitest';

import {
  findSelectableGarmentById,
  type GarmentItem,
} from '@/lib/ar/garmentCatalog';

const BASE_GARMENT: GarmentItem = {
  id: 'garment-a',
  name: '테스트 의류',
  category: 'top',
  occlusionHint: null,
  description: '설명',
  thumbnail: '',
  glbUrl: '/a.glb',
  meshUrl: '/a.glb',
  fallbackGlbUrl: '/a.glb',
  scaleHint: null,
  renderAdjustment: null,
  occlusionProfile: {
    restoreForeground: false,
    preferPartSegmentation: false,
    restoreHead: false,
    restoreHands: false,
    reason: 'none',
  },
  pipelineStage: 'READY',
  pipelineProgress: 1,
  pipelineMessage: '준비됨',
  source: 'api',
};

describe('findSelectableGarmentById', () => {
  it('지정한 garmentId가 selectable이면 해당 의류를 반환한다', () => {
    const garments: GarmentItem[] = [
      BASE_GARMENT,
      { ...BASE_GARMENT, id: 'garment-b', name: '두 번째 의류' },
    ];

    expect(findSelectableGarmentById(garments, 'garment-b')?.id).toBe('garment-b');
  });

  it('selectable이 아닌 garment는 반환하지 않는다', () => {
    const garments: GarmentItem[] = [
      {
        ...BASE_GARMENT,
        id: 'garment-pending',
        glbUrl: '',
        pipelineStage: 'RIGGING_PENDING',
      },
    ];

    expect(findSelectableGarmentById(garments, 'garment-pending')).toBeNull();
  });

  it('빈 garmentId는 null을 반환한다', () => {
    expect(findSelectableGarmentById([BASE_GARMENT], null)).toBeNull();
    expect(findSelectableGarmentById([BASE_GARMENT], '   ')).toBeNull();
  });
});

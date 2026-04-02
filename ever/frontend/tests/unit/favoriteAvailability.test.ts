import { describe, expect, it } from 'vitest';

import { getFavoriteAvailability } from '@/lib/ar/favoriteAvailability';
import type { GarmentItem } from '@/lib/ar/garmentCatalog';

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

describe('getFavoriteAvailability', () => {
  it('게스트 사용자는 즐겨찾기 버튼이 비활성화되어야 한다', () => {
    expect(getFavoriteAvailability(BASE_GARMENT, false)).toEqual({
      disabled: true,
      message: '로그인 후 즐겨찾기를 사용할 수 있습니다.',
    });
  });

  it('세션 확인 중에는 대기 메시지를 반환해야 한다', () => {
    expect(getFavoriteAvailability(BASE_GARMENT, false, false)).toEqual({
      disabled: true,
      message: '로그인 상태를 확인하는 중입니다.',
    });
  });

  it('샘플 의류는 로그인 상태여도 즐겨찾기할 수 없어야 한다', () => {
    expect(
      getFavoriteAvailability({ ...BASE_GARMENT, source: 'local' }, true),
    ).toEqual({
      disabled: true,
      message: '샘플 의류는 즐겨찾기할 수 없습니다.',
    });
  });

  it('로그인된 API 의류는 즐겨찾기 가능해야 한다', () => {
    expect(getFavoriteAvailability(BASE_GARMENT, true)).toEqual({
      disabled: false,
      message: null,
    });
  });
});

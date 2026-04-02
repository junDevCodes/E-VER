import { describe, expect, it } from 'vitest';

import type { FavoriteItem } from '@/lib/ar/api';
import { mapFavoriteGarments } from '@/lib/ar/favoriteCatalog';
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

function createFavorite(garmentId: string, createdAt: string): FavoriteItem {
  return {
    garmentId,
    createdAt,
  };
}

describe('mapFavoriteGarments', () => {
  it('즐겨찾기 순서를 유지하며 의류 카드 정보를 매칭한다', () => {
    const garments: GarmentItem[] = [
      BASE_GARMENT,
      { ...BASE_GARMENT, id: 'garment-b', name: '두 번째 의류', glbUrl: '/b.glb', meshUrl: '/b.glb', fallbackGlbUrl: '/b.glb' },
    ];

    const result = mapFavoriteGarments(
      [
        createFavorite('garment-b', '2026-03-18T09:00:00Z'),
        createFavorite('garment-a', '2026-03-18T08:00:00Z'),
      ],
      garments,
    );

    expect(result.resolved.map((entry) => entry.garment.id)).toEqual([
      'garment-b',
      'garment-a',
    ]);
    expect(result.missing).toEqual([]);
  });

  it('카탈로그에 없는 즐겨찾기는 missing으로 분리한다', () => {
    const result = mapFavoriteGarments(
      [
        createFavorite('garment-a', '2026-03-18T09:00:00Z'),
        createFavorite('garment-missing', '2026-03-18T08:00:00Z'),
      ],
      [BASE_GARMENT],
    );

    expect(result.resolved).toHaveLength(1);
    expect(result.missing).toEqual([
      {
        garmentId: 'garment-missing',
        createdAt: '2026-03-18T08:00:00Z',
      },
    ]);
  });
});

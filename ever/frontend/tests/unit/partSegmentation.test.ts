import { describe, expect, it } from 'vitest';

import {
  buildForegroundMaskImageData,
  resolveForegroundCategoryIndexes,
} from '@/lib/ar/compositing/partSegmentation';

describe('partSegmentation', () => {
  it('hair, face-skin, body-skin 라벨 인덱스를 선택해야 한다', () => {
    const indexes = resolveForegroundCategoryIndexes([
      'background',
      'hair',
      'face-skin',
      'body-skin',
      'clothes',
      'accessories',
    ]);

    expect(indexes).toEqual([1, 2, 3]);
  });

  it('body-skin이 있으면 일반 skin 라벨은 중복 선택하지 않아야 한다', () => {
    const indexes = resolveForegroundCategoryIndexes([
      'background',
      'skin',
      'body-skin',
      'hair',
    ]);

    expect(indexes).toEqual([2, 3]);
  });

  it('선택된 카테고리만 alpha 255로 마스크를 만들어야 한다', () => {
    const imageData = buildForegroundMaskImageData(
      {
        data: new Uint8Array([0, 1, 4, 2]),
        width: 2,
        height: 2,
      },
      [1, 2],
    );

    expect(imageData[3]).toBe(0);
    expect(imageData[7]).toBe(255);
    expect(imageData[11]).toBe(0);
    expect(imageData[15]).toBe(255);
  });
});

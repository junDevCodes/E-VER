import { describe, expect, it } from 'vitest';

import {
  buildRegionLimitedForegroundMaskImageData,
  resolveForegroundCategorySelection,
} from '@/lib/ar/compositing/partSegmentation';

describe('partSegmentation', () => {
  it('머리 카테고리와 바디 피부 카테고리를 분리해서 선택해야 한다', () => {
    const selection = resolveForegroundCategorySelection([
      'background',
      'hair',
      'face-skin',
      'cloth',
      'body skin',
    ]);

    expect(selection.headCategoryIndexes).toEqual([1, 2]);
    expect(selection.bodyCategoryIndexes).toEqual([4]);
    expect(selection.combinedCategoryIndexes).toEqual([1, 2, 4]);
  });

  it('손 ROI 안의 선택 카테고리 픽셀만 복원해야 한다', () => {
    const alphaMask = buildRegionLimitedForegroundMaskImageData(
      {
        width: 4,
        height: 4,
        data: new Uint8Array([
          0, 0, 0, 0,
          0, 4, 4, 0,
          0, 4, 4, 0,
          0, 0, 0, 0,
        ]),
      },
      [4],
      [{
        xMin: 0.25,
        yMin: 0.25,
        xMax: 0.75,
        yMax: 0.75,
      }],
    );

    const alphaValues = Array.from({ length: 16 }, (_, index) => alphaMask[index * 4 + 3]);

    expect(alphaValues).toEqual([
      0, 0, 0, 0,
      0, 255, 255, 0,
      0, 255, 255, 0,
      0, 0, 0, 0,
    ]);
  });
});

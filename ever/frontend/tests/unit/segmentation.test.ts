import { describe, expect, it } from 'vitest';
import { vi } from 'vitest';

import {
  closeSegmentationMasks,
  getSegmentationMaskData,
  scaleSilhouetteWidths,
} from '@/lib/ar/pose/segmentation';
import type { SilhouetteWidths } from '@/types/ar-measurement';

// === 세그먼테이션 처리 모듈 테스트 ===

describe('getSegmentationMaskData', () => {
  it('null 입력 시 null을 반환해야 한다', () => {
    expect(getSegmentationMaskData(null)).toBeNull();
  });

  it('undefined 입력 시 null을 반환해야 한다', () => {
    expect(getSegmentationMaskData(undefined)).toBeNull();
  });

  it('객체가 아닌 입력 시 null을 반환해야 한다', () => {
    expect(getSegmentationMaskData('string')).toBeNull();
    expect(getSegmentationMaskData(123)).toBeNull();
  });

  it('필수 필드가 누락된 객체 시 null을 반환해야 한다', () => {
    expect(getSegmentationMaskData({ width: 100 })).toBeNull();
    expect(getSegmentationMaskData({ width: 100, height: 200 })).toBeNull();
  });

  it('유효한 마스크 객체를 그대로 반환해야 한다', () => {
    const mockMask = {
      width: 256,
      height: 256,
      getAsFloat32Array: () => new Float32Array(256 * 256),
    };

    const result = getSegmentationMaskData(mockMask);

    expect(result).not.toBeNull();
    expect(result!.width).toBe(256);
    expect(result!.height).toBe(256);
    expect(typeof result!.getAsFloat32Array).toBe('function');
  });
});

describe('scaleSilhouetteWidths', () => {
  it('프레임 너비와 마스크 너비가 같으면 원본을 유지해야 한다', () => {
    const widths: SilhouetteWidths = {
      shoulderWidthPx: 200,
      chestWidthPx: 220,
      waistWidthPx: 180,
      hipWidthPx: 210,
    };

    const result = scaleSilhouetteWidths(widths, 640, 640);

    expect(result.shoulderWidthPx).toBe(200);
    expect(result.chestWidthPx).toBe(220);
    expect(result.waistWidthPx).toBe(180);
    expect(result.hipWidthPx).toBe(210);
  });

  it('프레임이 마스크보다 2배 넓으면 너비도 2배가 되어야 한다', () => {
    const widths: SilhouetteWidths = {
      shoulderWidthPx: 100,
      chestWidthPx: 110,
      waistWidthPx: 90,
      hipWidthPx: 105,
    };

    const result = scaleSilhouetteWidths(widths, 1280, 640);

    expect(result.shoulderWidthPx).toBe(200);
    expect(result.chestWidthPx).toBe(220);
    expect(result.waistWidthPx).toBe(180);
    expect(result.hipWidthPx).toBe(210);
  });

  it('프레임이 마스크보다 좁으면 비율에 맞게 축소해야 한다', () => {
    const widths: SilhouetteWidths = {
      shoulderWidthPx: 200,
      chestWidthPx: 200,
      waistWidthPx: 200,
      hipWidthPx: 200,
    };

    const result = scaleSilhouetteWidths(widths, 320, 640);

    expect(result.shoulderWidthPx).toBe(100);
  });
});

describe('closeSegmentationMasks', () => {
  it('close 메서드가 있는 마스크만 안전하게 해제해야 한다', () => {
    const closeA = vi.fn();
    const closeB = vi.fn();

    closeSegmentationMasks([
      { close: closeA },
      null,
      { width: 10, height: 10 },
      { close: closeB },
    ]);

    expect(closeA).toHaveBeenCalledTimes(1);
    expect(closeB).toHaveBeenCalledTimes(1);
  });
});

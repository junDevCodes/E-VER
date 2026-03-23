import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { MeasurementPanel } from '@/components/ar/measurement/MeasurementPanel';
import { createMeasurements } from '@general/fixtures';

describe('MeasurementPanel', () => {
  it('Given 측정 결과가 있을 때 When 패널을 렌더링하면 Then 메타데이터를 함께 보여줘야 한다', () => {
    const html = renderToStaticMarkup(
      React.createElement(MeasurementPanel, {
        measurements: createMeasurements(),
        sizeRecommendation: {
          size: 'M',
          confidence: 0.88,
          fitDescription: '정사이즈 권장',
        },
        referenceHeight: 170,
        onHeightChange: () => undefined,
        weight: 65,
        onWeightChange: () => undefined,
        onMeasure: () => undefined,
        isMeasuring: false,
        canMeasure: true,
      }),
    );

    expect(html).toContain('정확도 등급');
    expect(html).toContain('표준');
    expect(html).toContain('신뢰도');
    expect(html).toContain('86%');
    expect(html).toContain('측정 방식');
    expect(html).toContain('실루엣 + BMI');
    expect(html).toContain('최근 갱신');
    expect(html).toContain('2026-03-17');
  });

  it('Given 메타데이터가 비어 있을 때 When 패널을 렌더링하면 Then 플레이스홀더를 보여줘야 한다', () => {
    const html = renderToStaticMarkup(
      React.createElement(MeasurementPanel, {
        measurements: createMeasurements({
          accuracyGrade: null,
          confidenceScore: null,
          measurementMethod: null,
          measuredAt: null,
        }),
        sizeRecommendation: null,
        referenceHeight: 170,
        onHeightChange: () => undefined,
        weight: null,
        onWeightChange: () => undefined,
        onMeasure: () => undefined,
        isMeasuring: false,
        canMeasure: true,
      }),
    );

    expect(html).toContain('정확도 등급');
    expect(html).toContain('신뢰도');
    expect(html).toContain('측정 방식');
    expect(html).toContain('최근 갱신');
    expect(html.match(/class="font-mono text-xs text-white">-<\/span>/g)).toHaveLength(4);
  });
});

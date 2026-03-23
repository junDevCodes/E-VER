import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { DebugPanel } from '@/components/ar/ui/DebugPanel';
import { createMeasurements } from '@general/fixtures';

describe('DebugPanel', () => {
  it('추적 잠금 상태와 품질 사유를 함께 표시해야 한다', () => {
    const html = renderToStaticMarkup(
      React.createElement(DebugPanel, {
        visible: true,
        fps: 29,
        poseRig: null,
        detectedPersonCount: 2,
        lockedPersonId: 'pose-0',
        trackingQuality: {
          level: 'degraded',
          reasons: ['multi_person_detected', 'low_visibility'],
          updatedAt: 1000,
        },
        measurements: createMeasurements(),
      }),
    );

    expect(html).toContain('감지 인원');
    expect(html).toContain('2');
    expect(html).toContain('잠금 대상');
    expect(html).toContain('pose-0');
    expect(html).toContain('추적 품질');
    expect(html).toContain('주의 / 다중 인원 감지, 가시성 낮음');
  });

  it('visible이 false면 렌더하지 않아야 한다', () => {
    const html = renderToStaticMarkup(
      React.createElement(DebugPanel, {
        visible: false,
        fps: 0,
        poseRig: null,
        detectedPersonCount: 0,
        lockedPersonId: null,
        trackingQuality: {
          level: 'idle',
          reasons: ['no_person_detected'],
          updatedAt: null,
        },
        measurements: null,
      }),
    );

    expect(html).toBe('');
  });
});

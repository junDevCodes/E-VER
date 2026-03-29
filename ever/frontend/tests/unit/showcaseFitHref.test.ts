import { describe, expect, it } from 'vitest';

import { buildShowcaseFitHref } from '@/lib/showcase/fitHref';

describe('buildShowcaseFitHref', () => {
  it('side-hide 피팅 경로와 size query를 유지해야 한다', () => {
    expect(
      buildShowcaseFitHref({
        slug: 'oversized-logo-hoodie',
        fitRouteSuffix: '/fit/side-hide',
        size: 'L',
      }),
    ).toBe('/showcase/oversized-logo-hoodie/fit/side-hide?size=L');
  });

  it('color가 있으면 query에 함께 포함해야 한다', () => {
    expect(
      buildShowcaseFitHref({
        slug: 'oversized-logo-hoodie',
        size: 'XL',
        color: '#112233',
      }),
    ).toBe('/showcase/oversized-logo-hoodie/fit?size=XL&color=%23112233');
  });
});

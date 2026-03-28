import { describe, expect, it } from 'vitest';

import { resolveForegroundOcclusionProfile } from '@/lib/ar/compositing/occlusionProfile';

describe('occlusionProfile', () => {
  it('모자 액세서리는 얼굴 part segmentation을 활성화해야 한다', () => {
    const profile = resolveForegroundOcclusionProfile({
      category: 'accessory',
      name: '울 비니 모자',
    });

    expect(profile.restoreForeground).toBe(true);
    expect(profile.preferPartSegmentation).toBe(true);
    expect(profile.restoreHead).toBe(true);
    expect(profile.restoreHands).toBe(false);
    expect(profile.reason).toBe('headwear');
  });

  it('후드 아우터는 얼굴 복원만 활성화해야 한다 (손 마스크 비활성화)', () => {
    const profile = resolveForegroundOcclusionProfile({
      category: 'outer',
      name: 'hooded zip jacket',
    });

    expect(profile.restoreForeground).toBe(true);
    expect(profile.preferPartSegmentation).toBe(true);
    expect(profile.restoreHead).toBe(true);
    expect(profile.restoreHands).toBe(false);
    expect(profile.reason).toBe('hooded-outer');
  });

  it('일반 상의는 전경 복원을 비활성화해야 한다 (기하학적 손 마스크 품질 부족)', () => {
    const profile = resolveForegroundOcclusionProfile({
      category: 'top',
      name: '기본 티셔츠',
    });

    expect(profile.restoreForeground).toBe(false);
    expect(profile.preferPartSegmentation).toBe(false);
    expect(profile.restoreHead).toBe(false);
    expect(profile.restoreHands).toBe(false);
    expect(profile.reason).toBe('none');
  });

  it('하의는 전경 복원을 비활성화해야 한다', () => {
    const profile = resolveForegroundOcclusionProfile({
      category: 'bottom',
      name: '데님 팬츠',
    });

    expect(profile.restoreForeground).toBe(false);
    expect(profile.restoreHead).toBe(false);
    expect(profile.restoreHands).toBe(false);
    expect(profile.reason).toBe('none');
  });

  it('명시된 occlusion hint는 휴리스틱보다 우선해야 한다', () => {
    const profile = resolveForegroundOcclusionProfile({
      category: 'bottom',
      occlusionHint: 'headwear',
      name: '의도적으로 잘못된 카테고리',
    });

    expect(profile.restoreForeground).toBe(true);
    expect(profile.preferPartSegmentation).toBe(true);
    expect(profile.restoreHead).toBe(true);
    expect(profile.restoreHands).toBe(false);
    expect(profile.reason).toBe('headwear');
  });
});

import { describe, expect, it } from 'vitest';

import { resolveForegroundOcclusionProfile } from '@/lib/ar/compositing/occlusionProfile';

describe('occlusionProfile', () => {
  it('모자 액세서리도 전경 복원을 비활성화해야 한다', () => {
    const profile = resolveForegroundOcclusionProfile({
      category: 'accessory',
      name: '울 비니 모자',
    });

    expect(profile.restoreForeground).toBe(false);
    expect(profile.preferPartSegmentation).toBe(false);
    expect(profile.restoreHead).toBe(false);
    expect(profile.restoreHands).toBe(false);
    expect(profile.reason).toBe('none');
  });

  it('후드 아우터도 전경 복원을 비활성화해야 한다', () => {
    const profile = resolveForegroundOcclusionProfile({
      category: 'outer',
      name: 'hooded zip jacket',
    });

    expect(profile.restoreForeground).toBe(false);
    expect(profile.preferPartSegmentation).toBe(false);
    expect(profile.restoreHead).toBe(false);
    expect(profile.restoreHands).toBe(false);
    expect(profile.reason).toBe('none');
  });

  it('일반 상의도 전경 복원을 비활성화해야 한다', () => {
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

  it('명시된 occlusion hint가 있어도 전경 복원을 켜지 않아야 한다', () => {
    const profile = resolveForegroundOcclusionProfile({
      category: 'bottom',
      occlusionHint: 'headwear',
      name: '의도적으로 잘못된 카테고리',
    });

    expect(profile.restoreForeground).toBe(false);
    expect(profile.preferPartSegmentation).toBe(false);
    expect(profile.restoreHead).toBe(false);
    expect(profile.restoreHands).toBe(false);
    expect(profile.reason).toBe('none');
  });

  it('upper_body 힌트가 있어도 전경 복원을 켜지 않아야 한다', () => {
    const profile = resolveForegroundOcclusionProfile({
      category: 'top',
      occlusionHint: 'upper_body',
      name: '쇼케이스 스웨트셔츠',
    });

    expect(profile.restoreForeground).toBe(false);
    expect(profile.preferPartSegmentation).toBe(false);
    expect(profile.restoreHead).toBe(false);
    expect(profile.restoreHands).toBe(false);
    expect(profile.reason).toBe('none');
  });
});

import { describe, expect, it } from 'vitest';
import { getVisibleNavigationLinks } from '@/components/common/constants';
import type { AuthUser } from '@/lib/api/auth';

const AUTHENTICATED_USER: AuthUser = {
  id: 'user-3',
  email: 'member@example.com',
  name: '멤버',
  nickname: '멤버',
  role: 'user',
  is_active: true,
  email_verified: true,
  brand_id: null,
  created_at: '2026-03-24T00:00:00.000Z',
  last_login_at: null,
};

describe('navigation visibility', () => {
  it('hides panel links for guests', () => {
    const labels = getVisibleNavigationLinks(null).map((item) => item.label);

    expect(labels).toEqual(['HOME', 'DOCS', 'TEAM']);
  });

  it('shows panel links for authenticated users', () => {
    const labels = getVisibleNavigationLinks(AUTHENTICATED_USER).map(
      (item) => item.label,
    );

    expect(labels).toEqual(['HOME', 'DOCS', 'TEAM', 'PANEL']);
  });
});

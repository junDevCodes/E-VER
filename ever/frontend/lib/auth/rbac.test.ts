import { describe, expect, it } from 'vitest';
import {
  getRoleLabel,
  hasAdminAccess,
  hasRoleAtLeast,
  hasVendorAccess,
  isAdmin,
} from '@/lib/auth/rbac';

describe('rbac helpers', () => {
  it('evaluates vendor access with role hierarchy', () => {
    expect(hasVendorAccess('user')).toBe(false);
    expect(hasVendorAccess('vendor')).toBe(true);
    expect(hasVendorAccess('manager')).toBe(true);
    expect(hasVendorAccess('admin')).toBe(true);
  });

  it('evaluates manager and admin access separately', () => {
    expect(hasAdminAccess('user')).toBe(false);
    expect(hasAdminAccess('vendor')).toBe(false);
    expect(hasAdminAccess('manager')).toBe(true);
    expect(hasAdminAccess('admin')).toBe(true);
    expect(isAdmin('manager')).toBe(false);
    expect(isAdmin('admin')).toBe(true);
  });

  it('supports minimum-role comparisons', () => {
    expect(hasRoleAtLeast('vendor', 'vendor')).toBe(true);
    expect(hasRoleAtLeast('vendor', 'manager')).toBe(false);
    expect(hasRoleAtLeast({ role: 'admin' }, 'manager')).toBe(true);
    expect(hasRoleAtLeast(null, 'user')).toBe(false);
  });

  it('maps roles to human readable labels', () => {
    expect(getRoleLabel('user')).toBe('일반 사용자');
    expect(getRoleLabel('vendor')).toBe('브랜드 운영자');
    expect(getRoleLabel('manager')).toBe('매니저');
    expect(getRoleLabel('admin')).toBe('관리자');
  });
});

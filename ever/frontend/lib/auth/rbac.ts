import type { AuthUser, UserRole } from "@/lib/api/auth";

const ROLE_ORDER: UserRole[] = ["user", "vendor", "manager", "admin"];

export type RoleSource = Pick<AuthUser, "role"> | UserRole | null | undefined;

function isRoleSourceObject(value: RoleSource): value is Pick<AuthUser, "role"> {
  return typeof value === "object" && value !== null;
}

export function resolveUserRole(source: RoleSource): UserRole | null {
  if (!source) {
    return null;
  }

  return isRoleSourceObject(source) ? source.role : source;
}

export function getRoleRank(role: UserRole): number {
  return ROLE_ORDER.indexOf(role);
}

export function hasRoleAtLeast(
  source: RoleSource,
  minimumRole: UserRole,
): boolean {
  const role = resolveUserRole(source);
  if (role === null) {
    return false;
  }

  return getRoleRank(role) >= getRoleRank(minimumRole);
}

export function hasVendorAccess(source: RoleSource): boolean {
  return hasRoleAtLeast(source, "vendor");
}

export function hasAdminAccess(source: RoleSource): boolean {
  return hasRoleAtLeast(source, "manager");
}

export function isAdmin(source: RoleSource): boolean {
  return resolveUserRole(source) === "admin";
}

export function getRoleLabel(role: UserRole): string {
  switch (role) {
    case "user":
      return "일반 사용자";
    case "vendor":
      return "브랜드 운영자";
    case "manager":
      return "매니저";
    case "admin":
      return "관리자";
  }
}

export function getRoleDescription(role: UserRole): string {
  switch (role) {
    case "user":
      return "즐겨찾기, 바디 프로필, 개인 피팅 세션을 사용할 수 있습니다.";
    case "vendor":
      return "자기 브랜드 범위에서 의류 운영과 SDK 설정을 관리할 수 있습니다.";
    case "manager":
      return "운영 권한에 더해 사용자 목록 조회와 운영 감사를 수행할 수 있습니다.";
    case "admin":
      return "사용자, 브랜드, 운영 자원을 모두 관리할 수 있습니다.";
  }
}

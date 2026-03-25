import type { UserRole } from "@/lib/api/auth";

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

import type { AuthUser } from "@/lib/api/auth";

export interface NavigationLink {
  href: string;
  label: string;
  requiresAuth?: boolean;
}

export const NAVIGATION_LINKS: NavigationLink[] = [
  { label: "HOME", href: "/" },
  { label: "DOCS", href: "/docs/sdk" },
  { label: "TEAM", href: "/team" },
  { label: "PANEL", href: "/panel", requiresAuth: true },
];

export function getVisibleNavigationLinks(
  user: AuthUser | null,
): NavigationLink[] {
  return NAVIGATION_LINKS.filter((link) => !link.requiresAuth || user !== null);
}

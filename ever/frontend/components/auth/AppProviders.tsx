"use client";

import { type ReactNode } from "react";
import { AuthProvider } from "@/components/auth/AuthProvider";
import GlobalRoutePrefetch from "@/components/common/GlobalRoutePrefetch";

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <GlobalRoutePrefetch />
      {children}
    </AuthProvider>
  );
}

import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'

import { useAuthStore } from '../stores/authStore'

interface ProtectedRouteProps {
  children: ReactNode
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const isHydrated = useAuthStore((state) => state.isHydrated)
  const isLoading = useAuthStore((state) => state.isLoading)
  const token = useAuthStore((state) => state.token)
  const location = useLocation()

  if (!isHydrated || isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center px-6">
        <div className="rounded-[28px] border border-[var(--line)] bg-[var(--surface)] px-8 py-10 text-center shadow-[0_24px_80px_rgba(16,44,62,0.12)] backdrop-blur">
          <p className="text-sm text-[var(--muted)]">인증 상태를 확인하고 있습니다.</p>
        </div>
      </div>
    )
  }

  if (token === null) {
    return <Navigate replace state={{ from: location }} to="/login" />
  }

  return <>{children}</>
}

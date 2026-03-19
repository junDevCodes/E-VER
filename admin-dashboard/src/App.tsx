import { useEffect } from 'react'
import { RouterProvider } from 'react-router-dom'

import { appRouter } from './app/router'
import { AUTH_EXPIRED_EVENT } from './lib/authStorage'
import { useAuthStore } from './stores/authStore'

function App() {
  const isHydrated = useAuthStore((state) => state.isHydrated)
  const isLoading = useAuthStore((state) => state.isLoading)
  const token = useAuthStore((state) => state.token)
  const user = useAuthStore((state) => state.user)
  const initialize = useAuthStore((state) => state.initialize)
  const logout = useAuthStore((state) => state.logout)

  useEffect(() => {
    if (!isHydrated || !token || user !== null) {
      return
    }

    void initialize()
  }, [initialize, isHydrated, token, user])

  useEffect(() => {
    const handleExpired = () => {
      logout()
    }

    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired)
    return () => {
      window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired)
    }
  }, [logout])

  if (!isHydrated || isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] px-6">
        <div className="w-full max-w-sm rounded-[28px] border border-[var(--line)] bg-[var(--surface)] p-8 text-center shadow-[0_24px_80px_rgba(16,44,62,0.12)] backdrop-blur">
          <p className="text-sm uppercase tracking-[0.32em] text-[var(--muted)]">관리 대시보드</p>
          <h1 className="mt-4 text-2xl font-semibold text-[var(--ink)]">작업 공간을 준비하고 있습니다</h1>
          <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
            인증 상태와 대시보드 데이터를 안전하게 복원하는 중입니다.
          </p>
        </div>
      </div>
    )
  }

  return <RouterProvider router={appRouter} />
}

export default App

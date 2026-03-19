import { BarChart3, Building2, ClipboardList, LogOut, PackagePlus, Shirt, Users } from 'lucide-react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'

import { useAuthStore } from '../stores/authStore'

const navigationItems = [
  { to: '/dashboard', label: '대시보드', icon: BarChart3 },
  { to: '/garments', label: '의류 목록', icon: Shirt },
  { to: '/garments/new', label: '의류 등록', icon: PackagePlus },
  { to: '/sessions', label: '세션 로그', icon: ClipboardList },
  { to: '/users', label: '사용자 관리', icon: Users },
  { to: '/brands', label: '브랜드 관리', icon: Building2 },
]

export function Layout() {
  const user = useAuthStore((state) => state.user)
  const logout = useAuthStore((state) => state.logout)
  const location = useLocation()

  return (
    <div className="min-h-screen px-4 py-4 sm:px-6 lg:px-8">
      <div className="mx-auto grid min-h-[calc(100vh-2rem)] max-w-[1600px] gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="rounded-[32px] border border-[var(--line)] bg-[linear-gradient(180deg,rgba(17,61,73,0.96),rgba(11,40,54,0.95))] p-6 text-white shadow-[0_28px_80px_rgba(15,42,56,0.28)]">
          <div className="rounded-[24px] border border-white/10 bg-white/8 p-5 backdrop-blur">
            <p className="text-xs uppercase tracking-[0.34em] text-white/65">WebAR 운영실</p>
            <h1 className="mt-3 text-2xl font-semibold">관리 대시보드</h1>
            <p className="mt-3 text-sm leading-6 text-white/72">
              의류 등록 흐름과 시착 세션 상태를 한 화면에서 정리합니다.
            </p>
          </div>

          <nav className="mt-8 flex flex-col gap-2">
            {navigationItems.map((item) => {
              const Icon = item.icon

              return (
                <NavLink
                  key={item.to}
                  className={({ isActive }) =>
                    [
                      'flex items-center gap-3 rounded-2xl px-4 py-3 text-sm transition',
                      isActive
                        ? 'bg-white text-[var(--brand)] shadow-[0_16px_30px_rgba(255,255,255,0.12)]'
                        : 'text-white/78 hover:bg-white/10 hover:text-white',
                    ].join(' ')
                  }
                  to={item.to}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </NavLink>
              )
            })}
          </nav>

          <div className="mt-8 rounded-[24px] border border-white/10 bg-white/8 p-5 backdrop-blur">
            <p className="text-xs text-white/55">현재 로그인</p>
            <p className="mt-2 text-base font-semibold">{user?.nickname ?? '관리자'}</p>
            <p className="mt-1 text-sm text-white/68">{user?.email ?? 'admin@autofit.com'}</p>
            <button
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl border border-white/14 bg-white/10 px-4 py-3 text-sm font-medium text-white transition hover:bg-white/16"
              onClick={logout}
              type="button"
            >
              <LogOut className="h-4 w-4" />
              로그아웃
            </button>
          </div>
        </aside>

        <main className="rounded-[32px] border border-[var(--line)] bg-[var(--surface)] shadow-[0_28px_80px_rgba(23,47,63,0.12)] backdrop-blur">
          <header className="border-b border-[var(--line)] px-6 py-5 sm:px-8">
            <p className="text-xs uppercase tracking-[0.32em] text-[var(--muted)]">운영 경로</p>
            <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-2xl font-semibold text-[var(--ink)]">
                  {navigationItems.find((item) => item.to === location.pathname)?.label ?? '운영 페이지'}
                </h2>
                <p className="mt-1 text-sm text-[var(--muted)]">실시간 운영 정보와 작업 상태를 차분하게 추적할 수 있습니다.</p>
              </div>
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)] px-4 py-3 text-sm text-[var(--muted)]">
                오늘 운영 리듬을 안정적으로 유지하세요.
              </div>
            </div>
          </header>

          <div className="p-6 sm:p-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}

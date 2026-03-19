import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'

import { useAuthStore } from '../stores/authStore'

export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const token = useAuthStore((state) => state.token)
  const isLoading = useAuthStore((state) => state.isLoading)
  const error = useAuthStore((state) => state.error)
  const clearError = useAuthStore((state) => state.clearError)
  const login = useAuthStore((state) => state.login)
  const [email, setEmail] = useState('admin@autofit.com')
  const [password, setPassword] = useState('admin1234')

  if (token !== null) {
    return <Navigate replace to="/dashboard" />
  }

  const destination = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ?? '/dashboard'

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const success = await login({ email, password })

    if (success) {
      navigate(destination, { replace: true })
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-6">
      <div className="grid w-full max-w-6xl gap-6 lg:grid-cols-[1.08fr_0.92fr]">
        <section className="rounded-[36px] border border-[var(--line)] bg-[linear-gradient(180deg,rgba(12,57,69,0.95),rgba(13,35,49,0.94))] p-8 text-white shadow-[0_28px_90px_rgba(14,42,57,0.26)] sm:p-10 lg:p-12">
          <p className="text-xs uppercase tracking-[0.38em] text-white/55">운영 백오피스</p>
          <h1 className="mt-6 max-w-lg text-4xl font-semibold leading-tight sm:text-5xl">
            의류 파이프라인과 시착 운영을 한 호흡으로 관리하세요.
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-white/72 sm:text-lg">
            업로드부터 리깅 준비 상태, 최근 세션 리듬까지 관리자가 필요한 핵심 정보만 선명하게 모았습니다.
          </p>

          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            {[
              ['실시간 상태', '폴링 기반 파이프라인 추적'],
              ['운영 집중도', '등록 의류와 세션 현황 요약'],
              ['작업 연속성', '로그인 유지와 로컬 변형 관리'],
            ].map(([title, description]) => (
              <div key={title} className="rounded-[24px] border border-white/10 bg-white/8 p-5 backdrop-blur">
                <p className="text-sm font-semibold">{title}</p>
                <p className="mt-2 text-sm leading-6 text-white/65">{description}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-[36px] border border-[var(--line)] bg-[var(--surface)] p-8 shadow-[0_28px_90px_rgba(24,49,65,0.12)] backdrop-blur sm:p-10">
          <div className="rounded-[28px] border border-[var(--line)] bg-[var(--surface-strong)] p-7">
            <p className="text-sm uppercase tracking-[0.26em] text-[var(--muted)]">로그인</p>
            <h2 className="mt-3 text-3xl font-semibold text-[var(--ink)]">운영실 입장</h2>
            <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
              관리자 계정으로 로그인하면 보호된 대시보드 경로에 접근할 수 있습니다.
            </p>

            <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-[var(--ink)]">이메일</span>
                <input
                  className="w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 text-[var(--ink)] outline-none transition focus:border-[var(--brand)]"
                  onChange={(event) => {
                    clearError()
                    setEmail(event.target.value)
                  }}
                  placeholder="admin@autofit.com"
                  type="email"
                  value={email}
                />
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-medium text-[var(--ink)]">비밀번호</span>
                <input
                  className="w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 text-[var(--ink)] outline-none transition focus:border-[var(--brand)]"
                  onChange={(event) => {
                    clearError()
                    setPassword(event.target.value)
                  }}
                  placeholder="비밀번호를 입력하세요"
                  type="password"
                  value={password}
                />
              </label>

              {error !== null ? (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
              ) : null}

              <button
                className="w-full rounded-2xl bg-[var(--brand)] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#0c3f4b] disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isLoading}
                type="submit"
              >
                {isLoading ? '로그인 중...' : '대시보드로 이동'}
              </button>
            </form>

            <div className="mt-6 rounded-2xl border border-[var(--line)] bg-[#fff6ea] px-4 py-4 text-sm leading-6 text-[var(--muted)]">
              개발용 기본 계정은 <strong className="text-[var(--ink)]">admin@autofit.com / admin1234</strong> 입니다.
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

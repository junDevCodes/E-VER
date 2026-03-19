import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'

import { ProtectedRoute } from '../src/components/ProtectedRoute'
import { useAuthStore } from '../src/stores/authStore'

describe('ProtectedRoute', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('인증 정보가 없으면 로그인 페이지로 리다이렉트해야 한다', () => {
    useAuthStore.setState({ token: null, user: null, isHydrated: true, isLoading: false, error: null })

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route path="/login" element={<div>로그인 페이지</div>} />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <div>보호된 페이지</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('로그인 페이지')).toBeInTheDocument()
  })

  it('인증 토큰이 있으면 자식 화면을 렌더링해야 한다', () => {
    useAuthStore.setState({
      token: 'token',
      user: null,
      isHydrated: true,
      isLoading: false,
      error: null,
    })

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <ProtectedRoute>
          <div>보호된 페이지</div>
        </ProtectedRoute>
      </MemoryRouter>,
    )

    expect(screen.getByText('보호된 페이지')).toBeInTheDocument()
  })
})

import type { CurrentUser, LoginPayload } from '../types/auth'

import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import { login as loginRequest, logout as logoutRequest, me } from '../api/auth'
import { AUTH_STORAGE_KEY, clearStoredAuth } from '../lib/authStorage'
import { toErrorMessage } from '../lib/errors'

interface AuthState {
  token: string | null
  refreshToken: string | null
  user: CurrentUser | null
  isHydrated: boolean
  isLoading: boolean
  error: string | null
  initialize: () => Promise<void>
  login: (payload: LoginPayload) => Promise<boolean>
  logout: () => void
  clearError: () => void
  setHydrated: (value: boolean) => void
  setTokens: (accessToken: string, refreshToken: string) => void
}

const defaultState = {
  token: null,
  refreshToken: null,
  user: null,
  error: null,
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      ...defaultState,
      isHydrated: false,
      isLoading: false,
      clearError: () => set({ error: null }),
      setHydrated: (value) => set({ isHydrated: value }),
      setTokens: (accessToken, refreshToken) =>
        set({ token: accessToken, refreshToken }),
      initialize: async () => {
        const token = get().token

        if (token === null) {
          set({ isLoading: false })
          return
        }

        set({ isLoading: true, error: null })

        try {
          const user = await me()
          set({ user })
        } catch {
          clearStoredAuth()
          set({ ...defaultState })
        } finally {
          set({ isLoading: false })
        }
      },
      login: async (payload) => {
        set({ isLoading: true, error: null })

        try {
          const tokens = await loginRequest(payload)
          set({ token: tokens.access_token, refreshToken: tokens.refresh_token })
          const user = await me()
          set({ user })
          return true
        } catch (error) {
          set({ ...defaultState, error: toErrorMessage(error, '로그인에 실패했습니다.') })
          return false
        } finally {
          set({ isLoading: false })
        }
      },
      logout: () => {
        const currentToken = get().token
        // 서버에 로그아웃 요청 (실패해도 로컬 상태는 정리)
        if (currentToken) {
          logoutRequest(currentToken).catch(() => {
            // 서버 로그아웃 실패는 무시 (이미 로컬 정리됨)
          })
        }
        clearStoredAuth()
        set({ ...defaultState, isLoading: false })
      },
    }),
    {
      name: AUTH_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        token: state.token,
        refreshToken: state.refreshToken,
        user: state.user,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHydrated(true)
      },
    },
  ),
)

import type { CurrentUser, LoginPayload } from '../types/auth'

import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import { login as loginRequest, me } from '../api/auth'
import { AUTH_STORAGE_KEY, clearStoredAuth } from '../lib/authStorage'
import { toErrorMessage } from '../lib/errors'

interface AuthState {
  token: string | null
  user: CurrentUser | null
  isHydrated: boolean
  isLoading: boolean
  error: string | null
  initialize: () => Promise<void>
  login: (payload: LoginPayload) => Promise<boolean>
  logout: () => void
  clearError: () => void
  setHydrated: (value: boolean) => void
}

const defaultState = {
  token: null,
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
          const token = await loginRequest(payload)
          set({ token })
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
        clearStoredAuth()
        set({ ...defaultState, isLoading: false })
      },
    }),
    {
      name: AUTH_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ token: state.token, user: state.user }),
      onRehydrateStorage: () => (state) => {
        state?.setHydrated(true)
      },
    },
  ),
)

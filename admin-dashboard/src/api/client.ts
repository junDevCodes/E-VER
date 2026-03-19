import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios'

import {
  AUTH_EXPIRED_EVENT,
  getStoredRefreshToken,
  getStoredToken,
} from '../lib/authStorage'

const baseURL = import.meta.env.VITE_API_BASE_URL ?? ''

export const apiClient = axios.create({
  baseURL,
  timeout: 15_000,
})

// 요청 인터셉터: 저장된 토큰을 헤더에 추가
apiClient.interceptors.request.use((config) => {
  const token = getStoredToken()

  if (token !== null) {
    config.headers.Authorization = `Bearer ${token}`
  }

  return config
})

// 토큰 갱신 중복 방지 플래그
let isRefreshing = false
let refreshSubscribers: Array<{
  onSuccess: (token: string) => void
  onFailure: (error: unknown) => void
}> = []

function subscribeTokenRefresh(
  onSuccess: (token: string) => void,
  onFailure: (error: unknown) => void,
): void {
  refreshSubscribers.push({ onSuccess, onFailure })
}

function onTokenRefreshed(newToken: string): void {
  refreshSubscribers.forEach(({ onSuccess }) => onSuccess(newToken))
  refreshSubscribers = []
}

function onTokenRefreshFailed(refreshError: unknown): void {
  refreshSubscribers.forEach(({ onFailure }) => onFailure(refreshError))
  refreshSubscribers = []
}

// 응답 인터셉터: 401 시 refresh token으로 재시도, 실패 시 로그아웃 이벤트
apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean }

    // refresh 엔드포인트 자체가 실패한 경우 무한 루프 방지
    if (
      error.response?.status !== 401 ||
      originalRequest._retry ||
      originalRequest.url?.includes('/auth/refresh') ||
      originalRequest.url?.includes('/auth/login')
    ) {
      if (error.response?.status === 401) {
        window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT))
      }
      return Promise.reject(error)
    }

    const refreshToken = getStoredRefreshToken()
    if (!refreshToken) {
      window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT))
      return Promise.reject(error)
    }

    // 이미 갱신 중이면 대기열에 추가
    if (isRefreshing) {
      return new Promise((resolve, reject) => {
        subscribeTokenRefresh(
          (newToken: string) => {
            originalRequest.headers.Authorization = `Bearer ${newToken}`
            originalRequest._retry = true
            resolve(apiClient(originalRequest))
          },
          (refreshError) => {
            reject(refreshError)
          },
        )
      })
    }

    isRefreshing = true
    originalRequest._retry = true

    try {
      // 동적 import로 순환 참조 방지
      const { refresh } = await import('./auth')
      const tokens = await refresh(refreshToken)

      // Zustand 스토어를 직접 업데이트 (동적 import로 순환 참조 방지)
      const { useAuthStore } = await import('../stores/authStore')
      useAuthStore.getState().setTokens(tokens.access_token, tokens.refresh_token)

      onTokenRefreshed(tokens.access_token)
      originalRequest.headers.Authorization = `Bearer ${tokens.access_token}`
      return apiClient(originalRequest)
    } catch (refreshError) {
      onTokenRefreshFailed(refreshError)
      window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT))
      return Promise.reject(error)
    } finally {
      isRefreshing = false
    }
  },
)

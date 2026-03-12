import axios from 'axios'

import { AUTH_EXPIRED_EVENT, getStoredToken } from '../lib/authStorage'

const baseURL = import.meta.env.VITE_API_BASE_URL ?? ''

export const apiClient = axios.create({
  baseURL,
  timeout: 15_000,
})

apiClient.interceptors.request.use((config) => {
  const token = getStoredToken()

  if (token !== null) {
    config.headers.Authorization = `Bearer ${token}`
  }

  return config
})

apiClient.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT))
    }

    return Promise.reject(error)
  },
)

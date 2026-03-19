import axios from 'axios'

interface ErrorPayload {
  detail?: string
}

export function toErrorMessage(error: unknown, fallback = '요청 처리 중 오류가 발생했습니다.'): string {
  if (axios.isAxiosError(error)) {
    const detail = (error.response?.data as ErrorPayload | undefined)?.detail
    return detail ?? fallback
  }

  if (error instanceof Error && error.message.length > 0) {
    return error.message
  }

  return fallback
}

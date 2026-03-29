'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchJobStatus } from '../_lib/api'
import type { JobStatusResponse, JobStatusValue } from '../_lib/types'

const TERMINAL: Set<JobStatusValue> = new Set(['succeeded', 'partial', 'failed'])
const POLL_INTERVAL = 3000

export function useJobPolling(jobId: string | null, enabled: boolean) {
  const [data, setData] = useState<JobStatusResponse | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const stop = useCallback(() => {
    abortRef.current?.abort()
    if (timeoutRef.current) clearTimeout(timeoutRef.current)
  }, [])

  const poll = useCallback(async () => {
    if (!jobId || !enabled) return
    const controller = new AbortController()
    abortRef.current = controller

    try {
      setIsLoading(true)
      const result = await fetchJobStatus(jobId, controller.signal)
      setData(result)
      setError(null)

      if (!TERMINAL.has(result.status)) {
        timeoutRef.current = setTimeout(poll, POLL_INTERVAL)
      }
    } catch (e: any) {
      if (e.name !== 'AbortError') {
        setError(e.message || '상태 조회 실패')
      }
    } finally {
      setIsLoading(false)
    }
  }, [jobId, enabled])

  useEffect(() => {
    if (jobId && enabled) {
      stop()
      poll()
    }
    return stop
  }, [jobId, enabled, poll, stop])

  return { data, isLoading, error, refetch: poll }
}

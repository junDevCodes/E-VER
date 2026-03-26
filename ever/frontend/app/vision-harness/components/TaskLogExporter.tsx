'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type { OverlayStats } from '../constants'
import styles from '../page.module.css'

type RuntimeEvent = {
  type: string
  event: string
  ts: string
} & Record<string, unknown>

interface TaskLogExporterProps {
  events: RuntimeEvent[]
  metrics: unknown
  performanceDiagnostics: unknown
  loopSnapshot: unknown
  latestFrameContract: unknown
  overlayEnabled: boolean
  overlayStats: OverlayStats
  qualityGate: unknown
  trackingProfile: unknown
  defaultTaskId: string
  sessionRecovery: unknown
  bodyMeasurement: unknown
}

interface FileSystemDirectoryHandle {
  name: string
  queryPermission?: (options: { mode: string }) => Promise<string>
  requestPermission?: (options: { mode: string }) => Promise<string>
  getFileHandle: (name: string, options?: { create: boolean }) => Promise<FileSystemFileHandle>
}

interface FileSystemFileHandle {
  createWritable: () => Promise<FileSystemWritableFileStream>
}

interface FileSystemWritableFileStream {
  write: (data: string) => Promise<void>
  close: () => Promise<void>
}

interface WindowWithDirectoryPicker extends Window {
  showDirectoryPicker?: (options: { mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message
  }

  return fallback
}

function normalizeTaskId(value: unknown): string {
  if (typeof value !== 'string') {
    return ''
  }

  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
}

async function ensureDirectoryPermission(directoryHandle: FileSystemDirectoryHandle | null): Promise<boolean> {
  if (!directoryHandle) {
    return false
  }

  if (typeof directoryHandle.queryPermission === 'function') {
    const currentPermission = await directoryHandle.queryPermission({ mode: 'readwrite' })
    if (currentPermission === 'granted') {
      return true
    }
  }

  if (typeof directoryHandle.requestPermission === 'function') {
    const requestedPermission = await directoryHandle.requestPermission({ mode: 'readwrite' })
    return requestedPermission === 'granted'
  }

  return false
}

export default function TaskLogExporter({
  events,
  metrics,
  performanceDiagnostics,
  loopSnapshot,
  latestFrameContract,
  overlayEnabled,
  overlayStats,
  qualityGate,
  trackingProfile,
  defaultTaskId,
  sessionRecovery,
  bodyMeasurement,
}: TaskLogExporterProps) {
  const [taskLogId, setTaskLogId] = useState<string>(defaultTaskId)
  const [logDirectoryHandle, setLogDirectoryHandle] = useState<FileSystemDirectoryHandle | null>(null)
  const [logDirectoryName, setLogDirectoryName] = useState<string>('미선택')
  const [logSaveMessage, setLogSaveMessage] = useState<string>('')

  const previousDefaultTaskIdRef = useRef<string>(defaultTaskId)

  useEffect(() => {
    setTaskLogId((currentTaskId) =>
      currentTaskId === previousDefaultTaskIdRef.current ? defaultTaskId : currentTaskId,
    )
    previousDefaultTaskIdRef.current = defaultTaskId
  }, [defaultTaskId])

  const chronologicalEvents = useMemo(() => [...events].reverse(), [events])
  const normalizedTaskLogId = useMemo(() => normalizeTaskId(taskLogId), [taskLogId])

  const rawEventLogText = useMemo(() => {
    if (chronologicalEvents.length === 0) {
      return '[]'
    }

    return JSON.stringify(chronologicalEvents, null, 2)
  }, [chronologicalEvents])

  const selectLogDirectory = useCallback(async () => {
    const directoryWindow = window as WindowWithDirectoryPicker

    if (typeof directoryWindow.showDirectoryPicker !== 'function') {
      setLogSaveMessage('이 브라우저는 폴더 저장을 지원하지 않습니다. Chromium 기반 브라우저를 사용해 주세요.')
      return
    }

    try {
      const directoryHandle = await directoryWindow.showDirectoryPicker({ mode: 'readwrite' })
      const granted = await ensureDirectoryPermission(directoryHandle)

      if (!granted) {
        setLogSaveMessage('선택한 폴더에 쓰기 권한이 없습니다. 권한을 허용해 주세요.')
        return
      }

      setLogDirectoryHandle(directoryHandle)
      setLogDirectoryName(directoryHandle.name || '선택됨')
      setLogSaveMessage(`저장 폴더 선택 완료: ${directoryHandle.name || '선택됨'}`)
    } catch (error: unknown) {
      if (error instanceof Error && error.name === 'AbortError') {
        return
      }

      setLogSaveMessage(getErrorMessage(error, '폴더 선택에 실패했습니다.'))
    }
  }, [])

  const saveTaskLog = useCallback(async () => {
    if (chronologicalEvents.length === 0) {
      setLogSaveMessage('저장할 이벤트가 없습니다. 먼저 세션을 실행해 주세요.')
      return
    }

    if (!logDirectoryHandle) {
      setLogSaveMessage('먼저 docs/logs 폴더를 선택해 주세요.')
      return
    }

    const granted = await ensureDirectoryPermission(logDirectoryHandle)
    if (!granted) {
      setLogSaveMessage('폴더 쓰기 권한이 없습니다. 폴더를 다시 선택해 주세요.')
      return
    }

    const resolvedTaskId = normalizedTaskLogId || 'UNSPECIFIED'
    const fileName = `${resolvedTaskId}.json`

    const payload = {
      schemaVersion: 'VISION_TASK_LOG_V1',
      taskId: resolvedTaskId,
      exportedAt: new Date().toISOString(),
      route: '/vision-bootstrap',
      eventCount: chronologicalEvents.length,
      trackingProfile,
      sessionRecovery,
      qualityGate,
      bodyMeasurement,
      metrics,
      performanceDiagnostics,
      loopSnapshot,
      latestFrameContract,
      overlayEnabled,
      overlayStats,
      events: chronologicalEvents,
    }

    try {
      const fileHandle = await logDirectoryHandle.getFileHandle(fileName, { create: true })
      const writable = await fileHandle.createWritable()
      await writable.write(JSON.stringify(payload, null, 2))
      await writable.close()

      setLogSaveMessage(`${fileName} 저장 완료 (${logDirectoryName})`)
    } catch (error: unknown) {
      setLogSaveMessage(getErrorMessage(error, '로그 파일 저장에 실패했습니다.'))
    }
  }, [
    chronologicalEvents,
    latestFrameContract,
    logDirectoryHandle,
    logDirectoryName,
    loopSnapshot,
    metrics,
    normalizedTaskLogId,
    overlayEnabled,
    overlayStats,
    performanceDiagnostics,
    bodyMeasurement,
    qualityGate,
    sessionRecovery,
    trackingProfile,
  ])

  return (
    <div className={styles.exportPanel}>
      <div className={styles.exportHeader}>
        <strong>Task log save</strong>
        <div className={styles.exportActions}>
          <button className={styles.exportButton} type="button" onClick={selectLogDirectory}>
            폴더 선택
          </button>
          <button className={styles.exportButton} type="button" onClick={saveTaskLog}>
            로그 저장
          </button>
        </div>
      </div>
      <div className={styles.exportMeta}>
        <label className={styles.exportLabel}>
          TASK ID
          <input
            className={styles.exportInput}
            value={taskLogId}
            onChange={(event: React.ChangeEvent<HTMLInputElement>) => setTaskLogId(event.target.value)}
            placeholder={defaultTaskId}
          />
        </label>
        <p className={styles.exportPath}>
          저장 경로: {`docs/logs/${normalizedTaskLogId || 'UNSPECIFIED'}.json`} (선택 폴더: {logDirectoryName})
        </p>
      </div>
      <textarea className={styles.exportTextarea} value={rawEventLogText} readOnly />
      <p className={styles.exportHint}>
        {logSaveMessage || '폴더 선택 후 로그 저장을 누르면 TASK JSON 파일이 생성됩니다.'}
      </p>
    </div>
  )
}

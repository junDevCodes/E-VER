'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CAMERA_FAILURE_CODE,
  CAMERA_RESOLUTION_PROFILES,
  CAMERA_SESSION_STATE,
  CAMERA_STATE_TRANSITIONS,
  getAccuracyGradeCap,
  getCameraFailureMessage,
  getCameraSupportSnapshot,
  requestCameraStream,
  stopCameraStream,
} from '../lib/vision/camera'

interface EventFeedItem {
  id: string
  event: string
  ts: string
  [key: string]: unknown
}

interface CameraFailure {
  code: string
  message: string
}

interface SessionSnapshot {
  selectedProfile: { label: string } | null
  actual: {
    label: string
    frameRate: number
    width: number
    height: number
    gradeCap: string
  }
  usingFallback: boolean
}

interface NegotiationRow {
  id: string
  label: string
  note: string
  gradeCap: string
  frameRate: number
  attempt: {
    profileId: string
    status: string
    actualResolution?: string
    actualFrameRate?: number
    errorCode?: string
    gradeCap?: string
  } | null
}

function formatFrameRate(value: number | undefined | null): string {
  if (!Number.isFinite(value)) {
    return '-'
  }

  return `${(value as number).toFixed(1)} fps`
}

function formatBootstrapMs(value: number | null): string {
  if (!Number.isFinite(value)) {
    return '-'
  }

  return `${value} ms`
}

function getStatusCopy(
  state: string,
  snapshot: SessionSnapshot | null,
  failure: CameraFailure | null,
): string {
  switch (state) {
    case CAMERA_SESSION_STATE.REQUESTING:
      return '권한 요청과 해상도 협상을 진행 중입니다.'
    case CAMERA_SESSION_STATE.READY:
      if (snapshot?.usingFallback) {
        return 'HD 확보에 실패해 fallback 프로파일로 스트림을 유지합니다.'
      }

      return '카메라 세션이 준비됐고 Track W 표준 상한 판정이 가능합니다.'
    case CAMERA_SESSION_STATE.FAILED:
      return failure?.message || getCameraFailureMessage(CAMERA_FAILURE_CODE.UNKNOWN)
    case CAMERA_SESSION_STATE.STOPPED:
      return '세션을 정리했습니다. 같은 bootstrap 경로로 다시 시작할 수 있습니다.'
    default:
      return '권한 요청 전 대기 상태입니다. 시작 버튼으로 bootstrap을 실행합니다.'
  }
}

export default function Home() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [cameraState, setCameraState] = useState<string>(CAMERA_SESSION_STATE.IDLE)
  const [supportSnapshot, setSupportSnapshot] = useState(() => getCameraSupportSnapshot())
  const [cameraFailure, setCameraFailure] = useState<CameraFailure | null>(null)
  const [sessionSnapshot, setSessionSnapshot] = useState<SessionSnapshot | null>(null)
  const [bootstrapMs, setBootstrapMs] = useState<number | null>(null)
  const [attempts, setAttempts] = useState<any[]>([])
  const [eventFeed, setEventFeed] = useState<EventFeedItem[]>([])

  const appendEvent = useCallback((event: string, payload: Record<string, unknown> = {}) => {
    setEventFeed((current) => [
      {
        id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        event,
        ts: new Date().toISOString(),
        ...payload,
      },
      ...current,
    ].slice(0, 14))
  }, [])

  const clearSessionSnapshot = useCallback(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }

    streamRef.current = null
    setSessionSnapshot(null)
  }, [])

  const handleStop = useCallback(() => {
    const stateBefore = cameraState
    const stoppedTrackCount = stopCameraStream(streamRef.current)

    clearSessionSnapshot()
    setCameraFailure(null)
    setCameraState(CAMERA_SESSION_STATE.STOPPED)

    appendEvent('TRACKS_STOPPED', {
      stoppedTrackCount,
      stateBefore,
      stateAfter: CAMERA_SESSION_STATE.STOPPED,
    })
  }, [appendEvent, cameraState, clearSessionSnapshot])

  const handleStart = useCallback(
    async (trigger: string = 'INIT') => {
      if (cameraState === CAMERA_SESSION_STATE.REQUESTING) {
        return
      }

      const stateBefore = cameraState
      const startedAt = performance.now()

      if (streamRef.current) {
        stopCameraStream(streamRef.current)
        clearSessionSnapshot()
      }

      if (trigger === 'RETRY_BUTTON') {
        appendEvent('RETRY_REQUESTED', {
          reason: 'USER_ACTION',
          stateBefore,
          stateAfter: CAMERA_SESSION_STATE.REQUESTING,
        })
      }

      setCameraFailure(null)
      setAttempts([])
      setBootstrapMs(null)
      setSupportSnapshot(getCameraSupportSnapshot())
      setCameraState(CAMERA_SESSION_STATE.REQUESTING)

      appendEvent('CAMERA_REQUEST_STARTED', {
        trigger,
        stateBefore,
        stateAfter: CAMERA_SESSION_STATE.REQUESTING,
      })

      try {
        const result = await requestCameraStream({
          onAttempt: ({ stage, attempt, profile, actual, error }: any) => {
            if (stage === 'start') {
              appendEvent('RESOLUTION_NEGOTIATION_ATTEMPT', {
                attempt,
                requested: profile.label,
                frameRate: profile.frameRate,
              })
            }

            if (stage === 'failed') {
              appendEvent('RESOLUTION_NEGOTIATION_FALLBACK', {
                attempt,
                requested: profile.label,
                actualResolution: actual?.label || '-',
                errorCode: error.code,
              })
            }
          },
        })

        streamRef.current = result.stream
        setAttempts(result.attempts)
        setSupportSnapshot(result.support)
        setBootstrapMs(Math.round(performance.now() - startedAt))
        setSessionSnapshot({
          selectedProfile: result.selectedProfile,
          actual: result.actual,
          usingFallback: result.usingFallback,
        })
        setCameraState(CAMERA_SESSION_STATE.READY)

        appendEvent('CAMERA_STREAM_READY', {
          trigger,
          usingFallback: result.usingFallback,
          resolution: result.actual.label,
          frameRate: result.actual.frameRate,
          gradeCap: result.actual.gradeCap,
          stateBefore: CAMERA_SESSION_STATE.REQUESTING,
          stateAfter: CAMERA_SESSION_STATE.READY,
        })
      } catch (error: any) {
        setAttempts(error.attempts || [])
        setSupportSnapshot(error.support || getCameraSupportSnapshot())
        setBootstrapMs(Math.round(performance.now() - startedAt))
        setCameraFailure({
          code: error.code || CAMERA_FAILURE_CODE.UNKNOWN,
          message: error.message || getCameraFailureMessage(CAMERA_FAILURE_CODE.UNKNOWN),
        })
        setCameraState(CAMERA_SESSION_STATE.FAILED)

        appendEvent('CAMERA_REQUEST_FAILED', {
          trigger,
          errorCode: error.code || CAMERA_FAILURE_CODE.UNKNOWN,
          errorName: error.errorName || error.name || null,
          stateBefore: CAMERA_SESSION_STATE.REQUESTING,
          stateAfter: CAMERA_SESSION_STATE.FAILED,
        })
      }
    },
    [appendEvent, cameraState, clearSessionSnapshot]
  )

  useEffect(() => {
    const video = videoRef.current

    if (!video) {
      return undefined
    }

    if (!streamRef.current) {
      video.srcObject = null
      return undefined
    }

    video.srcObject = streamRef.current

    video.play().catch(() => null)

    return undefined
  }, [sessionSnapshot])

  useEffect(
    () => () => {
      stopCameraStream(streamRef.current)

      if (videoRef.current) {
        videoRef.current.srcObject = null
      }
    },
    []
  )

  const negotiationRows = useMemo(
    () =>
      CAMERA_RESOLUTION_PROFILES.map((profile: any) => ({
        ...profile,
        attempt: attempts.find((attempt: any) => attempt.profileId === profile.id) || null,
      })),
    [attempts]
  )

  const statusCopy = useMemo(
    () => getStatusCopy(cameraState, sessionSnapshot, cameraFailure),
    [cameraFailure, cameraState, sessionSnapshot]
  )

  const actualResolutionGrade = useMemo(() => {
    if (!sessionSnapshot?.actual) {
      return '-'
    }

    return getAccuracyGradeCap(sessionSnapshot.actual.width, sessionSnapshot.actual.height)
  }, [sessionSnapshot])

  return (
    <main className="page-shell">
      <section className="hero-panel">
        <div>
          <span className="eyebrow">E1-01 / E1-02</span>
          <h1>Webcam Bootstrap Console</h1>
          <p className="hero-copy">
            Camera API bootstrap, 상태 전이, 해상도 fallback, 실제 획득 해상도 로그를 한 화면에서 점검합니다.
          </p>
        </div>
        <div className="hero-actions">
          <button
            className="primary-button"
            onClick={() => handleStart(cameraState === CAMERA_SESSION_STATE.FAILED ? 'RETRY_BUTTON' : 'INIT')}
            disabled={cameraState === CAMERA_SESSION_STATE.REQUESTING}
          >
            {cameraState === CAMERA_SESSION_STATE.FAILED ? '재시도' : '카메라 시작'}
          </button>
          <button
            className="secondary-button"
            onClick={handleStop}
            disabled={!streamRef.current || cameraState === CAMERA_SESSION_STATE.REQUESTING}
          >
            카메라 종료
          </button>
        </div>
      </section>

      <section className="content-grid">
        <article className="panel preview-panel">
          <div className="panel-heading">
            <div>
              <span className={`status-pill status-${cameraState}`}>{cameraState}</span>
              <h2>카메라 세션</h2>
            </div>
            <span className="metric-chip">bootstrap {formatBootstrapMs(bootstrapMs)}</span>
          </div>
          <div className="preview-frame">
            <video ref={videoRef} muted playsInline autoPlay />
            {!sessionSnapshot && (
              <div className="preview-empty">
                <strong>ready 전 대기 화면</strong>
                <span>권한 승인 후 실제 스트림과 획득 해상도가 여기 표시됩니다.</span>
              </div>
            )}
          </div>
          <p className="status-copy">{statusCopy}</p>
          {cameraFailure && (
            <div className="failure-box">
              <strong>{cameraFailure.code}</strong>
              <span>{cameraFailure.message}</span>
            </div>
          )}
        </article>

        <article className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">E1-01 Output</span>
              <h2>세션 상태 모델</h2>
            </div>
          </div>
          <div className="metric-list">
            <div>
              <span>secure context</span>
              <strong>{supportSnapshot.secureContext ? 'yes' : 'no'}</strong>
            </div>
            <div>
              <span>Camera API</span>
              <strong>{supportSnapshot.mediaDevicesSupported ? 'supported' : 'unsupported'}</strong>
            </div>
            <div>
              <span>video inputs</span>
              <strong>{supportSnapshot.videoInputCount ?? 'pending'}</strong>
            </div>
            <div>
              <span>failure message map</span>
              <strong>{cameraFailure?.code || 'ready'}</strong>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>from</th>
                  <th>trigger</th>
                  <th>to</th>
                  <th>note</th>
                </tr>
              </thead>
              <tbody>
                {CAMERA_STATE_TRANSITIONS.map((transition: any) => (
                  <tr key={`${transition.from}-${transition.trigger}`}>
                    <td>{transition.from}</td>
                    <td>{transition.trigger}</td>
                    <td>{transition.to}</td>
                    <td>{transition.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        <article className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">E1-02 Output</span>
              <h2>해상도 협상 결과</h2>
            </div>
            <span className="metric-chip">grade cap {actualResolutionGrade}</span>
          </div>
          <div className="metric-list">
            <div>
              <span>requested profile</span>
              <strong>{sessionSnapshot?.selectedProfile?.label || '-'}</strong>
            </div>
            <div>
              <span>actual resolution</span>
              <strong>{sessionSnapshot?.actual?.label || '-'}</strong>
            </div>
            <div>
              <span>actual frame rate</span>
              <strong>{formatFrameRate(sessionSnapshot?.actual?.frameRate)}</strong>
            </div>
            <div>
              <span>fallback used</span>
              <strong>{sessionSnapshot?.usingFallback ? 'yes' : 'no'}</strong>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>priority</th>
                  <th>target</th>
                  <th>goal</th>
                  <th>result</th>
                  <th>grade cap</th>
                </tr>
              </thead>
              <tbody>
                {negotiationRows.map((row: NegotiationRow, index: number) => (
                  <tr key={row.id}>
                    <td>{index + 1}</td>
                    <td>{row.label}</td>
                    <td>{row.note}</td>
                    <td>
                      {row.attempt
                        ? row.attempt.status === 'success'
                          ? `${row.attempt.actualResolution} / ${formatFrameRate(row.attempt.actualFrameRate)}`
                          : row.attempt.errorCode
                        : 'pending'}
                    </td>
                    <td>{row.attempt?.gradeCap || row.gradeCap}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        <article className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Recovered Baseline</span>
              <h2>점검 기준 메모</h2>
            </div>
          </div>
          <ul className="note-list">
            <li>Day1 예외 복구 로그의 `CAMERA_REQUEST_*`, `RETRY_REQUESTED` 이벤트 명칭을 현재 bootstrap 로그에 그대로 반영했습니다.</li>
            <li>Day1 visibility 복구 리포트의 `ready -&gt; running` 이전 흐름을 참고해 `idle/requesting/ready/failed/stopped` 상태 전이를 고정했습니다.</li>
            <li>720p 실측 로그를 기준으로 1순위 목표를 `1280x720`으로 두고, `960x540 -&gt; 640x480` 순으로 fallback 사다리를 구성했습니다.</li>
            <li>획득 해상도는 E2의 `accuracy_grade` 상한 입력으로 그대로 넘길 수 있게 `standard/estimate/reject` cap을 즉시 계산합니다.</li>
          </ul>
        </article>

        <article className="panel span-2">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">Bootstrap Event Feed</span>
              <h2>런타임 이벤트</h2>
            </div>
          </div>
          <div className="event-feed">
            {eventFeed.length === 0 ? (
              <div className="event-empty">아직 기록된 bootstrap 이벤트가 없습니다.</div>
            ) : (
              eventFeed.map((eventItem) => (
                <article className="event-card" key={eventItem.id}>
                  <div className="event-title-row">
                    <strong>{eventItem.event}</strong>
                    <span>{eventItem.ts}</span>
                  </div>
                  <p>
                    {Object.entries(eventItem)
                      .filter(([key]) => !['id', 'event', 'ts'].includes(key))
                      .map(([key, value]) => `${key}=${String(value)}`)
                      .join(' · ') || 'no payload'}
                  </p>
                </article>
              ))
            )}
          </div>
        </article>
      </section>
    </main>
  )
}

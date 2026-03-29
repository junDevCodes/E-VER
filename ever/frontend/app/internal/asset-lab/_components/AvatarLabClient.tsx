'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import { createAvatarJob, fetchRuntime } from '../_lib/api'
import { useJobPolling } from '../_hooks/useJobPolling'
import StageTimeline from './StageTimeline'
import type { RuntimeResponse } from '../_lib/types'

const GlbPreview = dynamic(() => import('./GlbPreview'), { ssr: false })

const CARD: React.CSSProperties = {
  background: 'rgba(255,255,255,0.88)', border: '1px solid rgba(28,44,61,0.12)',
  borderRadius: 8, padding: 16, marginBottom: 16,
}
const LABEL: React.CSSProperties = { display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 4 }
const BTN: React.CSSProperties = {
  padding: '10px 20px', border: 'none', borderRadius: 6, fontWeight: 700,
  fontSize: 14, cursor: 'pointer', color: '#fff', background: '#226f70',
}

export default function AvatarLabClient() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const [runtime, setRuntime] = useState<RuntimeResponse | null>(null)
  const [jobId, setJobId] = useState<string | null>(searchParams.get('job'))
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const photoRef = useRef<HTMLInputElement>(null)

  const { data: job } = useJobPolling(jobId, !!jobId)

  useEffect(() => {
    fetchRuntime().then(setRuntime).catch(() => {})
  }, [])

  const submit = useCallback(async () => {
    if (!photoRef.current?.files?.[0]) { setError('전신 사진을 선택하세요'); return }
    setSubmitting(true)
    setError(null)

    const fd = new FormData()
    fd.append('photo', photoRef.current.files[0])

    try {
      const result = await createAvatarJob(fd)
      setJobId(result.job_id)
      router.replace(`?job=${result.job_id}`, { scroll: false })
    } catch (e: any) {
      setError(e.message)
    } finally {
      setSubmitting(false)
    }
  }, [])

  const artifacts = job?.artifacts || {}
  const avatarGlb = artifacts.avatar_glb

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, alignItems: 'start' }}>
      {/* 왼쪽 */}
      <div>
        <h1 style={{ fontSize: 22, margin: '0 0 4px' }}>Body Avatar 생성기</h1>
        <p style={{ color: '#617182', fontSize: 13, margin: '0 0 16px' }}>
          전신 사진 한 장으로 rigged avatar GLB를 생성합니다.
        </p>

        {runtime && (
          <div style={CARD}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>런타임 상태</div>
            <div style={{ fontSize: 13 }}>
              SAM3D: {runtime.sam3d.configured ? '✅ 설정됨' : '❌ 미설정'}
              {runtime.sam3d.timeout_seconds && ` (timeout: ${runtime.sam3d.timeout_seconds}s)`}
            </div>
          </div>
        )}

        <div style={CARD}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>입력 사진</div>
          <label style={LABEL}>전신 사진 (필수)</label>
          <input ref={photoRef} type="file" accept="image/png,image/jpeg,image/webp"
            onChange={e => {
              const file = e.target.files?.[0]
              setPreview(file ? URL.createObjectURL(file) : null)
            }} />
          {preview && <img src={preview} alt="preview" style={{ maxHeight: 200, borderRadius: 4, marginTop: 8, display: 'block' }} />}
          <p style={{ fontSize: 11, color: '#617182', margin: '8px 0 0' }}>
            머리부터 발끝까지 모두 보이는 정면 사진을 권장합니다. PNG/JPEG/WebP, 최대 10MB
          </p>
        </div>

        <div style={CARD}>
          <button type="button" style={{ ...BTN, opacity: submitting ? 0.6 : 1 }}
            disabled={submitting} onClick={submit}>
            {submitting ? '생성 중...' : 'Avatar 생성 시작'}
          </button>
        </div>
      </div>

      {/* 오른쪽 */}
      <div>
        {error && <div style={{ ...CARD, background: '#fde8e8', borderColor: '#b33a3a', color: '#b33a3a' }}>{error}</div>}

        {job && (
          <>
            <div style={CARD}>
              <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>
                진행 상태
                <span style={{ fontSize: 12, fontWeight: 400, color: '#617182', marginLeft: 8 }}>
                  {job.status} — {job.progress_percent}%
                </span>
              </div>
              {job.status === 'failed' && job.error_detail && (
                <div style={{ background: '#fde8e8', padding: 8, borderRadius: 4, fontSize: 12, marginBottom: 8 }}>
                  ❌ {job.error_detail}
                </div>
              )}
              <StageTimeline stages={job.stages} />
              <div style={{ fontSize: 11, color: '#617182', marginTop: 8, fontFamily: 'monospace' }}>
                job: {job.job_id}
              </div>
              <div style={{ fontSize: 11, color: '#617182', fontFamily: 'monospace' }}>
                {job.message}
              </div>
            </div>

            {avatarGlb && (
              <div style={CARD}>
                <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>결과</div>
                <GlbPreview url={avatarGlb.endpoint_path} title="Body Avatar" />
                <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
                  <a href={`${avatarGlb.endpoint_path}?download=1`} style={{ ...BTN, textDecoration: 'none', fontSize: 12 }}>
                    Avatar GLB ({(avatarGlb.size_bytes / 1024 / 1024).toFixed(1)}MB)
                  </a>
                  {(job.status === 'succeeded' || job.status === 'failed') && (
                    <a href={`/api/v1/internal/asset-lab/jobs/${job.job_id}/bundle`}
                      style={{ ...BTN, background: '#1c2c3d', textDecoration: 'none', fontSize: 12 }}>
                      ZIP 묶음 다운로드
                    </a>
                  )}
                </div>
              </div>
            )}

            {Object.keys(job.result_metadata).length > 0 && (
              <div style={CARD}>
                <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>메타데이터</div>
                <pre style={{ fontSize: 11, background: '#f5f5f5', padding: 8, borderRadius: 4, overflow: 'auto', maxHeight: 200 }}>
                  {JSON.stringify(job.result_metadata, null, 2)}
                </pre>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

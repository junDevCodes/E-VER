'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import { createGarmentJob, fetchRuntime } from '../_lib/api'
import { useJobPolling } from '../_hooks/useJobPolling'
import StageTimeline from './StageTimeline'
import type { RuntimeResponse } from '../_lib/types'

const GlbPreview = dynamic(() => import('./GlbPreview'), { ssr: false })

const CARD: React.CSSProperties = {
  background: 'rgba(255,255,255,0.88)', border: '1px solid rgba(28,44,61,0.12)',
  borderRadius: 8, padding: 16, marginBottom: 16,
}
const LABEL: React.CSSProperties = { display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 4 }
const INPUT: React.CSSProperties = {
  width: '100%', padding: '6px 10px', border: '1px solid rgba(28,44,61,0.2)',
  borderRadius: 4, fontSize: 14, boxSizing: 'border-box',
}
const BTN: React.CSSProperties = {
  padding: '10px 20px', border: 'none', borderRadius: 6, fontWeight: 700,
  fontSize: 14, cursor: 'pointer', color: '#fff', background: '#226f70',
}

export default function GarmentLabClient() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const [runtime, setRuntime] = useState<RuntimeResponse | null>(null)
  const [jobId, setJobId] = useState<string | null>(searchParams.get('job'))
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [frontPreview, setFrontPreview] = useState<string | null>(null)
  const [backPreview, setBackPreview] = useState<string | null>(null)
  const frontRef = useRef<HTMLInputElement>(null)
  const backRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)

  const { data: job } = useJobPolling(jobId, !!jobId)

  useEffect(() => {
    fetchRuntime().then(setRuntime).catch(() => {})
  }, [])

  const handleFilePreview = (e: React.ChangeEvent<HTMLInputElement>, setter: (v: string | null) => void) => {
    const file = e.target.files?.[0]
    if (file) {
      const url = URL.createObjectURL(file)
      setter(url)
    } else {
      setter(null)
    }
  }

  const submit = useCallback(async (quick: boolean) => {
    if (!frontRef.current?.files?.[0]) { setError('정면 이미지를 선택하세요'); return }
    setSubmitting(true)
    setError(null)

    const fd = new FormData()
    fd.append('front_image', frontRef.current.files[0])
    if (backRef.current?.files?.[0]) fd.append('back_image', backRef.current.files[0])

    if (quick) {
      fd.append('category', 'dress')
      fd.append('run_rigging', 'false')
    } else {
      const form = formRef.current
      if (!form) return
      const get = (name: string) => (form.querySelector(`[name="${name}"]`) as HTMLInputElement)?.value || ''
      fd.append('category', get('category') || 'dress')
      fd.append('run_rigging', get('run_rigging') === 'true' ? 'true' : 'false')
      fd.append('flux_guidance', get('flux_guidance') || '2.5')
      fd.append('flux_num_steps', get('flux_num_steps') || '8')
      fd.append('flux_seed', get('flux_seed') || '42')
      fd.append('flux_out_w', get('flux_out_w') || '1536')
      fd.append('flux_out_h', get('flux_out_h') || '1024')
      fd.append('trellis_seed', get('trellis_seed') || '0')
      fd.append('trellis_randomize_seed', get('trellis_randomize_seed') === 'false' ? 'false' : 'true')
      fd.append('trellis_steps', get('trellis_steps') || '12')
      fd.append('trellis_ss_guidance', get('trellis_ss_guidance') || '7.5')
      fd.append('trellis_slat_guidance', get('trellis_slat_guidance') || '7.5')
      fd.append('trellis_tex_guidance', get('trellis_tex_guidance') || '1.0')
      fd.append('trellis_decimation_target', get('trellis_decimation_target') || '300000')
      fd.append('trellis_texture_size', get('trellis_texture_size') || '2048')
      fd.append('rigging_target_faces', get('rigging_target_faces') || '5000')
    }

    try {
      const result = await createGarmentJob(fd)
      setJobId(result.job_id)
      router.replace(`?job=${result.job_id}`, { scroll: false })
    } catch (e: any) {
      setError(e.message)
    } finally {
      setSubmitting(false)
    }
  }, [])

  const artifacts = job?.artifacts || {}
  const rawGlb = artifacts.raw_glb
  const riggedGlb = artifacts.rigged_glb
  const frontTpose = artifacts.front_tpose

  return (
    <form ref={formRef} onSubmit={e => e.preventDefault()}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, alignItems: 'start' }}>
        {/* 왼쪽 */}
        <div>
          <h1 style={{ fontSize: 22, margin: '0 0 4px' }}>의류 에셋 생성기</h1>
          <p style={{ color: '#617182', fontSize: 13, margin: '0 0 16px' }}>
            의류 사진을 T-pose와 raw GLB로 빠르게 변환합니다. 자동 리깅은 선택 사항입니다.
          </p>

          {/* 런타임 */}
          {runtime && (
            <div style={CARD}>
              <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>런타임 상태</div>
              <div style={{ fontSize: 13, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                <span>flux2-tpose: {runtime.flux_tpose.configured ? '✅ 설정됨' : '❌ 미설정'}</span>
                <span>TRELLIS.2: {runtime.trellis.configured ? '✅ 설정됨' : '❌ 미설정'}</span>
                <span>Blender: {runtime.blender.available ? '✅ 사용 가능' : '⚠️ 사용 불가'}</span>
                <span>SAM3D: {runtime.sam3d.configured ? '✅ 설정됨' : '❌ 미설정'}</span>
              </div>
            </div>
          )}

          {/* 입력 */}
          <div style={CARD}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>입력 이미지</div>
            <label style={LABEL}>정면 의류 사진 (필수)</label>
            <input ref={frontRef} type="file" accept="image/png,image/jpeg,image/webp" style={{ marginBottom: 8 }}
              onChange={e => handleFilePreview(e, setFrontPreview)} />
            {frontPreview && <img src={frontPreview} alt="front" style={{ maxHeight: 120, borderRadius: 4, marginBottom: 8, display: 'block' }} />}

            <label style={LABEL}>후면 의류 사진 (선택)</label>
            <input ref={backRef} type="file" accept="image/png,image/jpeg,image/webp"
              onChange={e => handleFilePreview(e, setBackPreview)} />
            {backPreview && <img src={backPreview} alt="back" style={{ maxHeight: 120, borderRadius: 4, marginTop: 8, display: 'block' }} />}
            <p style={{ fontSize: 11, color: '#617182', margin: '8px 0 0' }}>PNG/JPEG/WebP, 이미지당 최대 10MB</p>
          </div>

          {/* 빠른 생성 */}
          <div style={CARD}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>빠른 생성</div>
            <p style={{ fontSize: 12, color: '#617182', margin: '0 0 8px' }}>
              기본 추천값으로 flux2-tpose와 TRELLIS.2를 실행해 raw GLB를 생성합니다.
            </p>
            <button type="button" style={{ ...BTN, opacity: submitting ? 0.6 : 1 }}
              disabled={submitting} onClick={() => submit(true)}>
              {submitting ? '생성 중...' : '빠르게 raw GLB 생성'}
            </button>
          </div>

          {/* 고급 옵션 */}
          <div style={CARD}>
            <button type="button" onClick={() => setShowAdvanced(!showAdvanced)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 14, color: '#226f70' }}>
              {showAdvanced ? '▼' : '▶'} 고급 옵션
            </button>
            {showAdvanced && (
              <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#226f70' }}>flux2-tpose</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div><label style={LABEL}>가이던스 강도</label><input name="flux_guidance" defaultValue="2.5" style={INPUT} /></div>
                  <div><label style={LABEL}>추론 스텝 수</label><input name="flux_num_steps" defaultValue="8" style={INPUT} /></div>
                  <div><label style={LABEL}>시드</label><input name="flux_seed" defaultValue="42" style={INPUT} /></div>
                  <div><label style={LABEL}>출력 너비</label><input name="flux_out_w" defaultValue="1536" style={INPUT} /></div>
                  <div><label style={LABEL}>출력 높이</label><input name="flux_out_h" defaultValue="1024" style={INPUT} /></div>
                </div>

                <div style={{ fontSize: 13, fontWeight: 600, color: '#226f70', marginTop: 8 }}>TRELLIS.2</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div><label style={LABEL}>시드</label><input name="trellis_seed" defaultValue="0" style={INPUT} /></div>
                  <div><label style={LABEL}>시드 랜덤화</label><select name="trellis_randomize_seed" style={INPUT}><option value="true">예</option><option value="false">아니오</option></select></div>
                  <div><label style={LABEL}>생성 스텝 수</label><input name="trellis_steps" defaultValue="12" style={INPUT} /></div>
                  <div><label style={LABEL}>형상 안정화 가이던스</label><input name="trellis_ss_guidance" defaultValue="7.5" style={INPUT} /></div>
                  <div><label style={LABEL}>구조 가이던스</label><input name="trellis_slat_guidance" defaultValue="7.5" style={INPUT} /></div>
                  <div><label style={LABEL}>텍스처 가이던스</label><input name="trellis_tex_guidance" defaultValue="1.0" style={INPUT} /></div>
                  <div><label style={LABEL}>목표 폴리곤 수</label><input name="trellis_decimation_target" defaultValue="300000" style={INPUT} /></div>
                  <div><label style={LABEL}>텍스처 해상도</label><input name="trellis_texture_size" defaultValue="2048" style={INPUT} /></div>
                </div>

                <div style={{ fontSize: 13, fontWeight: 600, color: '#226f70', marginTop: 8 }}>Blender 자동 리깅</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div><label style={LABEL}>자동 리깅 실행</label><select name="run_rigging" style={INPUT}><option value="false">아니오</option><option value="true">예</option></select></div>
                  <div><label style={LABEL}>의류 카테고리</label>
                    <select name="category" style={INPUT}>
                      <option value="top">상의</option><option value="bottom">하의</option>
                      <option value="dress">드레스</option><option value="outer">아우터</option>
                      <option value="accessory">액세서리</option>
                    </select>
                  </div>
                  <div><label style={LABEL}>리깅 목표 face 수</label><input name="rigging_target_faces" defaultValue="5000" style={INPUT} /></div>
                </div>

                <button type="button" style={{ ...BTN, marginTop: 8, background: '#1c2c3d', opacity: submitting ? 0.6 : 1 }}
                  disabled={submitting} onClick={() => submit(false)}>
                  {submitting ? '생성 중...' : '고급 설정으로 실행'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 오른쪽 */}
        <div>
          {error && <div style={{ ...CARD, background: '#fde8e8', borderColor: '#b33a3a', color: '#b33a3a' }}>{error}</div>}

          {job && (
            <>
              {/* 진행 상태 */}
              <div style={CARD}>
                <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>
                  진행 상태
                  <span style={{ fontSize: 12, fontWeight: 400, color: '#617182', marginLeft: 8 }}>
                    {job.status} — {job.progress_percent}%
                  </span>
                </div>
                {job.status === 'partial' && (
                  <div style={{ background: '#fef3cd', padding: 8, borderRadius: 4, fontSize: 12, marginBottom: 8 }}>
                    ⚠️ raw GLB는 사용 가능하지만 자동 리깅은 실패했습니다.
                  </div>
                )}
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

              {/* 결과 */}
              {Object.keys(artifacts).length > 0 && (
                <div style={CARD}>
                  <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>결과</div>

                  {/* T-pose 미리보기 */}
                  {frontTpose && (
                    <div style={{ marginBottom: 12 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>T-pose 결과</div>
                      <img src={frontTpose.endpoint_path} alt="tpose" style={{ maxHeight: 200, borderRadius: 4 }} />
                    </div>
                  )}

                  {/* 3D 미리보기 */}
                  {(rawGlb || riggedGlb) && (
                    <GlbPreview
                      url={(riggedGlb || rawGlb)!.endpoint_path}
                      title={riggedGlb ? '리깅 완료 GLB' : '원본 GLB'}
                    />
                  )}

                  {/* 다운로드 */}
                  <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {rawGlb && (
                      <a href={`${rawGlb.endpoint_path}?download=1`} style={{ ...BTN, textDecoration: 'none', fontSize: 12 }}>
                        원본 GLB ({(rawGlb.size_bytes / 1024 / 1024).toFixed(1)}MB)
                      </a>
                    )}
                    {riggedGlb && (
                      <a href={`${riggedGlb.endpoint_path}?download=1`} style={{ ...BTN, background: '#2f7d4d', textDecoration: 'none', fontSize: 12 }}>
                        리깅 GLB ({(riggedGlb.size_bytes / 1024 / 1024).toFixed(1)}MB)
                      </a>
                    )}
                    {(job.status === 'succeeded' || job.status === 'partial' || job.status === 'failed') && (
                      <a href={`/api/v1/internal/asset-lab/jobs/${job.job_id}/bundle`} style={{ ...BTN, background: '#1c2c3d', textDecoration: 'none', fontSize: 12 }}>
                        ZIP 묶음 다운로드
                      </a>
                    )}
                  </div>
                </div>
              )}

              {/* 메타데이터 */}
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
    </form>
  )
}

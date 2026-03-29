import type { RuntimeResponse, JobAcceptedResponse, JobStatusResponse } from './types'

const BASE = '/api/v1/internal/asset-lab'

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { cache: 'no-store', ...init })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.detail || `요청 실패: ${res.status}`)
  }
  return res.json()
}

export async function fetchRuntime(): Promise<RuntimeResponse> {
  return apiFetch<RuntimeResponse>('/runtime')
}

export async function createGarmentJob(formData: FormData): Promise<JobAcceptedResponse> {
  return apiFetch<JobAcceptedResponse>('/garments/jobs', {
    method: 'POST',
    body: formData,
  })
}

export async function createAvatarJob(formData: FormData): Promise<JobAcceptedResponse> {
  return apiFetch<JobAcceptedResponse>('/avatars/jobs', {
    method: 'POST',
    body: formData,
  })
}

export async function fetchJobStatus(jobId: string, signal?: AbortSignal): Promise<JobStatusResponse> {
  return apiFetch<JobStatusResponse>(`/jobs/${jobId}`, { signal })
}

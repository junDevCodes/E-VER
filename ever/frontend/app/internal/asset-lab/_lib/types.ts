export type JobType = 'garment' | 'avatar'
export type JobStatusValue = 'queued' | 'running' | 'succeeded' | 'partial' | 'failed'
export type StageStatus = 'pending' | 'running' | 'completed' | 'failed' | 'skipped'

export interface RuntimeServiceStatus {
  configured: boolean
  label: string
  timeout_seconds?: number | null
}

export interface BlenderRuntimeStatus {
  available: boolean
  label: string
}

export interface RuntimeResponse {
  enabled: boolean
  garment_quick_generate_available: boolean
  garment_auto_rigging_available: boolean
  avatar_generate_available: boolean
  flux_tpose: RuntimeServiceStatus
  trellis: RuntimeServiceStatus
  sam3d: RuntimeServiceStatus
  blender: BlenderRuntimeStatus
}

export interface ArtifactView {
  key: string
  label: string
  media_type: string
  file_name: string
  size_bytes: number
  endpoint_path: string
}

export interface StageView {
  key: string
  label: string
  status: StageStatus
  message: string
  started_at?: string | null
  completed_at?: string | null
}

export interface JobStatusResponse {
  schema_version: number
  job_id: string
  job_type: JobType
  status: JobStatusValue
  active_stage?: string | null
  progress_percent: number
  message: string
  created_at: string
  updated_at: string
  started_at?: string | null
  finished_at?: string | null
  heartbeat_at?: string | null
  runner_pid?: number | null
  active_stage_started_at?: string | null
  error_code?: string | null
  error_detail?: string | null
  workspace_path: string
  request_context: Record<string, unknown>
  stages: StageView[]
  artifacts: Record<string, ArtifactView>
  result_metadata: Record<string, unknown>
}

export interface JobAcceptedResponse {
  job_id: string
  status: JobStatusValue
  status_endpoint: string
}

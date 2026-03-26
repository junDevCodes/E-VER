/** 2D 이미지 피팅 API 응답 타입. */

/* ── 핏 분석 ── */

export interface FitPartResult {
  part: string;
  garment_dim: number;
  body_dim: number;
  ease: number;
  fit_label: string;
  wearable?: boolean;
}

export interface LengthPartResult {
  part: string;
  garment_dim: number;
  body_dim: number;
  ease: number;
  fit_label: string;
}

export interface SizeFitResult {
  wearable: boolean;
  score: number | null;
  fit_parts: FitPartResult[];
  length_parts: LengthPartResult[];
  warnings: string[];
}

export interface Gate1Result {
  passed: boolean;
  pose_type: string | null;
  warnings: string[];
}

/* ── 세션 ── */

export type FitOperation = "replace" | "layer_outside" | "add_base";

export interface ImageFitSessionResponse {
  id: string;
  garment_id: string;
  status: string;
  height_cm: number;
  weight_kg: number;
  gender: string;
  operation: string;
  recommended_size: string | null;
  recommended_score: number | null;
  prompt: string | null;
  generated_image_url: string | null;
  colab_task_id: string | null;
  error_message: string | null;
  duration_seconds: number | null;
  created_at: string;
  updated_at: string;
}

export interface GenerateTaskResponse {
  task_id: string;
  status: string;
  created_at: number | null;
  completed_at: number | null;
  image_url: string | null;
  error: string | null;
}

/* ── 사이즈별 분석 결과 ── */

export interface ImageFitAnalysis {
  id: string;
  session_id: string;
  garment_size_id: string;
  is_wearable: boolean;
  overall_fit_label: string;
  shoulder_ease_cm: number | null;
  chest_ease_cm: number | null;
  waist_ease_cm: number | null;
  hip_ease_cm: number | null;
  thigh_ease_cm: number | null;
  shoulder_fit_label: string | null;
  chest_fit_label: string | null;
  waist_fit_label: string | null;
  hip_fit_label: string | null;
  sleeve_length_label: string | null;
  garment_length_label: string | null;
  unwearable_reason: string | null;
  prompt: string | null;
  size: string;
}

/* ── 의류 ── */

export interface GarmentListItem {
  id: string;
  brand_id: string;
  name: string;
  category: string;
  description: string | null;
  material: string | null;
  thumbnail_url: string | null;
  is_active: boolean;
  created_at: string;
}

export interface GarmentSizeItem {
  id: string;
  garment_id: string;
  size: string;
  fit_type: string;
  shoulder_width_cm: number | null;
  chest_cm: number | null;
  total_length_cm: number | null;
  waist_cm: number | null;
  hip_cm: number | null;
  sleeve_length_cm: number | null;
  inseam_cm: number | null;
  rise_cm: number | null;
  thigh_cm: number | null;
  hem_cm: number | null;
  created_at: string;
  updated_at: string;
}

/* ── 의류 이미지 ── */

export interface GarmentImageItem {
  id: string;
  image_url: string;
  image_type: string;
  sort_order: number;
  is_primary: boolean;
}

/* ── GPU 상태 ── */

export interface GpuHealthResponse {
  status: string;
  gpu: string;
  vram_used_gb: number;
  vram_total_gb: number;
  active_tasks: number;
}

/* ── VLM 의류 인식 (Colab /recognize) ── */

export interface RecognizeResponse {
  passed: boolean;
  category_id: number;
  category_name: string;
  category_confidence: number;
  nickname: string;
  nickname_confidence: number;
  attributes: Record<string, string>;
  top3_categories: { id: number; name: string; score: number }[];
  top3_nicknames: { name: string; score: number }[];
  warnings: string[];
}

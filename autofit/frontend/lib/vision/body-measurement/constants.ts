// ─── 측정 경로 이름 (measurement_method) ───
// 어떤 측정 알고리즘이 core field를 산출했는지 나타낸다.
export const MEASUREMENT_METHODS = {
  silhouette_depth: 'silhouette_depth',
  silhouette_bmi: 'silhouette_bmi',
  keypoint: 'keypoint',
  user_input: 'user_input',
} as const

export type MeasurementMethod = typeof MEASUREMENT_METHODS[keyof typeof MEASUREMENT_METHODS]

// ─── 제품 provenance (measurement_provenance) ───
// 제품 UX 관점에서 현재 추천이 자동/자동+입력/입력 전용 중 무엇으로 유지되는지 나타낸다.
// measurement_method와 구분: method는 알고리즘, provenance는 UX 경로.
export const MEASUREMENT_PROVENANCES = {
  auto: 'auto',
  auto_plus_user: 'auto_plus_user',
  user_only: 'user_only',
} as const

export type MeasurementProvenance = typeof MEASUREMENT_PROVENANCES[keyof typeof MEASUREMENT_PROVENANCES]

// ─── accuracy grade ───
// QualityGate의 QUALITY_GATE_GRADES와 동일 값을 사용하지만,
// body-measurement 모듈은 quality-gate에 직접 의존하지 않으므로 독립 정의한다.
export const ACCURACY_GRADES = {
  premium: 'premium',
  standard: 'standard',
  estimate: 'estimate',
} as const

export type AccuracyGrade = typeof ACCURACY_GRADES[keyof typeof ACCURACY_GRADES]

export const ACCURACY_GRADE_ORDER: Record<AccuracyGrade, number> = {
  premium: 3,
  standard: 2,
  estimate: 1,
} as const

// ─── 랜드마크 인덱스 매핑 (MediaPipe Pose Lite 33-landmark) ───
export const LANDMARK = {
  NOSE: 0,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
} as const

// 선형 거리 측정에 사용하는 segment chain 정의
export const ARM_CHAIN_LEFT: readonly number[] = [LANDMARK.LEFT_SHOULDER, LANDMARK.LEFT_ELBOW, LANDMARK.LEFT_WRIST]
export const ARM_CHAIN_RIGHT: readonly number[] = [LANDMARK.RIGHT_SHOULDER, LANDMARK.RIGHT_ELBOW, LANDMARK.RIGHT_WRIST]
export const INSEAM_CHAIN_LEFT: readonly number[] = [LANDMARK.LEFT_HIP, LANDMARK.LEFT_KNEE, LANDMARK.LEFT_ANKLE]
export const INSEAM_CHAIN_RIGHT: readonly number[] = [LANDMARK.RIGHT_HIP, LANDMARK.RIGHT_KNEE, LANDMARK.RIGHT_ANKLE]

// ─── Depth Ratios (정면 너비 → 전후 깊이 비율) ───
// Python 원본(contract_api/service.py)에는 shoulder, waist 2부위만 존재.
// hip, chest는 E3에서 추가한 값으로, 인체 해부학 비율 기반 추정치다.
// E6 HW handoff 시 이 차이를 명시한다.
export const DEPTH_RATIOS = {
  shoulder: 0.60,
  waist: 0.71,
  hip: 0.65,
  chest: 0.62,
} as const

export type BodyPart = keyof typeof DEPTH_RATIOS

export const DEPTH_RATIOS_SILHOUETTE = {
  shoulder: 0.58,
  waist: 0.65,
  hip: 0.63,
  chest: 0.60,
} as const

// ─── BMI 연속 보간 팩터 breakpoint 테이블 ───
// Python contract_api/service.py `_lerp_bmi_factor` 포팅 기준

export interface BmiBreakpoint {
  readonly bmi: number
  readonly factor: number
}

// silhouette 경로용 (Path 2 — silhouette_bmi)
export const BMI_FACTOR_BREAKPOINTS_SILHOUETTE: readonly BmiBreakpoint[] = [
  { bmi: 15.0, factor: 0.88 },
  { bmi: 18.5, factor: 0.90 },
  { bmi: 22.0, factor: 0.91 },
  { bmi: 25.0, factor: 0.92 },
  { bmi: 30.0, factor: 0.93 },
  { bmi: 40.0, factor: 0.95 },
] as const

// keypoint 경로용 (Path 3 — keypoint)
export const BMI_FACTOR_BREAKPOINTS_KEYPOINT: readonly BmiBreakpoint[] = [
  { bmi: 15.0, factor: 0.80 },
  { bmi: 18.5, factor: 0.84 },
  { bmi: 22.0, factor: 0.88 },
  { bmi: 25.0, factor: 0.91 },
  { bmi: 30.0, factor: 0.94 },
  { bmi: 40.0, factor: 0.96 },
] as const

// BMI 미입력 시 기본 둘레 보정 계수 (keypoint 경로의 BMI 22.0 기준값과 일치)
export const DEFAULT_BMI_CIRCUMFERENCE_FACTOR = 0.88

// ─── 기본값 ───
export const DEFAULT_HEIGHT_CM = 170

// ─── 마스크 stale 판정 기준 ───
// QualityGate의 BACKLIGHT_STALE_THRESHOLD_MS = 500과 동일 기준.
// 마스크 timestamp가 현재 프레임 기준 500ms 이상 오래되면 stale로 판정한다.
export const MASK_STALE_THRESHOLD_MS = 500

// ─── confidence penalty 정의 ───
export const CONFIDENCE_PENALTY_NO_BMI = 0.10
export const CONFIDENCE_PENALTY_NO_HEIGHT = 0.15
export const CONFIDENCE_PENALTY_MASK_UNAVAILABLE = 0.10

export const CONFIDENCE_MAX = 0.99
export const CONFIDENCE_MIN = 0.0

// ─── neck_to_hip_cm 랜드마크 선택 근거 ───
// MediaPipe Pose Lite에는 목(neck) 전용 랜드마크가 없다.
// Landmark 0(코/nose)은 해부학적 목 위치에 가장 가까운 상단 기준점이므로 목 대용으로 사용한다.
// 어깨 중간점(11,12 midpoint)을 사용하면 torso_length_cm과 동일해지므로 구분을 위해 코를 기준으로 유지한다.
export const NECK_PROXY_LANDMARK = LANDMARK.NOSE

// ─── 허리 y좌표 보간 비율 ───
// 허리 높이는 어깨 중간점과 힙 중간점 사이에서 위로 30% 지점으로 정의한다.
export const WAIST_Y_INTERPOLATION_RATIO = 0.30

// ─── 실루엣 너비 추출 multi-row 안정화 ───
// 단일 row scan의 프레임간 ±2~5px jitter를 줄이기 위해
// 대상 row ± RADIUS 범위(총 2*RADIUS+1 rows)에서 median을 취한다.
export const SILHOUETTE_MULTI_ROW_RADIUS = 2

// ─── temporal smoothing ───
export const SMOOTHING_WINDOW_SIZE = 5
export const SMOOTHING_OUTLIER_SIGMA = 2

// ─── 측정 주기 ───
export const MEASUREMENT_INTERVAL_MS = 1000

// ─── 추천 핵심 필드 (core 5) ───
// I-2: completeness gate에서 이 필드가 모두 non-null이어야 측정 성공으로 간주한다.
export const CORE_FIELDS = [
  'shoulder_width_cm',
  'chest_circumference_cm',
  'waist_circumference_cm',
  'hip_circumference_cm',
  'height_cm',
] as const

export type CoreField = typeof CORE_FIELDS[number]

// ─── user_input baseline 인체 비율 추정 상수 ───
// I-1: 자동 측정 불가 시 height_cm + BMI로 추정 둘레를 생성한다.
// 출처: 일반 인체 비례 (Pheasant 1996, ISO 7250 참조) 기반 근사.
// accuracy_grade=estimate, E6 GT 캘리브레이션에서 상수 튜닝 예정.
export const DEFAULT_BMI = 22.0

export const ANTHROPOMETRIC_RATIOS = {
  shoulder_width: 0.259,
  chest_base: 0.51,
  chest_bmi_coeff: 0.0071,
  waist_base: 0.43,
  waist_bmi_coeff: 0.0111,
  hip_base: 0.52,
  hip_bmi_coeff: 0.0079,
  arm_length: 0.335,
  inseam: 0.45,
  torso_length: 0.30,
  neck_to_hip: 0.47,
} as const

export const CONFIDENCE_PENALTY_USER_INPUT = 0.20

// ─── structured user_input 검증 범위 ───
// E3-A02: user_input baseline 계약에서 허용하는 입력 범위.
// height_cm: 필수, weight_kg: 선택, body_shape_hint: 확장(비차단).
export const USER_INPUT_RANGES = {
  heightCm: { min: 100, max: 250 },
  weightKg: { min: 20, max: 300 },
} as const

// ─── 측정 필드 목록 (계약 검증용) ───
export const MEASUREMENT_FIELDS = [
  'shoulder_width_cm',
  'chest_circumference_cm',
  'waist_circumference_cm',
  'hip_circumference_cm',
  'height_cm',
  'arm_length_left_cm',
  'arm_length_right_cm',
  'inseam_left_cm',
  'inseam_right_cm',
  'torso_length_cm',
  'neck_to_hip_cm',
] as const

export type MeasurementField = typeof MEASUREMENT_FIELDS[number]

// ─── 측면/추가 필드 (E3-03: 18+α 계약 확장) ───
export const EXTENDED_MEASUREMENT_FIELDS = [
  'chest_depth_cm',
  'waist_depth_cm',
  'hip_depth_cm',
  'chest_width_cm',
  'waist_width_cm',
  'hip_width_cm',
  'shoulder_slope_deg',
] as const

export type ExtendedMeasurementField = typeof EXTENDED_MEASUREMENT_FIELDS[number]

export const MEASUREMENT_META_FIELDS = [
  'measurement_method',
  'accuracy_grade',
  'confidence_score',
  'timestamp_ms',
] as const

export type MeasurementMetaField = typeof MEASUREMENT_META_FIELDS[number]

// ─── 측면 포즈 감지 임계값 (E3-03) ───
// 3중 앙상블: 어깨 회전각 + visibility + nose-ear
// 2/3 합의 시 측면 판정

// Signal 1: 어깨 너비 비율. 정면 대비 현재 어깨 x간격 비율이 이보다 작으면 측면 신호.
export const SIDE_POSE_SHOULDER_RATIO_THRESHOLD = 0.50
// Signal 2: 좌/우 어깨 visibility 차이. 이보다 크면 측면 신호.
export const SIDE_POSE_VISIBILITY_DIFF_THRESHOLD = 0.30
// Signal 3: 코-귀 겹침. nose.x가 한 쪽 귀와의 거리가 귀 간격 대비 이보다 작으면 측면 신호.
export const SIDE_POSE_NOSE_EAR_OVERLAP_THRESHOLD = 0.30
// 앙상블 합의 최소 수 (3개 시그널 중 quorum개 이상 일치)
export const SIDE_POSE_ENSEMBLE_QUORUM = 2
// 정면 기준 어깨 너비 (normalized). 초기 감지 후 실제 frontal width로 갱신.
export const DEFAULT_FRONTAL_SHOULDER_WIDTH = 0.25

// ─── 공통 랜드마크 타입 ───
export interface Landmark {
  x: number
  y: number
  z?: number
  visibility?: number
}

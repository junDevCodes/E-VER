# 2D 이미지 피팅 API

전신 사진과 의류 정보를 기반으로 핏 분석 및 가상 착장 이미지를 생성한다.

**Base URL**: `/api/v1/image-fitting`

---

## 아키텍처

```
클라이언트 → Ever 백엔드 (FastAPI) → Colab GPU 서버 (A100 + ngrok)
                  │                         │
                  │  POST /sessions          │  POST /analyze
                  │  POST /generate          │  POST /generate
                  │  GET  /task              │  GET  /tasks/{id}
                  ▼                         ▼
              PostgreSQL              GPU 추론 (FLUX.1)
```

- 백엔드: 세션/분석 결과 DB 관리, Colab 호출 프록시
- Colab: MediaPipe 신체 측정, 핏 분석, FLUX.1 이미지 생성

---

## 환경 변수

| 변수 | 설명 | 예시 |
|------|------|------|
| `COLAB_GPU_URL` | Colab ngrok 서버 URL | `https://xxx.ngrok-free.dev` |
| `COLAB_GPU_API_KEY` | Colab API 인증 키 | `changeme` |

---

## 인증 (Authentication)

### 현재 상태

현재 Image Fitting 7개 엔드포인트는 **인증이 적용되지 않은 상태**이다.
어떤 인증 의존성(`get_optional_user`, `get_current_user`)도 사용하지 않으며,
모든 요청이 비인증으로 처리된다. `user_id`는 항상 `NULL`로 저장된다.

### 목표 상태

전체 7개 엔드포인트에 **JWT Bearer 인증을 필수로 전환**한다 (`get_current_user`).

| # | 엔드포인트 | 현재 인증 | 목표 인증 |
|---|-----------|----------|----------|
| 1 | `GET /gpu-health` | 없음 | `get_current_user` (JWT 필수) |
| 2 | `POST /sessions` | 없음 | `get_current_user` (JWT 필수) |
| 3 | `POST /sessions/{id}/generate` | 없음 | `get_current_user` (JWT 필수) |
| 4 | `GET /sessions/{id}/task` | 없음 | `get_current_user` (JWT 필수) |
| 5 | `GET /sessions/{id}/analyses` | 없음 | `get_current_user` (JWT 필수) |
| 6 | `GET /sessions/{id}/image` | 없음 | `get_current_user` (JWT 필수) |
| 7 | `POST /recognize` | 없음 | `get_current_user` (JWT 필수) |

### 프론트엔드 영향

- `fitFetch` (Image Fitting 전용 fetch 래퍼)에 **`Authorization: Bearer <access_token>` 헤더 전송을 추가**해야 한다.
- 비로그인 사용자에게는 2D 이미지 시착 기능 진입 전 **로그인 유도 UI**가 필요하다.

### 관련 이슈

관련 이슈: #TBD

---

## 엔드포인트

### 1. GPU 헬스체크

```
GET /api/v1/image-fitting/gpu-health
```

Colab GPU 서버 연결 상태를 확인한다.

**응답 200**
```json
{
  "status": "ok",
  "gpu": "NVIDIA A100-SXM4-80GB",
  "vram_used_gb": 42.23,
  "vram_total_gb": 85.09,
  "active_tasks": 0
}
```

**에러 503**: GPU 서버 연결 실패

---

### 2. 세션 생성 + 핏 분석

```
POST /api/v1/image-fitting/sessions
Content-Type: multipart/form-data
```

전신 사진을 업로드하고, 의류의 모든 사이즈에 대해 핏 분석을 실행한다.
착용 가능한(wearable) 사이즈마다 이미지 생성용 prompt를 생성한다.

**요청 파라미터**

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| `person_image` | File | O | 전신 사진 (JPG/PNG) |
| `garment_id` | UUID | O | 의류 ID (DB에 등록된 의류) |
| `height_cm` | float | O | 키 (cm, 1~250) |
| `weight_kg` | float | O | 몸무게 (kg, 1~300) |
| `gender` | string | O | `male` 또는 `female` |
| `operation` | string | X | `replace` (기본), `layer_outside`, `add_base` |

**operation 설명**
- `replace`: 해당 슬롯의 기존 옷을 새 옷으로 교체
- `layer_outside`: 기존 옷 위에 레이어링
- `add_base`: 베이스 레이어로 추가

**응답 200**
```json
{
  "id": "30dff17b-91a4-4feb-9000-f54e2ab06046",
  "garment_id": "cc911909-31da-462f-8954-34d3993c7bdc",
  "status": "completed",
  "height_cm": 173.0,
  "weight_kg": 68.0,
  "gender": "male",
  "operation": "replace",
  "recommended_size": "L",
  "recommended_score": -6.79,
  "prompt": "the person from image 1 ...",
  "generated_image_url": null,
  "colab_task_id": null,
  "error_message": null,
  "duration_seconds": null,
  "created_at": "2026-03-24T00:50:04.913835Z",
  "updated_at": "2026-03-24T00:50:48.608777Z"
}
```

**응답 필드**

| 필드 | 설명 |
|------|------|
| `status` | `pending` → `analyzing` → `completed` / `failed` |
| `recommended_size` | 점수 기반 추천 사이즈 (wearable 중 최고점) |
| `recommended_score` | 추천 사이즈 점수 (0에 가까울수록 이상적 핏) |
| `prompt` | 추천 사이즈의 이미지 생성용 프롬프트 |

**내부 저장 구조 (image_fit_analyses 테이블)**

세션 생성 시 모든 사이즈에 대한 분석 결과가 DB에 저장된다:

| 사이즈 | is_wearable | overall_fit_label | prompt |
|--------|-------------|-------------------|--------|
| S | false | too tight | null |
| M | false | too tight | null |
| L | true | fitted | "the person ..." |
| XL | true | very loose | "the person ..." |

- `is_wearable: true`인 사이즈만 `prompt`가 생성됨
- `prompt`는 해당 사이즈의 핏 특성(fitted/loose 등)이 반영된 개별 프롬프트

**에러**

| 코드 | 상황 |
|------|------|
| 404 | 의류를 찾을 수 없음 |
| 422 | 사이즈 정보 없음 / 전신 검증 실패 / 레이어링 불가 |
| 503 | GPU 서버 연결 실패 또는 타임아웃 |

---

### 3. 착장 이미지 생성

```
POST /api/v1/image-fitting/sessions/{session_id}/generate
Content-Type: multipart/form-data
```

특정 사이즈(또는 추천 사이즈)로 가상 착장 이미지를 생성한다.
비동기 처리 — task_id를 반환하고, 폴링으로 결과를 조회한다.

**요청 파라미터**

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| `person_image` | File | O | 전신 사진 (세션 생성 시와 동일) |
| `garment_image` | File | X | 의류 사진 (reference image) |
| `size` | string | X | 생성할 사이즈 (`S`, `M`, `L`, `XL` 등) |

**size 파라미터 동작**
- **미지정**: 추천 사이즈(`recommended_size`)의 프롬프트로 생성
- **지정**: 해당 사이즈의 개별 프롬프트로 생성 (wearable 사이즈만 가능)

**사용 예시**

```bash
# 추천 사이즈(L)로 생성
curl -X POST /sessions/{id}/generate \
  -F "person_image=@person.jpg" \
  -F "garment_image=@garment.png"

# XL 사이즈로 생성 (오버핏)
curl -X POST /sessions/{id}/generate \
  -F "person_image=@person.jpg" \
  -F "garment_image=@garment.png" \
  -F "size=XL"
```

**응답 200**
```json
{
  "task_id": "7eabe8de-f9fb-4df5-ab9e-99d6be2136fe",
  "status": "queued",
  "created_at": null,
  "completed_at": null,
  "image_url": null,
  "error": null
}
```

**에러**

| 코드 | 상황 |
|------|------|
| 404 | 세션을 찾을 수 없음 |
| 422 | 분석 미완료 / 지정 사이즈가 착용 불가 / 프롬프트 없음 |
| 503 | GPU 서버 오류 |

---

### 4. 생성 태스크 상태 조회

```
GET /api/v1/image-fitting/sessions/{session_id}/task
```

이미지 생성 태스크의 진행 상태를 폴링한다.

**응답 200**
```json
{
  "task_id": "7eabe8de-f9fb-4df5-ab9e-99d6be2136fe",
  "status": "completed",
  "created_at": 1774313464.97,
  "completed_at": 1774313521.18,
  "image_url": "/tasks/7eabe8de-.../image",
  "error": null
}
```

**status 값**

| 값 | 설명 |
|----|------|
| `queued` | GPU 큐 대기 중 |
| `generating` | 이미지 생성 중 |
| `completed` | 생성 완료 — `image_url`로 다운로드 가능 |
| `failed` | 생성 실패 — `error`에 사유 |

**이미지 다운로드**

`image_url`은 Colab GPU 서버의 상대 경로이다. 전체 URL:
```
GET {COLAB_GPU_URL}/tasks/{task_id}/image
Headers: X-API-Key: {COLAB_GPU_API_KEY}
         ngrok-skip-browser-warning: true
```

---

## 전체 플로우

```
1. POST /sessions        (전신사진 + 의류ID + 신체정보)
       ↓ ~40초
   응답: 세션 생성 + 전 사이즈 핏 분석 완료
         recommended_size = "L"
         wearable: L, XL  /  unwearable: S, M

2. POST /sessions/{id}/generate  (사진 + 의류이미지 + size=L)
       ↓ 즉시
   응답: task_id (queued)

3. GET /sessions/{id}/task       (폴링, 3~5초 간격)
       ↓ ~50초
   응답: status=completed, image_url 포함

4. GET {COLAB_GPU_URL}/tasks/{task_id}/image  (이미지 다운로드)

※ wearable 사이즈 각각에 대해 2~4를 반복하면 사이즈별 비교 가능
```

---

## Colab GPU 서버 API (내부)

노트북(`image_fit_api_server.ipynb`)이 Colab에서 제공하는 엔드포인트.
백엔드가 프록시하므로 클라이언트가 직접 호출할 일은 없다.

| 엔드포인트 | 메서드 | 설명 | 처리 방식 |
|-----------|--------|------|----------|
| `/health` | GET | 서버/GPU 상태 | sync |
| `/analyze` | POST | 핏 분석 (전 사이즈) | sync, 5~40초 |
| `/generate` | POST | 이미지 생성 요청 | async, task_id 반환 |
| `/tasks/{id}` | GET | 생성 태스크 폴링 | sync |
| `/tasks/{id}/image` | GET | 생성 이미지 다운로드 | JPEG |

**인증**: 모든 엔드포인트에 `X-API-Key` 헤더 필요 (`/health` 제외)

### `/analyze` 응답 구조

```json
{
  "gate1": { "passed": true, "pose_type": "T-pose", "warnings": [] },
  "body_measurements": { "chest": 95.7, "waist": 80.2, ... },
  "body_confidence": "standard",
  "outfit_state": { "upper": {...}, "lower": {...} },
  "fit_results": {
    "S":  { "wearable": false, "score": null, "fit_parts": [...], ... },
    "M":  { "wearable": false, "score": null, "fit_parts": [...], ... },
    "L":  { "wearable": true,  "score": -6.79, "fit_parts": [...], ... },
    "XL": { "wearable": true,  "score": -12.3, "fit_parts": [...], ... }
  },
  "recommended_size": "L",
  "recommended_score": -6.79,
  "prompt": "...(추천 사이즈 프롬프트)",
  "prompts": {
    "L": "...(L 사이즈 프롬프트)",
    "XL": "...(XL 사이즈 프롬프트)"
  }
}
```

- `prompt`: 추천 사이즈의 프롬프트 (하위 호환)
- `prompts`: 착용 가능한 모든 사이즈의 프롬프트 (신규)

---

## 데이터 모델

### image_fitting_sessions

| 컬럼 | 타입 | 설명 |
|------|------|------|
| id | UUID | PK |
| user_id | UUID | FK → users (nullable, 비회원 허용) |
| garment_id | UUID | FK → garments |
| status | string | pending / analyzing / generating / completed / failed |
| height_cm | float | 키 |
| weight_kg | float | 몸무게 |
| gender | string | male / female |
| operation | string | replace / layer_outside / add_base |
| recommended_size | string | 추천 사이즈 |
| recommended_score | float | 추천 점수 |
| prompt | text | 추천 사이즈 프롬프트 |
| colab_task_id | string | 현재 생성 중인 task ID |
| accuracy_grade | string | premium / standard / estimate |

### image_fit_analyses

세션당 사이즈 수만큼 레코드가 생성된다.

| 컬럼 | 타입 | 설명 |
|------|------|------|
| id | UUID | PK |
| session_id | UUID | FK → image_fitting_sessions |
| garment_size_id | UUID | FK → garment_sizes |
| is_wearable | bool | 착용 가능 여부 |
| overall_fit_label | string | fitted / too tight / very loose 등 |
| shoulder_ease_cm | float | 어깨 여유 (cm) |
| chest_ease_cm | float | 가슴 여유 (cm) |
| waist_ease_cm | float | 허리 여유 (cm) |
| hip_ease_cm | float | 엉덩이 여유 (cm) |
| prompt | text | 해당 사이즈의 이미지 생성 프롬프트 (wearable만) |
| unwearable_reason | text | 착용 불가 사유 (부위명) |

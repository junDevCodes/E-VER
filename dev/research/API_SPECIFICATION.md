# REST API 명세서

> AutoFit v2 WebAR — 백엔드 REST API 전체 명세

## 1. 개요

| 항목 | 설명 |
|------|------|
| Base URL | `/api/v1` |
| 인증 방식 | JWT Bearer Token |
| 응답 형식 | `application/json` |
| 문자 인코딩 | UTF-8 |
| 페이지네이션 | 오프셋 기반 (`page`, `per_page`) |
| API 버전 | v1 |

### 공통 응답 형식

**성공 응답:**
```json
{
  "data": { ... },
  "message": "성공"
}
```

**목록 응답 (페이지네이션):**
```json
{
  "items": [ ... ],
  "total": 100,
  "page": 1,
  "per_page": 20
}
```

**에러 응답:**
```json
{
  "detail": "에러 메시지",
  "code": "ERROR_CODE"
}
```

### 공통 에러 코드

| HTTP 상태 | 코드 | 설명 |
|-----------|------|------|
| 400 | `VALIDATION_ERROR` | 요청 데이터 유효성 검증 실패 |
| 401 | `UNAUTHORIZED` | 인증 토큰 없음 또는 만료 |
| 403 | `FORBIDDEN` | 권한 부족 (관리자 전용) |
| 404 | `NOT_FOUND` | 리소스를 찾을 수 없음 |
| 409 | `CONFLICT` | 리소스 충돌 (중복 등) |
| 422 | `UNPROCESSABLE_ENTITY` | 요청 형식 오류 |
| 500 | `INTERNAL_ERROR` | 서버 내부 오류 |

### 인증 헤더

```
Authorization: Bearer <access_token>
```

관리자 전용 엔드포인트는 `(admin)` 표기. `role: "admin"` 권한이 필요하다.

---

## 2. 인증 API

### POST /api/v1/auth/register

회원가입.

**요청:**
```json
{
  "email": "user@example.com",
  "password": "securePassword123!",
  "name": "홍길동"
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| email | string | O | 이메일 (RFC 5322 형식) |
| password | string | O | 비밀번호 (최소 8자, 영문+숫자+특수문자) |
| name | string | O | 사용자 이름 (2~100자) |

**응답 (201 Created):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "email": "user@example.com",
  "name": "홍길동",
  "created_at": "2026-02-27T09:00:00Z"
}
```

**에러:**
- `409 CONFLICT`: 이미 등록된 이메일

---

### POST /api/v1/auth/login

로그인. JWT 액세스 토큰을 발급한다.

**요청:**
```json
{
  "email": "user@example.com",
  "password": "securePassword123!"
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| email | string | O | 등록된 이메일 |
| password | string | O | 비밀번호 |

**응답 (200 OK):**
```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIs...",
  "token_type": "bearer",
  "expires_in": 3600
}
```

**에러:**
- `401 UNAUTHORIZED`: 이메일 또는 비밀번호 불일치

---

## 3. 의류 카탈로그 API

### GET /api/v1/garments

의류 목록 조회. 카테고리 필터링, 검색, 페이지네이션을 지원한다.

**쿼리 파라미터:**

| 파라미터 | 타입 | 필수 | 기본값 | 설명 |
|----------|------|------|--------|------|
| category | string | X | - | 카테고리 필터 (`top`, `bottom`, `dress`, `accessory`) |
| search | string | X | - | 의류명 검색 (LIKE 매칭) |
| page | integer | X | 1 | 페이지 번호 |
| per_page | integer | X | 20 | 페이지당 항목 수 (최대 100) |

**응답 (200 OK):**
```json
{
  "items": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440001",
      "name": "기본 티셔츠",
      "category": "top",
      "description": "편안한 면 소재의 기본 티셔츠",
      "thumbnail_url": "/assets/thumbnails/top_tshirt_white.jpg",
      "model_url": "/assets/garments/top_tshirt_white.glb",
      "variant_count": 4,
      "created_at": "2026-02-20T12:00:00Z"
    }
  ],
  "total": 42,
  "page": 1,
  "per_page": 20
}
```

---

### GET /api/v1/garments/{id}

의류 상세 조회. 변형(variants) 목록을 포함한다.

**경로 파라미터:**

| 파라미터 | 타입 | 설명 |
|----------|------|------|
| id | UUID | 의류 ID |

**응답 (200 OK):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440001",
  "name": "기본 티셔츠",
  "category": "top",
  "description": "편안한 면 소재의 기본 티셔츠",
  "thumbnail_url": "/assets/thumbnails/top_tshirt_white.jpg",
  "model_url": "/assets/garments/top_tshirt_white.glb",
  "variants": [
    {
      "id": "660e8400-e29b-41d4-a716-446655440010",
      "color": "white",
      "pattern": null,
      "size": "M",
      "model_url": "/assets/garments/top_tshirt_white_M.glb"
    },
    {
      "id": "660e8400-e29b-41d4-a716-446655440011",
      "color": "black",
      "pattern": null,
      "size": "M",
      "model_url": "/assets/garments/top_tshirt_black_M.glb"
    }
  ],
  "created_at": "2026-02-20T12:00:00Z"
}
```

**에러:**
- `404 NOT_FOUND`: 해당 ID의 의류 없음

---

### POST /api/v1/garments (admin)

의류 등록. 관리자 권한 필요.

**요청:**
```json
{
  "name": "기본 티셔츠",
  "category": "top",
  "description": "편안한 면 소재의 기본 티셔츠",
  "thumbnail_url": "/assets/thumbnails/top_tshirt_white.jpg",
  "model_url": "/assets/garments/top_tshirt_white.glb"
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| name | string | O | 의류명 (1~200자) |
| category | string | O | 카테고리 (`top`, `bottom`, `dress`, `accessory`) |
| description | string | X | 설명 |
| thumbnail_url | string | X | 썸네일 URL |
| model_url | string | O | 3D 모델 URL (GLB) |

**응답 (201 Created):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440001",
  "name": "기본 티셔츠",
  "category": "top",
  "description": "편안한 면 소재의 기본 티셔츠",
  "thumbnail_url": "/assets/thumbnails/top_tshirt_white.jpg",
  "model_url": "/assets/garments/top_tshirt_white.glb",
  "is_active": true,
  "created_at": "2026-02-27T09:00:00Z"
}
```

---

### PUT /api/v1/garments/{id} (admin)

의류 정보 수정. 관리자 권한 필요.

**요청:**
```json
{
  "name": "프리미엄 티셔츠",
  "description": "유기농 면 소재의 프리미엄 티셔츠",
  "is_active": true
}
```

모든 필드는 선택적이며, 전달된 필드만 업데이트된다.

**응답 (200 OK):** 수정된 의류 객체 반환

---

### DELETE /api/v1/garments/{id} (admin)

의류 삭제 (소프트 삭제: `is_active = false`). 관리자 권한 필요.

**응답 (204 No Content):** 본문 없음

---

## 4. 의류 변형 API

### GET /api/v1/garments/{garment_id}/variants

특정 의류의 변형(색상/패턴/사이즈) 목록 조회.

**경로 파라미터:**

| 파라미터 | 타입 | 설명 |
|----------|------|------|
| garment_id | UUID | 의류 ID |

**응답 (200 OK):**
```json
[
  {
    "id": "660e8400-e29b-41d4-a716-446655440010",
    "color": "white",
    "pattern": null,
    "size": "M",
    "model_url": "/assets/garments/top_tshirt_white_M.glb"
  },
  {
    "id": "660e8400-e29b-41d4-a716-446655440011",
    "color": "white",
    "pattern": null,
    "size": "L",
    "model_url": "/assets/garments/top_tshirt_white_L.glb"
  }
]
```

---

### POST /api/v1/garments/{garment_id}/variants (admin)

의류 변형 추가. 관리자 권한 필요.

**요청:**
```json
{
  "color": "navy",
  "pattern": "stripe",
  "size": "L",
  "model_url": "/assets/garments/top_tshirt_navy_stripe_L.glb"
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| color | string | O | 색상 (1~50자) |
| pattern | string | X | 패턴 (무지, 스트라이프 등) |
| size | string | O | 사이즈 (`S`, `M`, `L`, `XL`) |
| model_url | string | X | 변형별 별도 3D 모델 URL |

**응답 (201 Created):** 생성된 변형 객체 반환

**에러:**
- `409 CONFLICT`: 동일 (garment_id, color, size) 조합 중복

---

## 5. 피팅 세션 API

### POST /api/v1/fitting-sessions

피팅 세션 시작. 사용자가 의류를 가상 착용할 때 생성한다.

**요청:**
```json
{
  "garment_id": "550e8400-e29b-41d4-a716-446655440001",
  "variant_id": "660e8400-e29b-41d4-a716-446655440010",
  "body_preset_id": "770e8400-e29b-41d4-a716-446655440002"
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| garment_id | UUID | O | 피팅할 의류 ID |
| variant_id | UUID | X | 변형 ID (미지정 시 기본 변형) |
| body_preset_id | UUID | X | 바디 프리셋 ID |

**응답 (201 Created):**
```json
{
  "session_id": "880e8400-e29b-41d4-a716-446655440099",
  "garment_id": "550e8400-e29b-41d4-a716-446655440001",
  "variant_id": "660e8400-e29b-41d4-a716-446655440010",
  "body_preset_id": "770e8400-e29b-41d4-a716-446655440002",
  "created_at": "2026-02-27T09:30:00Z"
}
```

---

### PUT /api/v1/fitting-sessions/{id}

피팅 세션 업데이트. 세션 종료 시 소요 시간과 스크린샷을 기록한다.

**요청:**
```json
{
  "duration_seconds": 45,
  "screenshot_url": "/assets/screenshots/session_880e8400.jpg"
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| duration_seconds | integer | X | 피팅 소요 시간 (초) |
| screenshot_url | string | X | 스크린샷 URL |

**응답 (200 OK):** 업데이트된 세션 객체 반환

---

### GET /api/v1/fitting-sessions

현재 사용자의 피팅 세션 이력 조회.

**쿼리 파라미터:**

| 파라미터 | 타입 | 필수 | 기본값 | 설명 |
|----------|------|------|--------|------|
| page | integer | X | 1 | 페이지 번호 |
| per_page | integer | X | 20 | 페이지당 항목 수 |

**응답 (200 OK):**
```json
{
  "items": [
    {
      "id": "880e8400-e29b-41d4-a716-446655440099",
      "garment": {
        "id": "550e8400-e29b-41d4-a716-446655440001",
        "name": "기본 티셔츠",
        "thumbnail_url": "/assets/thumbnails/top_tshirt_white.jpg"
      },
      "variant": {
        "color": "white",
        "size": "M"
      },
      "duration_seconds": 45,
      "screenshot_url": "/assets/screenshots/session_880e8400.jpg",
      "created_at": "2026-02-27T09:30:00Z"
    }
  ],
  "total": 15,
  "page": 1,
  "per_page": 20
}
```

---

## 6. 바디 프리셋 API

### GET /api/v1/body-presets

사용 가능한 바디 프리셋 목록 조회.

**쿼리 파라미터:**

| 파라미터 | 타입 | 필수 | 설명 |
|----------|------|------|------|
| gender | string | X | 성별 필터 (`male`, `female`) |

**응답 (200 OK):**
```json
[
  {
    "id": "770e8400-e29b-41d4-a716-446655440001",
    "gender": "male",
    "size": "M",
    "model_url": "/assets/body/body_male_M.glb",
    "shoulder_width": 42.0,
    "waist": 80.0,
    "hip": 95.0
  },
  {
    "id": "770e8400-e29b-41d4-a716-446655440002",
    "gender": "female",
    "size": "S",
    "model_url": "/assets/body/body_female_S.glb",
    "shoulder_width": 36.0,
    "waist": 64.0,
    "hip": 88.0
  }
]
```

---

## 7. 에셋 API

### POST /api/v1/assets/upload (admin)

에셋 파일 업로드. 멀티파트 폼 데이터로 전송한다. 관리자 권한 필요.

**요청:** `multipart/form-data`

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| file | file | O | 업로드할 파일 (GLB, PNG, JPG) |
| category | string | O | 에셋 카테고리 (`garment`, `body`, `thumbnail`, `screenshot`) |

**파일 크기 제한:** 최대 50MB

**응답 (201 Created):**
```json
{
  "asset_url": "/assets/garments/top_tshirt_white.glb",
  "file_size": 1847293,
  "format": "glb",
  "uploaded_at": "2026-02-27T10:00:00Z"
}
```

**에러:**
- `413 REQUEST_ENTITY_TOO_LARGE`: 파일 크기 초과
- `415 UNSUPPORTED_MEDIA_TYPE`: 지원하지 않는 파일 형식

---

## 8. 통계 API (admin)

### GET /api/v1/stats/fitting-sessions

피팅 세션 통계 조회. 관리자 권한 필요.

**쿼리 파라미터:**

| 파라미터 | 타입 | 필수 | 기본값 | 설명 |
|----------|------|------|--------|------|
| period | string | X | `7d` | 기간 (`1d`, `7d`, `30d`, `90d`) |

**응답 (200 OK):**
```json
{
  "total_sessions": 1523,
  "avg_duration": 38.5,
  "total_users": 342,
  "top_garments": [
    {
      "garment_id": "550e8400-e29b-41d4-a716-446655440001",
      "name": "기본 티셔츠",
      "session_count": 234,
      "avg_duration": 42.1
    },
    {
      "garment_id": "550e8400-e29b-41d4-a716-446655440005",
      "name": "슬림핏 청바지",
      "session_count": 189,
      "avg_duration": 35.7
    }
  ],
  "daily_trend": [
    { "date": "2026-02-21", "sessions": 198 },
    { "date": "2026-02-22", "sessions": 215 },
    { "date": "2026-02-23", "sessions": 243 },
    { "date": "2026-02-24", "sessions": 201 },
    { "date": "2026-02-25", "sessions": 189 },
    { "date": "2026-02-26", "sessions": 232 },
    { "date": "2026-02-27", "sessions": 245 }
  ],
  "period": "7d"
}
```

---

## 9. API 사용 예시

### 전체 피팅 플로우

```bash
# 1. 로그인
TOKEN=$(curl -s -X POST /api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"user@example.com","password":"pass123!"}' \
  | jq -r '.access_token')

# 2. 의류 목록 조회
curl -s /api/v1/garments?category=top \
  -H "Authorization: Bearer $TOKEN"

# 3. 의류 상세 + 변형 확인
curl -s /api/v1/garments/550e8400.../variants \
  -H "Authorization: Bearer $TOKEN"

# 4. 바디 프리셋 조회
curl -s /api/v1/body-presets?gender=male \
  -H "Authorization: Bearer $TOKEN"

# 5. 피팅 세션 시작
SESSION_ID=$(curl -s -X POST /api/v1/fitting-sessions \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"garment_id":"...","variant_id":"...","body_preset_id":"..."}' \
  | jq -r '.session_id')

# 6. 피팅 세션 종료 (소요 시간 기록)
curl -s -X PUT /api/v1/fitting-sessions/$SESSION_ID \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"duration_seconds":45,"screenshot_url":"/assets/screenshots/..."}'
```

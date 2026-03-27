# REST API 명세서

> Ever v2 WebAR — 백엔드 REST API 전체 명세
> **문서 버전**: 2.0 | **최종 갱신**: 2026-03-27
> **적용 범위**: 1~12장은 Launch MVP 구현 계약이다. Section 7 `generate-3d`는 새 파이프라인(External VTON → Trellis.2 → UniRig → Masking AI → masked rigged GLB → WebAR overlay)을 기술한다. 13장 body-measurements는 ACTIVE, 14장 fit-evaluations는 ORM active / API pending이다. 15장 이후는 Post-MVP 참고 부록이다.
> **아키텍처 변경 (v2.0)**: SAM3D body-avatar 생성, 수동 rigging, tryon/configure 엔드포인트는 삭제되었다. body-presets는 taxonomy 프리셋 매칭 API로 활성 상태이다. body-measurements API는 활성 상태이다. fit-evaluations는 ORM 활성이나 전용 API 라우터 미구현이다.
> **스키마 기준**: DB 컬럼/관계/참조 무결성은 `ERD.md`를 단일 기준으로 한다

## 1. 공통 설계 원칙

| 항목 | 설명 |
|------|------|
| Base URL | `/api/v1` |
| 인증 방식 | `public` + JWT Bearer Token (Launch MVP), SDK API Key (`X-API-Key`, Post-MVP 참고) |
| 응답 형식 | `application/json` |
| 문자 인코딩 | UTF-8 |
| 페이지네이션 | 오프셋 기반 (`page`, `per_page`) |
| API 버전 | v1 |

### 공통 응답 형식

**성공 응답 (단일 리소스):**

- 별도 래핑 없이 리소스 JSON을 직접 반환한다.
- `201 Created`인 경우 `Location` 헤더에 생성된 리소스 URL을 포함할 수 있다.

**목록 응답 (페이지네이션):**
```json
{
  "items": [ ... ],
  "total": 100,
  "page": 1,
  "per_page": 20
}
```

- 페이지네이션이 필요 없는 소규모 목록(예: 바디 프리셋)은 **배열(JSON array)** 을 직접 반환할 수 있다.
- 페이지네이션이 필요한 목록은 위의 envelope(`items/total/page/per_page`) 형식을 사용한다.

**에러 응답:**
```json
{
  "detail": "에러 메시지",
  "code": "ERROR_CODE",
  "trace_id": "01J3Z9H8Q6K7V8W9X0Y1Z2A3B4",
  "fields": [
    { "field": "email", "reason": "이메일 형식이 올바르지 않습니다." }
  ]
}
```

> `trace_id`, `fields`는 선택 필드이며, 서버에서 제공 가능한 경우에만 포함한다.

### 공통 에러 코드

| HTTP 상태 | 코드 | 설명 |
|-----------|------|------|
| 400 | `VALIDATION_ERROR` | 요청 데이터 유효성 검증 실패 |
| 401 | `UNAUTHORIZED` | 인증 토큰 없음 또는 만료 |
| 403 | `FORBIDDEN` | 권한 부족 또는 브랜드 범위 위반 |
| 404 | `NOT_FOUND` | 리소스를 찾을 수 없음 |
| 409 | `CONFLICT` | 리소스 충돌 (중복 등) |
| 422 | `UNPROCESSABLE_ENTITY` | 요청 형식 오류 |
| 500 | `INTERNAL_ERROR` | 서버 내부 오류 |
| 503 | `SERVICE_UNAVAILABLE` | 3D 생성 서비스 일시 불가 (Colab 세션 비활성 등) |

### 인증 헤더

```
Authorization: Bearer <access_token>
```

### SDK 인증 헤더

```
X-API-Key: <api_key>
```

> Launch MVP에는 SDK 임베드 기능이 포함되지 않는다. 본 섹션은 Post-MVP 확장 계약을 위한 참고 규격이다.
 
- SDK/임베드 호출은 **브라우저의 `Origin` 헤더**를 기준으로 `sdk_configs.allowed_origins`를 검증한다.
- 요청 바디의 `origin` 값은 신뢰하지 않는다.

### 권한 표기 규칙

- `(public)`: 인증 없이 호출 가능
- `(user)`: 로그인 사용자
- `(vendor)`: 업체 담당자(자기 브랜드 범위)
- `(manager)`: 운영자
- `(admin)`: 시스템 관리자

> `vendor`는 `users.brand_id` 범위 내 리소스만 수정할 수 있다.

### 멱등성 (Idempotency)

네트워크 재시도/중복 클릭으로 동일한 `POST`가 반복 호출될 수 있으므로, 아래 헤더를 지원한다.

```
Idempotency-Key: <uuid>
```

- **적용 대상(권장)**: 세션 생성/저장, 신체 측정 저장, 핏 평가 저장, 3D 생성 요청, 업로드 계열
- **보관 기간(권장)**: 24시간
- 동일 키로 동일 요청이 들어오면 동일 응답을 반환한다.

### 부분 업데이트 규칙

> **부분 업데이트 규칙**: 본 API에서 `PUT` 메서드는 전체 교체(full replacement)가 아닌
> 부분 업데이트(partial update) 시맨틱으로 사용한다. 전달된 필드만 업데이트되며,
> 생략된 필드는 기존 값을 유지한다. 이는 RESTful 엄밀 정의와 다르나,
> 클라이언트 구현 편의를 위해 채택한 설계 결정이다.

### SDK(임베드) 호출 범위

> 본 섹션은 **Post-MVP SDK 도입 시** 적용한다. Launch MVP에서는 JWT 기반 웹 애플리케이션 호출만 구현 범위에 포함된다.

`X-API-Key` 기반으로 호출 가능한 엔드포인트는 아래로 제한한다(권장).

- 카탈로그 조회: `GET /api/v1/garments`, `GET /api/v1/garments/{id}`, `GET /api/v1/garments/{garment_id}/variants`
- (선택) 익명 세션 로그: `POST /api/v1/fitting-sessions` (Post-MVP SDK 경유 시 `user_id=NULL`, `sdk_config_id` 자동 설정)

---

## 2. 인증 API (Auth)

### POST /api/v1/auth/register

일반 이메일 회원가입. 가입 직후에는 이메일 인증이 완료될 때까지 로그인할 수 없다.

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

> 본 엔드포인트는 **일반 사용자(user)** 가입만 지원한다. `vendor/manager/admin` 계정은 관리자 기능으로 생성한다.

**응답 (201 Created):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "email": "user@example.com",
  "name": "홍길동",
  "nickname": "홍길동",
  "role": "user",
  "is_active": true,
  "email_verified": false,
  "email_verification_required": true,
  "brand_id": null,
  "created_at": "2026-02-27T09:00:00Z"
}
```

**부가 동작:**
- 서버가 이메일 인증 링크를 발송한다.
- SMTP 미설정 개발 환경에서는 링크가 서버 로그에만 남을 수 있다.

**에러:**
- `409 CONFLICT`: 이미 등록된 이메일

---

### POST /api/v1/auth/login

이메일 로그인. JWT 액세스 토큰을 반환하고 Refresh Token을 `HttpOnly` 쿠키로 설정한다.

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
  "expires_in": 900,
  "user": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "email": "user@example.com",
    "name": "홍길동",
    "nickname": "홍길동",
    "role": "user",
    "is_active": true,
    "email_verified": true,
    "brand_id": null,
    "created_at": "2026-02-27T09:00:00Z",
    "last_login_at": "2026-03-22T12:00:00Z"
  }
}
```

**부가 동작:** Refresh Token을 `HttpOnly` 쿠키로 설정한다.

```
Set-Cookie: refresh_token=<token>; HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth/; Max-Age=604800
```

**에러:**
- `401 UNAUTHORIZED`: 이메일 또는 비밀번호 불일치
- `403 FORBIDDEN`: 이메일 인증 미완료

---

### POST /api/v1/auth/refresh

Refresh Token 쿠키로 Access Token을 재발급한다. 요청 바디는 없다.

- **인증**: `refresh_token` 쿠키
- **권한**: `(user|vendor|manager|admin)`
- **프론트 구현 메모**: 브라우저 요청 시 `credentials: "include"` 필요

**응답 (200 OK):**
```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIs...",
  "token_type": "bearer",
  "expires_in": 900,
  "user": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "email": "user@example.com",
    "name": "홍길동",
    "nickname": "홍길동",
    "role": "user",
    "is_active": true,
    "email_verified": true,
    "brand_id": null,
    "created_at": "2026-02-27T09:00:00Z",
    "last_login_at": "2026-03-22T12:00:00Z"
  }
}
```

**부가 동작:** Refresh Token 회전(rotate) 시 새로운 `refresh_token` 쿠키를 다시 설정한다.

**에러:**
- `401 UNAUTHORIZED`: refresh token 만료/폐기
- `403 FORBIDDEN`: 허용되지 않은 `Origin`

---

### POST /api/v1/auth/logout

현재 Refresh Token 쿠키를 폐기하고 로그아웃 처리한다.

- **인증**: `refresh_token` 쿠키
- **프론트 구현 메모**: 브라우저 요청 시 `credentials: "include"` 필요

**응답 (204 No Content):** 본문 없음

**부가 동작:** `refresh_token` 쿠키 삭제(`Max-Age=0`).

---

### POST /api/v1/auth/verify-email/resend

이메일 인증 메일을 재전송한다.

**요청:**
```json
{
  "email": "user@example.com"
}
```

**응답 (204 No Content):** 본문 없음

> 이메일 존재 여부를 노출하지 않기 위해, 이미 인증된 이메일 또는 미존재 이메일에도 동일하게 `204`를 반환할 수 있다.

---

### GET /api/v1/auth/verify-email?token=...

메일 링크 클릭으로 이메일 인증을 완료한다.

- **인증**: 불필요

**응답 (200 OK):**
```json
{
  "verified": true
}
```

**부가 동작:**
- `EMAIL_VERIFICATION_SUCCESS_REDIRECT_URL` 설정 시 해당 URL로 `303` 리다이렉트한다.
- 실패 시 `EMAIL_VERIFICATION_FAILURE_REDIRECT_URL`로 리다이렉트할 수 있다.

---

### GET /api/v1/auth/google/authorize

프론트엔드가 브라우저를 보낼 Google OAuth 인가 URL과 서명된 `state`를 발급한다.

**쿼리 파라미터:**

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| redirect_uri | string | O | Google Console에 등록된 프론트엔드 콜백 URL |

**응답 (200 OK):**
```json
{
  "authorization_url": "https://accounts.google.com/o/oauth2/v2/auth?...",
  "state": "eyJhbGciOiJIUzI1NiIs...",
  "expires_in": 600
}
```

**프론트 구현 순서:**
1. `GET /auth/google/authorize?redirect_uri={frontend_callback}`
2. `authorization_url`로 브라우저 이동
3. 프론트 콜백 페이지에서 `code`, `state`를 읽는다
4. `POST /auth/google/callback`으로 교환한다

---

### POST /api/v1/auth/google/callback

Google authorization code를 Ever 세션으로 교환한다. 성공 시 이메일 로그인과 동일하게 Refresh Cookie를 설정한다.

**요청:**
```json
{
  "code": "4/0AVMBsJh...",
  "state": "eyJhbGciOiJIUzI1NiIs...",
  "redirect_uri": "http://localhost:3000/auth/google/callback"
}
```

**응답 (200 OK):**
```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIs...",
  "token_type": "bearer",
  "expires_in": 900,
  "user": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "email": "user@example.com",
    "name": "홍길동",
    "nickname": "홍길동",
    "role": "user",
    "is_active": true,
    "email_verified": true,
    "brand_id": null,
    "created_at": "2026-02-27T09:00:00Z",
    "last_login_at": "2026-03-22T12:00:00Z"
  }
}
```

**계정 연동 규칙:**
- 동일 `provider + provider_user_id`가 있으면 기존 계정 로그인
- 동일 이메일의 기존 로컬 계정이 있으면 Google 계정을 자동 연동
- 둘 다 없으면 새 `user` 계정을 생성

---

### GET /api/v1/auth/me

현재 로그인 사용자 정보를 조회한다.

- **인증**: JWT Bearer

**응답 (200 OK):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "email": "user@example.com",
  "name": "홍길동",
  "nickname": "홍길동",
  "role": "user",
  "is_active": true,
  "email_verified": true,
  "brand_id": null,
  "created_at": "2026-02-27T09:00:00Z",
  "last_login_at": "2026-03-22T12:00:00Z"
}
```

---

## 3. 사용자 API (Users)

### GET /api/v1/users/me/body-profiles

현재 로그인 사용자의 신체 프로필 목록을 조회한다.

- **인증**: JWT Bearer

**응답 (200 OK):**
```json
[
  {
    "id": "771e8400-e29b-41d4-a716-446655440001",
    "profile_name": "기본 프로필",
    "height_cm": 175.5,
    "weight_kg": 68.0,
    "shoulder_width_cm": 44.2,
    "chest_circumference_cm": 96.5,
    "waist_circumference_cm": 80.3,
    "hip_circumference_cm": 95.8,
    "arm_length_left_cm": 60.2,
    "arm_length_right_cm": 60.5,
    "inseam_left_cm": 78.5,
    "inseam_right_cm": 78.3,
    "torso_length_cm": 42.8,
    "neck_to_hip_cm": 58.1,
    "is_default": true,
    "created_at": "2026-03-01T10:00:00Z",
    "updated_at": "2026-03-01T10:00:00Z"
  }
]
```

---

### POST /api/v1/users/me/body-profiles

현재 로그인 사용자의 신체 프로필을 생성한다.

- **인증**: JWT Bearer

**요청:**
```json
{
  "profile_name": "기본 프로필",
  "height_cm": 175.5,
  "weight_kg": 68.0,
  "shoulder_width_cm": 44.2,
  "chest_circumference_cm": 96.5,
  "waist_circumference_cm": 80.3,
  "hip_circumference_cm": 95.8,
  "arm_length_left_cm": 60.2,
  "arm_length_right_cm": 60.5,
  "inseam_left_cm": 78.5,
  "inseam_right_cm": 78.3,
  "torso_length_cm": 42.8,
  "neck_to_hip_cm": 58.1,
  "is_default": true
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| profile_name | string | O | 프로필 이름 (1~100자) |
| height_cm | float | X | 키 (cm) |
| weight_kg | float | X | 체중 (kg) |
| shoulder_width_cm | float | X | 어깨너비 (cm) |
| chest_circumference_cm | float | X | 가슴둘레 (cm) |
| waist_circumference_cm | float | X | 허리둘레 (cm) |
| hip_circumference_cm | float | X | 힙둘레 (cm) |
| arm_length_left_cm | float | X | 왼팔 길이 (cm) |
| arm_length_right_cm | float | X | 오른팔 길이 (cm) |
| inseam_left_cm | float | X | 왼다리 인심 (cm) |
| inseam_right_cm | float | X | 오른다리 인심 (cm) |
| torso_length_cm | float | X | 몸통 길이 (cm) |
| neck_to_hip_cm | float | X | 목-힙 길이 (cm) |
| is_default | boolean | X | 기본 프로필 여부 |

**응답 (201 Created):** 생성된 프로필 객체 반환

> 로그인 사용자가 자동 측정 결과를 영구 저장하려면 `body_measurements` 값을 클라이언트에서 본 엔드포인트 형식으로 매핑해 저장한다.

---

### PUT /api/v1/users/me/body-profiles/{id}

현재 로그인 사용자의 신체 프로필을 수정한다.

- **인증**: JWT Bearer
- **응답 (200 OK):** 수정된 프로필 객체 반환
- **에러:** `404 NOT_FOUND` (본인 소유 프로필이 아님 또는 없음)

---

### GET /api/v1/users (manager|admin)

사용자 목록을 조회한다.

**쿼리 파라미터:**

| 파라미터 | 타입 | 필수 | 기본값 | 설명 |
|----------|------|------|--------|------|
| search | string | X | - | 이메일/이름 검색 |
| role | string | X | - | 역할 필터 (`user`, `vendor`, `manager`, `admin`) |
| page | integer | X | 1 | 페이지 번호 |
| per_page | integer | X | 20 | 페이지당 항목 수 |

**응답 (200 OK):**
```json
{
  "items": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "email": "vendor@modernwear.co.kr",
      "name": "모던웨어 담당자",
      "role": "vendor",
      "brand_id": "aa0e8400-e29b-41d4-a716-446655440001",
      "is_active": true,
      "created_at": "2026-03-01T09:00:00Z"
    }
  ],
  "total": 1,
  "page": 1,
  "per_page": 20
}
```

---

### POST /api/v1/users (admin)

관리자가 사용자 계정을 생성한다.

**요청:**
```json
{
  "email": "vendor@modernwear.co.kr",
  "password": "securePassword123!",
  "name": "모던웨어 담당자",
  "role": "vendor",
  "brand_id": "aa0e8400-e29b-41d4-a716-446655440001",
  "is_active": true
}
```

> `role=vendor`인 경우 `brand_id`는 필수다.

**응답 (201 Created):** 생성된 사용자 객체 반환

---

### PUT /api/v1/users/{id} (admin)

관리자가 사용자 계정을 수정한다(역할/브랜드/활성화 포함).

**응답 (200 OK):** 수정된 사용자 객체 반환

---

## 4. 브랜드 API (Brands)

### POST /api/v1/brands (admin)

브랜드(업체) 등록. 관리자 권한 필요.

**요청:**
```json
{
  "name": "모던웨어",
  "logo_url": "/assets/brands/modernwear_logo.png",
  "website_url": "https://modernwear.co.kr",
  "contact_email": "biz@modernwear.co.kr"
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| name | string | O | 브랜드/업체명 (1~200자) |
| logo_url | string | X | 로고 이미지 URL |
| website_url | string | X | 웹사이트 URL |
| contact_email | string | X | 담당자 이메일 |

**응답 (201 Created):**
```json
{
  "id": "aa0e8400-e29b-41d4-a716-446655440001",
  "name": "모던웨어",
  "logo_url": "/assets/brands/modernwear_logo.png",
  "website_url": "https://modernwear.co.kr",
  "contact_email": "biz@modernwear.co.kr",
  "is_active": true,
  "created_at": "2026-03-01T09:00:00Z"
}
```

---

### GET /api/v1/brands

브랜드 목록 조회. 검색 및 페이지네이션을 지원한다.

**쿼리 파라미터:**

| 파라미터 | 타입 | 필수 | 기본값 | 설명 |
|----------|------|------|--------|------|
| search | string | X | - | 브랜드명 검색 (LIKE 매칭) |
| page | integer | X | 1 | 페이지 번호 |
| per_page | integer | X | 20 | 페이지당 항목 수 (최대 100) |

**응답 (200 OK):**
```json
{
  "items": [
    {
      "id": "aa0e8400-e29b-41d4-a716-446655440001",
      "name": "모던웨어",
      "logo_url": "/assets/brands/modernwear_logo.png",
      "website_url": "https://modernwear.co.kr",
      "contact_email": "biz@modernwear.co.kr",
      "is_active": true,
      "created_at": "2026-03-01T09:00:00Z"
    }
  ],
  "total": 3,
  "page": 1,
  "per_page": 20
}
```

---

### GET /api/v1/brands/{id}

브랜드 상세 조회.

**경로 파라미터:**

| 파라미터 | 타입 | 설명 |
|----------|------|------|
| id | UUID | 브랜드 ID |

**응답 (200 OK):**
```json
{
  "id": "aa0e8400-e29b-41d4-a716-446655440001",
  "name": "모던웨어",
  "logo_url": "/assets/brands/modernwear_logo.png",
  "website_url": "https://modernwear.co.kr",
  "contact_email": "biz@modernwear.co.kr",
  "is_active": true,
  "created_at": "2026-03-01T09:00:00Z",
  "updated_at": "2026-03-01T09:00:00Z"
}
```

**에러:**
- `404 NOT_FOUND`: 해당 ID의 브랜드 없음

---

### PUT /api/v1/brands/{id} (admin)

브랜드 정보 수정. 관리자 권한 필요.

**요청:**
```json
{
  "name": "모던웨어 코리아",
  "website_url": "https://modernwear.co.kr/new"
}
```

모든 필드는 선택적이며, 전달된 필드만 업데이트된다.

**응답 (200 OK):** 수정된 브랜드 객체 반환

---

### DELETE /api/v1/brands/{id} (admin)

브랜드 삭제 (소프트 삭제: `is_active = false`). 관리자 권한 필요.

**응답 (204 No Content):** 본문 없음

---

## 5. 의류 카탈로그 API (Garments)

### GET /api/v1/garments

의류 목록 조회. 카테고리 필터링, 검색, 페이지네이션을 지원한다.

**쿼리 파라미터:**

| 파라미터 | 타입 | 필수 | 기본값 | 설명 |
|----------|------|------|--------|------|
| category | string | X | - | 카테고리 필터 (`top`, `bottom`, `dress`, `outer`, `accessory`) |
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
      "model_url": "/assets/garments/550e8400-e29b-41d4-a716-446655440001/660e8400-e29b-41d4-a716-446655440010.glb",
      "asset_status": "ready",
      "image_fit_status": "available",
      "try_on_support": {
        "available_modes": ["ar_3d", "image_2d"],
        "primary_mode": "ar_3d",
        "show_image_fit_panel": true
      },
      "brand": {
        "id": "aa0e8400-e29b-41d4-a716-446655440001",
        "name": "모던웨어",
        "logo_url": "/assets/brands/modernwear_logo.png"
      },
      "images": [
        {
          "id": "bb0e8400-e29b-41d4-a716-446655440001",
          "image_url": "/assets/images/top_tshirt_front.jpg",
          "image_type": "front",
          "is_primary": true
        }
      ],
      "variant_count": 4,
      "created_at": "2026-02-20T12:00:00Z"
    }
  ],
  "total": 42,
  "page": 1,
  "per_page": 20
}
```

> 카탈로그 응답은 같은 `garment_images`를 3D/2D 경로가 공유한다는 전제를 가진다.
> - `asset_status`: 3D GLB 시착 가용 상태
> - `image_fit_status`: 2D 이미지 시착 가용 상태
> - `try_on_support`: 프론트엔드 편의를 위한 파생 계약
>   - `available_modes`: `ar_3d`, `image_2d` 조합
>   - `primary_mode`: `asset_status='ready'`면 `ar_3d`, 아니면 `image_fit_status='available'`일 때 `image_2d`, 둘 다 아니면 `none`
>   - `show_image_fit_panel`: 3D와 2D가 모두 가능할 때 `true`이며, 3D 시착 화면의 보조 패널/탭을 노출한다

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
  "model_url": "/assets/garments/550e8400-e29b-41d4-a716-446655440001/660e8400-e29b-41d4-a716-446655440010.glb",
  "asset_status": "ready",
  "image_fit_status": "available",
  "try_on_support": {
    "available_modes": ["ar_3d", "image_2d"],
    "primary_mode": "ar_3d",
    "show_image_fit_panel": true
  },
  "brand": {
    "id": "aa0e8400-e29b-41d4-a716-446655440001",
    "name": "모던웨어",
    "logo_url": "/assets/brands/modernwear_logo.png",
    "website_url": "https://modernwear.co.kr"
  },
  "images": [
    {
      "id": "bb0e8400-e29b-41d4-a716-446655440001",
      "image_url": "/assets/images/top_tshirt_front.jpg",
      "image_type": "front",
      "sort_order": 0,
      "is_primary": true
    },
    {
      "id": "bb0e8400-e29b-41d4-a716-446655440002",
      "image_url": "/assets/images/top_tshirt_back.jpg",
      "image_type": "back",
      "sort_order": 1,
      "is_primary": false
    }
  ],
  "variants": [
    {
      "id": "660e8400-e29b-41d4-a716-446655440010",
      "color": "white",
      "pattern": "solid",
      "size_label": "M",
      "is_default": true,
      "model_url": "/assets/garments/550e8400-e29b-41d4-a716-446655440001/660e8400-e29b-41d4-a716-446655440010.glb",
      "shoulder_width_cm": 44.0,
      "chest_width_cm": 96.0,
      "total_length_cm": 68.0,
      "waist_width_cm": null,
      "hip_width_cm": null,
      "sleeve_length_cm": 22.0,
      "inseam_cm": null,
      "rise_cm": null
    },
    {
      "id": "660e8400-e29b-41d4-a716-446655440011",
      "color": "black",
      "pattern": "solid",
      "size_label": "M",
      "is_default": false,
      "model_url": "/assets/garments/550e8400-e29b-41d4-a716-446655440001/660e8400-e29b-41d4-a716-446655440011.glb",
      "shoulder_width_cm": 44.0,
      "chest_width_cm": 96.0,
      "total_length_cm": 68.0,
      "waist_width_cm": null,
      "hip_width_cm": null,
      "sleeve_length_cm": 22.0,
      "inseam_cm": null,
      "rise_cm": null
    }
  ],
  "created_at": "2026-02-20T12:00:00Z"
}
```

**에러:**
- `404 NOT_FOUND`: 해당 ID의 의류 없음

> `images`는 3D 에셋 생성/검수, 2D 보조 시착 프롬프트 참조, 카탈로그 미리보기에 공용 사용되는 canonical source asset이다.

---

### POST /api/v1/garments (vendor|manager|admin)

의류(상품) 등록. vendor/manager/admin 권한 필요. 업체가 상품을 등록하고, 이미지 업로드 후 3D 에셋을 생성하는 플로우의 첫 단계.

**요청:**
```json
{
  "brand_id": "aa0e8400-e29b-41d4-a716-446655440001",
  "name": "기본 티셔츠",
  "category": "top",
  "description": "편안한 면 소재의 기본 티셔츠",
  "thumbnail_url": "/assets/thumbnails/top_tshirt_white.jpg",
  "model_url": "/assets/garments/550e8400-e29b-41d4-a716-446655440001/660e8400-e29b-41d4-a716-446655440010.glb"
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| brand_id | UUID | 조건부 | manager/admin은 필수. vendor는 자신의 `brand_id`가 자동 적용되며 요청 값은 무시된다 |
| name | string | O | 의류명 (1~200자) |
| category | string | O | 카테고리 (`top`, `bottom`, `dress`, `outer`, `accessory`) |
| description | string | X | 설명 |
| thumbnail_url | string | X | 썸네일 URL |
| model_url | string | X | 3D 모델 URL (GLB, 직접 업로드 시) |

**응답 (201 Created):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440001",
  "name": "기본 티셔츠",
  "category": "top",
  "description": "편안한 면 소재의 기본 티셔츠",
  "thumbnail_url": "/assets/thumbnails/top_tshirt_white.jpg",
  "model_url": null,
  "asset_status": "pending",
  "image_fit_status": "none",
  "try_on_support": {
    "available_modes": [],
    "primary_mode": "none",
    "show_image_fit_panel": false
  },
  "brand": {
    "id": "aa0e8400-e29b-41d4-a716-446655440001",
    "name": "모던웨어",
    "logo_url": "/assets/brands/modernwear_logo.png"
  },
  "images": [],
  "is_active": true,
  "created_at": "2026-02-27T09:00:00Z"
}
```

---

### PUT /api/v1/garments/{id} (vendor|manager|admin)

의류 정보 수정. vendor/manager/admin 권한 필요.

**요청:**
```json
{
  "name": "프리미엄 티셔츠",
  "description": "유기농 면 소재의 프리미엄 티셔츠",
  "is_active": true
}
```

모든 필드는 선택적이며, 전달된 필드만 업데이트된다.

> `image_fit_status`는 시스템 계산값이 기본이며, 운영자는 필요 시 `disabled`로 수동 비활성화할 수 있다.
> 프론트엔드는 이미지 존재 여부만으로 2D 가용성을 추론하지 말고 항상 `image_fit_status`/`try_on_support`를 사용한다.

**응답 (200 OK):** 수정된 의류 객체 반환

---

### DELETE /api/v1/garments/{id} (vendor|manager|admin)

의류 삭제 (소프트 삭제: `is_active = false`). vendor/manager/admin 권한 필요.

**응답 (204 No Content):** 본문 없음

---

## 6. 상품 이미지 API (Garment Images)

### POST /api/v1/garments/{garment_id}/images (vendor|manager|admin)

상품 이미지 업로드. 멀티파트 파일 업로드로 다중 파일을 지원한다. vendor/manager/admin 권한 필요.

> 3D 생성의 공식 최소 입력은 `front` 1장 필수 / `back` 선택이다. `detail` 이미지는 선택이며, 사람 착용샷은 허용하지 않는다.
> 업로드된 `garment_images`는 3D 에셋 생성 입력이면서 동시에 2D 이미지 시착의 속성 인식/프롬프트 참조/보조 패널 미리보기 자산으로 공유된다.

**경로 파라미터:**

| 파라미터 | 타입 | 설명 |
|----------|------|------|
| garment_id | UUID | 의류 ID |

**요청:** `multipart/form-data`

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| files[] | file[] | O | 업로드할 이미지 파일들 (PNG, JPG, WEBP) |
| image_type | string | O | 이미지 유형 (`front`, `back`, `detail`, `side_left`, `side_right`, `multi_angle`, `flat_lay`). 현재 3D 생성 최소 요구사항은 `front` 필수 / `back` 선택. `vton_fullbody`는 시스템이 자동 생성하는 내부 artifact이며, 공개 /images API에서는 source 타입만 허용된다 |

**파일 크기 제한:** 파일당 최대 10MB

**응답 (201 Created):**
```json
[
  {
    "id": "bb0e8400-e29b-41d4-a716-446655440001",
    "image_url": "/assets/images/garment_550e_front_001.jpg",
    "image_type": "front",
    "sort_order": 0
  },
  {
    "id": "bb0e8400-e29b-41d4-a716-446655440002",
    "image_url": "/assets/images/garment_550e_front_002.jpg",
    "image_type": "front",
    "sort_order": 1
  }
]
```

**에러:**
- `404 NOT_FOUND`: 해당 ID의 의류 없음
- `413 REQUEST_ENTITY_TOO_LARGE`: 파일 크기 초과
- `415 UNSUPPORTED_MEDIA_TYPE`: 지원하지 않는 파일 형식

> `front/back` 이미지와 사이즈 차트, Fashionpedia 속성이 모두 준비되면 백엔드는 `image_fit_status`를 `available`로 승격할 수 있다.

---

### GET /api/v1/garments/{garment_id}/images

특정 의류의 이미지 목록 조회. `is_primary=true`인 이미지가 우선 정렬된다.

**경로 파라미터:**

| 파라미터 | 타입 | 설명 |
|----------|------|------|
| garment_id | UUID | 의류 ID |

**응답 (200 OK):**
```json
[
  {
    "id": "bb0e8400-e29b-41d4-a716-446655440001",
    "image_url": "/assets/images/garment_550e_front_001.jpg",
    "image_type": "front",
    "sort_order": 0,
    "is_primary": true
  },
  {
    "id": "bb0e8400-e29b-41d4-a716-446655440003",
    "image_url": "/assets/images/garment_550e_back_001.jpg",
    "image_type": "back",
    "sort_order": 1,
    "is_primary": false
  }
]
```

---

### PUT /api/v1/garments/{garment_id}/images/{image_id} (vendor|manager|admin)

이미지 정보 수정 (정렬 순서, 대표 이미지 설정). vendor/manager/admin 권한 필요.

**경로 파라미터:**

| 파라미터 | 타입 | 설명 |
|----------|------|------|
| garment_id | UUID | 의류 ID |
| image_id | UUID | 이미지 ID |

**요청:**
```json
{
  "sort_order": 0,
  "is_primary": true
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| sort_order | integer | X | 정렬 순서 |
| is_primary | boolean | X | 대표 이미지 여부 |

**응답 (200 OK):** 수정된 이미지 객체 반환

---

### DELETE /api/v1/garments/{garment_id}/images/{image_id} (vendor|manager|admin)

이미지 삭제. vendor/manager/admin 권한 필요.

**응답 (204 No Content):** 본문 없음

---

## 7. 3D 에셋 생성 API (Generate 3D)

### POST /api/v1/garments/{garment_id}/generate-3d (vendor|manager|admin)

외부 VTON 파이프라인에서 생성된 전신 착장 이미지를 입력으로 받아 Trellis.2 → UniRig → Masking AI 파이프라인을 통해 masked rigged GLB를 생성한다. 공개 `asset_status`는 `pending`/`processing`/`ready`/`failed` 4단계만 사용한다. 세부 단계(trellis, unirig, masking)는 내부 trace로 관리한다. vendor/manager/admin 권한 필요.

**파이프라인 (v2.0):**
1. **External VTON** — 외부 서비스에서 전신 착장 이미지를 생성 (본 API 스코프 밖)
2. **Trellis.2** — VTON 전신 이미지 1장을 입력받아 Image-to-3D mesh 생성
3. **UniRig** — 생성된 mesh에 자동 리깅(skeleton + skinning) 적용
4. **Masking AI** — 상반신 영역 자동 마스킹 → masked rigged GLB 출력
5. **WebAR overlay** — 최종 GLB를 AR 뷰어에서 오버레이

**기술 전제:**
- 소스 이미지 선택: `vton_fullbody` 타입 우선, 없으면 `front` 이미지 폴백
- 파이프라인은 Trellis → UniRig → Masking 3단계이다 (T-Pose 정규화 없음, Blender 후처리 없음, Flux 없음)
- Colab Gradio 또는 셀프호스트 GPU 서버를 백엔드가 proxy 호출한다

**전제조건:** 해당 의류에 VTON 전신 이미지가 생성되어 있어야 한다.

**경로 파라미터:**

| 파라미터 | 타입 | 설명 |
|----------|------|------|
| garment_id | UUID | 의류 ID |

**요청:**
```json
{}
```

> 요청 본문은 빈 객체이다. 소스 이미지는 사전 업로드된 garment_images에서 자동 선택한다 (`vton_fullbody` 타입 우선, 없으면 `front` 이미지 폴백).

**응답 (202 Accepted):**
```json
{
  "garment_id": "550e8400-e29b-41d4-a716-446655440001",
  "asset_status": "processing",
  "pipeline": "trellis_unirig_masking",
  "status_url": "/api/v1/garments/550e8400-e29b-41d4-a716-446655440001/generate-3d/status"
}
```

**에러:**
- `404 NOT_FOUND`: 해당 ID의 의류 없음
- `400 VALIDATION_ERROR`: VTON 전신 이미지가 없음
- `409 CONFLICT`: 이미 처리 중인 상태 (`processing`)
- `500 INTERNAL_ERROR`: Trellis/UniRig/Masking 파이프라인 실패
- `503 SERVICE_UNAVAILABLE`: 3D 생성 서비스 일시 불가

---

### 상태 확인

`asset_status` 값:
- `pending`: VTON 이미지만 준비됨, 3D 미생성
- `processing`: Trellis.2 → UniRig → Masking 파이프라인 처리 중
- `ready`: masked rigged GLB 준비 완료 (`model_url` 설정됨)
- `failed`: 생성 실패 (`error_message`에 원인 포함)

관리 대시보드 또는 후속 UX는 `GET /api/v1/garments/{id}` 또는 별도 job status API에서 `asset_status`, `model_url`를 확인한다.

---

### GPU 서비스 동적 URL 관리 패턴

> Gradio `share=True`로 생성되는 공개 URL(예: `https://xxxxx.gradio.live`)은 **Colab 세션마다 변경**된다.
> 클라이언트가 Gradio URL을 직접 호출하지 않고, **백엔드가 proxy로 중계**하여 URL 변경을 흡수한다.

**설계 원칙:**

| 원칙 | 설명 |
|------|------|
| 클라이언트 격리 | 프론트엔드/소비자는 Gradio URL을 알 필요 없음. 모든 호출은 `/api/v1/*` 경유 |
| URL 설정 방식 | 환경 변수 또는 Redis 키로 관리. Colab 노트북 시작 시 자동 등록 또는 운영자 수동 갱신 |
| 헬스체크 | 백엔드가 Gradio URL에 주기적 health check → 비정상 시 `503` 반환 + 운영자 알림 |
| 타임아웃 | Gradio 호출 시 요청별 타임아웃 설정 (기본 120초, 모델에 따라 조정) |

**환경 변수 예시:**

```bash
# .env (백엔드 서버) — 3D 생성 파이프라인
TRELLIS_PROVIDER=gradio                              # "" (disabled), "bearer" (job API), "gradio" (Colab)
TRELLIS_GRADIO_URL=https://yyyyy.gradio.live         # TRELLIS.2 Gradio endpoint (provider=gradio 시)
TRELLIS_API_URL=https://yyyyy.example.com            # TRELLIS.2 bearer job API (provider=bearer 시)
TRELLIS_API_KEY=your-api-key                         # TRELLIS.2 bearer job API key (provider=bearer 시)
UNIRIG_API_URL=https://unirig.gradio.live            # UniRig auto-rigging endpoint
UNIRIG_TIMEOUT_SEC=180                               # UniRig 호출 타임아웃 (기본 180초)
MASKING_API_URL=https://masking.gradio.live           # Masking AI upper-body mask endpoint
MASKING_PROVIDER=gradio                              # "" (disabled), "gradio" (Colab), "local" (self-host)
# 제거됨: FLUX_TPOSE_API_URL, SAM3D_API_URL, BLENDER_PATH, RIGGING_PROVIDER (이 변수들은 사용하지 않는다)
```

**백엔드 proxy 패턴:**

```python
# 백엔드에서 Colab Gradio를 호출하는 공통 패턴
from gradio_client import Client

def call_colab_endpoint(colab_url: str, api_name: str, **kwargs):
    """Gradio endpoint를 동기식으로 호출한다."""
    client = Client(colab_url)
    result = client.predict(**kwargs, api_name=api_name)
    return result
```

> **향후 전환**: Colab→셀프호스트 GPU 전환 시, 환경 변수만 내부 GPU 서버 URL로 교체하면 클라이언트 코드 변경 없이 전환 가능.

---

### POST /api/v1/vton/image (public) — Post-Launch/internal

> **Launch 범위 아님**: FLUX.2 VTON 이미지 가상 시착 + 사이즈 제어. Post-Launch/internal 참고 계약. 현재 설계 단계.

사용자 사진 + 의류 이미지 + 목표 사이즈를 입력받아 사이즈별 시착 결과 이미지를 생성한다.

**요청 (multipart/form-data + JSON):**

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| photo | File (image/*) | O | 사용자 전신/상반신 사진 |
| garment_image | File (image/png) | O | 의류 이미지 |
| target_sizes | string (JSON array) | X | 목표 사이즈 목록 (기본: `["M"]`). 예: `["M","L","XL"]` |

**응답 (200 OK):**

```json
{
  "results": [
    {
      "size": "M",
      "image_url": "/assets/generated/{session_id}/vton_M.png",
      "fit_type": "regular"
    },
    {
      "size": "L",
      "image_url": "/assets/generated/{session_id}/vton_L.png",
      "fit_type": "regular"
    }
  ],
  "elapsed_seconds": 35.2
}
```

**에러:**

- `400 VALIDATION_ERROR`: 이미지 누락 또는 형식 오류
- `500 INTERNAL_ERROR`: Colab FLUX.2 VTON 추론 실패
- `503 SERVICE_UNAVAILABLE`: Colab 세션 비활성

---

## 8. 의류 변형 API (Garment Variants)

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
    "garment_size_id": "770e8400-e29b-41d4-a716-446655440010",
    "color": "white",
    "pattern": "solid",
    "size_label": "M",
    "is_default": true,
    "model_url": "/assets/garments/550e8400-e29b-41d4-a716-446655440001/660e8400-e29b-41d4-a716-446655440010.glb",
    "shoulder_width_cm": 44.0,
    "chest_width_cm": 96.0,
    "total_length_cm": 68.0,
    "waist_width_cm": null,
    "hip_width_cm": null,
    "sleeve_length_cm": 22.0,
    "inseam_cm": null,
    "rise_cm": null
  },
  {
    "id": "660e8400-e29b-41d4-a716-446655440011",
    "garment_size_id": "770e8400-e29b-41d4-a716-446655440011",
    "color": "white",
    "pattern": "solid",
    "size_label": "L",
    "is_default": false,
    "model_url": "/assets/garments/550e8400-e29b-41d4-a716-446655440001/660e8400-e29b-41d4-a716-446655440011.glb",
    "shoulder_width_cm": 46.0,
    "chest_width_cm": 100.0,
    "total_length_cm": 70.0,
    "waist_width_cm": null,
    "hip_width_cm": null,
    "sleeve_length_cm": 23.0,
    "inseam_cm": null,
    "rise_cm": null
  }
]
```

> 응답은 `garment_variants` + `garment_sizes` JOIN 결과를 조합하여 반환한다.

---

### POST /api/v1/garments/{garment_id}/variants (vendor|manager|admin)

의류 변형 추가. vendor/manager/admin 권한 필요.

> **저장 규칙**: 입력 DTO는 대시보드 UX 단순화를 위해 `size_label`, 치수 필드를 함께 받는다.
> 서버는 내부에서 `(garment_id, size_label, 치수)` 기준으로 `garment_sizes`를 upsert한 뒤
> 생성/조회된 `garment_size_id`를 `garment_variants`에 연결한다.

**요청:**
```json
{
  "color": "navy",
  "pattern": "stripe",
  "size_label": "L",
  "is_default": false,
  "model_url": "/assets/garments/550e8400-e29b-41d4-a716-446655440001/660e8400-e29b-41d4-a716-446655440099.glb",
  "shoulder_width_cm": 46.0,
  "chest_width_cm": 100.0,
  "total_length_cm": 70.0,
  "sleeve_length_cm": 23.0
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| color | string | O | 색상 (1~50자) |
| pattern | string | X | 패턴 (무지, 스트라이프 등) |
| size_label | string | O | 사이즈 라벨 (`XS`, `S`, `M`, `L`, `XL`, `2XL`, `3XL`, `FREE`) — primary identifier |
| is_default | boolean | X | 기본 변형 여부 (의류당 1개만 true 가능) |
| model_url | string | X | 변형별 별도 3D 모델 URL |
| shoulder_width_cm | float | X | `garment_sizes` upsert용 어깨너비 (cm) |
| chest_width_cm | float | X | `garment_sizes` upsert용 가슴단면 (cm) |
| total_length_cm | float | X | `garment_sizes` upsert용 총장 (cm) |
| waist_width_cm | float | X | `garment_sizes` upsert용 허리단면 (cm) |
| hip_width_cm | float | X | `garment_sizes` upsert용 힙단면 (cm) |
| sleeve_length_cm | float | X | `garment_sizes` upsert용 소매길이 (cm) |
| inseam_cm | float | X | `garment_sizes` upsert용 인심 (cm, 하의용) |
| rise_cm | float | X | `garment_sizes` upsert용 밑위 (cm, 하의용) |

**응답 (201 Created):**
```json
{
  "id": "660e8400-e29b-41d4-a716-446655440099",
  "garment_id": "550e8400-e29b-41d4-a716-446655440001",
  "garment_size_id": "770e8400-e29b-41d4-a716-446655440099",
  "color": "navy",
  "pattern": "stripe",
  "size_label": "L",
  "is_default": false,
  "model_url": "/assets/garments/550e8400-e29b-41d4-a716-446655440001/660e8400-e29b-41d4-a716-446655440099.glb",
  "shoulder_width_cm": 46.0,
  "chest_width_cm": 100.0,
  "total_length_cm": 70.0,
  "sleeve_length_cm": 23.0
}
```

**에러:**
- `409 CONFLICT`: 동일 `(garment_size_id, color, pattern)` 조합 중복

---

## 9. 피팅 세션 API (Fitting Sessions)

### POST /api/v1/fitting-sessions

피팅 세션 시작. 사용자가 의류를 가상 착용할 때 생성한다.

- **인증**: `(public)` 또는 JWT Bearer
- 인증 없이 호출하면 `user_id = NULL`인 게스트 세션으로 생성된다.
- `body_data_consent = true`는 **로그인 사용자만** 설정할 수 있다. 게스트 세션은 항상 `false`다.
- 게스트 세션은 익명 운영 로그로만 저장되며, 사용자 이력/조회 기능에는 포함하지 않는다.

**요청:**
```json
{
  "garment_id": "550e8400-e29b-41d4-a716-446655440001",
  "variant_id": "660e8400-e29b-41d4-a716-446655440010",
  "body_preset_id": "aa0e8400-e29b-41d4-a716-446655440001",
  "body_profile_id": "771e8400-e29b-41d4-a716-446655440001",
  "depth_distance_m": 1.85
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| garment_id | UUID | O | 피팅할 의류 ID |
| variant_id | UUID | X | 변형 ID (미지정 시 기본 변형) |
| body_preset_id | UUID | X | 바디 프리셋 ID (taxonomy 프리셋 매칭 결과) |
| body_profile_id | UUID | X | 저장된 사용자 신체 프로필 ID (로그인 사용자 전용, 본인 소유만 허용) |
| depth_distance_m | float | X | 카메라-사용자 거리 (m, Depth Anything V2 측정) |
| body_data_consent | boolean | X | 신체 측정/핏 평가 서버 저장에 대한 명시적 동의 여부. 로그인 사용자만 `true` 가능 |

> `generated_avatar_id`는 v2.0에서 제거되었다 (generated_avatars 테이블 삭제). `body_preset_id`는 ORM에서 유지되며 taxonomy 프리셋 기반 피팅에 사용한다.

**응답 (201 Created):**
```json
{
  "id": "880e8400-e29b-41d4-a716-446655440099",
  "garment_id": "550e8400-e29b-41d4-a716-446655440001",
  "variant_id": "660e8400-e29b-41d4-a716-446655440010",
  "body_preset_id": "aa0e8400-e29b-41d4-a716-446655440001",
  "body_profile_id": "771e8400-e29b-41d4-a716-446655440001",
  "depth_distance_m": 1.85,
  "body_data_consent": false,
  "body_data_consented_at": null,
  "measurement_id": null,
  "created_at": "2026-02-27T09:30:00Z"
}
```

---

### PUT /api/v1/fitting-sessions/{id}

피팅 세션 업데이트. 세션 종료 시 소요 시간과 측정 연결 정보를 기록한다.

> Launch MVP에서는 사용자 스크린샷 업로드/서버 저장을 지원하지 않는다.
> 추후 도입 시에는 **공개 `/assets/*` 경로를 사용하지 않고**, private bucket + 단기 서명 URL 또는 인증이 필요한 다운로드 엔드포인트를 사용한다.

**요청:**
```json
{
  "duration_seconds": 45,
  "measurement_id": "990e8400-e29b-41d4-a716-446655440001",
  "body_data_consent": true
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| duration_seconds | integer | X | 피팅 소요 시간 (초) |
| measurement_id | UUID | X | 연결할 신체 측정 ID |
| body_data_consent | boolean | X | 서버 저장 동의 여부. `true`로 전환 시 서버가 `body_data_consented_at`를 기록 |

> `screenshot_url` 필드는 Post-MVP reserved field이며, Launch 클라이언트는 전송하지 않는다.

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
        "size_label": "M"
      },
      "duration_seconds": 45,
      "created_at": "2026-02-27T09:30:00Z"
    }
  ],
  "total": 15,
  "page": 1,
  "per_page": 20
}
```

---

## 10. 즐겨찾기 API (Favorites)

### POST /api/v1/favorites (user)

의류를 즐겨찾기에 추가한다.

**요청:**
```json
{
  "garment_id": "550e8400-e29b-41d4-a716-446655440001"
}
```

**응답 (201 Created):**
```json
{
  "garment_id": "550e8400-e29b-41d4-a716-446655440001",
  "created_at": "2026-03-01T10:10:00Z"
}
```

**에러:**
- `409 CONFLICT`: 이미 즐겨찾기된 의류

---

### GET /api/v1/favorites (user)

즐겨찾기 목록을 조회한다.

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
      "garment_id": "550e8400-e29b-41d4-a716-446655440001",
      "name": "기본 티셔츠",
      "thumbnail_url": "/assets/thumbnails/top_tshirt_white.jpg",
      "created_at": "2026-03-01T10:10:00Z"
    }
  ],
  "total": 1,
  "page": 1,
  "per_page": 20
}
```

---

### DELETE /api/v1/favorites/{garment_id} (user)

즐겨찾기에서 제거한다.

**응답 (204 No Content):** 본문 없음

---

## 11. 에셋 업로드 API (Asset Upload)

> **Note**: 바디 프리셋 API (`GET /api/v1/body-presets`, `POST /api/v1/body-presets/match`, `POST /api/v1/body-presets/generate` 등)는 ACTIVE 상태이다. taxonomy 기반 시드 프리셋 조회 및 측정값 매칭을 제공한다.

### POST /api/v1/assets/upload (vendor|manager|admin)

에셋 파일 직접 업로드. 파이프라인 생성 GLB, 썸네일 등을 직접 업로드하는 용도다. 멀티파트 폼 데이터로 전송한다. vendor/manager/admin 권한 필요.

**요청:** `multipart/form-data`

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| file | file | O | 업로드할 파일 (GLB, PNG, JPG, WEBP) |
| category | string | O | 에셋 카테고리 (`garment`, `thumbnail`) |

**파일 크기 제한:** 최대 50MB

**응답 (201 Created):**
```json
{
  "asset_url": "/assets/garments/550e8400-e29b-41d4-a716-446655440001/880e8400-e29b-41d4-a716-446655440002.glb",
  "file_size": 1847293,
  "format": "glb",
  "uploaded_at": "2026-02-27T10:00:00Z"
}
```

> Launch MVP에서는 standalone `asset_id` 리소스를 생성하지 않는다. 업로드 결과는 `asset_url`로만 참조하며, 파일 수명주기는 `garments` 등 소유 리소스의 갱신/비활성화로 관리한다.
> 소비자 전신 사진이나 2D 시착 생성 결과 이미지는 본 엔드포인트를 사용하지 않으며, private storage + 단기 서명 URL 정책을 따른다.

**에러:**
- `413 REQUEST_ENTITY_TOO_LARGE`: 파일 크기 초과
- `415 UNSUPPORTED_MEDIA_TYPE`: 지원하지 않는 파일 형식

---

## 12. 통계 API (Stats)

### GET /api/v1/stats/fitting-sessions (vendor|manager|admin)

피팅 세션 통계 조회.

- `vendor`: 자기 브랜드 범위만 조회 가능
- `manager|admin`: 전체 또는 특정 브랜드 조회 가능

**쿼리 파라미터:**

| 파라미터 | 타입 | 필수 | 기본값 | 설명 |
|----------|------|------|--------|------|
| period | string | X | `7d` | 기간 (`1d`, `7d`, `30d`, `90d`) |
| brand_id | UUID | X | - | 브랜드 스코프(선택). `vendor`는 무시되고 자기 `brand_id`로 강제된다 |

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

## 13. 신체 측정 API (Body Measurements) — ACTIVE

> **ACTIVE**: 본 섹션의 엔드포인트(`POST /api/v1/body-measurements`, `GET /api/v1/body-measurements/{id}`, `GET /api/v1/fitting-sessions/{session_id}/measurements`)는 ORM 및 API 라우터가 구현되어 있다. 세션 기반 신체 측정 저장/조회를 제공한다.

---

## 14. 핏 평가 API (Fit Evaluations) — ORM ACTIVE, API pending

> **ORM ACTIVE, API 구현 대기**: fit_evaluations ORM 모델은 활성 상태이나, 전용 API 라우터(`POST /api/v1/fit-evaluations`, `POST /api/v1/garments/{garment_id}/evaluate-fit`)는 아직 구현되지 않았다. 향후 사이즈 추천 기능 확장 시 API를 추가할 예정이다. 기존 상세 스키마(4부위 가중 매칭, 비대칭 페널티 등)는 archive.md 참조.

---

## 15. Post-MVP 2D 이미지 시착 API (Image Fitting)

> 본 장은 Launch MVP 공개 API 범위에 포함되지 않는다.
> 다만 `GET /api/v1/garments*`의 `image_fit_status`와 `try_on_support`는 Launch 시점에도 내려줄 수 있으며,
> 실제 `/image-fitting-sessions` 호출은 Post-MVP feature flag 뒤에서만 활성화한다.

### POST /api/v1/image-fitting-sessions

2D 이미지 시착 세션을 생성하고, 업로드된 사용자 사진과 선택한 의류를 기반으로 Ease 기반 핏 분석 + 가상 착장 이미지를 생성한다.

- **인증**: `(public)` 또는 JWT Bearer
- 인증 없이 호출하면 `user_id = NULL`인 게스트 세션으로 생성된다.
- `body_data_consent = true`는 **로그인 사용자만** 설정할 수 있다.
- 사용자 전신 사진과 생성 이미지는 공개 `/assets/*` 경로가 아니라 **private storage + 단기 서명 URL**로 관리한다.
- DB에는 signed URL이 아니라 private object key/메타데이터를 저장하고, 응답 시마다 fresh signed URL을 발급한다.
- 인증 없이 생성한 게스트 세션은 후속 조회용 `viewer_token`을 함께 반환한다.

**요청:** `multipart/form-data`

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| garment_id | UUID | O | 시착할 의류 ID |
| user_photo | file | O | 사용자 정면 전신 사진 (JPEG/PNG) |
| user_side_photo | file | X | 사용자 측면 사진 (선택) |
| height_cm | number | O | 키 (cm) |
| weight_kg | number | X | 몸무게 (kg) |
| gender | string | O | `male` 또는 `female` |
| selected_size | string | X | 특정 사이즈만 분석할 경우 (`XS`/`S`/`M`/`L`/`XL`/`2XL`/`FREE`) |
| operation | string | X | 착장 모드 (`replace`, `layer_outside`, `layer_under`) |
| outfit_state | string(JSON) | X | 현재 착장 상태. `layer_outside`/`layer_under`일 때 기준 의류/슬롯 정보를 전달 |
| body_data_consent | boolean | X | 신체 데이터/생성 결과 저장 동의 여부. 로그인 사용자만 `true` 가능 |
| manual_measurements | string(JSON) | X | 구조화된 직접 입력 치수. 존재 시 서버가 `measurement_method = user_input`으로 저장 |

> `measurement_method`는 서버가 자동 결정한다.
> - `manual_measurements` 존재 → `user_input`
> - `user_side_photo` 존재 → `silhouette_side`
> - 그 외 → `silhouette_front`
>
> `operation = layer_outside | layer_under`인 경우 `outfit_state`가 필수다.
> 서버는 현재 착장 맥락 없이 레이어링 합성을 추론하지 않으며, 누락 시 `422 UNPROCESSABLE_ENTITY`를 반환한다.
>
> `accuracy_grade`는 3D 경로와 동일한 enum(`premium`/`standard`/`estimate`)을 사용한다.
> 현재 2D 공개 경로에서 일반적으로 반환되는 값은 `standard`와 `estimate`이며, `premium`은 reserved value다.

**응답 (201 Created):**
```json
{
  "id": "a80e8400-e29b-41d4-a716-446655440199",
  "garment_id": "550e8400-e29b-41d4-a716-446655440001",
  "measurement_method": "silhouette_side",
  "accuracy_grade": "standard",
  "selected_size": "M",
  "operation": "replace",
  "outfit_state": {
    "top": null,
    "bottom": null
  },
  "viewer_token": "ift_guest_opaque_token",
  "signed_url_expires_at": "2026-03-16T12:15:00Z",
  "generated_images": [
    {
      "garment_size_id": "770e8400-e29b-41d4-a716-446655440010",
      "size": "M",
      "image_url": "https://signed.example.com/image-fit/generated/m-session-m.png",
      "is_recommended": true
    }
  ],
  "analyses": [
    {
      "id": "b80e8400-e29b-41d4-a716-446655440201",
      "garment_id": "550e8400-e29b-41d4-a716-446655440001",
      "garment_size_id": "770e8400-e29b-41d4-a716-446655440010",
      "size": "M",
      "is_wearable": true,
      "overall_fit_label": "semi-fitted",
      "shoulder_ease_cm": 2.8,
      "chest_ease_cm": 3.5,
      "waist_ease_cm": 1.0,
      "hip_ease_cm": null,
      "thigh_ease_cm": null,
      "shoulder_fit_label": "fitted",
      "chest_fit_label": "semi-fitted",
      "waist_fit_label": "close fitting",
      "hip_fit_label": null,
      "sleeve_length_label": null,
      "garment_length_label": null,
      "unwearable_reason": null,
      "body_measurements_used": {
        "height_cm": 175.5,
        "weight_kg": 68.0,
        "shoulder_width_cm": 44.2,
        "chest_cm": 96.5,
        "waist_cm": 80.3
      }
    }
  ],
  "created_at": "2026-03-16T12:00:00Z"
}
```

> `viewer_token`은 비로그인(게스트) 생성 요청에서만 반환한다.
> 이후 `GET /api/v1/image-fitting-sessions/{id}` 또는 `/analyses`를 호출할 때
> `X-Image-Fitting-Viewer-Token` 헤더 또는 `viewer_token` 쿼리 파라미터로 전달할 수 있다.
> `generated_images[].image_url`은 응답 시마다 새로 서명되며, DB에는 object key만 저장된다.

**에러:**
- `400 VALIDATION_ERROR`: 키/성별/사진 형식 등 입력 검증 실패
- `403 FORBIDDEN`: 게스트 또는 타 사용자 세션에 대해 `body_data_consent = true` 요청
- `404 NOT_FOUND`: 해당 의류 없음
- `409 CONFLICT`: `image_fit_status != 'available'`인 의류에 2D 시착 요청
- `422 UNPROCESSABLE_ENTITY`: 전신 인식 실패, 측면 사진 불일치 등 파이프라인 사전 조건 미충족

---

### GET /api/v1/image-fitting-sessions/{id}

저장된 2D 이미지 시착 세션 상세 조회.

- **인증**: JWT Bearer 또는 게스트 `viewer_token`
- 본인 세션 또는 `manager|admin`, 혹은 해당 세션 생성 시 발급된 guest `viewer_token`만 조회 가능
- 응답 시 `generated_images[].image_url`과 관련 preview URL은 fresh signed URL로 재발급된다.

**응답 (200 OK):** `POST /api/v1/image-fitting-sessions` 응답과 동일 형식

**에러:**
- `403 FORBIDDEN`: 타 사용자 세션 접근 또는 잘못된 `viewer_token`
- `404 NOT_FOUND`: 해당 ID의 세션 없음

---

### GET /api/v1/image-fitting-sessions/{id}/analyses

특정 2D 이미지 시착 세션의 사이즈별 분석 결과만 조회한다.

- **인증**: JWT Bearer 또는 게스트 `viewer_token`
- 본인 세션 또는 `manager|admin`, 혹은 해당 세션 생성 시 발급된 guest `viewer_token`만 조회 가능

**응답 (200 OK):**
```json
[
  {
    "id": "b80e8400-e29b-41d4-a716-446655440201",
    "garment_id": "550e8400-e29b-41d4-a716-446655440001",
    "garment_size_id": "770e8400-e29b-41d4-a716-446655440010",
    "size": "M",
    "is_wearable": true,
    "overall_fit_label": "semi-fitted",
    "shoulder_ease_cm": 2.8,
    "chest_ease_cm": 3.5,
    "waist_ease_cm": 1.0,
    "hip_ease_cm": null,
    "thigh_ease_cm": null,
    "shoulder_fit_label": "fitted",
    "chest_fit_label": "semi-fitted",
    "waist_fit_label": "close fitting",
    "hip_fit_label": null,
    "sleeve_length_label": null,
    "garment_length_label": null,
    "unwearable_reason": null,
    "body_measurements_used": {
      "height_cm": 175.5,
      "weight_kg": 68.0,
      "shoulder_width_cm": 44.2,
      "chest_cm": 96.5,
      "waist_cm": 80.3
    },
    "created_at": "2026-03-16T12:00:05Z"
  }
]
```

**에러:**
- `403 FORBIDDEN`: 타 사용자 세션 접근 또는 잘못된 `viewer_token`
- `404 NOT_FOUND`: 해당 ID의 세션 없음

---

### GET /api/v1/image-fitting-sessions (user)

현재 로그인 사용자의 2D 이미지 시착 이력 조회.

- **인증**: JWT Bearer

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
      "id": "a80e8400-e29b-41d4-a716-446655440199",
      "garment": {
        "id": "550e8400-e29b-41d4-a716-446655440001",
        "name": "기본 티셔츠",
        "thumbnail_url": "/assets/thumbnails/top_tshirt_white.jpg"
      },
      "measurement_method": "silhouette_side",
      "accuracy_grade": "standard",
      "preview_image_url": "https://signed.example.com/image-fit/generated/m-session-m-thumb.png",
      "preview_image_expires_at": "2026-03-16T12:15:00Z",
      "created_at": "2026-03-16T12:00:00Z"
    }
  ],
  "total": 4,
  "page": 1,
  "per_page": 20
}
```

> `preview_image_url`도 응답 시마다 새로 서명된다.

**에러:**
- `401 UNAUTHORIZED`: 로그인 필요

---

## 16. 부록 — Post-MVP SDK 설정 API (SDK Configs)

> 본 장은 Launch MVP 구현 범위에 포함되지 않는다. `sdk_configs`는 후속 임베드/파트너 연동을 위한
> 확장 스키마이므로, 실제 런칭 계약은 1~15장을 기준으로 판단한다.

### POST /api/v1/sdk/configs (vendor|manager|admin)

SDK 클라이언트 설정 생성. vendor/manager/admin 권한 필요.

**요청:**
```json
{
  "brand_id": "aa0e8400-e29b-41d4-a716-446655440001",
  "client_name": "모던웨어 쇼핑몰",
  "permissions": ["fit_evaluation", "body_measurement", "garment_catalog"],
  "rate_limit": 500,
  "allowed_origins": ["https://modernwear.co.kr", "https://www.modernwear.co.kr"]
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| brand_id | UUID | 조건부 | manager/admin은 필수. vendor는 자신의 `brand_id`가 자동 적용되며 요청 값은 무시된다 |
| client_name | string | O | 클라이언트 이름 |
| permissions | string[] | X | 허용 권한 (기본: ["fit_evaluation", "body_measurement"]) |
| rate_limit | integer | X | 분당 API 호출 제한 (기본: 1000) |
| allowed_origins | string[] | X | 허용 오리진 (기본: ["*"]) |

**응답 (201 Created):**
```json
{
  "id": "cc0e8400-e29b-41d4-a716-446655440001",
  "brand_id": "aa0e8400-e29b-41d4-a716-446655440001",
  "api_key": "af_live_abc123...",
  "api_key_prefix": "af_live_abc123",
  "client_name": "모던웨어 쇼핑몰",
  "permissions": ["fit_evaluation", "body_measurement", "garment_catalog"],
  "rate_limit": 500,
  "allowed_origins": ["https://modernwear.co.kr", "https://www.modernwear.co.kr"],
  "is_active": true,
  "created_at": "2026-03-01T09:00:00Z"
}
```

> `api_key`는 **생성 시점에만 1회** 응답으로 제공한다. 서버는 원문을 저장하지 않고 해시만 저장한다.

---

### GET /api/v1/sdk/configs (vendor|manager|admin)

SDK 설정 목록 조회. vendor/manager/admin 권한 필요.

**응답 (200 OK):**
```json
[
  {
    "id": "cc0e8400-e29b-41d4-a716-446655440001",
    "brand_id": "aa0e8400-e29b-41d4-a716-446655440001",
    "client_name": "모던웨어 쇼핑몰",
    "api_key_prefix": "af_live_abc123",
    "rate_limit": 500,
    "is_active": true,
    "created_at": "2026-03-01T09:00:00Z"
  }
]
```

---

### PUT /api/v1/sdk/configs/{id} (vendor|manager|admin)

SDK 설정 수정. vendor/manager/admin 권한 필요.

**응답 (200 OK):** 수정된 설정 객체 반환

---

### DELETE /api/v1/sdk/configs/{id} (vendor|manager|admin)

SDK 설정 비활성화 (is_active = false). vendor/manager/admin 권한 필요.

**응답 (204 No Content):** 본문 없음

---

### POST /api/v1/sdk/configs/{id}/regenerate-key (vendor|manager|admin)

API 키를 재발급한다. 기존 키는 즉시 무효화된다.

- **권한**: vendor (본인 브랜드), manager, admin

**응답 (200 OK):**
```json
{
  "api_key": "af_live_새로운키..."
}
```

> `api_key` 원문은 이때만 1회 제공된다.

---

### POST /api/v1/sdk/validate

SDK API 키 유효성 검증. JWT는 필요 없으며 `X-API-Key` 기반으로 검증한다.

**요청:**

```
X-API-Key: af_live_abc123...
Origin: https://modernwear.co.kr
```

**응답 (200 OK):**
```json
{
  "valid": true,
  "brand_id": "aa0e8400-e29b-41d4-a716-446655440001",
  "client_name": "모던웨어 쇼핑몰",
  "permissions": ["fit_evaluation", "body_measurement", "garment_catalog"],
  "rate_limit": 500
}
```

**에러:**
- `401 UNAUTHORIZED`: 유효하지 않은 API 키
- `403 FORBIDDEN`: 허용되지 않은 오리진

---

## 부록. API 사용 예시

### 상품 등록 플로우 (업체 → 3D 에셋 생성)

```bash
# 1. 로그인 (관리자)
TOKEN=$(curl -s -X POST /api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@ever.com","password":"admin1234!"}' \
  | jq -r '.access_token')

# 2. 브랜드 등록
BRAND_ID=$(curl -s -X POST /api/v1/brands \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"모던웨어","website_url":"https://modernwear.co.kr","contact_email":"biz@modernwear.co.kr"}' \
  | jq -r '.id')

# 3. 상품 등록 (brand_id 필수)
GARMENT_ID=$(curl -s -X POST /api/v1/garments \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"brand_id\":\"$BRAND_ID\",\"name\":\"기본 티셔츠\",\"category\":\"top\"}" \
  | jq -r '.id')

# 4. 상품 이미지 업로드 (정면 필수 / 후면 선택, 디테일 선택)
curl -s -X POST /api/v1/garments/$GARMENT_ID/images \
  -H "Authorization: Bearer $TOKEN" \
  -F "files[]=@front.jpg" \
  -F "image_type=front"

curl -s -X POST /api/v1/garments/$GARMENT_ID/images \
  -H "Authorization: Bearer $TOKEN" \
  -F "files[]=@back.jpg" \
  -F "image_type=back"

# 5. 3D 에셋 생성 요청 (Post-Launch/internal 참고)
curl -s -X POST /api/v1/garments/$GARMENT_ID/generate-3d \
  -H "Authorization: Bearer $TOKEN"

# 6. 생성 결과 재조회
curl -s /api/v1/garments/$GARMENT_ID \
  -H "Authorization: Bearer $TOKEN"

# 7. 사이즈 변형 등록 (서버가 garment_sizes upsert 후 variant 연결)
curl -s -X POST /api/v1/garments/$GARMENT_ID/variants \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"color":"white","size_label":"M","shoulder_width_cm":44.0,"chest_width_cm":96.0,"total_length_cm":68.0,"sleeve_length_cm":22.0}'
```

---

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

# 4. 피팅 세션 시작
SESSION_ID=$(curl -s -X POST /api/v1/fitting-sessions \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"garment_id":"...","variant_id":"..."}' \
  | jq -r '.id')

# 5. 피팅 세션 종료 (소요 시간 기록)
curl -s -X PUT /api/v1/fitting-sessions/$SESSION_ID \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"duration_seconds":45}'
```

---

### 신체 측정 + 핏 평가 플로우

> body-measurements API는 활성 상태이다. fit-evaluations API 라우터는 아직 미구현이다.

```bash
# 1. 로그인
# 2. 피팅 세션 시작 (body_data_consent: true)
# 3. POST /api/v1/body-measurements — 신체 측정 저장 (ACTIVE)
# 4. GET /api/v1/body-measurements/{id} — 신체 측정 조회 (ACTIVE)
# 5. GET /api/v1/fitting-sessions/{session_id}/measurements — 세션별 측정 이력 (ACTIVE)
# 6. POST /api/v1/fit-evaluations — 핏 평가 저장 (API 미구현, ORM 활성)
# 7. POST /api/v1/garments/{id}/evaluate-fit — 즉석 핏 평가 (API 미구현)
```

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
| 페이지네이션 | 오프셋 기반 (`page` + `per_page` 또는 `size`, 엔드포인트별 명시) |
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
- 페이지네이션이 필요한 목록은 `items/total/page/*` envelope를 사용한다. 일부 신규 엔드포인트(`garment`, `sdk/public/garments`)는 `per_page` 대신 `size`를 사용한다.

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

현재 코드베이스에는 `Idempotency-Key` 처리가 구현되어 있지 않다.

- 네트워크 재시도/중복 클릭 방지는 클라이언트 UX와 서버 비즈니스 제약(예: 처리 중 상태 409, unique constraint)으로 일부만 보장한다.
- 멱등성 키 기반 재시도 계약은 후속 확장 항목이다.

### 부분 업데이트 규칙

> **부분 업데이트 규칙**: 본 API에서 `PUT` 메서드는 전체 교체(full replacement)가 아닌
> 부분 업데이트(partial update) 시맨틱으로 사용한다. 전달된 필드만 업데이트되며,
> 생략된 필드는 기존 값을 유지한다. 이는 RESTful 엄밀 정의와 다르나,
> 클라이언트 구현 편의를 위해 채택한 설계 결정이다.

### SDK(임베드) 호출 범위

> SDK 라우터는 현재 코드베이스에 구현되어 있다. 다만 외부 파트너 공개 범위와 운영 정책은 별도로 통제한다.

`X-API-Key` 기반 주요 엔드포인트:

- 설정 관리: `/api/v1/sdk/*`
- 카탈로그/의류 관리: `/api/v1/sdk/public/garments*`
- 이미지 업로드: `/api/v1/sdk/public/garments/{id}/images`
- 유효성 검증: `/api/v1/sdk/validate`
- 세션 생성은 별도 공개 SDK router가 아니라 코어 `POST /api/v1/fitting-sessions` 경로를 사용하며, 일부 코드 경로에서 `X-API-Key`를 선택적으로 처리한다.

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
Set-Cookie: refresh_token=<token>; HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth; Max-Age=604800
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

### GET /api/v1/garment/ (`/list` alias)

의류 목록 조회. 카테고리 필터링, 검색, 페이지네이션을 지원한다.

**쿼리 파라미터:**

| 파라미터 | 타입 | 필수 | 기본값 | 설명 |
|----------|------|------|--------|------|
| category | string | X | - | 카테고리 필터 (`top`, `bottom`, `dress`, `outer`, `accessory`) |
| search | string | X | - | 의류명 검색 (LIKE 매칭) |
| page | integer | X | 1 | 페이지 번호 |
| size | integer | X | 20 | 페이지당 항목 수 (최대 100) |

**응답 (200 OK):**
```json
{
  "items": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440001",
      "brand_id": "aa0e8400-e29b-41d4-a716-446655440001",
      "name": "기본 티셔츠",
      "category": "top",
      "occlusion_hint": "upper_body",
      "description": "편안한 면 소재의 기본 티셔츠",
      "material": "cotton",
      "price": null,
      "external_url": null,
      "thumbnail_url": "/assets/thumbnails/top_tshirt_white.jpg",
      "model_url": null,
      "asset_status": "ready",
      "is_active": true,
      "created_at": "2026-02-20T12:00:00Z",
      "updated_at": "2026-02-20T12:00:00Z"
    }
  ],
  "total": 42,
  "page": 1,
  "size": 20
}
```

> 현재 목록 응답은 `GarmentResponse` 스키마를 그대로 반환하며, `image_fit_status` / `try_on_support` 같은 2D 시착 파생 필드는 포함하지 않는다.

---

### GET /api/v1/garment/{id}

의류 상세 조회. 변형(variants) 목록을 포함한다.

**경로 파라미터:**

| 파라미터 | 타입 | 설명 |
|----------|------|------|
| id | UUID | 의류 ID |

**응답 (200 OK):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440001",
  "brand_id": "aa0e8400-e29b-41d4-a716-446655440001",
  "name": "기본 티셔츠",
  "category": "top",
  "occlusion_hint": "upper_body",
  "description": "편안한 면 소재의 기본 티셔츠",
  "material": "cotton",
  "price": null,
  "external_url": null,
  "thumbnail_url": "/assets/thumbnails/top_tshirt_white.jpg",
  "model_url": "/assets/garments/550e8400-e29b-41d4-a716-446655440001/source.glb",
  "asset_status": "ready",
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
      "size": "M",
      "fit_type": "regular",
      "is_default": true,
      "model_url": "/assets/garments/550e8400-e29b-41d4-a716-446655440001/660e8400-e29b-41d4-a716-446655440010.glb",
      "shoulder_width_cm": 44.0,
      "chest_cm": 96.0,
      "total_length_cm": 68.0,
      "waist_cm": null,
      "hip_cm": null,
      "sleeve_length_cm": 22.0,
      "inseam_cm": null,
      "rise_cm": null,
      "thigh_cm": null,
      "hem_cm": null
    }
  ],
  "fabric_physics": {
    "fabric_key": "cotton_top",
    "fabric_label": "Cotton Top",
    "density_kg_m2": 0.24,
    "stretch_stiffness": 0.2,
    "bend_stiffness": 0.6,
    "shear_stiffness": 0.4,
    "damping": 0.3,
    "friction": 0.5,
    "spring_stiffness": 0.35,
    "spring_damping": 0.25,
    "distance_compliance": 0.001,
    "bending_compliance": 0.003
  },
  "is_active": true,
  "created_at": "2026-02-20T12:00:00Z"
}
```

**에러:**
- `404 NOT_FOUND`: 해당 ID의 의류 없음

> `images`는 공개 source 타입만 내려간다. 내부 `vton_fullbody` 이미지는 상세 응답에서 숨긴다.

---

### POST /api/v1/garment/ (vendor|manager|admin)

의류(상품) 등록. vendor/manager/admin 권한 필요. 업체가 상품을 등록하고, 이미지 업로드 후 3D 에셋을 생성하는 플로우의 첫 단계.

**요청:**
```json
{
  "brand_id": "aa0e8400-e29b-41d4-a716-446655440001",
  "name": "기본 티셔츠",
  "category": "top",
  "description": "편안한 면 소재의 기본 티셔츠",
  "occlusion_hint": "upper_body",
  "material": "cotton",
  "thumbnail_url": "/assets/thumbnails/top_tshirt_white.jpg",
  "model_url": null
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| brand_id | UUID | 조건부 | manager/admin은 필수. vendor는 자신의 `brand_id`가 자동 적용되며 요청 값은 무시된다 |
| name | string | O | 의류명 (1~200자) |
| category | string | O | 카테고리 (`top`, `bottom`, `dress`, `outer`, `accessory`) |
| description | string | X | 설명 |
| occlusion_hint | string | X | 전경 복원 힌트 (`none`, `upper_body`, `hooded_outer`, `headwear`, `accessory`) |
| material | string | X | 소재 |
| thumbnail_url | string | X | 썸네일 URL |
| model_url | string | X | 3D 모델 URL (GLB, 직접 업로드 시) |

**응답 (201 Created):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440001",
  "brand_id": "aa0e8400-e29b-41d4-a716-446655440001",
  "name": "기본 티셔츠",
  "category": "top",
  "occlusion_hint": "upper_body",
  "description": "편안한 면 소재의 기본 티셔츠",
  "thumbnail_url": "/assets/thumbnails/top_tshirt_white.jpg",
  "model_url": null,
  "asset_status": "uploaded",
  "is_active": true,
  "created_at": "2026-02-27T09:00:00Z"
}
```

---

### PUT /api/v1/garment/{id} (vendor|manager|admin)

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

> `brand_id`와 `asset_status`는 수정 대상이 아니다.

**응답 (200 OK):** 수정된 의류 객체 반환

---

### DELETE /api/v1/garment/{id} (vendor|manager|admin)

의류 삭제. 현재 구현은 소프트 삭제가 아니라 실제 레코드 삭제(hard delete)이며, 관련 자식 레코드는 FK 정책에 따라 함께 정리된다. vendor/manager/admin 권한 필요.

**응답 (204 No Content):** 본문 없음

---

## 6. 상품 이미지 API (Garment Images)

### POST /api/v1/garment/{garment_id}/images (vendor|manager|admin)

상품 이미지 업로드. 멀티파트 파일 업로드로 다중 파일을 지원한다. vendor/manager/admin 권한 필요.

> 파이프라인 성공 기준의 핵심 입력은 `front` 이미지이며 `back`/`detail`은 선택이다. 현재 업로드 API/기본 UI는 제출 시점에 이를 강제 차단하지 않고, 실제 파이프라인 단계에서 `front` 부재 시 실패할 수 있다.
> 공개 `/images` API는 source 이미지 타입만 허용하며, 내부 `vton_fullbody`는 시스템이 별도로 생성한다.

**경로 파라미터:**

| 파라미터 | 타입 | 설명 |
|----------|------|------|
| garment_id | UUID | 의류 ID |

**요청:** `multipart/form-data`

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| files | file[] | O | 업로드할 이미지 파일들 (PNG, JPG, WEBP) |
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

---

### GET /api/v1/garment/{garment_id}/images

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

### PUT /api/v1/garment/{garment_id}/images/{image_id} (vendor|manager|admin)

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

### DELETE /api/v1/garment/{garment_id}/images/{image_id} (vendor|manager|admin)

이미지 삭제. vendor/manager/admin 권한 필요.

**응답 (204 No Content):** 본문 없음

---

## 7. 3D 에셋 생성 API (Generate 3D)

### POST /api/v1/garments/{garment_id}/generate-3d (vendor|manager|admin)

내부 `generate-3d` 기능을 트리거한다. 이 경로는 `INTERNAL_GENERATE_3D_ENABLED=true`일 때만 활성화되며, `vton_fullbody` 이미지를 우선 사용하고 없으면 `front` 이미지를 폴백 입력으로 사용한다.

> 현재 코드에는 plural route(`/api/v1/garments/...`)와 singular route(`/api/v1/garment/...`)가 함께 존재한다. 전용 status endpoint는 plural router에 연결되어 있다.

**파이프라인:** Trellis.2 → UniRig → Masking AI

**공개 상태 vs 내부 상태:**
- 응답의 `asset_status`: `pending / processing / ready / failed` 4단계 공개 상태
- 응답의 `internal_status`: `uploaded / trellis_pending / trellis_complete / rigging_pending / rigging_in_progress / rigging_complete / rigging_failed / ready`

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
  "internal_status": "trellis_pending",
  "model_url": null,
  "error_message": null,
  "pipeline_retry_count": 0,
  "status_url": "/api/v1/garments/550e8400-e29b-41d4-a716-446655440001/generate-3d/status"
}
```

**에러:**
- `404 NOT_FOUND`: 기능 비활성화 또는 해당 ID의 의류 없음
- `400 VALIDATION_ERROR`: `vton_fullbody` 또는 `front` 입력 이미지가 없음
- `409 CONFLICT`: 이미 처리 중인 의류
- `503 SERVICE_UNAVAILABLE`: Trellis runtime 미준비

---

### GET /api/v1/garments/{garment_id}/generate-3d/status (vendor|manager|admin)

대체 상태 조회 엔드포인트이다. 현재 코드베이스에는 `POST /api/v1/garment/{id}/generate-3d`가 반환하는 `/api/v1/pipeline/{id}` 상태 URL과, 별도의 plural status endpoint가 공존한다.

**응답 (200 OK):** 위 `POST /generate-3d`와 동일한 스키마를 반환한다.

**상태 매핑:**
- `pending`: `internal_status = uploaded`
- `processing`: `internal_status in {trellis_pending, trellis_complete, rigging_pending, rigging_in_progress, rigging_complete}`
- `ready`: `internal_status = ready`
- `failed`: `internal_status = rigging_failed`

---

### POST /api/v1/garments/{garment_id}/catalog-pipeline/run

카탈로그 고정모델 파이프라인을 시작한다. 업체 의류 등록 UI의 현재 기본 자동 생성 경로이다.

> 현재 코드 기준으로는 이 라우터에 별도 auth/role dependency가 연결되어 있지 않다. 프론트엔드는 Bearer 토큰을 함께 보내지만, 백엔드 라우터 자체는 DB 조회만 의존한다.

**동작:**
1. VTON / Trellis / UniRig / Masking `/health`를 먼저 확인한다.
2. 최신 `pipeline_job`를 `pending` 상태로 생성한다.
3. `garments.asset_status`를 즉시 `trellis_pending`으로 갱신한다.
4. 백그라운드에서 `VTON → Trellis → UniRig → Masking`을 실행한다.
5. 완료 시 `garments.asset_status = ready`, 실패 시 `rigging_failed`로 동기화한다.

**재시도 규칙:**
- 동일 의류 재실행 시 기존 VTON / Trellis / UniRig / Masking 산출물이 남아 있으면 해당 단계는 건너뛴다.
- 산출물 메타데이터는 `garment_generated_artifacts`에 upsert된다.

**응답 (202 Accepted):**
```json
{
  "garment_id": "550e8400-e29b-41d4-a716-446655440001",
  "status": "accepted",
  "status_url": "/api/v1/garments/550e8400-e29b-41d4-a716-446655440001/catalog-pipeline/status",
  "assets_url": "/api/v1/garments/550e8400-e29b-41d4-a716-446655440001/catalog-assets"
}
```

**에러:**
- `404 NOT_FOUND`: 해당 ID의 의류 없음
- `503 SERVICE_UNAVAILABLE`: 카탈로그 파이프라인 비활성화 또는 GPU 서비스 헬스체크 실패

---

### GET /api/v1/garments/{garment_id}/catalog-pipeline/status

최신 카탈로그 파이프라인 작업 상태와 산출물 목록을 반환한다.

> 현재 코드 기준으로는 이 라우터에도 별도 auth/role dependency가 연결되어 있지 않다.

**응답 (200 OK):**

```json
{
  "garment_id": "550e8400-e29b-41d4-a716-446655440001",
  "job_id": "9d747257-8f25-4c82-a77e-6c6b0b7ee111",
  "public_status": "processing",
  "current_stage": "trellis",
  "current_stage_status": "running",
  "error_detail": null,
  "recommended_size": "M",
  "total_sizes": 3,
  "succeeded": 1,
  "artifacts": [
    {
      "id": "f9aa2109-0fcb-4e90-8ec5-2b1bc0f6d111",
      "garment_size_id": "2d77d5f0-1caf-4f98-8f39-4db7be24e111",
      "artifact_type": "vton_image",
      "model_gender": "male",
      "media_type": "image/jpeg",
      "file_name": "vton_M.jpg",
      "size_bytes": 183442,
      "download_url": "/api/v1/garments/550e8400-e29b-41d4-a716-446655440001/catalog-assets/f9aa2109-0fcb-4e90-8ec5-2b1bc0f6d111",
      "created_at": "2026-03-29T12:00:00Z"
    }
  ]
}
```

`public_status` 값:
- `none`: 아직 catalog pipeline job 없음
- `pending`: API 수락 후 job 생성 완료, 백그라운드 실행 대기
- `processing`: 현재 단계 진행 중
- `completed`: 전체 파이프라인 완료
- `failed`: 전체 파이프라인 실패

---

### GET /api/v1/garments/{garment_id}/catalog-assets

카탈로그 산출물 메타데이터를 조회한다.

> 현재 코드 기준으로는 이 라우터에도 별도 auth/role dependency가 연결되어 있지 않다.

**응답 (200 OK):**

```json
{
  "garment_id": "550e8400-e29b-41d4-a716-446655440001",
  "items": [
    {
      "id": "f9aa2109-0fcb-4e90-8ec5-2b1bc0f6d111",
      "garment_size_id": "2d77d5f0-1caf-4f98-8f39-4db7be24e111",
      "artifact_type": "glb",
      "model_gender": "male",
      "media_type": "model/gltf-binary",
      "file_name": "final_M.glb",
      "size_bytes": 5233442,
      "download_url": "/api/v1/garments/550e8400-e29b-41d4-a716-446655440001/catalog-assets/f9aa2109-0fcb-4e90-8ec5-2b1bc0f6d111",
      "created_at": "2026-03-29T12:10:00Z"
    }
  ],
  "total": 1
}
```

---

### GET /api/v1/garments/{garment_id}/catalog-assets/{artifact_id}

카탈로그 산출물 파일을 다운로드한다. `Content-Type`은 artifact의 `media_type`을 따른다.

> 현재 코드 기준으로는 이 라우터에도 별도 auth/role dependency가 연결되어 있지 않다.

**응답 (200 OK):** 파일 바이너리 (`image/jpeg`, `image/png`, `model/gltf-binary` 등)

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

### GET /api/v1/garment/{garment_id}/variants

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
    "pattern": "solid",
    "size": "M",
    "fit_type": "regular",
    "is_default": true,
    "model_url": "/assets/garments/550e8400-e29b-41d4-a716-446655440001/660e8400-e29b-41d4-a716-446655440010.glb",
    "shoulder_width_cm": 44.0,
    "chest_cm": 96.0,
    "total_length_cm": 68.0,
    "waist_cm": null,
    "hip_cm": null,
    "sleeve_length_cm": 22.0,
    "inseam_cm": null,
    "rise_cm": null,
    "thigh_cm": null,
    "hem_cm": null
  },
  {
    "id": "660e8400-e29b-41d4-a716-446655440011",
    "color": "white",
    "pattern": "solid",
    "size": "L",
    "fit_type": "regular",
    "is_default": false,
    "model_url": "/assets/garments/550e8400-e29b-41d4-a716-446655440001/660e8400-e29b-41d4-a716-446655440011.glb",
    "shoulder_width_cm": 46.0,
    "chest_cm": 100.0,
    "total_length_cm": 70.0,
    "waist_cm": null,
    "hip_cm": null,
    "sleeve_length_cm": 23.0,
    "inseam_cm": null,
    "rise_cm": null,
    "thigh_cm": null,
    "hem_cm": null
  }
]
```

> 응답은 `garment_variants` + `garment_sizes` JOIN 결과를 조합하여 반환한다.

---

### POST /api/v1/garment/{garment_id}/variants (vendor|manager|admin)

의류 변형 추가. vendor/manager/admin 권한 필요.

> **저장 규칙**: 입력 DTO는 대시보드 UX 단순화를 위해 `size`, `fit_type`, 치수 필드를 함께 받는다.
> 서버는 내부에서 `(garment_id, size, fit_type)` 기준으로 `garment_sizes`를 upsert한 뒤
> 생성/조회된 `garment_size_id`를 `garment_variants`에 연결한다.

**요청:**
```json
{
  "color": "navy",
  "pattern": "stripe",
  "size": "L",
  "fit_type": "regular",
  "is_default": false,
  "model_url": "/assets/garments/550e8400-e29b-41d4-a716-446655440001/660e8400-e29b-41d4-a716-446655440099.glb",
  "shoulder_width_cm": 46.0,
  "chest_cm": 100.0,
  "total_length_cm": 70.0,
  "sleeve_length_cm": 23.0
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| color | string | O | 색상 (1~50자) |
| pattern | string | X | 패턴 (무지, 스트라이프 등) |
| size | string | O | 사이즈 라벨 (`XS`, `S`, `M`, `L`, `XL`, `2XL`, `3XL`, `FREE`) |
| fit_type | string | X | 핏 타입 (`slim`, `regular`, `oversize`) |
| is_default | boolean | X | 기본 변형 여부 (의류당 1개만 true 가능) |
| model_url | string | X | 변형별 별도 3D 모델 URL |
| shoulder_width_cm | float | X | `garment_sizes` upsert용 어깨너비 (cm) |
| chest_cm | float | X | `garment_sizes` upsert용 가슴단면 (cm) |
| total_length_cm | float | X | `garment_sizes` upsert용 총장 (cm) |
| waist_cm | float | X | `garment_sizes` upsert용 허리단면 (cm) |
| hip_cm | float | X | `garment_sizes` upsert용 힙단면 (cm) |
| sleeve_length_cm | float | X | `garment_sizes` upsert용 소매길이 (cm) |
| inseam_cm | float | X | `garment_sizes` upsert용 인심 (cm, 하의용) |
| rise_cm | float | X | `garment_sizes` upsert용 밑위 (cm, 하의용) |
| thigh_cm | float | X | `garment_sizes` upsert용 허벅지 (cm) |
| hem_cm | float | X | `garment_sizes` upsert용 밑단 (cm) |

**응답 (201 Created):**
```json
{
  "id": "660e8400-e29b-41d4-a716-446655440099",
  "color": "navy",
  "pattern": "stripe",
  "size": "L",
  "fit_type": "regular",
  "is_default": false,
  "model_url": "/assets/garments/550e8400-e29b-41d4-a716-446655440001/660e8400-e29b-41d4-a716-446655440099.glb",
  "shoulder_width_cm": 46.0,
  "chest_cm": 100.0,
  "total_length_cm": 70.0,
  "waist_cm": null,
  "hip_cm": null,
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

> 현재 사용자용 `GET /api/v1/fitting-sessions`는 paginated envelope 안에 `FittingSessionResponse` 목록을 담아 반환한다. `garment`/`variant` 중첩 요약은 관리자용 응답과 다르다.

**예시 (현재 응답 모델 기준):**
```json
{
  "items": [
    {
      "id": "880e8400-e29b-41d4-a716-446655440099",
      "user_id": "110e8400-e29b-41d4-a716-446655440001",
      "garment_id": "550e8400-e29b-41d4-a716-446655440001",
      "variant_id": null,
      "body_preset_id": null,
      "body_profile_id": null,
      "measurement_id": null,
      "depth_distance_m": null,
      "duration_seconds": 45,
      "body_data_consent": false,
      "body_data_consented_at": null,
      "created_at": "2026-02-27T09:30:00Z",
      "updated_at": "2026-02-27T09:31:00Z"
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
| category | string | O | 에셋 카테고리 (`garment`, `thumbnail`, `body_preset`) |

**파일 크기 제한:** 최대 50MB

**응답 (201 Created):**
```json
{
  "asset_url": "/assets/garments/880e8400-e29b-41d4-a716-446655440002.glb",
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

## 12. 통계 API (Stats) — 현재 미구현

`/api/v1/stats/*` 라우터는 현재 코드베이스에 존재하지 않는다.

- 관리자용 통계 UI 요구사항은 문서상 유지되지만, 별도 stats API는 아직 추가되지 않았다.
- 현재 백엔드에서 직접 구현된 통계/집계 라우터는 없다.

---

## 13. 신체 측정 API (Body Measurements) — ACTIVE

> **ACTIVE**: 본 섹션의 엔드포인트(`POST /api/v1/body-measurements`, `GET /api/v1/body-measurements/{id}`, `GET /api/v1/fitting-sessions/{session_id}/measurements`)는 ORM 및 API 라우터가 구현되어 있다. 세션 기반 신체 측정 저장/조회를 제공한다.

---

## 14. 핏 평가 API (Fit Evaluations) — ORM ACTIVE, API pending

> **ORM ACTIVE, API 구현 대기**: fit_evaluations ORM 모델은 활성 상태이나, 전용 API 라우터(`POST /api/v1/fit-evaluations`, `POST /api/v1/garment/{garment_id}/evaluate-fit`)는 아직 구현되지 않았다. 향후 사이즈 추천 기능 확장 시 API를 추가할 예정이다. 기존 상세 스키마(4부위 가중 매칭, 비대칭 페널티 등)는 archive.md 참조.

---

## 15. Post-MVP 2D 이미지 시착 API (Removed)

이 섹션에 있던 `/api/v1/image-fitting-sessions*` 계약은 현재 코드베이스에 존재하지 않는다.

- Phase 8 관련 `viewer_token_hash`, `retention_expires_at`, `fitting_session_artifacts`는 제거되었다.
- `image-fitting-sessions` 라우터도 현재 백엔드에 포함되어 있지 않다.
- 2D 이미지 시착 관련 실험 기록은 `IMAGE_PIPELINE.md`, `IMAGE_FITTING_SUPPLEMENT.md`에 historical 문서로만 보존한다.

현재 활성 상태의 관련 API는 다음뿐이다.

- `POST /api/v1/fitting-sessions`
- `PUT /api/v1/fitting-sessions/{id}`
- `GET /api/v1/fitting-sessions`
- `POST /api/v1/body-measurements`
- `GET /api/v1/body-measurements/{id}`
- `GET /api/v1/fitting-sessions/{session_id}/measurements`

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

### GET /api/v1/sdk/configs/{config_id} (vendor|manager|admin)

SDK 설정 단건 조회.

**응답 (200 OK):** `GET /api/v1/sdk/configs`의 단일 객체 형식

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

**응답 예시:**
```json
{
  "valid": true,
  "brand_id": "aa0e8400-e29b-41d4-a716-446655440001",
  "brand_name": "모던웨어",
  "client_name": "ever-web-sdk",
  "permissions": ["garment_catalog"],
  "rate_limit": 1000
}
```

---

### GET /api/v1/sdk/usage (vendor|manager|admin)

SDK 사용량 통계 조회. 현재 구현 경로가 활성 상태다.

---

### GET /api/v1/sdk/public/garments

SDK API 키 기반 의류 목록 조회. `page`, `size`, `category`, `search`를 지원한다.

---

### GET /api/v1/sdk/public/garments/{garment_id}

SDK API 키 기반 의류 상세 조회. 공개 이미지, sizes, variants, fabric_physics를 반환한다.

---

### POST /api/v1/sdk/public/garments

SDK API 키 기반 의류 생성. 권한은 `garment_manage`가 필요하다.

---

### POST /api/v1/sdk/public/garments/{garment_id}/images

SDK API 키 기반 의류 이미지 업로드. multipart 필드 이름은 `files`이다.

---

### GET /api/v1/sdk/public/garments/{garment_id}/sizes

SDK API 키 기반으로 특정 의류의 사이즈 차트를 조회한다.

---

### GET /api/v1/sdk/public/garments/{garment_id}/variants

SDK API 키 기반으로 특정 의류의 변형 목록을 조회한다.

---

### POST /api/v1/sdk/public/garments/{garment_id}/generate-3d

SDK API 키 기반으로 내부 `generate-3d`를 요청한다. 권한은 `garment_manage`가 필요하다.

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
GARMENT_ID=$(curl -s -X POST /api/v1/garment/ \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"brand_id\":\"$BRAND_ID\",\"name\":\"기본 티셔츠\",\"category\":\"top\"}" \
  | jq -r '.id')

# 4. 상품 이미지 업로드 (정면 필수 / 후면 선택, 디테일 선택)
curl -s -X POST /api/v1/garment/$GARMENT_ID/images \
  -H "Authorization: Bearer $TOKEN" \
  -F "files=@front.jpg" \
  -F "image_type=front"

curl -s -X POST /api/v1/garment/$GARMENT_ID/images \
  -H "Authorization: Bearer $TOKEN" \
  -F "files=@back.jpg" \
  -F "image_type=back"

# 5. 3D 에셋 생성 요청 (Post-Launch/internal 참고)
curl -s -X POST /api/v1/garment/$GARMENT_ID/generate-3d \
  -H "Authorization: Bearer $TOKEN"

# 6. 생성 결과 재조회
curl -s /api/v1/garment/$GARMENT_ID \
  -H "Authorization: Bearer $TOKEN"

# 7. 사이즈 변형 등록 (서버가 garment_sizes upsert 후 variant 연결)
curl -s -X POST /api/v1/garment/$GARMENT_ID/variants \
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
curl -s /api/v1/garment/?category=top \
  -H "Authorization: Bearer $TOKEN"

# 3. 의류 상세 + 변형 확인
curl -s /api/v1/garment/550e8400.../variants \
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
# 7. POST /api/v1/garment/{id}/evaluate-fit — 즉석 핏 평가 (API 미구현)
```

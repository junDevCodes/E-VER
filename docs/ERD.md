# 데이터베이스 스키마 설계 (ERD)

> Ever v2 WebAR — PostgreSQL 16 데이터베이스 스키마
> **문서 버전**: 3.5
> **최종 갱신**: 2026-03-17
> **변경 사유**: v3.4 + GPU 파이프라인 에셋 저장 지원 (generated_avatars 테이블 추가, garment_images T-Pose 타입 확장, fitting_sessions AI 아바타 FK 추가)
> **스키마 권위 문서**: Launch MVP 기준 DB 단일 진실원본 + Post-MVP 2D 이미지 시착 확장

---

## 0. 변경 이력

### v3.4 → v3.5 변경 이력

| 항목 | v3.4 (이전) | v3.5 (현재) | 사유 |
|------|------------|------------|------|
| generated_avatars | 미존재 | 신규 테이블 추가 (user_id UNIQUE, 1:1) | SAM 3D Body 개인화 아바타 GLB 저장 + shape_params 보존 |
| garment_images.image_type | tpose_front/tpose_back 미포함 | + `tpose_front`, `tpose_back` 추가 | T-Pose 정규화 이미지 DB 추적 |
| fitting_sessions | body_preset_id만 존재 | `generated_avatar_id` FK 추가 | AI 개인화 아바타 기반 피팅 세션 지원 |

### v3.3 → v3.4 변경 이력

| 항목 | v3.3 (이전) | v3.4 (현재) | 사유 |
|------|------------|------------|------|
| 2D 분석 무결성 | `image_fit_analyses`가 세션과 타 상품 사이즈를 교차 참조할 수 있음 | `garment_id` 중복 저장 + Composite FK 2개로 같은 garment 소속 강제 | `image_fitting_sessions`와 `garment_sizes` 사이의 부모 무결성 강제 |
| 2D 세션 사용자 삭제 정책 | `user_id` ON DELETE SET NULL + 동의 CHECK 충돌 | `user_id` ON DELETE CASCADE | 회원 탈퇴 시 민감 사진/생성 결과를 세션과 함께 삭제하도록 정합화 |
| 2D 세션 FK 대상 | `image_fitting_sessions.id` 단일 PK만 존재 | `(id, garment_id)` 복합 UNIQUE 추가 | `image_fit_analyses` Composite FK 참조 대상 제공 |
| 의류 이미지 계약 | 3D 생성 입력 중심으로만 서술 | `garment_images`를 3D/2D 공용 소스 에셋으로 명시 | 같은 업로드 이미지를 3D 에셋/2D 보조 시착/프론트 미리보기에 공용 사용 |
| 2D 정확도 설명 | A/B/C 서술과 DB enum 분리 | 저장 enum은 `premium/standard/estimate`, 현재 2D 공개 경로는 주로 `standard/estimate` 사용으로 정리 | 문서 간 enum 혼선 제거 |

### v3.2 → v3.3 변경 이력

| 항목 | v3.2 (이전) | v3.3 (현재) | 사유 |
|------|------------|------------|------|
| 2D 이미지 시착 지원 | 미지원 | `garment_attributes` 테이블 추가 (Fashionpedia 속성 캐싱, 1:1) | VLM 인식 결과 사전 적재로 매 요청마다 추론 불필요 |
| 2D 시착 세션 | 미지원 | `image_fitting_sessions` 테이블 추가 | 3D fitting_sessions와 처리 방식·저장 데이터·프라이버시 정책 상이하여 분리 |
| 2D 핏 분석 | 미지원 | `image_fit_analyses` 테이블 추가 (Ease 기반 부위별 핏 분석) | 3D fit_evaluations와 분석 방식 상이 (suitability_pct vs ease_cm) |
| garments 확장 | image_fit_status 없음 | `image_fit_status` 컬럼 추가 (none/available/disabled) | 2D 시착 가용 여부 판별 (asset_status와 조합) |
| 테이블 수 | 16개 | 19개 (+3 Post-MVP) | 2D 이미지 시착 실험 트랙 |

> **Post-MVP 트랙**: `garment_attributes`, `image_fitting_sessions`, `image_fit_analyses`는 Post-MVP 실험 트랙 소속이다. Launch MVP 마이그레이션과 분리하여 관리한다. 상세 기획은 `IMAGE_FITTING_SUPPLEMENT.md` 참조.

### v3.1 → v3.2 변경 이력

| 항목 | v3.1 (이전) | v3.2 (현재) | 사유 |
|------|------------|------------|------|
| 문서 상태 | 마이그레이션 순서 섹션에 merge conflict 흔적 존재 | 충돌 제거 및 최종 순서 확정 | 구현 계약 문서 신뢰성 회복 |
| 문서 운영 | 암묵적 권위 문서 | Launch MVP DB 단일 진실원본 명시 | API/설계 문서와의 역할 구분 명확화 |

### ⚠️ 백엔드 ORM 구현 현황 (2026-03-11 기준)

> **ERD v3에 정의된 16개 테이블 중 3개만 ORM 구현 완료** (users, garments, measurements).
> 나머지 13개 테이블 미구현. PK 타입도 ORM `int` vs ERD `UUID`로 불일치.
> Alembic 마이그레이션 생성 시 아래 우선순위로 진행:
> 1. users (UUID PK + role/brand_id 추가) → 2. user_credentials → 3. brands
> → 4. garments (brand_id FK) → 5. garment_sizes → 6. garment_variants
> → 7. body_measurements (좌우 분리 + method/confidence) → 8. fitting_sessions
> → 9. fit_evaluations → 10. 나머지 (favorites, body_presets, sdk_configs, refresh_tokens 등)

### v3.0 → v3.1 변경 이력

| 항목 | v3.0 (이전) | v3.1 (현재) | 사유 |
|------|----------|----------|------|
| Composite FK | 미지원 | garment_variants, fitting_sessions에 교차 무결성 Composite FK 추가 | 같은 부모(garment/user/session) 소속 강제 |
| CI Unique Index | 컬럼 레벨 UNIQUE | brands.name, users.email, tags.name에 `lower()` CI 유니크 인덱스 적용 | 대소문자 무시 중복 방지 |
| 핵심 CHECK | 일부만 적용 | refresh_tokens, garments, garment_images, sdk_configs, fitting_sessions, body_measurements에 비즈니스 CHECK 보강 | 데이터 무결성 강화 |
| Composite Unique | 미지원 | garment_sizes, garment_variants, user_body_profiles, body_measurements에 (parent_id, id) 복합 유니크 추가 | Composite FK 참조 대상 |

### v2 → v3 변경 이력

| 항목 | v2 (이전) | v3 (현재) | 사유 |
|------|----------|----------|------|
| users.password_hash | users 테이블에 직접 포함 | `user_credentials` 테이블로 분리 | 인증 수단(이메일/OAuth)별 독립 관리 — 새 OAuth 공급자 추가 시 users 테이블 무변경 |
| OAuth 지원 | 미지원 | `user_oauth_accounts` 테이블 추가 | Google OAuth 2.0 지원 + 향후 공급자(카카오, 네이버 등) 확장 용이 |
| 사용자 신체 프로필 | 미지원 (세션별 측정만 존재) | `user_body_profiles` 테이블 추가 | 로그인 사용자의 신체 사이즈 영구 저장 (수동 입력/자동 측정) |
| 게스트 사용자 | 암묵적 처리 | 설계 문서화 | 비로그인 사용자는 DB user 레코드 없이 `fitting_sessions.user_id = NULL`로 처리한다. 단, 사용자 이력 기능은 제공하지 않고 익명 운영 로그로만 취급 |
| fitting_sessions 참조 | body_preset_id만 참조 | `body_profile_id` FK 추가 | 저장된 신체 프로필 기반 피팅 세션 지원 |

### v1 → v2 변경 이력

| 항목 | v1 (이전) | v2 (현재) | 사유 |
|------|----------|----------|------|
| garment_variants 치수 | 치수 8개 컬럼 직접 포함 | `garment_sizes` 테이블 분리 (2NF 정규화) | 같은 사이즈·핏이면 색상과 무관하게 치수 동일 — 중복 제거 |
| asset_status 상태값 | 6개 (pending/generating/rigging/optimizing/ready/failed) | 4개 (pending/processing/ready/failed) | Launch 카탈로그 온보딩은 공개 상태값 4개만 사용하고 세부 phase는 내부 trace로 분리 |
| body_presets 구조 | gender+size 단순 격자 | SAM3DBody shape_params 사용자별 캐시 (archive.md §14) | 정적 12종 → 개인화 SAM3DBody 45차원 캐시 |
| garments 필드 | 기본 필드만 | `material`, `price`, `external_url` 추가 | FR-003-04 가격·소재, 쇼핑몰 딥링크 반영 |
| 태그 검색 | 미지원 | `tags`, `garment_tags` 테이블 추가 | FR-003-05 태그 기반 검색 반영 |
| users 필드 | 기본 필드만 | `last_login_at` 추가 | FR-006-04 대시보드 마지막 접속 조회 반영 |
| fit_evaluations 참조 | variant_id (색상 포함) | `garment_size_id` (치수만 참조) | 핏 평가는 치수 비교 — 색상과 무관 |
| 중복 인덱스 | UNIQUE 컬럼에 별도 인덱스 | 중복 제거 | UNIQUE 제약이 자동으로 인덱스 생성 |

---

## 1. 엔티티 관계 개요

```
brands ──< garments ──< garment_images
               │
               ├──< garment_sizes ──< garment_variants     (3D 전용)
               │         │
               │         ├──< fit_evaluations               (3D 핏 평가)
               │         │
               │         └──< image_fit_analyses             (2D 핏 분석) ★ Post-MVP
               │
               ├──< garment_attributes                       ★ Post-MVP (1:1, Fashionpedia 속성)
               │
               └──< garment_tags >── tags

users ──< user_credentials (이메일/비밀번호 인증)
  │
  ├──< user_oauth_accounts (Google OAuth 등)
  │
  ├──< user_body_profiles (신체 프로필)
  │
  ├──< favorites >── garments
  │
  ├──< fitting_sessions >── garment_variants                 (3D AR 세션)
  │         │
  │         ├── body_presets (참조)
  │         ├── user_body_profiles (참조, 선택)
  │         │
  │         └──< body_measurements ──< fit_evaluations
  │
  ├──< image_fitting_sessions ──< image_fit_analyses         ★ Post-MVP (2D 시착 세션)
  │         │
  │         └──> garments
  │
  ├──< generated_avatars (1:0..1)                             ★ MR#3 신규
  │
  └──< refresh_tokens

brands ──< sdk_configs ──< fitting_sessions (선택)
```

### 관계 설명

- `brands` → `garments` (1:N) — 브랜드가 의류를 등록
- `garments` → `garment_images` (1:N) — 의류 다각도 이미지
- `garments` → `garment_sizes` (1:N) — 의류별 사이즈·핏 치수 (**정규화 핵심**)
- `garment_sizes` → `garment_variants` (1:N) — 같은 사이즈에 색상·패턴 변형 (**Composite FK**: 같은 garment 소속 강제)
- `garments` → `garment_tags` → `tags` (N:M) — 의류 태그
- `users` → `user_credentials` (1:0..1) — 이메일/비밀번호 인증 정보 (이메일 로그인 사용자만)
- `users` → `user_oauth_accounts` (1:N) — OAuth 공급자별 계정 연동 (Google 등)
- `users` → `user_body_profiles` (1:N) — 사용자 신체 프로필 (다중 프로필 지원)
- `users` ↔ `garments` via `favorites` (N:M) — 즐겨찾기
- `users` → `fitting_sessions` (1:N) — 피팅 세션
- `fitting_sessions` → `body_measurements` (1:N) — 신체 측정
- `body_measurements` + `garment_sizes` → `fit_evaluations` — 핏 평가
- `users` → `refresh_tokens` (1:N) — JWT 토큰 관리
- `brands` → `sdk_configs` (1:N) — SDK 클라이언트 설정
- `garments` → `garment_attributes` (1:0..1) — Fashionpedia 속성 캐싱 (**Post-MVP**)
- `users` → `image_fitting_sessions` (1:N) — 2D 이미지 시착 세션 (**Post-MVP**)
- `image_fitting_sessions` → `image_fit_analyses` (1:N) — Ease 기반 핏 분석 결과 (**Post-MVP**)
- `image_fit_analyses` → `garment_sizes` — 분석 대상 사이즈 참조 (기존 테이블 공유)
- `users` → `generated_avatars` (1:0..1) — SAM 3D Body 개인화 아바타 (MR#3 신규, user_id UNIQUE)

> **공유 에셋 원칙**: `garment_images`는 3D `asset_status` 파이프라인과 2D `image_fit_status` 파이프라인이 함께 사용하는 canonical source asset이다.
> 같은 업로드 이미지를 3D 에셋 생성/검수, 2D 속성 인식, 프론트엔드 2D 보조 화면에서 공용 사용하고, 두 경로의 가용 상태만 별도로 관리한다.

> **교차 무결성 (Composite FK)**: v3.1에서 추가. 같은 부모 소속을 강제한다.
> - `garment_variants.(garment_id, garment_size_id)` → `garment_sizes.(garment_id, id)` — 같은 garment 소속 강제
> - `fitting_sessions.(garment_id, variant_id)` → `garment_variants.(garment_id, id)` — 같은 garment 소속 강제
> - `fitting_sessions.(user_id, body_profile_id)` → `user_body_profiles.(user_id, id)` — 같은 user 소속 강제
> - `fitting_sessions.(id, measurement_id)` → `body_measurements.(session_id, id)` — 같은 session 소속 강제
> - `image_fit_analyses.(session_id, garment_id)` → `image_fitting_sessions.(id, garment_id)` — 같은 image fitting session의 garment 강제
> - `image_fit_analyses.(garment_id, garment_size_id)` → `garment_sizes.(garment_id, id)` — 같은 garment 소속 size 강제

> **게스트(비로그인) 사용자**: DB에 user 레코드를 생성하지 않는다.
> `fitting_sessions.user_id = NULL`로 세션을 생성하며, 피팅/측정은 가능하지만
> 즐겨찾기·신체 프로필 저장 등 사용자 귀속 기능은 사용할 수 없다.

---

## 2. 테이블 정의

### brands — 업체/브랜드

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 브랜드 고유 ID |
| name | VARCHAR(200) | NOT NULL | 브랜드/업체명 |
| logo_url | VARCHAR(500) | - | 로고 이미지 URL |
| website_url | VARCHAR(500) | - | 웹사이트 URL |
| contact_email | VARCHAR(255) | - | 담당자 이메일 |
| is_active | BOOLEAN | DEFAULT TRUE, NOT NULL | 활성화 여부 (소프트 삭제용) |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 생성 일시 |
| updated_at | TIMESTAMPTZ | DEFAULT NOW() | 수정 일시 |

```sql
CREATE TABLE brands (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    logo_url VARCHAR(500),
    website_url VARCHAR(500),
    contact_email VARCHAR(255),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT chk_brands_contact_email CHECK (contact_email IS NULL OR position('@' in contact_email) > 1)
);

-- 대소문자 무시 활성 브랜드 이름 중복 방지
CREATE UNIQUE INDEX uq_brands_name_active_ci ON brands (lower(name)) WHERE is_active;
```

---

### users — 사용자

> **인증 분리**: `password_hash`를 `user_credentials`로 분리하여 이메일 인증과 OAuth 인증을 독립 관리한다.
> 이메일 로그인 사용자는 `user_credentials` 레코드를, OAuth 사용자는 `user_oauth_accounts` 레코드를 가진다.
> 두 인증 수단을 동시에 보유할 수도 있다 (계정 연동).

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 사용자 고유 ID |
| email | VARCHAR(255) | NOT NULL | 대표 이메일 (이메일 또는 OAuth 제공, CI 유니크 인덱스로 중복 방지) |
| name | VARCHAR(100) | NOT NULL | 사용자 이름 |
| role | VARCHAR(20) | NOT NULL, DEFAULT 'user', CHECK | 권한 역할 (user/vendor/manager/admin) |
| brand_id | UUID | FK → brands(id) ON DELETE SET NULL | 소속 브랜드 ID (vendor만 사용) |
| is_active | BOOLEAN | NOT NULL, DEFAULT TRUE | 계정 활성화 여부 |
| last_login_at | TIMESTAMPTZ | - | 마지막 로그인 일시 (FR-006-04) |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 생성 일시 |
| updated_at | TIMESTAMPTZ | DEFAULT NOW() | 수정 일시 |

```sql
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL,
    name VARCHAR(100) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'user' CHECK (
        role IN ('user', 'vendor', 'manager', 'admin')
    ),
    brand_id UUID REFERENCES brands(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT chk_users_vendor_brand CHECK (
        (role <> 'vendor' AND brand_id IS NULL) OR
        (role = 'vendor' AND brand_id IS NOT NULL)
    )
);

-- 대소문자 무시 이메일 중복 방지 (컬럼 레벨 UNIQUE 대체)
CREATE UNIQUE INDEX uq_users_email_ci ON users (lower(email));
```

---

### user_credentials — 이메일/비밀번호 인증

> 이메일 로그인을 사용하는 사용자만 레코드를 가진다.
> OAuth 전용 사용자는 이 테이블에 레코드가 없다.

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 인증 정보 고유 ID |
| user_id | UUID | FK → users(id) ON DELETE CASCADE, UNIQUE, NOT NULL | 사용자 ID (1:1) |
| password_hash | VARCHAR(255) | NOT NULL | bcrypt 해시된 비밀번호 |
| email_verified | BOOLEAN | NOT NULL, DEFAULT FALSE | 이메일 인증 완료 여부 |
| email_verified_at | TIMESTAMPTZ | - | 이메일 인증 완료 일시 |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 생성 일시 |
| updated_at | TIMESTAMPTZ | DEFAULT NOW() | 수정 일시 |

```sql
CREATE TABLE user_credentials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    password_hash VARCHAR(255) NOT NULL,
    email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    email_verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

---

### user_oauth_accounts — OAuth 계정 연동

> OAuth 공급자별 계정 연동 정보. 현재 Google 지원, 향후 카카오·네이버 등 추가 시
> `provider` CHECK에 값을 추가하면 된다. 같은 공급자에 동일 계정 중복 연동 방지.

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | OAuth 계정 고유 ID |
| user_id | UUID | FK → users(id) ON DELETE CASCADE, NOT NULL | 사용자 ID |
| provider | VARCHAR(20) | NOT NULL, CHECK | OAuth 공급자 (google 등) |
| provider_user_id | VARCHAR(255) | NOT NULL | 공급자 측 사용자 고유 ID |
| provider_email | VARCHAR(255) | - | 공급자 제공 이메일 |
| provider_display_name | VARCHAR(200) | - | 공급자 제공 표시 이름 |
| provider_avatar_url | VARCHAR(500) | - | 공급자 제공 프로필 이미지 URL |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 최초 연동 일시 |
| updated_at | TIMESTAMPTZ | DEFAULT NOW() | 수정 일시 |

```sql
CREATE TABLE user_oauth_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider VARCHAR(20) NOT NULL CHECK (
        provider IN ('google')
    ),
    provider_user_id VARCHAR(255) NOT NULL,
    provider_email VARCHAR(255),
    provider_display_name VARCHAR(200),
    provider_avatar_url VARCHAR(500),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT uq_oauth_provider_user UNIQUE (provider, provider_user_id),
    CONSTRAINT uq_oauth_user_provider UNIQUE (user_id, provider)
);
```

---

### refresh_tokens — Refresh Token (회전/폐기)

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 토큰 고유 ID |
| user_id | UUID | FK → users(id) ON DELETE CASCADE, NOT NULL | 사용자 ID |
| token_hash | VARCHAR(255) | UNIQUE, NOT NULL | Refresh Token 해시 (원문 미저장) |
| expires_at | TIMESTAMPTZ | NOT NULL | 만료 일시 |
| revoked_at | TIMESTAMPTZ | - | 폐기 일시 (로그아웃/재사용 탐지) |
| replaced_by | UUID | FK → refresh_tokens(id) ON DELETE SET NULL | 회전(rotate)으로 교체된 다음 토큰 ID |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 생성 일시 |

> Refresh Token은 **원문을 DB에 저장하지 않고** 단방향 해시(`token_hash`)만 저장한다.

```sql
CREATE TABLE refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(255) UNIQUE NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    replaced_by UUID REFERENCES refresh_tokens(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT chk_refresh_tokens_expires CHECK (expires_at > created_at),
    CONSTRAINT chk_refresh_tokens_revoked CHECK (revoked_at IS NULL OR revoked_at >= created_at),
    CONSTRAINT chk_refresh_tokens_replaced CHECK (replaced_by IS NULL OR replaced_by <> id)
);
```

---

### garments — 의류

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 의류 고유 ID |
| brand_id | UUID | FK → brands(id) ON DELETE RESTRICT, NOT NULL | 소속 브랜드 ID |
| name | VARCHAR(200) | NOT NULL | 의류명 |
| category | VARCHAR(50) | NOT NULL, CHECK | 카테고리 |
| description | TEXT | - | 의류 설명 |
| material | VARCHAR(100) | - | 소재 (FR-004-01: 이름/카테고리/소재/핏/브랜드) |
| price | NUMERIC(10,2) | - | 표시 가격 (FR-003-04, 결제 미포함 — 디스플레이 전용) |
| external_url | VARCHAR(500) | - | 외부 쇼핑몰 상품 페이지 URL (딥링크) |
| thumbnail_url | VARCHAR(500) | - | 썸네일 이미지 URL |
| model_url | VARCHAR(500) | - | 기본 3D 모델 URL (glTF/GLB, 에셋 생성 완료 후 설정) |
| asset_status | VARCHAR(20) | NOT NULL, DEFAULT 'pending', CHECK | 3D 에셋 생성 상태 |
| asset_error_message | TEXT | - | 3D 에셋 생성 실패 사유 |
| image_fit_status | VARCHAR(20) | NOT NULL, DEFAULT 'none', CHECK | 2D 이미지 시착 지원 상태 (Post-MVP) |
| is_active | BOOLEAN | NOT NULL, DEFAULT TRUE | 활성화 여부 (소프트 삭제용) |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 생성 일시 |
| updated_at | TIMESTAMPTZ | DEFAULT NOW() | 수정 일시 |

`asset_status` 상태 (API 명세 일치):
- `pending`: 이미지만 업로드됨, 3D 미생성
- `processing`: 에셋 처리 중
- `ready`: 3D 에셋 준비 완료
- `failed`: 생성 실패 (asset_error_message에 원인 저장)

`image_fit_status` 상태 (Post-MVP 2D 이미지 시착):
- `none`: 2D 시착 미지원 (속성 미인식 또는 사이즈 차트 없음)
- `available`: 2D 시착 가능 (Fashionpedia 속성 인식 완료 + 사이즈 차트 존재)
- `disabled`: 관리자가 수동 비활성화

```sql
CREATE TABLE garments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    brand_id UUID NOT NULL REFERENCES brands(id) ON DELETE RESTRICT,
    name VARCHAR(200) NOT NULL,
    category VARCHAR(50) NOT NULL CHECK (
        category IN ('top', 'bottom', 'dress', 'outer', 'accessory')
    ),
    description TEXT,
    material VARCHAR(100),
    price NUMERIC(10,2) CHECK (price IS NULL OR price >= 0),
    external_url VARCHAR(500),
    thumbnail_url VARCHAR(500),
    model_url VARCHAR(500),
    asset_status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (
        asset_status IN ('pending', 'processing', 'ready', 'failed')
    ),
    asset_error_message TEXT,
    image_fit_status VARCHAR(20) NOT NULL DEFAULT 'none' CHECK (
        image_fit_status IN ('none', 'available', 'disabled')
    ),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT chk_garments_failed_error CHECK (asset_status <> 'failed' OR asset_error_message IS NOT NULL)
);
```

---

### garment_images — 상품 이미지 (다각도)

> `garment_images`는 **3D/2D 공용 원본 에셋**이다.
> 같은 업로드 이미지를 3D GLB 생성/검수, 2D Fashionpedia 속성 인식, 2D 보조 시착 프롬프트 참조 이미지로 함께 사용한다.

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 이미지 고유 ID |
| garment_id | UUID | FK → garments(id) ON DELETE CASCADE, NOT NULL | 소속 의류 ID |
| image_url | VARCHAR(500) | NOT NULL | 이미지 URL |
| image_type | VARCHAR(30) | NOT NULL, CHECK | 이미지 유형 |
| sort_order | INTEGER | NOT NULL, DEFAULT 0 | 정렬 순서 |
| is_primary | BOOLEAN | NOT NULL, DEFAULT FALSE | 대표 이미지 여부 |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 생성 일시 |
| updated_at | TIMESTAMPTZ | DEFAULT NOW() | 수정 일시 |

```sql
CREATE TABLE garment_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    garment_id UUID NOT NULL REFERENCES garments(id) ON DELETE CASCADE,
    image_url VARCHAR(500) NOT NULL,
    image_type VARCHAR(30) NOT NULL CHECK (
        image_type IN ('front', 'back', 'side_left', 'side_right', 'detail', 'multi_angle', 'flat_lay', 'tpose_front', 'tpose_back')
    ),
    sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

---

### garment_sizes — 의류 사이즈별 치수 (정규화 핵심)

> **설계 변경**: fit_type(slim/regular/oversize) 기반 변형은 폐기, size_label(S~3XL) 독립 GLB로 대체 (archive.md §12)

> **2NF 정규화**: 치수(어깨너비, 가슴단면 등)는 `(garment_id, size_label)` 에 함수적 종속이다.
> 이전 설계에서는 `garment_variants`에 치수 컬럼이 포함되어 같은 사이즈·핏의 다른 색상 변형마다
> 치수 데이터가 중복 저장되었다. 이를 분리하여 데이터 무결성과 유지보수성을 확보한다.

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 사이즈 고유 ID |
| garment_id | UUID | FK → garments(id) ON DELETE CASCADE, NOT NULL | 소속 의류 ID |
| size_label | VARCHAR(10) | NOT NULL, CHECK | 사이즈 라벨 (XS/S/M/L/XL/2XL/3XL/FREE) — primary identifier |
| fit_type | VARCHAR(20) | NULL | DEPRECATED — 마이그레이션 시 DROP 예정. size_label 독립 GLB로 대체 (archive.md §12) |
| shoulder_width_cm | NUMERIC(5,1) | - | 어깨너비 (cm) |
| chest_width_cm | NUMERIC(5,1) | - | 가슴단면 (cm) — 의류 실측 단면 기준 |
| total_length_cm | NUMERIC(5,1) | - | 총장 (cm) |
| waist_width_cm | NUMERIC(5,1) | - | 허리단면 (cm) — 의류 실측 단면 기준 |
| hip_width_cm | NUMERIC(5,1) | - | 힙단면 (cm) — 의류 실측 단면 기준 |
| sleeve_length_cm | NUMERIC(5,1) | - | 소매길이 (cm) |
| inseam_cm | NUMERIC(5,1) | - | 인심 (cm, 하의용) |
| rise_cm | NUMERIC(5,1) | - | 밑위 (cm, 하의용) |
| thigh_cm | NUMERIC(5,1) | - | 허벅지 (cm, 하의용) — 2D 이미지 시착 thigh ease 분석에 사용 |
| hem_cm | NUMERIC(5,1) | - | 밑단 (cm) — 하의/아우터 밑단 폭 |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 생성 일시 |
| updated_at | TIMESTAMPTZ | DEFAULT NOW() | 수정 일시 |

> 모든 치수 컬럼은 NULL 허용 — 카테고리별 필요 항목이 다르기 때문.
> - 상의(top): shoulder_width_cm, chest_width_cm, total_length_cm, sleeve_length_cm 필수 권장
> - 하의(bottom): waist_width_cm, hip_width_cm, total_length_cm, inseam_cm, rise_cm, thigh_cm 필수 권장
> - 원피스(dress): shoulder_width_cm, chest_width_cm, waist_width_cm, total_length_cm 필수 권장
> - 아우터(outer): shoulder_width_cm, chest_width_cm, total_length_cm, sleeve_length_cm 필수 권장

```sql
CREATE TABLE garment_sizes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    garment_id UUID NOT NULL REFERENCES garments(id) ON DELETE CASCADE,
    size_label VARCHAR(10) NOT NULL CHECK (
        size_label IN ('XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', 'FREE')
    ),
    -- DEPRECATED: fit_type은 마이그레이션 시 DROP 예정 (archive.md §12)
    fit_type VARCHAR(20),
    shoulder_width_cm NUMERIC(5,1),
    chest_width_cm NUMERIC(5,1),
    total_length_cm NUMERIC(5,1),
    waist_width_cm NUMERIC(5,1),
    hip_width_cm NUMERIC(5,1),
    sleeve_length_cm NUMERIC(5,1),
    inseam_cm NUMERIC(5,1),
    rise_cm NUMERIC(5,1),
    thigh_cm NUMERIC(5,1),
    hem_cm NUMERIC(5,1),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT uq_garment_size UNIQUE (garment_id, size_label),
    CONSTRAINT uq_garment_sizes_garment_id_id UNIQUE (garment_id, id)
);
```

> (garment_id, id) 복합 유니크: garment_variants Composite FK 참조 대상

---

### garment_variants — 의류 변형 (색상·패턴·3D 모델)

> 정규화 후: 치수 데이터는 `garment_sizes`에서 관리.
> `garment_variants`는 시각적 변형(색상, 패턴)과 3D 모델 URL만 보유.

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 변형 고유 ID |
| garment_id | UUID | FK → garments(id) ON DELETE CASCADE, NOT NULL | 소속 의류 ID |
| garment_size_id | UUID | FK → garment_sizes(id) ON DELETE CASCADE, NOT NULL | 소속 사이즈 ID |
| color | VARCHAR(50) | NOT NULL | 색상 |
| pattern | VARCHAR(50) | NOT NULL, DEFAULT 'solid' | 패턴 (solid/stripe/check/floral 등) |
| model_url | VARCHAR(500) | - | 변형별 3D 모델 URL |
| is_default | BOOLEAN | NOT NULL, DEFAULT FALSE | 기본 변형 여부 (variant_id 미지정 시 선택) |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 생성 일시 |
| updated_at | TIMESTAMPTZ | DEFAULT NOW() | 수정 일시 |

```sql
CREATE TABLE garment_variants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    garment_id UUID NOT NULL REFERENCES garments(id) ON DELETE CASCADE,
    garment_size_id UUID NOT NULL REFERENCES garment_sizes(id) ON DELETE CASCADE,
    color VARCHAR(50) NOT NULL,
    pattern VARCHAR(50) NOT NULL DEFAULT 'solid',
    model_url VARCHAR(500),
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT uq_variant UNIQUE (garment_size_id, color, pattern),
    CONSTRAINT uq_garment_variants_garment_id_id UNIQUE (garment_id, id)
);

-- 교차 무결성: 같은 garment 소속 강제
ALTER TABLE garment_variants
    ADD CONSTRAINT fk_garment_variants_size_same_garment
    FOREIGN KEY (garment_id, garment_size_id) REFERENCES garment_sizes(garment_id, id);
```

> (garment_id, id) 복합 유니크: fitting_sessions Composite FK 참조 대상

---

### tags — 태그 마스터 (FR-003-05)

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 태그 고유 ID |
| name | VARCHAR(50) | NOT NULL | 태그명 (CI 유니크 인덱스로 중복 방지) |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 생성 일시 |

```sql
CREATE TABLE tags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(50) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 대소문자 무시 태그명 중복 방지 (컬럼 레벨 UNIQUE 대체)
CREATE UNIQUE INDEX uq_tags_name_ci ON tags (lower(name));
```

---

### garment_tags — 의류-태그 매핑 (N:M)

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| garment_id | UUID | PK, FK → garments(id) ON DELETE CASCADE | 의류 ID |
| tag_id | UUID | PK, FK → tags(id) ON DELETE CASCADE | 태그 ID |

```sql
CREATE TABLE garment_tags (
    garment_id UUID NOT NULL REFERENCES garments(id) ON DELETE CASCADE,
    tag_id UUID NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (garment_id, tag_id)
);
```

---

### favorites — 의류 즐겨찾기 (N:M)

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| user_id | UUID | PK, FK → users(id) ON DELETE CASCADE | 사용자 ID |
| garment_id | UUID | PK, FK → garments(id) ON DELETE CASCADE | 의류 ID |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 생성 일시 |

```sql
CREATE TABLE favorites (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    garment_id UUID NOT NULL REFERENCES garments(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (user_id, garment_id)
);
```

---

### body_presets — 바디 프리셋 (SAM3DBody shape_params 캐시)

> **설계 변경 (archive.md §14)**: 정적 12종 프리셋 → SAM3DBody shape_params 사용자별 캐시.
> 이전 taxonomy 기반 12종(gender x silhouette x profile)은 폐기하고,
> SAM3DBody shape_params(45차원)를 사용자별로 캐싱한다.
> 용도: 개인화 바디 메쉬 재생성 시 GPU 재추론 없이 즉시 복원.

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 프리셋 고유 ID |
| user_id | UUID | FK → users(id) ON DELETE CASCADE, NOT NULL | 사용자 ID (캐시 소유자) |
| source | VARCHAR(20) | NOT NULL, DEFAULT 'sam3d_body', CHECK | 소스 (sam3d_body/default) |
| base_gender | VARCHAR(10) | NOT NULL, CHECK | 기본 성별 (male/female) |
| shape_params | JSONB | NOT NULL | SAM3DBody 45-dimension shape parameters |
| model_url | VARCHAR(500) | NOT NULL | 3D 바디 모델 URL (.vrm) |
| height_cm | NUMERIC(5,1) | NOT NULL | 키 (cm) |
| chest_circumference_cm | NUMERIC(5,1) | NOT NULL | 가슴둘레 (cm) |
| waist_circumference_cm | NUMERIC(5,1) | NOT NULL | 허리 둘레 (cm) |
| hip_circumference_cm | NUMERIC(5,1) | NOT NULL | 엉덩이 둘레 (cm) |
| shoulder_width_cm | NUMERIC(5,1) | NOT NULL | 어깨 너비 (cm) |
| arm_length_cm | NUMERIC(5,1) | NOT NULL | 팔길이 (cm) |
| inseam_cm | NUMERIC(5,1) | NOT NULL | 다리안쪽 길이 (cm) |
| torso_length_cm | NUMERIC(5,1) | NOT NULL | 몸통 길이 (cm) |
| neck_to_hip_cm | NUMERIC(5,1) | NOT NULL | 목-힙 길이 (cm) |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 생성 일시 |
| updated_at | TIMESTAMPTZ | DEFAULT NOW() | 수정 일시 |

```sql
CREATE TABLE body_presets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source VARCHAR(20) NOT NULL DEFAULT 'sam3d_body' CHECK (source IN ('sam3d_body', 'default')),
    base_gender VARCHAR(10) NOT NULL CHECK (base_gender IN ('male', 'female')),
    shape_params JSONB NOT NULL,
    model_url VARCHAR(500) NOT NULL,
    height_cm NUMERIC(5,1) NOT NULL,
    chest_circumference_cm NUMERIC(5,1) NOT NULL,
    waist_circumference_cm NUMERIC(5,1) NOT NULL,
    hip_circumference_cm NUMERIC(5,1) NOT NULL,
    shoulder_width_cm NUMERIC(5,1) NOT NULL,
    arm_length_cm NUMERIC(5,1) NOT NULL,
    inseam_cm NUMERIC(5,1) NOT NULL,
    torso_length_cm NUMERIC(5,1) NOT NULL,
    neck_to_hip_cm NUMERIC(5,1) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

---

### user_body_profiles — 사용자 신체 프로필

> 로그인한 사용자가 자신의 신체 사이즈를 저장하는 테이블.
> 수동 입력 또는 피팅 세션에서 자동 측정된 값을 영구 저장한다.
> 한 사용자가 여러 프로필을 보유할 수 있으며(예: 시기별 측정), `is_default`로 기본 프로필을 지정한다.
> 모든 길이 단위는 **cm**, 체중은 **kg**이다.
> 향후 측정 항목 추가 시 컬럼을 확장한다 (NULL 허용 설계).
> **Launch 범위 메모**: 테이블은 선행 설계에 포함하지만, 별도 `user_body_profiles` CRUD API는 Launch MVP에 포함하지 않는다. Launch에서는 `body_measurements`와 `body_preset_id` 중심으로 동작하고, `body_profile_id`는 Post-MVP 확장용 reserved FK로 둔다.

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 프로필 고유 ID |
| user_id | UUID | FK → users(id) ON DELETE CASCADE, NOT NULL | 소속 사용자 ID |
| profile_name | VARCHAR(100) | NOT NULL, DEFAULT '기본 프로필' | 프로필 이름 |
| height_cm | NUMERIC(5,1) | - | 키 (cm) |
| weight_kg | NUMERIC(5,1) | CHECK (> 0) | 체중 (kg) |
| shoulder_width_cm | NUMERIC(5,1) | - | 어깨너비 (cm) |
| chest_circumference_cm | NUMERIC(5,1) | - | 가슴둘레 (cm) |
| waist_circumference_cm | NUMERIC(5,1) | - | 허리둘레 (cm) |
| hip_circumference_cm | NUMERIC(5,1) | - | 힙둘레 (cm, 핏 평가 연동) |
| arm_length_left_cm | NUMERIC(5,1) | - | 왼팔 길이 (cm) |
| arm_length_right_cm | NUMERIC(5,1) | - | 오른팔 길이 (cm) |
| inseam_left_cm | NUMERIC(5,1) | - | 왼다리 인심 (cm) |
| inseam_right_cm | NUMERIC(5,1) | - | 오른다리 인심 (cm) |
| torso_length_cm | NUMERIC(5,1) | - | 몸통 길이 (cm) |
| neck_to_hip_cm | NUMERIC(5,1) | - | 목-힙 길이 (cm) |
| is_default | BOOLEAN | NOT NULL, DEFAULT FALSE | 기본 프로필 여부 |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 생성 일시 |
| updated_at | TIMESTAMPTZ | DEFAULT NOW() | 수정 일시 |

```sql
CREATE TABLE user_body_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    profile_name VARCHAR(100) NOT NULL DEFAULT '기본 프로필',
    height_cm NUMERIC(5,1),
    weight_kg NUMERIC(5,1) CHECK (weight_kg IS NULL OR weight_kg > 0),
    shoulder_width_cm NUMERIC(5,1),
    chest_circumference_cm NUMERIC(5,1),
    waist_circumference_cm NUMERIC(5,1),
    hip_circumference_cm NUMERIC(5,1),
    arm_length_left_cm NUMERIC(5,1),
    arm_length_right_cm NUMERIC(5,1),
    inseam_left_cm NUMERIC(5,1),
    inseam_right_cm NUMERIC(5,1),
    torso_length_cm NUMERIC(5,1),
    neck_to_hip_cm NUMERIC(5,1),
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT uq_user_body_profile_name UNIQUE (user_id, profile_name),
    CONSTRAINT uq_user_body_profiles_user_id_id UNIQUE (user_id, id)
);

-- 사용자당 기본 프로필 1개 강제
CREATE UNIQUE INDEX uq_user_body_profiles_default ON user_body_profiles(user_id)
    WHERE is_default;
```

> (user_id, id) 복합 유니크: fitting_sessions Composite FK 참조 대상

---

### generated_avatars — AI 개인화 아바타 (SAM 3D Body)

> SAM 3D Body 기반으로 사용자 전신 사진에서 생성한 개인화 리깅 GLB 아바타.
> 유저당 최대 1개 (`user_id UNIQUE`). 재생성 시 기존 레코드를 UPDATE한다.
> `shape_params`(JSONB, 45차원)를 보존하여 사진 재업로드 없이 아바타 재생성이 가능하다.
> Post-Launch/internal 경로에서 사용하며, Launch MVP에서는 정적 `body_presets`를 우선한다.

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 아바타 고유 ID |
| user_id | UUID | FK → users(id) ON DELETE CASCADE, UNIQUE, NOT NULL | 소속 사용자 (유저당 1개) |
| source_photo_url | VARCHAR(500) | NOT NULL | 입력 전신 사진 경로 |
| avatar_url | VARCHAR(500) | - | 생성된 GLB 파일 경로 |
| status | VARCHAR(20) | NOT NULL, DEFAULT 'pending', CHECK | 생성 상태 (pending/processing/ready/failed) |
| method | VARCHAR(20) | CHECK | 생성 방식 (personalized/stock) |
| shape_params | JSONB | - | SAM 3D Body 45차원 shape 파라미터 (재생성용) |
| vertices | INTEGER | - | 메쉬 정점 수 |
| joints | INTEGER | - | 관절 수 |
| skinning_verified | BOOLEAN | - | 스키닝 검증 통과 여부 |
| file_size_kb | INTEGER | - | GLB 파일 크기 (KB) |
| elapsed_seconds | FLOAT | - | 생성 소요 시간 (초) |
| error_message | TEXT | - | 실패 시 사유 |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 생성 일시 |
| updated_at | TIMESTAMPTZ | DEFAULT NOW() | 수정 일시 |

```sql
CREATE TABLE generated_avatars (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    source_photo_url VARCHAR(500) NOT NULL,
    avatar_url VARCHAR(500),
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (
        status IN ('pending', 'processing', 'ready', 'failed')
    ),
    method VARCHAR(20) CHECK (
        method IS NULL OR method IN ('personalized', 'stock')
    ),
    shape_params JSONB,
    vertices INTEGER,
    joints INTEGER,
    skinning_verified BOOLEAN,
    file_size_kb INTEGER,
    elapsed_seconds FLOAT,
    error_message TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT chk_avatar_failed_error CHECK (status <> 'failed' OR error_message IS NOT NULL)
);
```

---

### sdk_configs — SDK 설정

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 설정 고유 ID |
| brand_id | UUID | FK → brands(id) ON DELETE CASCADE, NOT NULL | 소속 브랜드 ID |
| api_key_hash | VARCHAR(255) | UNIQUE, NOT NULL | SDK API 키 해시 (원문 미저장) |
| api_key_prefix | VARCHAR(16) | NOT NULL | API 키 표시용 prefix (예: `af_live_abc123`) |
| client_name | VARCHAR(200) | NOT NULL | 클라이언트 이름 (쇼핑몰명 등) |
| permissions | JSONB | NOT NULL, DEFAULT '["fit_evaluation", "body_measurement"]' | 허용 권한 목록 |
| rate_limit | INTEGER | NOT NULL, DEFAULT 1000, CHECK (> 0) | 분당 API 호출 제한 |
| allowed_origins | JSONB | NOT NULL, DEFAULT '["*"]' | 허용 오리진 목록 |
| is_active | BOOLEAN | NOT NULL, DEFAULT TRUE | 활성화 여부 |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 생성 일시 |
| updated_at | TIMESTAMPTZ | DEFAULT NOW() | 수정 일시 |

```sql
CREATE TABLE sdk_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    brand_id UUID NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
    api_key_hash VARCHAR(255) UNIQUE NOT NULL,
    api_key_prefix VARCHAR(16) NOT NULL,
    client_name VARCHAR(200) NOT NULL,
    permissions JSONB NOT NULL DEFAULT '["fit_evaluation", "body_measurement"]',
    rate_limit INTEGER NOT NULL DEFAULT 1000 CHECK (rate_limit > 0),
    allowed_origins JSONB NOT NULL DEFAULT '["*"]',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT chk_sdk_permissions_array CHECK (jsonb_typeof(permissions) = 'array'),
    CONSTRAINT chk_sdk_origins_array CHECK (jsonb_typeof(allowed_origins) = 'array')
);
```

---

### fitting_sessions — 피팅 세션

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 세션 고유 ID |
| user_id | UUID | FK → users(id) ON DELETE SET NULL | 사용자 ID (비회원 시 NULL) |
| sdk_config_id | UUID | FK → sdk_configs(id) ON DELETE SET NULL | SDK 설정 ID (SDK 경유 시) |
| garment_id | UUID | FK → garments(id) ON DELETE SET NULL | 피팅한 의류 ID |
| variant_id | UUID | FK → garment_variants(id) ON DELETE SET NULL | 선택한 변형 ID |
| body_preset_id | UUID | FK → body_presets(id) ON DELETE SET NULL | 바디 프리셋 ID (정적 12종) |
| generated_avatar_id | UUID | FK → generated_avatars(id) ON DELETE SET NULL | AI 개인화 아바타 ID (SAM 3D Body) |
| body_profile_id | UUID | FK → user_body_profiles(id) ON DELETE SET NULL | 사용자 신체 프로필 ID (로그인 사용자) |
| measurement_id | UUID | FK → body_measurements(id) ON DELETE SET NULL | 최종 신체 측정 ID (역정규화 — 성능 최적화) |
| depth_distance_m | FLOAT | CHECK (> 0) | 카메라-사용자 거리 (m, 세션 레벨 스냅샷) |
| body_data_consent | BOOLEAN | NOT NULL, DEFAULT FALSE | 신체 측정/핏 평가 서버 저장 동의 여부 |
| body_data_consented_at | TIMESTAMPTZ | - | 동의 시각 |
| duration_seconds | INTEGER | CHECK (>= 0) | 피팅 소요 시간 (초) |
| screenshot_url | VARCHAR(500) | - | 스크린샷 URL (Post-MVP private storage 전용, Launch 미지원) |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 세션 생성 일시 |
| updated_at | TIMESTAMPTZ | DEFAULT NOW() | 수정 일시 |

> `measurement_id`는 순환 참조(fitting_sessions ↔ body_measurements)를 형성하나,
> "해당 세션에서 사용된 최종 측정"을 O(1)로 조회하기 위한 의도적 역정규화이다.
> 마이그레이션에서 FK를 후순위로 추가하여 순환을 해결한다. DEFERRABLE INITIALLY DEFERRED 권장.
> `body_data_consent = true`는 로그인 사용자 세션에서만 허용하며, `body_measurements`/`fit_evaluations` 저장 API는 이 플래그를 검사한다.

```sql
CREATE TABLE fitting_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    sdk_config_id UUID REFERENCES sdk_configs(id) ON DELETE SET NULL,
    garment_id UUID REFERENCES garments(id) ON DELETE SET NULL,
    variant_id UUID REFERENCES garment_variants(id) ON DELETE SET NULL,
    body_preset_id UUID REFERENCES body_presets(id) ON DELETE SET NULL,
    generated_avatar_id UUID REFERENCES generated_avatars(id) ON DELETE SET NULL,
    body_profile_id UUID REFERENCES user_body_profiles(id) ON DELETE SET NULL,
    -- measurement_id FK는 body_measurements 생성 후 ALTER TABLE로 추가
    measurement_id UUID,
    depth_distance_m FLOAT CHECK (depth_distance_m IS NULL OR depth_distance_m > 0),
    body_data_consent BOOLEAN NOT NULL DEFAULT FALSE,
    body_data_consented_at TIMESTAMPTZ,
    duration_seconds INTEGER CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
    screenshot_url VARCHAR(500),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT chk_fitting_variant_garment CHECK (variant_id IS NULL OR garment_id IS NOT NULL),
    CONSTRAINT chk_fitting_profile_user CHECK (body_profile_id IS NULL OR user_id IS NOT NULL),
    CONSTRAINT chk_fitting_avatar_exclusive CHECK (NOT (body_preset_id IS NOT NULL AND generated_avatar_id IS NOT NULL)),
    CONSTRAINT chk_fitting_consent_user CHECK (body_data_consent = FALSE OR user_id IS NOT NULL),
    CONSTRAINT chk_fitting_consented_at CHECK (body_data_consented_at IS NULL OR body_data_consent = TRUE)
);
```

---

### body_measurements — 신체 측정

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 측정 고유 ID |
| session_id | UUID | FK → fitting_sessions(id) ON DELETE CASCADE, NOT NULL | 피팅 세션 ID |
| measurement_method | VARCHAR(20) | NOT NULL, DEFAULT 'silhouette_bmi', CHECK | 측정 방식 (silhouette_depth/silhouette_bmi/keypoint/user_input) |
| camera_distance_m | FLOAT | CHECK (> 0) | 카메라-사용자 거리 (m, silhouette_depth 사용 시) |
| shoulder_width_cm | NUMERIC(5,1) | - | 어깨너비 (cm) |
| chest_circumference_cm | NUMERIC(5,1) | - | 가슴둘레 (cm) |
| waist_circumference_cm | NUMERIC(5,1) | - | 허리둘레 (cm) |
| hip_circumference_cm | NUMERIC(5,1) | - | 힙둘레 (cm) |
| height_cm | NUMERIC(5,1) | - | 키 (cm) |
| arm_length_left_cm | NUMERIC(5,1) | - | 왼팔 길이 (cm) |
| arm_length_right_cm | NUMERIC(5,1) | - | 오른팔 길이 (cm) |
| inseam_left_cm | NUMERIC(5,1) | - | 왼다리 인심 (cm) |
| inseam_right_cm | NUMERIC(5,1) | - | 오른다리 인심 (cm) |
| torso_length_cm | NUMERIC(5,1) | - | 몸통 길이 (cm) |
| neck_to_hip_cm | NUMERIC(5,1) | - | 목-힙 길이 (cm) |
| accuracy_grade | VARCHAR(20) | NOT NULL, CHECK | 측정 등급 (premium/standard/estimate) |
| confidence_score | FLOAT | CHECK (>= 0 AND <= 1) | 신뢰도 점수 (0~1) |
| depth_model_version | VARCHAR(50) | DEFAULT 'v2-metric-small' | Depth 모델 버전 |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 생성 일시 |

```sql
CREATE TABLE body_measurements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES fitting_sessions(id) ON DELETE CASCADE,
    measurement_method VARCHAR(20) NOT NULL DEFAULT 'silhouette_bmi' CHECK (
        measurement_method IN ('silhouette_depth', 'silhouette_bmi', 'keypoint', 'user_input')
    ),
    camera_distance_m FLOAT CHECK (camera_distance_m IS NULL OR camera_distance_m > 0),
    shoulder_width_cm NUMERIC(5,1),
    chest_circumference_cm NUMERIC(5,1),
    waist_circumference_cm NUMERIC(5,1),
    hip_circumference_cm NUMERIC(5,1),
    height_cm NUMERIC(5,1),
    arm_length_left_cm NUMERIC(5,1),
    arm_length_right_cm NUMERIC(5,1),
    inseam_left_cm NUMERIC(5,1),
    inseam_right_cm NUMERIC(5,1),
    torso_length_cm NUMERIC(5,1),
    neck_to_hip_cm NUMERIC(5,1),
    accuracy_grade VARCHAR(20) NOT NULL CHECK (
        accuracy_grade IN ('premium', 'standard', 'estimate')
    ),
    confidence_score FLOAT CHECK (
        confidence_score IS NULL OR (confidence_score >= 0 AND confidence_score <= 1)
    ),
    depth_model_version VARCHAR(50) DEFAULT 'v2-metric-small',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT uq_body_measurements_session_id_id UNIQUE (session_id, id),
    CONSTRAINT chk_depth_camera_required CHECK (measurement_method <> 'silhouette_depth' OR camera_distance_m IS NOT NULL)
);

-- 순환 참조 해결: body_measurements 생성 후 fitting_sessions에 FK 추가
ALTER TABLE fitting_sessions
    ADD CONSTRAINT fk_fitting_sessions_measurement
    FOREIGN KEY (measurement_id) REFERENCES body_measurements(id) ON DELETE SET NULL;

-- 교차 무결성: 같은 garment 소속 강제
ALTER TABLE fitting_sessions
    ADD CONSTRAINT fk_fitting_sessions_variant_same_garment
    FOREIGN KEY (garment_id, variant_id) REFERENCES garment_variants(garment_id, id);

-- 교차 무결성: 같은 user 소속 강제
ALTER TABLE fitting_sessions
    ADD CONSTRAINT fk_fitting_sessions_profile_same_user
    FOREIGN KEY (user_id, body_profile_id) REFERENCES user_body_profiles(user_id, id);

-- 교차 무결성: 같은 session 소속 강제
ALTER TABLE fitting_sessions
    ADD CONSTRAINT fk_fitting_sessions_measurement_same_session
    FOREIGN KEY (id, measurement_id) REFERENCES body_measurements(session_id, id);
```

> (session_id, id) 복합 유니크: fitting_sessions Composite FK 참조 대상

---

### fit_evaluations — 핏 평가

> **설계 변경 (archive.md §13)**: 기존 suitability % 기반 핏 평가는 폐기. 4부위 가중 사이즈 매칭(어깨 0.35, 가슴 0.35, 소매 0.15, 총장 0.15)으로 대체. 응답에 recommended_size(S~3XL) + confidence를 포함한다.

> **변경**: `variant_id` → `garment_size_id`. 핏 평가는 신체 치수와 의류 치수의 비교이므로
> 색상·패턴(variant)과 무관하다. 치수 정보를 가진 `garment_sizes`를 직접 참조한다.

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 평가 고유 ID |
| measurement_id | UUID | FK → body_measurements(id) ON DELETE CASCADE, NOT NULL | 신체 측정 ID |
| garment_size_id | UUID | FK → garment_sizes(id) ON DELETE CASCADE, NOT NULL | 의류 사이즈 ID (치수 비교 대상) |
| fit_type | VARCHAR(20) | NULL | DEPRECATED — 마이그레이션 시 DROP 예정. 4부위 가중 사이즈 매칭으로 대체 (archive.md §13) |
| suitability_pct | FLOAT | NULL | DEPRECATED — 마이그레이션 시 DROP 예정. confidence 기반 recommended_size로 대체 (archive.md §13) |
| accuracy_grade | VARCHAR(20) | NOT NULL, CHECK | 측정 등급 (premium/standard/estimate) |
| shoulder_diff_cm | NUMERIC(5,1) | - | 어깨 차이 (cm, 양수=여유/음수=타이트) |
| chest_diff_cm | NUMERIC(5,1) | - | 가슴 차이 (cm) |
| waist_diff_cm | NUMERIC(5,1) | - | 허리 차이 (cm) |
| hip_diff_cm | NUMERIC(5,1) | - | 힙 차이 (cm) |
| evaluation_details | JSONB | - | 항목별 상세 평가 (JSON) |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 생성 일시 |

```sql
CREATE TABLE fit_evaluations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    measurement_id UUID NOT NULL REFERENCES body_measurements(id) ON DELETE CASCADE,
    garment_size_id UUID NOT NULL REFERENCES garment_sizes(id) ON DELETE CASCADE,
    -- DEPRECATED: fit_type, suitability_pct은 마이그레이션 시 DROP 예정 (archive.md §13)
    fit_type VARCHAR(20),
    suitability_pct FLOAT,
    accuracy_grade VARCHAR(20) NOT NULL CHECK (
        accuracy_grade IN ('premium', 'standard', 'estimate')
    ),
    shoulder_diff_cm NUMERIC(5,1),
    chest_diff_cm NUMERIC(5,1),
    waist_diff_cm NUMERIC(5,1),
    hip_diff_cm NUMERIC(5,1),
    evaluation_details JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT uq_fit_evaluation UNIQUE (measurement_id, garment_size_id)
);
```

---

### garment_attributes — Fashionpedia 속성 캐싱 (Post-MVP)

> **Post-MVP 2D 이미지 시착 트랙**. 의류 등록 시 Qwen2.5-VL-3B가 자동 인식한 Fashionpedia 속성을 캐싱한다.
> 매 요청마다 VLM을 호출하지 않기 위한 사전 적재 테이블. garments와 1:1 관계.
> 상세 기획: `IMAGE_FITTING_SUPPLEMENT.md` 12.3절

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 속성 고유 ID |
| garment_id | UUID | FK → garments(id) ON DELETE CASCADE, UNIQUE, NOT NULL | 소속 의류 ID (1:1) |
| fashionpedia_category_id | SMALLINT | NOT NULL, CHECK (0~12) | Fashionpedia 메인 카테고리 ID |
| category_name | VARCHAR(50) | NOT NULL | 카테고리명 (예: "jacket") |
| category_confidence | FLOAT | CHECK (0~1) | 카테고리 인식 confidence |
| nickname | VARCHAR(100) | - | 닉네임 세부 분류 (예: "bomber jacket") |
| nickname_confidence | FLOAT | CHECK (0~1) | 닉네임 인식 confidence |
| silhouette | VARCHAR(50) | - | 실루엣/핏 (예: "regular fit") |
| neckline | VARCHAR(50) | - | 넥라인 (예: "crew neck") |
| opening_type | VARCHAR(50) | - | 오프닝 (예: "zip-up") |
| textile_pattern | VARCHAR(50) | - | 패턴 (예: "plain") |
| waistline | VARCHAR(50) | - | 허리선 (예: "normal waist") — 하의/원피스용 |
| primary_color | VARCHAR(50) | - | 주요 색상 |
| is_stretch | BOOLEAN | NOT NULL, DEFAULT FALSE | 스트레치 소재 여부 (negative ease 허용 판단) |
| body_region | VARCHAR(20) | NOT NULL, CHECK | 의류 영역 (upper/lower/whole) |
| layer_level | SMALLINT | CHECK (0~3) | ECWCS 레이어 (L0~L3) |
| raw_attributes | JSONB | - | VLM 원본 응답 전체 (디버깅/감사용) |
| recognized_at | TIMESTAMPTZ | DEFAULT NOW() | 인식 수행 일시 |
| recognized_model | VARCHAR(100) | DEFAULT 'qwen2.5-vl-3b-instruct' | 인식에 사용된 모델 |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 생성 일시 |
| updated_at | TIMESTAMPTZ | DEFAULT NOW() | 수정 일시 |

```sql
CREATE TABLE garment_attributes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    garment_id UUID NOT NULL UNIQUE REFERENCES garments(id) ON DELETE CASCADE,
    fashionpedia_category_id SMALLINT NOT NULL CHECK (
        fashionpedia_category_id BETWEEN 0 AND 12
    ),
    category_name VARCHAR(50) NOT NULL,
    category_confidence FLOAT CHECK (
        category_confidence IS NULL OR (category_confidence >= 0 AND category_confidence <= 1)
    ),
    nickname VARCHAR(100),
    nickname_confidence FLOAT CHECK (
        nickname_confidence IS NULL OR (nickname_confidence >= 0 AND nickname_confidence <= 1)
    ),
    silhouette VARCHAR(50),
    neckline VARCHAR(50),
    opening_type VARCHAR(50),
    textile_pattern VARCHAR(50),
    waistline VARCHAR(50),
    primary_color VARCHAR(50),
    is_stretch BOOLEAN NOT NULL DEFAULT FALSE,
    body_region VARCHAR(20) NOT NULL CHECK (body_region IN ('upper', 'lower', 'whole')),
    layer_level SMALLINT CHECK (layer_level IS NULL OR layer_level BETWEEN 0 AND 3),
    raw_attributes JSONB,
    recognized_at TIMESTAMPTZ DEFAULT NOW(),
    recognized_model VARCHAR(100) DEFAULT 'qwen2.5-vl-3b-instruct',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_garment_attributes_category ON garment_attributes(fashionpedia_category_id);
CREATE INDEX idx_garment_attributes_body_region ON garment_attributes(body_region);
```

---

### image_fitting_sessions — 2D 이미지 시착 세션 (Post-MVP)

> **Post-MVP 2D 이미지 시착 트랙**. 사용자의 2D 이미지 시착 요청 1건을 기록한다.
> 3D `fitting_sessions`와 처리 방식·저장 데이터·프라이버시 정책이 상이하여 분리.
> 상세 기획: `IMAGE_FITTING_SUPPLEMENT.md` 12.4절
> 사용자 전신 사진과 생성 결과는 공개 `/assets/*`가 아니라 **private storage object key/메타데이터**로 저장하고,
> API 응답 시점에만 단기 서명 URL을 재발급한다.

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 세션 고유 ID |
| user_id | UUID | FK → users(id) ON DELETE CASCADE | 사용자 ID (비회원 NULL, 회원 탈퇴 시 세션/사진 동시 삭제) |
| garment_id | UUID | FK → garments(id) ON DELETE RESTRICT, NOT NULL | 선택한 의류 ID |
| user_photo_url | VARCHAR(500) | NOT NULL | 사용자 전신 사진 object key (legacy 컬럼명) |
| user_side_photo_url | VARCHAR(500) | - | 사용자 측면 사진 object key (선택, legacy 컬럼명) |
| height_cm | NUMERIC(5,1) | NOT NULL | 입력된 키 (cm) |
| weight_kg | NUMERIC(5,1) | - | 입력된 몸무게 (kg, 선택) |
| gender | VARCHAR(10) | NOT NULL, CHECK | 성별 (male/female) |
| selected_size | VARCHAR(10) | - | 선택한 사이즈 (NULL=전 사이즈 분석) |
| operation | VARCHAR(20) | NOT NULL, DEFAULT 'replace', CHECK | 착장 모드 (replace/layer_outside/layer_under) |
| outfit_state | JSONB | - | 시착 시점의 착장 상태 (레이어 state) |
| generated_image_urls | JSONB | - | 생성 결과 object key/메타데이터 JSON (legacy 컬럼명) |
| prompt_used | TEXT | - | FLUX에 전달된 최종 프롬프트 |
| measurement_method | VARCHAR(20) | NOT NULL, DEFAULT 'silhouette_front', CHECK | 측정 방식 (silhouette_front/silhouette_side/user_input) |
| accuracy_grade | VARCHAR(20) | - | 신뢰도 등급 (premium/standard/estimate) |
| body_data_consent | BOOLEAN | NOT NULL, DEFAULT FALSE | 신체 데이터 저장 동의 |
| duration_seconds | INTEGER | CHECK (>= 0) | 전체 처리 소요 시간 (초) |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 세션 생성 일시 |
| updated_at | TIMESTAMPTZ | DEFAULT NOW() | 수정 일시 |

```sql
CREATE TABLE image_fitting_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    garment_id UUID NOT NULL REFERENCES garments(id) ON DELETE RESTRICT,
    user_photo_url VARCHAR(500) NOT NULL,
    user_side_photo_url VARCHAR(500),
    height_cm NUMERIC(5,1) NOT NULL,
    weight_kg NUMERIC(5,1) CHECK (weight_kg IS NULL OR weight_kg > 0),
    gender VARCHAR(10) NOT NULL CHECK (gender IN ('male', 'female')),
    selected_size VARCHAR(10) CHECK (
        selected_size IS NULL OR selected_size IN ('XS', 'S', 'M', 'L', 'XL', 'XXL', 'FREE')
    ),
    operation VARCHAR(20) NOT NULL DEFAULT 'replace' CHECK (
        operation IN ('replace', 'layer_outside', 'layer_under')
    ),
    outfit_state JSONB,
    generated_image_urls JSONB,
    prompt_used TEXT,
    measurement_method VARCHAR(20) NOT NULL DEFAULT 'silhouette_front' CHECK (
        measurement_method IN ('silhouette_front', 'silhouette_side', 'user_input')
    ),
    accuracy_grade VARCHAR(20) CHECK (
        accuracy_grade IS NULL OR accuracy_grade IN ('premium', 'standard', 'estimate')
    ),
    body_data_consent BOOLEAN NOT NULL DEFAULT FALSE,
    duration_seconds INTEGER CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT uq_image_fitting_sessions_id_garment_id UNIQUE (id, garment_id),
    CONSTRAINT chk_image_fitting_consent CHECK (body_data_consent = FALSE OR user_id IS NOT NULL)
);

CREATE INDEX idx_image_fitting_sessions_user_id ON image_fitting_sessions(user_id);
CREATE INDEX idx_image_fitting_sessions_garment_id ON image_fitting_sessions(garment_id);
CREATE INDEX idx_image_fitting_sessions_created_at ON image_fitting_sessions(created_at DESC);
```

> `(id, garment_id)` 복합 유니크: `image_fit_analyses` Composite FK 참조 대상
> `accuracy_grade`는 저장 enum을 3D 경로와 동일한 `premium/standard/estimate`로 유지한다.
> 현재 2D 공개 경로는 주로 `silhouette_side → standard`, `silhouette_front → estimate`를 반환하며, `premium`은 향후 depth 보강 또는 검증된 외부 측정치 연동을 위한 reserved value다.
> `user_photo_url`, `user_side_photo_url`, `generated_image_urls`는 레거시 컬럼명을 유지하지만,
> 실제 저장값은 만료 가능한 signed URL이 아니라 private object key/JSON metadata다.
> 프론트엔드가 사용하는 signed URL은 API가 조회 시마다 새로 발급한다.

---

### image_fit_analyses — Ease 기반 핏 분석 결과 (Post-MVP)

> **Post-MVP 2D 이미지 시착 트랙**. 2D 시착 세션에서 수행된 부위별 Ease 기반 핏 분석 결과를 저장한다.
> 3D `fit_evaluations`(suitability_pct 기반)와 분석 방식이 상이하므로 분리.
> 상세 기획: `IMAGE_FITTING_SUPPLEMENT.md` 12.5절
> `garment_id`는 중복 저장 컬럼이지만, 세션과 분석 대상 사이즈가 반드시 같은 garment를 가리키도록 강제하기 위해 유지한다.

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 분석 고유 ID |
| session_id | UUID | Composite FK 일부 → image_fitting_sessions(id, garment_id), NOT NULL | 세션 ID |
| garment_id | UUID | Composite FK 일부, NOT NULL | 세션/사이즈가 속한 의류 ID |
| garment_size_id | UUID | Composite FK → garment_sizes(garment_id, id), NOT NULL | 분석 대상 사이즈 |
| is_wearable | BOOLEAN | NOT NULL | 착용 가능 여부 |
| overall_fit_label | VARCHAR(30) | NOT NULL | 종합 핏 라벨 (close fitting ~ very loose) |
| shoulder_ease_cm | NUMERIC(5,1) | - | 어깨 ease (cm) |
| chest_ease_cm | NUMERIC(5,1) | - | 가슴 ease (cm) |
| waist_ease_cm | NUMERIC(5,1) | - | 허리 ease (cm) |
| hip_ease_cm | NUMERIC(5,1) | - | 힙 ease (cm) |
| thigh_ease_cm | NUMERIC(5,1) | - | 허벅지 ease (cm) |
| shoulder_fit_label | VARCHAR(30) | - | 어깨 핏 라벨 |
| chest_fit_label | VARCHAR(30) | - | 가슴 핏 라벨 |
| waist_fit_label | VARCHAR(30) | - | 허리 핏 라벨 |
| hip_fit_label | VARCHAR(30) | - | 힙 핏 라벨 |
| sleeve_length_label | VARCHAR(30) | - | 소매 길이 라벨 (Fashionpedia Length) |
| garment_length_label | VARCHAR(30) | - | 총장 길이 라벨 (Fashionpedia Length) |
| unwearable_reason | TEXT | - | 착용 불가 사유 (부위명 + ease 초과량) |
| body_measurements_used | JSONB | - | 분석에 사용된 신체 치수 스냅샷 |
| created_at | TIMESTAMPTZ | DEFAULT NOW() | 생성 일시 |

```sql
CREATE TABLE image_fit_analyses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL,
    garment_id UUID NOT NULL,
    garment_size_id UUID NOT NULL,
    is_wearable BOOLEAN NOT NULL,
    overall_fit_label VARCHAR(30) NOT NULL,
    shoulder_ease_cm NUMERIC(5,1),
    chest_ease_cm NUMERIC(5,1),
    waist_ease_cm NUMERIC(5,1),
    hip_ease_cm NUMERIC(5,1),
    thigh_ease_cm NUMERIC(5,1),
    shoulder_fit_label VARCHAR(30),
    chest_fit_label VARCHAR(30),
    waist_fit_label VARCHAR(30),
    hip_fit_label VARCHAR(30),
    sleeve_length_label VARCHAR(30),
    garment_length_label VARCHAR(30),
    unwearable_reason TEXT,
    body_measurements_used JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT uq_image_fit_analysis UNIQUE (session_id, garment_size_id),
    CONSTRAINT fk_image_fit_analyses_session_same_garment
        FOREIGN KEY (session_id, garment_id)
        REFERENCES image_fitting_sessions(id, garment_id)
        ON DELETE CASCADE,
    CONSTRAINT fk_image_fit_analyses_size_same_garment
        FOREIGN KEY (garment_id, garment_size_id)
        REFERENCES garment_sizes(garment_id, id)
        ON DELETE CASCADE
);

CREATE INDEX idx_image_fit_analyses_session_id ON image_fit_analyses(session_id);
CREATE INDEX idx_image_fit_analyses_garment_size_id ON image_fit_analyses(garment_size_id);
CREATE INDEX idx_image_fit_analyses_wearable ON image_fit_analyses(is_wearable);
```

---

## 3. 인덱스

```sql
-- ============================================================
-- 의류 카탈로그 조회 최적화
-- ============================================================

-- 브랜드별 의류 조회
CREATE INDEX idx_garments_brand_id ON garments(brand_id);

-- 카테고리별 의류 필터링
CREATE INDEX idx_garments_category ON garments(category);

-- 3D 에셋 생성 상태별 조회 (관리 대시보드용)
CREATE INDEX idx_garments_asset_status ON garments(asset_status);

-- 2D 이미지 시착 가용 상태별 조회 (카탈로그/보조 패널 노출 제어)
CREATE INDEX idx_garments_image_fit_status ON garments(image_fit_status);

-- 활성 의류 필터링 (가장 빈번한 조건)
CREATE INDEX idx_garments_is_active ON garments(is_active) WHERE is_active;

-- 의류명 검색 (LIKE 매칭 최적화)
CREATE INDEX idx_garments_name_trgm ON garments USING gin (name gin_trgm_ops);

-- ============================================================
-- 의류 이미지
-- ============================================================

-- 의류별 이미지 조회
CREATE INDEX idx_garment_images_garment_id ON garment_images(garment_id);

-- 의류당 대표 이미지 1장 강제 (부분 유니크 인덱스)
CREATE UNIQUE INDEX uq_garment_images_primary ON garment_images(garment_id)
    WHERE is_primary;

-- ============================================================
-- 의류 사이즈 (정규화 신규)
-- ============================================================

-- 의류별 사이즈 조회
CREATE INDEX idx_garment_sizes_garment_id ON garment_sizes(garment_id);

-- 사이즈별 조회 최적화
CREATE INDEX idx_garment_sizes_garment_size_label
    ON garment_sizes(garment_id, size_label);

-- ============================================================
-- 의류 변형
-- ============================================================

-- 의류별 변형 조회
CREATE INDEX idx_garment_variants_garment_id ON garment_variants(garment_id);

-- 사이즈 ID별 변형 조회
CREATE INDEX idx_garment_variants_garment_size_id ON garment_variants(garment_size_id);

-- 의류당 기본 변형 1개 강제 (부분 유니크 인덱스)
CREATE UNIQUE INDEX uq_garment_variants_default ON garment_variants(garment_id)
    WHERE is_default;

-- ============================================================
-- 태그 검색
-- ============================================================

-- 태그별 의류 조회
CREATE INDEX idx_garment_tags_tag_id ON garment_tags(tag_id);

-- ============================================================
-- 피팅 세션
-- ============================================================

-- 사용자별 피팅 세션 조회
CREATE INDEX idx_fitting_sessions_user_id ON fitting_sessions(user_id);

-- SDK별 피팅 세션 조회 (사용량/통계)
CREATE INDEX idx_fitting_sessions_sdk_config_id ON fitting_sessions(sdk_config_id);

-- 의류별 피팅 세션 통계
CREATE INDEX idx_fitting_sessions_garment_id ON fitting_sessions(garment_id);

-- 최신 세션 우선 정렬
CREATE INDEX idx_fitting_sessions_created_at ON fitting_sessions(created_at DESC);

-- 세션의 측정 참조
CREATE INDEX idx_fitting_sessions_measurement_id ON fitting_sessions(measurement_id);

-- 신체 프로필 기반 세션 조회
CREATE INDEX idx_fitting_sessions_body_profile_id ON fitting_sessions(body_profile_id);

-- ============================================================
-- 신체 측정
-- ============================================================

-- 세션별 신체 측정 조회 (최신 우선)
CREATE INDEX idx_body_measurements_session_created
    ON body_measurements(session_id, created_at DESC);

-- ============================================================
-- 핏 평가
-- ============================================================

-- 측정별 핏 평가 조회
CREATE INDEX idx_fit_evaluations_measurement_id ON fit_evaluations(measurement_id);

-- 사이즈별 핏 평가 조회
CREATE INDEX idx_fit_evaluations_garment_size_id ON fit_evaluations(garment_size_id);

-- ============================================================
-- SDK 설정
-- ============================================================

-- SDK 소속 브랜드 조회
CREATE INDEX idx_sdk_configs_brand_id ON sdk_configs(brand_id);

-- ============================================================
-- 즐겨찾기
-- ============================================================

-- 의류별 즐겨찾기 수 조회
CREATE INDEX idx_favorites_garment_id ON favorites(garment_id);

-- ============================================================
-- Refresh Token
-- ============================================================

-- 사용자별 토큰 조회 (로그아웃/폐기)
CREATE INDEX idx_refresh_tokens_user_id ON refresh_tokens(user_id);

-- ============================================================
-- 이메일 인증 (user_credentials)
-- ============================================================

-- user_id는 UNIQUE 제약이 자동 인덱스 생성 — 별도 불필요

-- ============================================================
-- OAuth 계정 (user_oauth_accounts)
-- ============================================================

-- 사용자별 OAuth 계정 조회
CREATE INDEX idx_user_oauth_accounts_user_id ON user_oauth_accounts(user_id);

-- 공급자별 조회 (관리/통계)
CREATE INDEX idx_user_oauth_accounts_provider ON user_oauth_accounts(provider);

-- ============================================================
-- 사용자 신체 프로필
-- ============================================================

-- 사용자별 프로필 조회
CREATE INDEX idx_user_body_profiles_user_id ON user_body_profiles(user_id);

-- ============================================================
-- CI Unique 인덱스 (대소문자 무시 중복 방지)
-- ============================================================

-- 대소문자 무시 활성 브랜드 이름 중복 방지
-- (brands CREATE TABLE 직후 생성 — uq_brands_name_active_ci)

-- 대소문자 무시 이메일 중복 방지 (컬럼 레벨 UNIQUE 대체)
-- (users CREATE TABLE 직후 생성 — uq_users_email_ci)

-- 대소문자 무시 태그명 중복 방지 (컬럼 레벨 UNIQUE 대체)
-- (tags CREATE TABLE 직후 생성 — uq_tags_name_ci)

-- ============================================================
-- Composite Unique 인덱스 (Composite FK 참조 대상)
-- ============================================================

-- garment_sizes: (garment_id, id) — garment_variants Composite FK 참조 대상
-- (garment_sizes CREATE TABLE 내 CONSTRAINT — uq_garment_sizes_garment_id_id)

-- garment_variants: (garment_id, id) — fitting_sessions Composite FK 참조 대상
-- (garment_variants CREATE TABLE 내 CONSTRAINT — uq_garment_variants_garment_id_id)

-- user_body_profiles: (user_id, id) — fitting_sessions Composite FK 참조 대상
-- (user_body_profiles CREATE TABLE 내 CONSTRAINT — uq_user_body_profiles_user_id_id)

-- body_measurements: (session_id, id) — fitting_sessions Composite FK 참조 대상
-- (body_measurements CREATE TABLE 내 CONSTRAINT — uq_body_measurements_session_id_id)
```

> **참고**: `refresh_tokens.token_hash`, `sdk_configs.api_key_hash` 등
> UNIQUE 제약이 걸린 컬럼은 PostgreSQL이 자동으로 B-tree 인덱스를 생성하므로 별도 인덱스를 추가하지 않는다.
> `users.email`, `tags.name`은 컬럼 레벨 UNIQUE 대신 `lower()` CI 유니크 인덱스로 대체하였다.

> **참고**: `idx_garments_name_trgm` 인덱스는 `pg_trgm` 확장이 필요하다.
> `CREATE EXTENSION IF NOT EXISTS pg_trgm;` 를 마이그레이션 초기에 실행한다.

---

## 4. updated_at 자동 갱신 트리거

```sql
-- updated_at 자동 갱신 함수
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 트리거 적용 대상 테이블 (updated_at 컬럼 보유 테이블)
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOR tbl IN SELECT unnest(ARRAY[
        'brands', 'users', 'user_credentials', 'user_oauth_accounts',
        'garments', 'garment_images', 'garment_sizes', 'garment_variants',
        'body_presets', 'user_body_profiles', 'fitting_sessions', 'sdk_configs'
    ])
    LOOP
        EXECUTE format(
            'CREATE TRIGGER trg_%s_updated_at
                BEFORE UPDATE ON %I
                FOR EACH ROW
                EXECUTE FUNCTION update_updated_at_column();',
            tbl, tbl
        );
    END LOOP;
END $$;
```

---

## 5. 시드 데이터

```sql
-- pg_trgm 확장 (텍스트 검색용)
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ============================================================
-- 샘플 브랜드
-- ============================================================
INSERT INTO brands (name, logo_url, website_url, contact_email) VALUES
    ('Ever 기본', '/assets/brands/ever_logo.png', 'https://ever.com', 'contact@ever.com'),
    ('모던웨어', '/assets/brands/modernwear_logo.png', 'https://modernwear.co.kr', 'biz@modernwear.co.kr'),
    ('스타일랩', '/assets/brands/stylelab_logo.png', 'https://stylelab.kr', 'partner@stylelab.kr');

-- ============================================================
-- 바디 프리셋 (SAM3DBody shape_params 캐시)
-- ⚠️ 아래 시드 데이터는 이전 taxonomy 기반 12종 스키마 기준이며,
-- SAM3DBody 캐시 스키마(user_id, source, shape_params)로 마이그레이션 시 교체 예정.
-- ============================================================
INSERT INTO body_presets (
    preset_id,
    base_gender,
    size_band,
    upper_body_silhouette,
    torso_or_pelvis_profile,
    model_url,
    height_cm,
    chest_circumference_cm,
    waist_circumference_cm,
    hip_circumference_cm,
    shoulder_width_cm,
    arm_length_cm,
    inseam_cm,
    torso_length_cm,
    neck_to_hip_cm
) VALUES
    ('male_xs_narrow_balanced',    'male',   'XS',  'narrow',   'balanced', '/assets/body-presets/body_male_xs_narrow_balanced.vrm',    165.0,  86.0, 72.0,  90.0, 40.0, 57.0, 75.0, 44.0, 52.0),
    ('male_s_narrow_tapered',      'male',   'S',   'narrow',   'tapered',  '/assets/body-presets/body_male_s_narrow_tapered.vrm',      170.0,  88.0, 74.0,  92.0, 41.5, 58.0, 76.0, 44.5, 53.0),
    ('male_m_balanced_balanced',   'male',   'M',   'balanced', 'balanced', '/assets/body-presets/body_male_m_balanced_balanced.vrm',   175.0,  92.0, 80.0,  96.0, 44.0, 60.0, 78.0, 46.5, 55.0),
    ('male_m_broad_balanced',      'male',   'M',   'broad',    'balanced', '/assets/body-presets/body_male_m_broad_balanced.vrm',      176.0,  95.0, 81.0,  97.0, 46.0, 60.5, 78.0, 46.5, 55.0),
    ('male_l_broad_full',          'male',   'L',   'broad',    'full',     '/assets/body-presets/body_male_l_broad_full.vrm',          179.0, 100.0, 88.0, 102.0, 47.5, 62.0, 80.0, 47.5, 56.0),
    ('male_2xl_balanced_full',     'male',   '2XL', 'balanced', 'full',     '/assets/body-presets/body_male_2xl_balanced_full.vrm',     183.0, 110.0, 98.0, 108.0, 49.0, 64.0, 82.0, 49.0, 58.0),
    ('female_xs_narrow_balanced',  'female', 'XS',  'narrow',   'balanced', '/assets/body-presets/body_female_xs_narrow_balanced.vrm',  155.0,  78.0, 60.0,  84.0, 36.0, 54.0, 72.0, 40.0, 48.0),
    ('female_s_narrow_tapered',    'female', 'S',   'narrow',   'tapered',  '/assets/body-presets/body_female_s_narrow_tapered.vrm',    158.0,  82.0, 64.0,  88.0, 38.0, 55.0, 73.0, 41.0, 49.0),
    ('female_m_balanced_balanced', 'female', 'M',   'balanced', 'balanced', '/assets/body-presets/body_female_m_balanced_balanced.vrm', 163.0,  86.0, 68.0,  92.0, 40.0, 57.0, 75.0, 42.5, 50.5),
    ('female_m_broad_balanced',    'female', 'M',   'broad',    'balanced', '/assets/body-presets/body_female_m_broad_balanced.vrm',    164.0,  88.0, 69.0,  93.0, 42.0, 57.5, 75.0, 42.5, 50.5),
    ('female_l_broad_full',        'female', 'L',   'broad',    'full',     '/assets/body-presets/body_female_l_broad_full.vrm',        167.0,  94.0, 76.0,  98.0, 43.0, 58.5, 76.0, 43.0, 51.0),
    ('female_2xl_balanced_full',   'female', '2XL', 'balanced', 'full',     '/assets/body-presets/body_female_2xl_balanced_full.vrm',   170.0, 104.0, 86.0, 104.0, 44.5, 60.0, 78.0, 44.5, 53.0);

-- ============================================================
-- 관리자 계정
-- ============================================================
INSERT INTO users (email, name, role) VALUES
    ('admin@ever.com', '관리자', 'admin');

-- 관리자 이메일 인증 정보 (비밀번호: admin123! → bcrypt 해시)
INSERT INTO user_credentials (user_id, password_hash, email_verified, email_verified_at) VALUES
    ((SELECT id FROM users WHERE email = 'admin@ever.com'),
     '$2b$12$LJ3m4ys2YG0h5gHnKzqXxeZbZG9aHmPKjKz3v1A2B3C4D5E6F7G8H',
     TRUE,
     NOW());

-- ============================================================
-- 기본 태그
-- ============================================================
INSERT INTO tags (name) VALUES
    ('캐주얼'), ('포멀'), ('스포티'), ('빈티지'), ('미니멀'),
    ('스트릿'), ('오피스룩'), ('데이트룩'), ('여름'), ('겨울'),
    ('봄가을'), ('면'), ('폴리에스터'), ('데님'), ('니트');
```

---

## 6. Mermaid ER 다이어그램

```mermaid
erDiagram
    brands {
        UUID id PK
        VARCHAR name "NOT NULL"
        VARCHAR logo_url
        VARCHAR website_url
        VARCHAR contact_email
        BOOLEAN is_active "NOT NULL DEFAULT TRUE"
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    users {
        UUID id PK
        VARCHAR email "NOT NULL (CI Unique)"
        VARCHAR name "NOT NULL"
        VARCHAR role "NOT NULL DEFAULT 'user'"
        UUID brand_id FK
        BOOLEAN is_active "NOT NULL DEFAULT TRUE"
        TIMESTAMPTZ last_login_at
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    user_credentials {
        UUID id PK
        UUID user_id FK_UK "UNIQUE NOT NULL"
        VARCHAR password_hash "NOT NULL"
        BOOLEAN email_verified "NOT NULL DEFAULT FALSE"
        TIMESTAMPTZ email_verified_at
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    user_oauth_accounts {
        UUID id PK
        UUID user_id FK "NOT NULL"
        VARCHAR provider "NOT NULL"
        VARCHAR provider_user_id "NOT NULL"
        VARCHAR provider_email
        VARCHAR provider_display_name
        VARCHAR provider_avatar_url
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    refresh_tokens {
        UUID id PK
        UUID user_id FK "NOT NULL"
        VARCHAR token_hash UK "UNIQUE NOT NULL"
        TIMESTAMPTZ expires_at "NOT NULL"
        TIMESTAMPTZ revoked_at
        UUID replaced_by FK
        TIMESTAMPTZ created_at
    }

    garments {
        UUID id PK
        UUID brand_id FK "NOT NULL"
        VARCHAR name "NOT NULL"
        VARCHAR category "NOT NULL"
        TEXT description
        VARCHAR material
        NUMERIC price
        VARCHAR external_url
        VARCHAR thumbnail_url
        VARCHAR model_url
        VARCHAR asset_status "NOT NULL DEFAULT 'pending'"
        TEXT asset_error_message
        VARCHAR image_fit_status "NOT NULL DEFAULT 'none' (Post-MVP)"
        BOOLEAN is_active "NOT NULL DEFAULT TRUE"
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    garment_images {
        UUID id PK
        UUID garment_id FK "NOT NULL"
        VARCHAR image_url "NOT NULL"
        VARCHAR image_type "NOT NULL"
        INTEGER sort_order "NOT NULL DEFAULT 0"
        BOOLEAN is_primary "NOT NULL DEFAULT FALSE"
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    garment_sizes {
        UUID id PK
        UUID garment_id FK "NOT NULL"
        VARCHAR size_label "NOT NULL"
        VARCHAR fit_type "DEPRECATED"
        NUMERIC shoulder_width_cm
        NUMERIC chest_width_cm
        NUMERIC total_length_cm
        NUMERIC waist_width_cm
        NUMERIC hip_width_cm
        NUMERIC sleeve_length_cm
        NUMERIC inseam_cm
        NUMERIC rise_cm
        NUMERIC thigh_cm
        NUMERIC hem_cm
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    garment_variants {
        UUID id PK
        UUID garment_id FK "NOT NULL"
        UUID garment_size_id FK "NOT NULL"
        VARCHAR color "NOT NULL"
        VARCHAR pattern "NOT NULL DEFAULT 'solid'"
        VARCHAR model_url
        BOOLEAN is_default "NOT NULL DEFAULT FALSE"
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    tags {
        UUID id PK
        VARCHAR name "NOT NULL (CI Unique)"
        TIMESTAMPTZ created_at
    }

    garment_tags {
        UUID garment_id PK_FK
        UUID tag_id PK_FK
    }

    favorites {
        UUID user_id PK_FK
        UUID garment_id PK_FK
        TIMESTAMPTZ created_at
    }

    body_presets {
        UUID id PK
        UUID user_id FK "NOT NULL (캐시 소유자)"
        VARCHAR source "NOT NULL sam3d_body/default"
        VARCHAR base_gender "NOT NULL"
        JSONB shape_params "NOT NULL SAM3DBody 45-dim"
        VARCHAR model_url "NOT NULL"
        NUMERIC height_cm "NOT NULL"
        NUMERIC chest_circumference_cm "NOT NULL"
        NUMERIC waist_circumference_cm "NOT NULL"
        NUMERIC hip_circumference_cm "NOT NULL"
        NUMERIC shoulder_width_cm "NOT NULL"
        NUMERIC arm_length_cm "NOT NULL"
        NUMERIC inseam_cm "NOT NULL"
        NUMERIC torso_length_cm "NOT NULL"
        NUMERIC neck_to_hip_cm "NOT NULL"
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    user_body_profiles {
        UUID id PK
        UUID user_id FK "NOT NULL"
        VARCHAR profile_name "NOT NULL DEFAULT '기본 프로필'"
        NUMERIC height_cm
        NUMERIC weight_kg
        NUMERIC shoulder_width_cm
        NUMERIC chest_circumference_cm
        NUMERIC waist_circumference_cm
        NUMERIC hip_circumference_cm
        NUMERIC arm_length_left_cm
        NUMERIC arm_length_right_cm
        NUMERIC inseam_left_cm
        NUMERIC inseam_right_cm
        NUMERIC torso_length_cm
        NUMERIC neck_to_hip_cm
        BOOLEAN is_default "NOT NULL DEFAULT FALSE"
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    sdk_configs {
        UUID id PK
        UUID brand_id FK "NOT NULL"
        VARCHAR api_key_hash UK "UNIQUE NOT NULL"
        VARCHAR api_key_prefix "NOT NULL"
        VARCHAR client_name "NOT NULL"
        JSONB permissions
        INTEGER rate_limit "NOT NULL DEFAULT 1000"
        JSONB allowed_origins
        BOOLEAN is_active "NOT NULL DEFAULT TRUE"
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    fitting_sessions {
        UUID id PK
        UUID user_id FK
        UUID sdk_config_id FK
        UUID garment_id FK
        UUID variant_id FK
        UUID body_preset_id FK
        UUID body_profile_id FK
        UUID measurement_id FK "역정규화"
        FLOAT depth_distance_m
        BOOLEAN body_data_consent "NOT NULL DEFAULT FALSE"
        TIMESTAMPTZ body_data_consented_at
        INTEGER duration_seconds
        VARCHAR screenshot_url
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    body_measurements {
        UUID id PK
        UUID session_id FK "NOT NULL"
        VARCHAR measurement_method "NOT NULL DEFAULT 'silhouette_bmi'"
        FLOAT camera_distance_m
        NUMERIC shoulder_width_cm
        NUMERIC chest_circumference_cm
        NUMERIC waist_circumference_cm
        NUMERIC hip_circumference_cm
        NUMERIC height_cm
        NUMERIC arm_length_left_cm
        NUMERIC arm_length_right_cm
        NUMERIC inseam_left_cm
        NUMERIC inseam_right_cm
        NUMERIC torso_length_cm
        NUMERIC neck_to_hip_cm
        VARCHAR accuracy_grade "NOT NULL premium/standard/estimate"
        FLOAT confidence_score "0~1"
        VARCHAR depth_model_version
        TIMESTAMPTZ created_at
    }

    fit_evaluations {
        UUID id PK
        UUID measurement_id FK "NOT NULL"
        UUID garment_size_id FK "NOT NULL"
        VARCHAR fit_type "DEPRECATED"
        FLOAT suitability_pct "DEPRECATED"
        VARCHAR accuracy_grade "NOT NULL premium/standard/estimate"
        NUMERIC shoulder_diff_cm
        NUMERIC chest_diff_cm
        NUMERIC waist_diff_cm
        NUMERIC hip_diff_cm
        JSONB evaluation_details
        TIMESTAMPTZ created_at
    }

    garment_attributes {
        UUID id PK
        UUID garment_id FK_UK "UNIQUE NOT NULL"
        SMALLINT fashionpedia_category_id "NOT NULL 0~12"
        VARCHAR category_name "NOT NULL"
        FLOAT category_confidence "0~1"
        VARCHAR nickname
        FLOAT nickname_confidence "0~1"
        VARCHAR silhouette
        VARCHAR neckline
        VARCHAR opening_type
        VARCHAR textile_pattern
        VARCHAR waistline
        VARCHAR primary_color
        BOOLEAN is_stretch "NOT NULL DEFAULT FALSE"
        VARCHAR body_region "NOT NULL upper/lower/whole"
        SMALLINT layer_level "0~3"
        JSONB raw_attributes
        TIMESTAMPTZ recognized_at
        VARCHAR recognized_model
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    image_fitting_sessions {
        UUID id PK
        UUID user_id FK
        UUID garment_id FK "NOT NULL"
        VARCHAR user_photo_url "NOT NULL (private object key)"
        VARCHAR user_side_photo_url "private object key"
        NUMERIC height_cm "NOT NULL"
        NUMERIC weight_kg
        VARCHAR gender "NOT NULL male/female"
        VARCHAR selected_size
        VARCHAR operation "NOT NULL DEFAULT 'replace'"
        JSONB outfit_state
        JSONB generated_image_urls "object keys/meta JSON"
        TEXT prompt_used
        VARCHAR measurement_method "NOT NULL DEFAULT 'silhouette_front'"
        VARCHAR accuracy_grade "premium/standard/estimate"
        BOOLEAN body_data_consent "NOT NULL DEFAULT FALSE"
        INTEGER duration_seconds
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    image_fit_analyses {
        UUID id PK
        UUID session_id FK "NOT NULL"
        UUID garment_id FK "NOT NULL"
        UUID garment_size_id FK "NOT NULL"
        BOOLEAN is_wearable "NOT NULL"
        VARCHAR overall_fit_label "NOT NULL"
        NUMERIC shoulder_ease_cm
        NUMERIC chest_ease_cm
        NUMERIC waist_ease_cm
        NUMERIC hip_ease_cm
        NUMERIC thigh_ease_cm
        VARCHAR shoulder_fit_label
        VARCHAR chest_fit_label
        VARCHAR waist_fit_label
        VARCHAR hip_fit_label
        VARCHAR sleeve_length_label
        VARCHAR garment_length_label
        TEXT unwearable_reason
        JSONB body_measurements_used
        TIMESTAMPTZ created_at
    }

    %% ========== 관계 ==========

    brands ||--o{ garments : "상품 등록"
    brands ||--o{ users : "소속 (vendor)"
    brands ||--o{ sdk_configs : "SDK 설정"

    garments ||--o{ garment_images : "이미지 보유"
    garments ||--o{ garment_sizes : "사이즈 정의"
    garment_sizes ||--o{ garment_variants : "색상 변형"

    garments ||--o{ garment_tags : "태그 부여"
    tags ||--o{ garment_tags : "태그 대상"

    users ||--o| user_credentials : "이메일 인증"
    users ||--o{ user_oauth_accounts : "OAuth 연동"
    users ||--o{ user_body_profiles : "신체 프로필"

    generated_avatars {
        UUID id PK
        UUID user_id FK "NOT NULL UNIQUE"
        VARCHAR source_photo_url "NOT NULL"
        VARCHAR avatar_url
        VARCHAR status "NOT NULL DEFAULT pending"
        VARCHAR method
        JSONB shape_params
        INTEGER vertices
        INTEGER joints
        BOOLEAN skinning_verified
        INTEGER file_size_kb
        FLOAT elapsed_seconds
        TEXT error_message
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    users ||--o| generated_avatars : "AI 아바타 (1:0..1)"
    users ||--o{ favorites : "즐겨찾기"
    garments ||--o{ favorites : "즐겨찾기 대상"

    users ||--o{ refresh_tokens : "토큰 발급"

    sdk_configs ||--o{ fitting_sessions : "SDK 세션"
    users ||--o{ fitting_sessions : "피팅 수행"
    garments ||--o{ fitting_sessions : "피팅 대상"
    garment_variants ||--o{ fitting_sessions : "변형 선택"
    body_presets ||--o{ fitting_sessions : "체형 적용"
    user_body_profiles ||--o{ fitting_sessions : "프로필 적용"

    fitting_sessions ||--o{ body_measurements : "측정 수행"
    body_measurements ||--o{ fit_evaluations : "핏 평가"
    garment_sizes ||--o{ fit_evaluations : "치수 비교 대상"

    %% Post-MVP 2D 이미지 시착
    garments ||--o| garment_attributes : "Fashionpedia 속성"
    users ||--o{ image_fitting_sessions : "2D 시착"
    garments ||--o{ image_fitting_sessions : "2D 시착 대상"
    image_fitting_sessions ||--o{ image_fit_analyses : "핏 분석"
    garment_sizes ||--o{ image_fit_analyses : "치수 비교 대상"
```

---

## 7. 정규화 분석

### 제1정규형 (1NF) ✅
- 모든 컬럼이 원자값(atomic value)을 가짐
- `permissions`, `allowed_origins` (JSONB)은 PostgreSQL 네이티브 타입으로 조회/검증이 가능하며, 별도 테이블 분리 대비 실용적 트레이드오프

### 제2정규형 (2NF) ✅
- **핵심 정규화**: `garment_sizes` 테이블 분리
  - 이전: 치수(shoulder_width_cm 등)가 `garment_variants`에 포함 → (garment_id, size_label)에 종속이나 variant의 후보키의 부분 종속
  - 이후: 치수는 `garment_sizes(garment_id, size_label)`에 독립 저장 → 부분 종속 제거

### 제3정규형 (3NF) ✅
- 이행적 종속(transitive dependency) 없음
- `fitting_sessions.measurement_id`는 의도적 역정규화로, 성능 목적을 문서화함
- **인증 분리 정규화**: `password_hash`가 users에 포함되면 OAuth 전용 사용자에게 NULL 컬럼이 발생 — `user_credentials`로 분리하여 NULL 의존 제거

### 보이스-코드 정규형 (BCNF) ✅
- 모든 결정자(determinant)가 후보키(candidate key)임

### 의도적 역정규화 (문서화)

| 테이블 | 컬럼 | 사유 |
|--------|------|------|
| fitting_sessions | measurement_id | 세션의 최종 측정을 O(1)로 조회. 정규화 시 JOIN + ORDER BY + LIMIT 1 필요 |
| fitting_sessions | depth_distance_m | body_measurements.camera_distance_m의 세션 레벨 스냅샷. 세션 생성 시점의 거리를 독립 보존 |

---

## 8. 마이그레이션 순서

Alembic 마이그레이션 실행 순서:

1. `001_extensions` — pg_trgm 확장 생성
2. `002_create_brands` — brands 테이블 생성 + CI 유니크 인덱스 (uq_brands_name_active_ci)
3. `003_create_users` — users 테이블 생성 + CI 유니크 인덱스 (uq_users_email_ci)
4. `004_create_user_credentials` — user_credentials 테이블 생성 (이메일/비밀번호 인증)
5. `005_create_user_oauth_accounts` — user_oauth_accounts 테이블 생성 (Google OAuth 등)
6. `006_create_refresh_tokens` — refresh_tokens 테이블 생성 (CHECK 보강)
7. `007_create_garments` — garments 테이블 생성 (CHECK 보강: failed→error 필수)
8. `008_create_garment_images` — garment_images 테이블 생성 (CHECK: sort_order >= 0)
9. `009_create_garment_sizes` — garment_sizes 테이블 생성 (**정규화 핵심**, 복합 유니크 포함)
10. `010_create_garment_variants` — garment_variants 테이블 생성 (복합 유니크 + Composite FK: 같은 garment 소속 강제)
11. `011_create_tags` — tags 테이블 생성 + CI 유니크 인덱스 (uq_tags_name_ci)
12. `012_create_garment_tags` — garment_tags 테이블 생성
13. `013_create_favorites` — favorites 테이블 생성
14. `014_create_body_presets` — body_presets 테이블 생성 (SAM3DBody shape_params 캐시)
15. `015_create_user_body_profiles` — user_body_profiles 테이블 생성 (복합 유니크 포함)
16. `016_create_sdk_configs` — sdk_configs 테이블 생성 (CHECK 보강: JSONB 배열 검증)
17. `017_create_fitting_sessions` — fitting_sessions 테이블 생성 (CHECK 보강, measurement_id FK 제외)
18. `018_create_body_measurements` — body_measurements 테이블 생성 (복합 유니크 + CHECK 보강)
19. `019_create_fit_evaluations` — fit_evaluations 테이블 생성 (garment_size_id FK)
20. `020_add_measurement_fk_and_composite_fks` — fitting_sessions에 measurement_id FK + Composite FK 3종 추가 (순환 참조 해결, 교차 무결성)
21. `021_create_indexes` — 인덱스/부분 유니크 인덱스 생성
22. `022_create_triggers` — updated_at 트리거 생성
23. `023_seed_brands` — 브랜드 시드 데이터
24. `024_seed_body_presets` — 바디 프리셋 시드 데이터 (SAM3DBody 기본 프리셋)
25. `025_seed_admin_user` — 관리자 계정 + user_credentials 시드 데이터
26. `026_seed_tags` — 기본 태그 시드 데이터

**Post-MVP 2D 이미지 시착 마이그레이션** (Launch MVP 완료 후 실행):

27. `027_create_garment_attributes` — garment_attributes 테이블 생성 (garments 의존)
28. `028_alter_garments_add_image_fit_status` — garments에 image_fit_status 컬럼 추가
29. `029_create_image_fitting_sessions` — image_fitting_sessions 테이블 생성 (users, garments 의존)
30. `030_create_image_fit_analyses` — image_fit_analyses 테이블 생성 (image_fitting_sessions, garment_sizes 의존)

---

## 9. API ↔ ERD 매핑 참고

> API 계층에서의 호환성 가이드. `garment_sizes` 분리 후 API 응답은 JOIN으로 조합한다.

### 의류 변형 목록 조회 (GET /api/v1/garments/{id}/variants)

```sql
-- API 응답에서 variant + size 정보를 조합하여 반환
SELECT
    v.id, v.color, v.pattern, v.model_url, v.is_default,
    s.size_label,
    s.shoulder_width_cm, s.chest_width_cm, s.total_length_cm,
    s.waist_width_cm, s.hip_width_cm, s.sleeve_length_cm,
    s.inseam_cm, s.rise_cm
FROM garment_variants v
JOIN garment_sizes s ON v.garment_size_id = s.id
WHERE v.garment_id = :garment_id
ORDER BY s.size_label, v.is_default DESC, v.color;
```

### 핏 평가 조회 (특정 세션)

```sql
-- 세션의 측정 → 핏 평가 → 사이즈 정보 조합
SELECT
    fe.accuracy_grade,
    fe.shoulder_diff_cm, fe.chest_diff_cm,
    fe.waist_diff_cm, fe.hip_diff_cm,
    gs.size_label,
    gs.shoulder_width_cm, gs.chest_width_cm
FROM fit_evaluations fe
JOIN garment_sizes gs ON fe.garment_size_id = gs.id
JOIN body_measurements bm ON fe.measurement_id = bm.id
WHERE bm.session_id = :session_id
ORDER BY gs.size_label;
```

---

## 8. 현재 ORM 구현 상태 (2026-03-10 기준)

> **ERD v3는 목표 설계이며, 백엔드 ORM은 v1 수준의 초기 스캐폴딩 상태이다.**
> 아래 표는 ERD v3 테이블과 실제 ORM 모델(`backend/app/models/`)의 괴리를 정리한다.

| ERD v3 테이블 | ORM 파일 | 구현 상태 | 주요 차이 |
|--------------|---------|----------|----------|
| users | user.py `User` | ⚠️ v1 | `int` PK (ERD: UUID), `hashed_password` 직접 포함 (ERD: user_credentials 분리), role/brand_id/is_active 없음 |
| user_credentials | — | ❌ 미구현 | ERD v3에서 추가된 인증 분리 테이블 |
| user_oauth_accounts | — | ❌ 미구현 | OAuth 연동 |
| user_body_profiles | — | ❌ 미구현 | 사용자 신체 프로필 (좌우 분리 치수 포함) |
| brands | — | ❌ 미구현 | garments.brand가 VARCHAR(100), FK 관계 아님 |
| garments | garment.py `Garment` | ⚠️ v1 | `int` PK, `brand` VARCHAR, material/price/asset_status/is_active 없음 |
| garment_images | — | ❌ 미구현 | 상품 이미지 다각도 |
| garment_sizes | garment.py `GarmentSize` | ⚠️ v1 | `label` vs ERD `size_label`, fit_type DEPRECATED, sleeve_length/inseam/rise/thigh/hem 없음 |
| garment_variants | — | ❌ 미구현 | 색상·패턴·3D 모델 변형 |
| tags, garment_tags | — | ❌ 미구현 | 태그 시스템 |
| favorites | — | ❌ 미구현 | 즐겨찾기 |
| body_presets | — | ❌ 미구현 | SAM3DBody shape_params 사용자별 캐시 |
| body_measurements | measurement.py `Measurement` | ⚠️ v1 | 테이블명 `measurements` (ERD: `body_measurements`), session_id 없음, 좌우 분리 없음, measurement_method/confidence 없음 |
| fit_evaluations | — | ❌ 미구현 | 핏 평가 |
| fitting_sessions | — | ❌ 미구현 | 피팅 세션 |
| refresh_tokens | — | ❌ 미구현 | JWT 리프레시 토큰 |
| sdk_configs | — | ❌ 미구현 | SDK 설정 |
| garment_attributes | — | ❌ 미구현 (Post-MVP) | Fashionpedia 속성 캐싱 (2D 이미지 시착) |
| image_fitting_sessions | — | ❌ 미구현 (Post-MVP) | 2D 이미지 시착 세션 |
| image_fit_analyses | — | ❌ 미구현 (Post-MVP) | Ease 기반 핏 분석 결과 |

### 구현 현황 요약

- **구현 완료**: 3개 테이블 (users, garments, garment_sizes) — v1 수준 최소 스텁
- **미구현**: 15개 테이블 (Launch MVP, v3.5 generated_avatars 포함) + 3개 테이블 (Post-MVP 2D 이미지 시착)
- **PK 타입 불일치**: ORM `int` → ERD `UUID` 전환 필요 (초기 단계에서 진행 시 비용 최소)

### 마이그레이션 권장 순서

1. `users` (UUID PK + user_credentials 분리) → `brands`
2. `garments` (brand_id FK + asset_status) → `garment_sizes` (size_label primary, fit_type DEPRECATED) → `garment_variants`
3. `fitting_sessions` → `body_measurements` (테이블명 변경 + 좌우 분리) → `fit_evaluations`
4. 나머지: refresh_tokens, user_body_profiles, garment_images, tags, favorites, body_presets, sdk_configs

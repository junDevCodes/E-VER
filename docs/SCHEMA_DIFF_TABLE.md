# ERD ↔ ORM ↔ API 차이표 및 기준 필드 확정

> **작성일**: 2026-03-16
> **목적**: T001 — ERD v3.2, 현재 ORM 모델, API 스키마의 불일치를 파악하고 기준 필드를 확정한다.
> **기준 문서**: `docs/ERD.md` (v3.2, 2026-03-11)

---

## 1. 요약

| 구분 | ERD v3.2 정의 | ORM 구현 | `__init__.py` 등록 | Alembic 반영 |
|------|:---:|:---:|:---:|:---:|
| brands | ✅ | ✅ | ✅ | ❌ |
| users | ✅ | ⚠️ 불일치 | ✅ | ❌ |
| user_credentials | ✅ | ❌ 미구현 | ❌ | ❌ |
| user_oauth_accounts | ✅ | ❌ 미구현 | ❌ | ❌ |
| refresh_tokens | ✅ | ❌ 미구현 | ❌ | ❌ |
| garments | ✅ | ⚠️ 불일치 | ✅ | ❌ |
| garment_images | ✅ | ✅ | ✅ | ❌ |
| garment_sizes | ✅ | ✅ | ✅ | ❌ |
| garment_variants | ✅ | ⚠️ 불일치 | ✅ | ❌ |
| tags | ✅ | ❌ 미구현 | ❌ | ❌ |
| garment_tags | ✅ | ❌ 미구현 | ❌ | ❌ |
| favorites | ✅ | ❌ 미구현 | ❌ | ❌ |
| body_presets | ✅ | ⚠️ 불일치 | ✅ | ❌ |
| user_body_profiles | ✅ | ❌ 미구현 | ❌ | ❌ |
| sdk_configs | ✅ | ❌ 미구현 | ❌ | ❌ |
| fitting_sessions | ✅ | ⚠️ 불일치 | ✅ | ❌ |
| body_measurements | ✅ | ⚠️ 불일치 | ✅ | ❌ |
| fit_evaluations | ✅ | ❌ 미구현 | ❌ | ❌ |

**Alembic migration**: 초기 파일이 비어있어 DB에 테이블이 생성되지 않는다.

---

## 2. 엔티티별 상세 차이

### 2.1 users

| 컬럼 | ERD v3.2 | 현재 ORM | 차이 | 확정 기준 |
|------|----------|---------|------|----------|
| id | UUID PK | UUID PK | ✅ 일치 | UUID PK |
| email | VARCHAR(255) NOT NULL, CI UNIQUE | VARCHAR(255) UNIQUE NOT NULL | ⚠️ CI 인덱스 누락 | CI UNIQUE 인덱스 추가 |
| name | VARCHAR(100) NOT NULL | VARCHAR(100) NOT NULL | ✅ 일치 | 유지 |
| password_hash | ❌ **users 테이블에 없음** (user_credentials 분리) | VARCHAR(255) NOT NULL | 🔴 **구조 불일치** | **결정: Launch MVP에서는 users 테이블에 유지. user_credentials 분리는 Post-MVP** |
| role | VARCHAR(20) NOT NULL CHECK IN ('user','vendor','manager','admin') | VARCHAR(20) CHECK IN ('admin','user') | 🔴 **값 불일치** | CHECK IN ('user','vendor','manager','admin') |
| brand_id | UUID FK → brands ON DELETE SET NULL | UUID FK → brands ON DELETE SET NULL | ✅ 일치 | 유지 |
| is_active | BOOLEAN NOT NULL DEFAULT TRUE | BOOLEAN NOT NULL DEFAULT TRUE | ✅ 일치 | 유지 |
| last_login_at | TIMESTAMPTZ | TIMESTAMPTZ | ✅ 일치 | 유지 |
| created_at | TIMESTAMPTZ DEFAULT NOW() | TIMESTAMPTZ | ✅ 일치 | 유지 |
| updated_at | TIMESTAMPTZ DEFAULT NOW() | TIMESTAMPTZ | ✅ 일치 | 유지 |
| vendor brand CHECK | `(role<>'vendor' AND brand_id IS NULL) OR (role='vendor' AND brand_id IS NOT NULL)` | ❌ 없음 | 🔴 누락 | CHECK 추가 |

**확정 결정**:
- `password_hash`는 Launch MVP에서 users 테이블에 유지한다. user_credentials 분리는 OAuth 도입 시점(Post-MVP)에 수행한다.
- `role` CHECK를 4종으로 확장한다.
- vendor-brand 교차 CHECK를 추가한다.

---

### 2.2 garments

| 컬럼 | ERD v3.2 | 현재 ORM | 차이 | 확정 기준 |
|------|----------|---------|------|----------|
| id | UUID PK | UUID PK | ✅ | UUID PK |
| brand_id | UUID FK NOT NULL ON DELETE RESTRICT | UUID FK **nullable** ON DELETE RESTRICT | 🔴 nullable 불일치 | **NOT NULL** |
| name | VARCHAR(200) NOT NULL | VARCHAR(200) NOT NULL | ✅ | 유지 |
| category | VARCHAR(50) NOT NULL CHECK IN (5종) | VARCHAR(50) **nullable, CHECK 없음** | 🔴 nullable + CHECK 누락 | NOT NULL + CHECK IN ('top','bottom','dress','outer','accessory') |
| description | TEXT | TEXT | ✅ | 유지 |
| material | VARCHAR(100) | VARCHAR(100) | ✅ | 유지 |
| price | NUMERIC(10,2) CHECK >= 0 | NUMERIC(10,2) | ⚠️ CHECK 누락 | CHECK (NULL OR >= 0) 추가 |
| external_url | VARCHAR(500) | VARCHAR(500) | ✅ | 유지 |
| thumbnail_url | VARCHAR(500) | VARCHAR(500) | ✅ | 유지 |
| model_url | VARCHAR(500) | VARCHAR(500) | ✅ | 유지 |
| asset_status | VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK IN (4종) | **컬럼명 stage**, String(30) DEFAULT 'uploaded' | 🔴 컬럼명+값 불일치 | 컬럼명 `asset_status`, CHECK IN ('pending','processing','ready','failed') |
| asset_error_message | TEXT, CHECK (failed → NOT NULL) | TEXT | ⚠️ CHECK 누락 | CHECK 추가 |
| is_active | BOOLEAN NOT NULL DEFAULT TRUE | BOOLEAN NOT NULL DEFAULT TRUE | ✅ | 유지 |
| original_image_url | ❌ ERD에 없음 | VARCHAR(500) | 🔴 **레거시 필드** | **삭제** — garment_images 테이블로 대체 |
| glb_url | ❌ ERD에 없음 | VARCHAR(500) | 🔴 **레거시 필드** | **삭제** — model_url로 통합 |
| rigged_glb_url | ❌ ERD에 없음 | VARCHAR(500) | 🔴 **레거시 필드** | **삭제** — model_url로 통합 |
| created_at | TIMESTAMPTZ | TIMESTAMPTZ | ✅ | 유지 |
| updated_at | TIMESTAMPTZ | TIMESTAMPTZ | ✅ | 유지 |

**확정 결정**:
- `brand_id`를 NOT NULL로 변경한다.
- `category`를 NOT NULL + CHECK로 변경한다.
- `stage` → `asset_status`로 컬럼명을 ERD에 맞춘다. 파이프라인 상태값도 ERD 기준('pending','processing','ready','failed')으로 통일한다.
- `original_image_url`, `glb_url`, `rigged_glb_url` 레거시 필드를 삭제한다.
- 기존 API의 `PipelineStage` enum 값(uploaded, trellis_pending 등)은 내부 상태로 서비스 레이어에서 관리하되, DB 컬럼은 4종으로 단순화한다.

---

### 2.3 garment_variants

| 컬럼 | ERD v3.2 | 현재 ORM | 차이 | 확정 기준 |
|------|----------|---------|------|----------|
| Composite FK | `(garment_id, garment_size_id)` → `garment_sizes(garment_id, id)` | ❌ 없음 | 🔴 교차 무결성 누락 | Composite FK 추가 |
| garment_sizes UNIQUE | `(garment_id, id)` | ❌ 없음 | 🔴 Composite FK 대상 UNIQUE 누락 | UNIQUE 추가 |

나머지 필드는 일치한다.

---

### 2.4 fitting_sessions

| 컬럼 | ERD v3.2 | 현재 ORM | 차이 | 확정 기준 |
|------|----------|---------|------|----------|
| sdk_config_id | UUID FK → sdk_configs | ❌ 없음 | 🔴 누락 | **Post-MVP — Launch에서 생략** |
| body_profile_id | UUID FK → user_body_profiles | ❌ 없음 | 🔴 누락 | **Post-MVP — Launch에서 생략** |
| measurement_id | UUID FK → body_measurements (후추가) | UUID **FK 없음** (순환 참조 주석) | 🔴 FK 미정의 | ALTER TABLE로 FK 후추가 |
| body_data_consent | BOOLEAN NOT NULL DEFAULT FALSE | ❌ 없음 | 🔴 누락 | 추가 |
| body_data_consented_at | TIMESTAMPTZ | ❌ 없음 | 🔴 누락 | 추가 |
| depth_distance_m | FLOAT CHECK > 0 | Float | ⚠️ CHECK 누락 | CHECK 추가 |
| duration_seconds | INTEGER CHECK >= 0 | Integer | ⚠️ CHECK 누락 | CHECK 추가 |
| Composite FK들 | 3개 정의됨 | ❌ 없음 | 🔴 누락 | **Post-MVP — 복잡도 대비 효과 판단 후** |

**확정 결정**:
- `body_data_consent`, `body_data_consented_at`을 추가한다 (개인정보 동의는 Launch 필수).
- `measurement_id` FK를 body_measurements 생성 후 ALTER TABLE로 추가한다.
- `sdk_config_id`, `body_profile_id`, Composite FK는 Post-MVP로 분류한다.

---

### 2.5 body_measurements

| 컬럼 | ERD v3.2 | 현재 ORM | 차이 | 확정 기준 |
|------|----------|---------|------|----------|
| arm_length_cm | ❌ (좌우 분리) | NUMERIC(5,1) | 🔴 ERD는 좌우 분리 | **arm_length_left_cm, arm_length_right_cm으로 분리** |
| arm_length_left_cm | NUMERIC(5,1) | ❌ | 🔴 누락 | 추가 |
| arm_length_right_cm | NUMERIC(5,1) | ❌ | 🔴 누락 | 추가 |
| inseam_cm | NUMERIC(5,1) | NUMERIC(5,1) | 🔴 ERD는 좌우 분리 | **inseam_left_cm, inseam_right_cm으로 분리** |
| inseam_left_cm | NUMERIC(5,1) | ❌ | 🔴 누락 | 추가 |
| inseam_right_cm | NUMERIC(5,1) | ❌ | 🔴 누락 | 추가 |
| torso_length_cm | NUMERIC(5,1) | ❌ | 🔴 누락 | 추가 |
| neck_to_hip_cm | NUMERIC(5,1) | ❌ | 🔴 누락 | 추가 |
| accuracy_grade | VARCHAR(20) NOT NULL CHECK IN (3종) | ❌ (measurement_accuracy Float 존재) | 🔴 타입/의미 불일치 | `accuracy_grade` VARCHAR로 교체, `measurement_accuracy` 삭제 |
| measurement_method | CHECK IN ('silhouette_depth','silhouette_bmi','keypoint','user_input') | String(20) DEFAULT 'user_input' | ⚠️ CHECK 누락, 기본값 불일치 | CHECK 추가, DEFAULT 'silhouette_bmi' |
| Composite UNIQUE | `(session_id, id)` | ❌ | ⚠️ Composite FK 대상 | 추가 |

**확정 결정**:
- 11개 치수 체계를 ERD v3.2 기준으로 맞춘다 (좌우 분리 포함).
- `measurement_accuracy` Float → `accuracy_grade` VARCHAR(20) CHECK로 교체한다.
- `accuracy_grade`는 NOT NULL로 설정한다.

---

### 2.6 body_presets

| 컬럼 | ERD v3.2 | 현재 ORM | 차이 | 확정 기준 |
|------|----------|---------|------|----------|
| preset_id | VARCHAR(80) UNIQUE NOT NULL | ❌ 없음 | 🔴 누락 | 추가 |
| gender → base_gender | VARCHAR(10) CHECK IN ('male','female') | `gender` String(10) | ⚠️ 컬럼명 불일치 | `base_gender`로 변경 |
| size → size_band | VARCHAR(10) CHECK IN (6종) | `size` String(10) | ⚠️ 컬럼명 불일치 | `size_band`로 변경 |
| upper_body_silhouette | VARCHAR(20) NOT NULL CHECK | ❌ 없음 | 🔴 누락 | 추가 |
| torso_or_pelvis_profile | VARCHAR(20) NOT NULL CHECK | ❌ 없음 | 🔴 누락 | 추가 |
| chest → chest_cm | NUMERIC(5,1) NOT NULL | `chest` NUMERIC(5,1) | ⚠️ 컬럼명 불일치 | `chest_cm`으로 통일 |
| waist → waist_cm | NUMERIC(5,1) NOT NULL | `waist` NUMERIC(5,1) | ⚠️ 컬럼명 불일치 | `waist_cm`으로 통일 |
| hip → hip_cm | NUMERIC(5,1) NOT NULL | `hip` NUMERIC(5,1) | ⚠️ 컬럼명 불일치 | `hip_cm`으로 통일 |
| shoulder_width → shoulder_width_cm | NUMERIC(5,1) NOT NULL | `shoulder_width` NUMERIC(5,1) | ⚠️ 컬럼명 불일치 | `shoulder_width_cm`으로 통일 |
| arm_length → arm_length_cm | NUMERIC(5,1) NOT NULL | `arm_length` NUMERIC(5,1) | ⚠️ 컬럼명 불일치 | `arm_length_cm`으로 통일 |
| inseam → inseam_cm | NUMERIC(5,1) NOT NULL | `inseam` NUMERIC(5,1) | ⚠️ 컬럼명 불일치 | `inseam_cm`으로 통일 |
| torso_length_cm | NUMERIC(5,1) NOT NULL | ❌ 없음 | 🔴 누락 | 추가 |
| neck_to_hip_cm | NUMERIC(5,1) NOT NULL | ❌ 없음 | 🔴 누락 | 추가 |
| user_id | ❌ ERD에 없음 | UUID FK → users | 🔴 ERD에 없는 필드 | **삭제** — body_presets는 시스템 프리셋 |
| UNIQUE | `(base_gender, size_band, upper_body_silhouette, torso_or_pelvis_profile)` | `(gender, size)` | 🔴 UNIQUE 구조 불일치 | ERD 기준으로 변경 |

**확정 결정**:
- body_presets를 ERD v3.2 taxonomy 구조(12종 representative anchor)로 전면 재작성한다.
- `user_id` FK를 삭제한다 (시스템 공통 프리셋).
- 모든 치수 컬럼명에 `_cm` 접미사를 통일한다.

---

### 2.7 schemas.py (Pydantic 스키마)

| 스키마 | ERD/API 대비 상태 | 필요 조치 |
|--------|-----------------|----------|
| GarmentCreate | name, description만 존재 | brand_id, category, material, price 등 추가 필요 |
| GarmentResponse | 레거시 필드(original_image_url 등) 포함 | ERD 기준으로 재작성 |
| UserResponse | nickname alias 사용 | name으로 직접 노출 |
| TokenResponse | access_token만 있음 | refresh_token 추가 필요 |
| MeasurementInput/Result | v1 구조 | 11개 치수, accuracy_grade 등 반영 필요 |

---

## 3. 미구현 엔티티 (Launch MVP 포함 여부)

| 엔티티 | Launch MVP | 사유 |
|--------|:---:|------|
| user_credentials | ❌ | password_hash를 users에 유지 (OAuth 도입 시 분리) |
| user_oauth_accounts | ❌ | OAuth는 Post-MVP |
| refresh_tokens | ✅ | access+refresh 토큰 구조는 Launch 필수 |
| tags | ✅ | 카탈로그 검색에 필요 |
| garment_tags | ✅ | tags와 함께 구현 |
| favorites | ✅ | 사용자 즐겨찾기 기능 |
| user_body_profiles | ❌ | Post-MVP 확장 |
| sdk_configs | ❌ | SDK embed는 P2 |
| fit_evaluations | ✅ | 핏 평가는 Launch Core |

---

## 4. 확정된 기준 필드 요약

### users
- role: `('user','vendor','manager','admin')` 4종
- password_hash: users 테이블에 유지 (Launch MVP)
- vendor-brand 교차 CHECK 추가

### garments
- brand_id: NOT NULL
- category: NOT NULL + CHECK 5종
- asset_status: 컬럼명 통일, CHECK 4종 ('pending','processing','ready','failed')
- 레거시 필드 3종 삭제 (original_image_url, glb_url, rigged_glb_url)

### body_measurements
- 11개 치수: 좌우 분리 (arm_length_left/right_cm, inseam_left/right_cm) + torso_length_cm + neck_to_hip_cm
- accuracy_grade: VARCHAR(20) CHECK 3종
- measurement_method: CHECK 4종, DEFAULT 'silhouette_bmi'

### body_presets
- taxonomy 기반: base_gender + size_band + upper_body_silhouette + torso_or_pelvis_profile
- 치수 컬럼명 `_cm` 접미사 통일
- user_id FK 삭제

### fitting_sessions
- body_data_consent, body_data_consented_at 추가
- measurement_id FK 후추가 (ALTER TABLE)

---

## 5. 다음 단계

- **T002**: 이 차이표를 기준으로 ORM 모델을 수정/추가한다.
- **T003**: 수정된 ORM 모델을 Alembic migration으로 반영한다.
- **T004**: seed 데이터를 확정된 스키마에 맞게 재구성한다.

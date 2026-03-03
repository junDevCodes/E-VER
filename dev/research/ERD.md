# 데이터베이스 스키마 설계 (ERD)

> AutoFit v2 WebAR — PostgreSQL 16 데이터베이스 스키마

## 1. 엔티티 관계 개요

```
users ──< fitting_sessions >── garment_variants ──< garments
               │                                       │
               └── body_presets (참조)                  │
                                                       │
                                          garment_variants >──┘
```

- `users`는 여러 `fitting_sessions`를 가진다 (1:N)
- `fitting_sessions`는 하나의 `garments`, `garment_variants`, `body_presets`를 참조한다
- `garments`는 여러 `garment_variants`를 가진다 (1:N)
- `body_presets`는 독립 엔티티 (성별+사이즈 조합)

---

## 2. 테이블 정의

### users — 사용자

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 사용자 고유 ID |
| email | VARCHAR(255) | UNIQUE, NOT NULL | 로그인 이메일 |
| password_hash | VARCHAR(255) | NOT NULL | bcrypt 해시된 비밀번호 |
| name | VARCHAR(100) | NOT NULL | 사용자 이름 |
| role | VARCHAR(20) | DEFAULT 'user', CHECK(role IN ('user', 'admin')) | 권한 역할 |
| created_at | TIMESTAMP WITH TIME ZONE | DEFAULT NOW() | 생성 일시 |
| updated_at | TIMESTAMP WITH TIME ZONE | DEFAULT NOW() | 수정 일시 |

```sql
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    name VARCHAR(100) NOT NULL,
    role VARCHAR(20) DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT email_format CHECK (
        email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'
    )
);
```

---

### garments — 의류

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 의류 고유 ID |
| name | VARCHAR(200) | NOT NULL | 의류명 |
| category | VARCHAR(50) | NOT NULL, CHECK | 카테고리 (top/bottom/dress/accessory) |
| description | TEXT | - | 의류 설명 |
| thumbnail_url | VARCHAR(500) | - | 썸네일 이미지 URL |
| model_url | VARCHAR(500) | NOT NULL | 3D 모델 URL (glTF/GLB 경로) |
| is_active | BOOLEAN | DEFAULT TRUE | 활성화 여부 (소프트 삭제용) |
| created_at | TIMESTAMP WITH TIME ZONE | DEFAULT NOW() | 생성 일시 |
| updated_at | TIMESTAMP WITH TIME ZONE | DEFAULT NOW() | 수정 일시 |

```sql
CREATE TABLE garments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    category VARCHAR(50) NOT NULL CHECK (
        category IN ('top', 'bottom', 'dress', 'accessory')
    ),
    description TEXT,
    thumbnail_url VARCHAR(500),
    model_url VARCHAR(500) NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

---

### garment_variants — 의류 변형

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 변형 고유 ID |
| garment_id | UUID | FK → garments(id) ON DELETE CASCADE, NOT NULL | 소속 의류 ID |
| color | VARCHAR(50) | NOT NULL | 색상 |
| pattern | VARCHAR(50) | - | 패턴 (무지, 스트라이프 등) |
| size | VARCHAR(10) | NOT NULL, CHECK | 사이즈 (S/M/L/XL) |
| model_url | VARCHAR(500) | - | 변형별 별도 3D 모델 URL |
| created_at | TIMESTAMP WITH TIME ZONE | DEFAULT NOW() | 생성 일시 |

```sql
CREATE TABLE garment_variants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    garment_id UUID NOT NULL REFERENCES garments(id) ON DELETE CASCADE,
    color VARCHAR(50) NOT NULL,
    pattern VARCHAR(50),
    size VARCHAR(10) NOT NULL CHECK (size IN ('S', 'M', 'L', 'XL')),
    model_url VARCHAR(500),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT uq_variant UNIQUE (garment_id, color, size)
);
```

---

### body_presets — 바디 프리셋

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 프리셋 고유 ID |
| gender | VARCHAR(10) | NOT NULL, CHECK | 성별 (male/female) |
| size | VARCHAR(10) | NOT NULL, CHECK | 사이즈 (S/M/L/XL) |
| model_url | VARCHAR(500) | NOT NULL | 3D 바디 모델 URL |
| shoulder_width | FLOAT | - | 어깨 너비 (cm) |
| waist | FLOAT | - | 허리 둘레 (cm) |
| hip | FLOAT | - | 엉덩이 둘레 (cm) |

```sql
CREATE TABLE body_presets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    gender VARCHAR(10) NOT NULL CHECK (gender IN ('male', 'female')),
    size VARCHAR(10) NOT NULL CHECK (size IN ('S', 'M', 'L', 'XL')),
    model_url VARCHAR(500) NOT NULL,
    shoulder_width FLOAT,
    waist FLOAT,
    hip FLOAT,
    CONSTRAINT uq_body_preset UNIQUE (gender, size)
);
```

---

### fitting_sessions — 피팅 세션

| 컬럼 | 타입 | 제약조건 | 설명 |
|------|------|----------|------|
| id | UUID | PK, DEFAULT gen_random_uuid() | 세션 고유 ID |
| user_id | UUID | FK → users(id) ON DELETE SET NULL | 사용자 ID |
| garment_id | UUID | FK → garments(id) ON DELETE SET NULL | 피팅한 의류 ID |
| variant_id | UUID | FK → garment_variants(id) ON DELETE SET NULL | 선택한 변형 ID |
| body_preset_id | UUID | FK → body_presets(id) ON DELETE SET NULL | 바디 프리셋 ID |
| duration_seconds | INTEGER | - | 피팅 소요 시간 (초) |
| screenshot_url | VARCHAR(500) | - | 스크린샷 URL |
| created_at | TIMESTAMP WITH TIME ZONE | DEFAULT NOW() | 세션 생성 일시 |

```sql
CREATE TABLE fitting_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    garment_id UUID REFERENCES garments(id) ON DELETE SET NULL,
    variant_id UUID REFERENCES garment_variants(id) ON DELETE SET NULL,
    body_preset_id UUID REFERENCES body_presets(id) ON DELETE SET NULL,
    duration_seconds INTEGER,
    screenshot_url VARCHAR(500),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

---

## 3. 인덱스

```sql
-- 의류 카테고리별 조회 최적화
CREATE INDEX idx_garments_category ON garments(category);

-- 활성 의류 필터링
CREATE INDEX idx_garments_is_active ON garments(is_active);

-- 의류별 변형 조회
CREATE INDEX idx_garment_variants_garment_id ON garment_variants(garment_id);

-- 사용자별 피팅 세션 조회
CREATE INDEX idx_fitting_sessions_user_id ON fitting_sessions(user_id);

-- 의류별 피팅 세션 통계
CREATE INDEX idx_fitting_sessions_garment_id ON fitting_sessions(garment_id);

-- 최신 세션 우선 정렬
CREATE INDEX idx_fitting_sessions_created_at ON fitting_sessions(created_at DESC);
```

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

-- users 테이블 트리거
CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- garments 테이블 트리거
CREATE TRIGGER trg_garments_updated_at
    BEFORE UPDATE ON garments
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();
```

---

## 5. 시드 데이터

```sql
-- 바디 프리셋 초기 데이터 (8개)
INSERT INTO body_presets (gender, size, model_url, shoulder_width, waist, hip) VALUES
    ('male',   'S',  '/assets/body/body_male_S.glb',   40.0, 72.0, 90.0),
    ('male',   'M',  '/assets/body/body_male_M.glb',   42.0, 80.0, 95.0),
    ('male',   'L',  '/assets/body/body_male_L.glb',   44.0, 88.0, 100.0),
    ('male',   'XL', '/assets/body/body_male_XL.glb',  46.0, 96.0, 106.0),
    ('female', 'S',  '/assets/body/body_female_S.glb',  36.0, 64.0, 88.0),
    ('female', 'M',  '/assets/body/body_female_M.glb',  38.0, 70.0, 93.0),
    ('female', 'L',  '/assets/body/body_female_L.glb',  40.0, 78.0, 98.0),
    ('female', 'XL', '/assets/body/body_female_XL.glb', 42.0, 86.0, 104.0);

-- 관리자 계정 (비밀번호: admin123! → bcrypt 해시)
INSERT INTO users (email, password_hash, name, role) VALUES
    ('admin@autofit.com',
     '$2b$12$LJ3m4ys2YG0h5gHnKzqXxeZbZG9aHmPKjKz3v1A2B3C4D5E6F7G8H',
     '관리자',
     'admin');
```

---

## 6. Mermaid ER 다이어그램

```mermaid
erDiagram
    users {
        UUID id PK
        VARCHAR email UK "UNIQUE NOT NULL"
        VARCHAR password_hash "NOT NULL"
        VARCHAR name "NOT NULL"
        VARCHAR role "DEFAULT 'user'"
        TIMESTAMP created_at
        TIMESTAMP updated_at
    }

    garments {
        UUID id PK
        VARCHAR name "NOT NULL"
        VARCHAR category "NOT NULL"
        TEXT description
        VARCHAR thumbnail_url
        VARCHAR model_url "NOT NULL"
        BOOLEAN is_active "DEFAULT TRUE"
        TIMESTAMP created_at
        TIMESTAMP updated_at
    }

    garment_variants {
        UUID id PK
        UUID garment_id FK "NOT NULL"
        VARCHAR color "NOT NULL"
        VARCHAR pattern
        VARCHAR size "NOT NULL"
        VARCHAR model_url
        TIMESTAMP created_at
    }

    body_presets {
        UUID id PK
        VARCHAR gender "NOT NULL"
        VARCHAR size "NOT NULL"
        VARCHAR model_url "NOT NULL"
        FLOAT shoulder_width
        FLOAT waist
        FLOAT hip
    }

    fitting_sessions {
        UUID id PK
        UUID user_id FK
        UUID garment_id FK
        UUID variant_id FK
        UUID body_preset_id FK
        INTEGER duration_seconds
        VARCHAR screenshot_url
        TIMESTAMP created_at
    }

    users ||--o{ fitting_sessions : "피팅 수행"
    garments ||--o{ garment_variants : "변형 보유"
    garments ||--o{ fitting_sessions : "피팅 대상"
    garment_variants ||--o{ fitting_sessions : "변형 선택"
    body_presets ||--o{ fitting_sessions : "체형 적용"
```

---

## 7. 마이그레이션 순서

Alembic 마이그레이션 실행 순서:

1. `001_create_users` — users 테이블 생성
2. `002_create_garments` — garments 테이블 생성
3. `003_create_garment_variants` — garment_variants 테이블 생성 (FK: garments)
4. `004_create_body_presets` — body_presets 테이블 생성
5. `005_create_fitting_sessions` — fitting_sessions 테이블 생성 (FK: 전체)
6. `006_create_indexes` — 인덱스 생성
7. `007_create_triggers` — updated_at 트리거 생성
8. `008_seed_body_presets` — 바디 프리셋 시드 데이터

# 인프라 기획서 — AutoFit v2 WebAR

> **문서 버전**: 1.0
> **작성일**: 2026-03-10
> **프로젝트명**: WebAR 기반 가상 의류 시착 웹 애플리케이션
> **개발 기간**: 2026.02.19 ~ 2026.04.03 (6주)
> **팀 규모**: 6명

---

## 1. 인프라 설계 원칙

### 1.1 핵심 원칙

본 인프라는 **최소한의 역할만 수행**하도록 설계한다.

| 역할 | 인프라 담당 | Colab 담당 |
|------|:---------:|:---------:|
| 프론트엔드 웹페이지 서빙 | **O** | - |
| 의류 데이터(사진, 사이즈 차트) 저장 | **O** | - |
| 사용자 인증/세션 관리 | **O** | - |
| REST API (카탈로그, 사용자, 세션) | **O** | - |
| AI 이미지 생성 (FLUX.2) | - | **O** |
| 3D 모델 생성 (TRELLIS.2) | - | **O** |
| T-Pose 정규화 (FLUX.2 Klein) | - | **O** |
| VLM 의류 분석 (Qwen2.5-VL) | - | **O** |
| 핏 분석 파이프라인 | - | **O** |
| AR 바디 트래킹 (MediaPipe) | - | 브라우저 클라이언트 |

### 1.2 설계 근거

- **GPU 서버 불필요**: 모든 AI/ML 연산은 Google Colab (A100 80GB / Blackwell 102GB)에서 수행
- **인프라 = 정적 서빙 + 데이터 저장소**: 프론트엔드 빌드 결과물 서빙 + 의류 메타데이터/이미지 저장
- **AR은 클라이언트 사이드**: MediaPipe, Three.js, Kalidokit 등 모든 AR 처리는 사용자 브라우저에서 실행
- **Colab ↔ 인프라 연동**: Colab에서 생성한 에셋(3D GLB, 착장 이미지)은 API를 통해 인프라에 업로드

---

## 2. 인프라 구성도

### 2.1 전체 아키텍처

```
┌──────────────────────────────────────────────────────────────────┐
│                     사용자 브라우저                                │
│                                                                  │
│  ┌────────────┐  ┌──────────────┐  ┌──────────────────────────┐ │
│  │ React SPA  │  │ MediaPipe    │  │ Three.js + R3F           │ │
│  │ (카탈로그,  │  │ (바디트래킹,  │  │ (3D 렌더링, 가상 시착)    │ │
│  │  관리 대시) │  │  클라이언트)  │  │                          │ │
│  └─────┬──────┘  └──────────────┘  └──────────────────────────┘ │
│        │                                                         │
└────────┼─────────────────────────────────────────────────────────┘
         │ HTTPS
         ▼
┌──────────────────────────────────────────────────────────────────┐
│                    인프라 서버 (Docker Compose)                    │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                    Nginx (리버스 프록시)                   │    │
│  │  ├── /              → React 정적 파일 서빙               │    │
│  │  ├── /api/v1/*      → FastAPI 프록시                     │    │
│  │  └── /assets/*      → 에셋 파일 서빙 (GLB, 이미지)       │    │
│  └─────────────────────────────────────────────────────────┘    │
│                              │                                   │
│                              ▼                                   │
│  ┌──────────────┐   ┌──────────────┐   ┌──────────────────┐    │
│  │   FastAPI     │   │ PostgreSQL   │   │     Redis        │    │
│  │   (REST API)  │──▶│     16       │   │       7          │    │
│  │               │   │              │   │  (캐시/세션)      │    │
│  │  ├ 인증       │◀─▶│ 의류 데이터   │   │                  │    │
│  │  ├ 카탈로그   │   │ 사용자 데이터  │   │                  │    │
│  │  ├ 에셋관리   │   │ 세션 데이터    │   │                  │    │
│  │  └ 통계       │   │              │   │                  │    │
│  └──────────────┘   └──────────────┘   └──────────────────┘    │
│                                                                  │
│  ┌──────────────────┐   ┌──────────────────────────────────┐   │
│  │  에셋 스토리지     │   │  Prometheus + Grafana (선택)      │   │
│  │  SSD: 활성 에셋   │   │  (API 모니터링)                   │   │
│  │  ├ 의류 이미지    │   │                                  │   │
│  │  ├ 3D GLB 파일   │   │                                  │   │
│  │  └ 바디 프리셋    │   │                                  │   │
│  │  HDD: 아카이브    │   │                                  │   │
│  │  ├ 원본 이미지    │   │                                  │   │
│  │  ├ DB 백업       │   │                                  │   │
│  │  └ 로그 보관      │   │                                  │   │
│  └──────────────────┘   └──────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────────┘
         ▲
         │ REST API (Gradio public URL → 인프라 API)
         │
┌──────────────────────────────────────────────────────────────────┐
│               Google Colab (GPU 서버 — 인프라 외부)                │
│                                                                  │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │  AI 파이프라인 (전부 Colab에서 실행)                       │   │
│  │                                                          │   │
│  │  ├── T-Pose 정규화 (FLUX.2 Klein 9B)                    │   │
│  │  ├── Image-to-3D (TRELLIS.2 4B)                         │   │
│  │  ├── 의류 인식/분석 (Qwen2.5-VL-3B)                      │   │
│  │  ├── 핏 분석 + 착장 이미지 생성 (FLUX.2 Klein Base 9B)    │   │
│  │  ├── 자동 리깅 (Blender 헤드리스)                         │   │
│  │  └── 에셋 최적화 (gltf-transform, Draco, KTX2)           │   │
│  │                                                          │   │
│  │  Gradio (share=True) → 공개 URL로 API 제공               │   │
│  └──────────────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────────┘
```

### 2.2 데이터 흐름

```
[상품 등록 흐름]
업체 → 관리 대시보드 → FastAPI → PostgreSQL (메타데이터 저장)
                               → 에셋 스토리지 (이미지 저장)
                               → Colab API 호출 (3D 생성 요청)
                                     │
                                     ▼
                               Colab에서 3D GLB 생성
                                     │
                                     ▼
                               FastAPI → 에셋 스토리지 (GLB 저장)
                                       → PostgreSQL (상태: ready)

[소비자 시착 흐름]
소비자 → React SPA → FastAPI (카탈로그 조회)
                   → Nginx /assets/* (GLB 다운로드)
                   → 브라우저에서 MediaPipe + Three.js로 AR 시착
                     (서버 연산 없음, 전부 클라이언트)

[핏 분석 + 이미지 생성 흐름]
소비자 → React SPA → Colab Gradio API (전신 사진 + 상품 선택)
                          │
                          ▼
                   Colab에서 핏 분석 + FLUX.2 이미지 생성
                          │
                          ▼
                   결과 이미지 + 핏 데이터 → React SPA에 반환
```

---

## 3. 인프라 컴포넌트 상세

### 3.1 Nginx (정적 서빙 + 리버스 프록시)

| 항목 | 설명 |
|------|------|
| 역할 | 프론트엔드 정적 파일 서빙, API 리버스 프록시, 에셋 파일 서빙 |
| 버전 | Nginx 1.25+ |
| TLS | HTTPS 필수 (카메라 API 요구사항), Let's Encrypt 또는 자체 인증서 |
| 캐싱 | GLB/이미지 에셋에 Cache-Control 헤더 설정 (max-age=86400) |
| CORS | 프론트엔드 → API, Colab Gradio → API 허용 |
| 보안 헤더 | HSTS, X-Content-Type-Options, X-Frame-Options |

**라우팅 규칙:**

```nginx
server {
    listen 443 ssl http2;
    server_name autofit.example.com;

    # TLS 설정
    ssl_certificate     /etc/letsencrypt/live/autofit.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/autofit.example.com/privkey.pem;
    ssl_protocols TLSv1.3;

    # 보안 헤더
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;

    # 프론트엔드 정적 파일
    location / {
        root /usr/share/nginx/html;
        try_files $uri $uri/ /index.html;

        # SPA 라우팅: 모든 경로를 index.html로 폴백
        location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff2?)$ {
            expires 30d;
            add_header Cache-Control "public, immutable";
        }
    }

    # API 프록시
    location /api/v1/ {
        proxy_pass http://backend:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # 파일 업로드 크기 제한
        client_max_body_size 50M;
    }

    # 에셋 파일 서빙 (GLB, 이미지)
    location /assets/ {
        alias /data/assets/;
        expires 1d;
        add_header Cache-Control "public";

        # CORS (브라우저에서 GLB 로드 시 필요)
        add_header Access-Control-Allow-Origin "*";
    }
}
```

### 3.2 FastAPI (백엔드 API)

| 항목 | 설명 |
|------|------|
| 역할 | REST API — 인증, 카탈로그 CRUD, 에셋 관리, 세션/통계 |
| 프레임워크 | FastAPI (Python 3.11+) |
| ORM | SQLAlchemy 2.0 + Alembic (마이그레이션) |
| 인증 | JWT (Access Token 15분, Refresh Token 7일) |
| 패키지 관리 | uv |

**API 범위 (인프라에서 담당하는 것만):**

| 엔드포인트 그룹 | 설명 | 비고 |
|----------------|------|------|
| `POST /api/v1/auth/*` | 회원가입, 로그인, 토큰 갱신 | JWT 기반 |
| `GET/POST /api/v1/garments/*` | 의류 카탈로그 CRUD | 메타데이터 + 이미지 경로 |
| `POST /api/v1/garments/{id}/images` | 상품 이미지 업로드 | 에셋 스토리지에 저장 |
| `GET/POST /api/v1/garment-sizes/*` | 사이즈별 실측 치수 관리 | 쇼핑몰 제공 데이터 적재 |
| `GET /api/v1/body-presets` | 바디 프리셋 목록 | 남녀 각 6종, 총 12종 |
| `POST /api/v1/fitting-sessions` | 피팅 세션 기록 저장 | 사용자 시착 이력 |
| `GET/POST /api/v1/fit-evaluations` | 핏 평가 결과 저장/조회 | 적합도, 핏 타입 |
| `GET /api/v1/favorites/*` | 즐겨찾기 관리 | 사용자별 |
| `GET /api/v1/admin/stats/*` | 관리 대시보드 통계 | 시착 횟수, 인기 의류 |
| `POST /api/v1/assets/upload` | Colab에서 생성된 에셋 수신 | GLB, 착장 이미지 |

**인프라에서 담당하지 않는 것:**

| 기능 | 처리 위치 | 연동 방식 |
|------|----------|----------|
| 3D 모델 생성 | Colab | Gradio API → 결과 GLB를 인프라에 업로드 |
| T-Pose 정규화 | Colab | Gradio API |
| 의류 인식/분석 | Colab | Gradio API |
| 핏 분석 + 이미지 생성 | Colab | Gradio API → 결과를 브라우저에 직접 반환 |
| AR 바디 트래킹 | 브라우저 | 서버 연산 없음 |
| 3D 렌더링 | 브라우저 | 서버 연산 없음 |

### 3.3 PostgreSQL 16 (데이터베이스)

| 항목 | 설명 |
|------|------|
| 역할 | 의류 메타데이터, 사용자, 세션, 핏 평가 등 영구 데이터 저장 |
| 버전 | PostgreSQL 16 |
| 볼륨 | Docker named volume (`pgdata`) |
| 백업 | pg_dump 일일 자동 백업 (cron) |

**저장하는 데이터:**

| 테이블 | 저장 내용 | 예상 규모 |
|--------|----------|----------|
| `users` | 사용자 계정 (이메일, 역할, 브랜드) | 수백~수천 건 |
| `user_credentials` | 이메일 인증 정보 | users와 1:1 |
| `user_body_profiles` | 사용자 신체 사이즈 (수동 입력/자동 측정) | users와 1:N |
| `brands` | 의류 브랜드 | 수십 건 |
| `garments` | 의류 상품 (이름, 카테고리, 소재, 가격) | 목표 10,000건+ |
| `garment_images` | 상품 이미지 경로 (정면/후면/측면/디테일) | 상품당 3~20장 |
| `garment_variants` | 사이즈×색상 조합 (SKU, 재고, 3D 모델 URL) | 상품당 7~21개 |
| `garment_sizes` | 사이즈별 실측 치수 (어깨, 가슴, 허리 등 cm) | 상품당 7개 |
| `body_presets` | 바디 프리셋 (남녀 각 6종) | 12건 (고정) |
| `fitting_sessions` | 피팅 세션 기록 | 증가 |
| `body_measurements` | 신체 측정 결과 (7개 치수) | 세션당 1건 |
| `fit_evaluations` | 핏 평가 결과 (적합도, 핏 타입) | 세션당 1건 |
| `favorites` | 즐겨찾기 | 사용자당 N건 |
| `tags`, `garment_tags` | 태그 기반 검색 | 상품당 N개 |

> 상세 스키마는 `docs/ERD.md` 및 `docs/dbdiagram.dbml` 참조.

### 3.4 Redis 7 (캐시)

| 항목 | 설명 |
|------|------|
| 역할 | API 응답 캐시, 세션 임시 데이터 |
| 버전 | Redis 7 |
| 용도 | 카탈로그 목록 캐시, 에셋 URL 캐시, Rate Limiting 카운터 |
| 메모리 | 256MB 이하 (의류 데이터 캐시 용도만) |

**캐시 전략:**

| 키 패턴 | TTL | 용도 |
|---------|-----|------|
| `garments:list:{category}:{page}` | 5분 | 카탈로그 목록 캐시 |
| `garments:{id}` | 10분 | 의류 상세 캐시 |
| `assets:url:{variant_id}` | 1시간 | 에셋 URL 캐시 |
| `rate_limit:{ip}` | 1분 | API Rate Limiting |
| `body_presets:all` | 24시간 | 바디 프리셋 목록 (거의 불변) |

### 3.5 에셋 스토리지 (로컬 볼륨)

| 항목 | 설명 |
|------|------|
| 역할 | 의류 이미지, 3D GLB 파일, 착장 이미지 저장 |
| 방식 | Docker named volume (`assetdata`), Nginx에서 `/assets/`로 서빙 |
| 용량 목표 | 100GB 이상 |

**디렉토리 구조 (SSD/HDD 분리):**

```
# ─── SSD (/data/) — 빠른 I/O, 자주 접근하는 활성 에셋 ───
/data/assets/
├── images/                          # 상품 이미지 썸네일/리사이즈 (서빙용)
│   └── garments/{garment_id}/
│       ├── front_001.jpg
│       ├── back_001.jpg
│       └── detail_001.jpg
│
├── garments/                        # 3D GLB 파일 (Colab에서 생성 → 업로드)
│   └── {garment_id}/
│       └── {variant_id}.glb         # Draco 압축 + KTX2 텍스처
│
├── body-presets/                    # 바디 프리셋 VRM (사전 배포)
│   ├── body_male_XS.vrm
│   ├── ...
│   └── body_female_XXL.vrm          # 총 12종
│
├── generated/                       # AI 생성 착장 이미지 (Colab에서 생성)
│   └── {session_id}/
│       ├── size_S.png
│       ├── size_M.png
│       └── size_L.png
│
└── tpose/                           # T-Pose 정규화 이미지 (Colab에서 생성)
    └── {garment_id}/
        ├── front_tpose.png
        └── back_tpose.png

# ─── HDD (/mnt/hdd/) — 대용량, 아카이브/백업 ───
/mnt/hdd/
├── archive/                         # 원본 이미지 아카이브 (고해상도 원본 보관)
│   └── garments/{garment_id}/
│       └── original_*.jpg           # 업체 업로드 원본 (최대 10MB/장)
│
├── backups/                         # DB 백업
│   ├── db_20260310_030000.sql.gz
│   └── ...                          # 30일 보관
│
└── logs/                            # 서비스 로그 보관
    ├── nginx/
    ├── backend/
    └── jenkins/
```

> **SSD ↔ HDD 흐름**: 업체가 이미지 업로드 → 원본은 HDD 아카이브에 보관 → 리사이즈/최적화된 서빙용 이미지는 SSD에 배치.
> 6TB HDD로 원본 이미지와 백업을 장기 보관할 수 있어, 에셋 용량 걱정이 없다.

**에셋 크기 기준:**

| 에셋 유형 | 크기 목표 | 비고 |
|----------|----------|------|
| 의류 GLB (모바일) | < 2MB | Draco + KTX2 압축 후 |
| 의류 GLB (데스크톱) | < 5MB | Draco + KTX2 압축 후 |
| 바디 프리셋 VRM | < 3MB | 남녀 각 6종, 총 12종 |
| 상품 이미지 | < 10MB/장 | JPEG/PNG/WEBP |
| 착장 이미지 | ~500KB/장 | 1024×768 PNG |

---

## 4. Docker Compose 구성

### 4.1 서비스 구성

```yaml
# docker-compose.yml
version: '3.8'

services:
  # ─── Nginx: 정적 서빙 + 리버스 프록시 ───
  nginx:
    image: nginx:1.25-alpine
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx/conf.d:/etc/nginx/conf.d:ro
      - ./nginx/ssl:/etc/nginx/ssl:ro
      - frontend_build:/usr/share/nginx/html:ro       # React 빌드 결과물 (SSD)
      - /data/assets:/data/assets:ro                   # 활성 에셋 (SSD)
    depends_on:
      - backend
    restart: unless-stopped

  # ─── FastAPI: 백엔드 API ───
  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile
    environment:
      - DATABASE_URL=postgresql+asyncpg://autofit:${DB_PASSWORD}@db:5432/autofit
      - REDIS_URL=redis://redis:6379/0
      - JWT_SECRET_KEY=${JWT_SECRET_KEY}
      - CORS_ORIGINS=https://autofit.example.com
    volumes:
      - /data/assets:/data/assets                      # 활성 에셋 (SSD, 읽기/쓰기)
      - /mnt/hdd/archive:/data/archive                 # 아카이브 (HDD, 읽기/쓰기)
    depends_on:
      db:
        condition: service_healthy
      redis:
        condition: service_started
    restart: unless-stopped

  # ─── PostgreSQL: 데이터베이스 ───
  db:
    image: postgres:16-alpine
    environment:
      - POSTGRES_DB=autofit
      - POSTGRES_USER=autofit
      - POSTGRES_PASSWORD=${DB_PASSWORD}
    volumes:
      - pg_data:/var/lib/postgresql/data               # DB 데이터 (SSD — 쿼리 성능)
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U autofit"]
      interval: 5s
      timeout: 5s
      retries: 5
    restart: unless-stopped

  # ─── Redis: 캐시 ───
  redis:
    image: redis:7-alpine
    command: redis-server --maxmemory 512mb --maxmemory-policy allkeys-lru
    volumes:
      - redis_data:/data                               # Redis 영속 데이터 (SSD)
    restart: unless-stopped

volumes:
  pg_data:           # PostgreSQL 데이터 (SSD)
  redis_data:        # Redis 영속 데이터 (SSD)
  frontend_build:    # React 빌드 결과물 (SSD)
```

> **볼륨 배치 전략:**
> - **SSD (`/data/`)**: PostgreSQL, Redis, 활성 에셋 (GLB, 썸네일, 바디 프리셋) — 빠른 I/O 필수
> - **HDD (`/mnt/hdd/`)**: 원본 이미지 아카이브, DB 백업, 로그 보관 — 대용량 저비용
> - RAM 16GB이므로 Redis maxmemory를 512MB로 설정 (카탈로그 캐시 여유 확보)

### 4.2 환경 변수 (.env)

```bash
# .env (Git 미추적, .gitignore에 포함)
DB_PASSWORD=<strong-random-password>
JWT_SECRET_KEY=<strong-random-secret>
```

---

## 5. Colab ↔ 인프라 연동

### 5.1 연동 구조

Colab에서 실행되는 AI 파이프라인과 인프라 간 데이터를 주고받는 방식이다.

```
┌─────────────────┐                    ┌─────────────────┐
│   인프라 서버     │                    │   Google Colab   │
│                 │                    │                 │
│  FastAPI ────── │ ── REST API ─────▶ │  Gradio API     │
│  (에셋 생성 요청) │                    │  (AI 파이프라인)  │
│                 │                    │                 │
│  FastAPI ◀───── │ ── 결과 업로드 ─── │  생성 완료 후     │
│  (GLB/이미지     │                    │  콜백 또는 폴링   │
│   수신 → 저장)   │                    │                 │
└─────────────────┘                    └─────────────────┘
```

### 5.2 에셋 생성 연동 (상품 등록 시)

업체가 상품을 등록하면, 인프라에서 Colab으로 3D 생성을 요청하고 결과를 수신한다.

```
1. 업체 → 관리 대시보드에서 상품 사진 + 치수 업로드
2. FastAPI → PostgreSQL에 메타데이터 저장 + 에셋 스토리지에 이미지 저장
3. FastAPI → 에셋 상태를 "pending"으로 설정
4. FastAPI → Colab Gradio API 호출 (이미지 URL + 치수 메타데이터 전달)
5. Colab:
   a. T-Pose 정규화 (FLUX.2 Klein 9B)
   b. Image-to-3D (TRELLIS.2 4B)
   c. 후처리 (Blender 리깅 + 데시메이션)
   d. 최적화 (Draco + KTX2)
6. Colab → FastAPI 에셋 업로드 API로 최종 GLB 전송
7. FastAPI → 에셋 스토리지에 GLB 저장 + 상태를 "ready"로 업데이트
```

**에셋 상태 추적:**

| 상태 | 설명 |
|------|------|
| `pending` | 생성 요청 대기 |
| `generating` | Colab에서 3D 모델 생성 중 |
| `rigging` | 자동 리깅 처리 중 |
| `optimizing` | Draco/KTX2 압축 중 |
| `ready` | 생성 완료, 시착 가능 |
| `failed` | 생성 실패 |

### 5.3 핏 분석 + 이미지 생성 연동 (소비자 시착 시)

소비자의 핏 분석 및 착장 이미지 생성은 Colab에서 직접 처리하고 브라우저에 반환한다.

```
1. 소비자 → React SPA에서 전신 사진 업로드 + 상품 선택
2. React SPA → Colab Gradio API 직접 호출
   (전신 사진 + 키/몸무게/성별 + 의류 사진 URL + 사이즈 차트)
3. Colab:
   a. Gate 1: 전신 사진 검증 (MediaPipe)
   b. Phase 1-B: 착장 인식 (Qwen2.5-VL)
   c. Phase 2: 신체 치수 추정
   d. Phase 3: Ease 기반 핏 분석
   e. Phase 4: FLUX.2 착장 이미지 생성
4. Colab → React SPA에 결과 직접 반환
   (사이즈별 착장 이미지 + 핏 분석 결과)
5. (선택) React SPA → FastAPI에 핏 평가 결과 저장
```

### 5.4 Colab Gradio API 엔드포인트

| 엔드포인트 | 기능 | 입력 | 출력 |
|-----------|------|------|------|
| `/convert` | T-Pose 정규화 | front_image, back_image, seed | front_tpose, back_tpose, info |
| `/generate-3d` | Image-to-3D 생성 | tpose_image, metadata | glb_file, status |
| `/fit-analysis` | 핏 분석 + 이미지 생성 | person_photo, height, weight, gender, garment_id | fit_result, images[] |

> Colab Gradio는 `share=True`로 공개 URL을 생성하여 인프라 및 브라우저에서 접근 가능.
> Colab 세션이 만료되면 Gradio URL도 무효화되므로, 프로덕션에서는 셀프호스트 GPU 서버로 전환 필요.

---

## 6. 네트워크 및 보안

### 6.1 네트워크 구성

```
인터넷
  │
  ▼
[방화벽] ── 포트 80 (→ 443 리다이렉트), 포트 443만 개방
  │
  ▼
Nginx (443)
  ├── / → React SPA (정적 파일)
  ├── /api/v1/* → FastAPI (8000, 내부 네트워크)
  └── /assets/* → 에셋 스토리지 (로컬 볼륨)

내부 네트워크 (Docker bridge):
  FastAPI (8000) ↔ PostgreSQL (5432) ↔ Redis (6379)
```

### 6.2 보안 설정

| 항목 | 설정 |
|------|------|
| HTTPS | 필수 (카메라 API 요구사항), TLS 1.3 |
| HSTS | max-age=31536000, includeSubDomains |
| CORS | 프론트엔드 도메인만 허용 |
| CSRF | Refresh Token 쿠키에 SameSite=Strict |
| Rate Limiting | 분당 60회 (Redis 카운터) |
| DB 접근 | Docker 내부 네트워크에서만 접근, 외부 포트 미개방 |
| Redis 접근 | Docker 내부 네트워크에서만 접근, 외부 포트 미개방 |
| 파일 업로드 | 확장자/MIME 검증 (이미지: JPEG/PNG/WEBP ≤ 10MB, GLB ≤ 50MB) |
| SQL Injection | SQLAlchemy ORM 사용 (매개변수화 쿼리) |
| XSS | React 자동 이스케이핑 + CSP 헤더 |

### 6.3 개인정보 보호

| 원칙 | 구현 |
|------|------|
| 카메라 영상 서버 전송 금지 | AR 처리는 전부 브라우저 클라이언트에서 수행 |
| 신체 정보 저장은 동의 기반 | 옵트인 시에만 서버 저장 |
| 로그 민감정보 마스킹 | 신체 치수, JWT 토큰 등 로그에서 마스킹 |
| 데이터 삭제 권리 | 탈퇴 시 관련 데이터 삭제/익명화 |

---

## 7. 배포 전략

### 7.1 초기 배포 (MVP)

제공받은 EC2 서버 단일 인스턴스에 Docker Compose로 배포한다.

| 항목 | 사양 |
|------|------|
| 서버 | EC2 xlarge (제공) |
| CPU | 4 vCPUs |
| RAM | 16GB |
| SSD | 320GB (OS + Docker + Jenkins + 빠른 I/O 에셋) |
| HDD | 6TB (대용량 에셋 아카이브, 백업, 로그) |
| OS | Ubuntu 22.04 LTS |
| GPU | **없음** (AI 연산은 전부 Colab에서 수행) |

**스토리지 용도 분배:**

| 스토리지 | 마운트 | 용도 | 예상 사용량 |
|---------|--------|------|-----------|
| **SSD 320GB** | `/` | OS, Docker 이미지/컨테이너, PostgreSQL 데이터, Redis, Jenkins, 프론트엔드 빌드, 활성 에셋 (자주 접근하는 GLB/이미지) | ~100~150GB |
| **HDD 6TB** | `/mnt/hdd` | 에셋 아카이브 (오래된 에셋), DB 백업, 로그 보관, 원본 상품 이미지 원본, Colab에서 수신한 대용량 파일 임시 저장 | 필요에 따라 확장 |

> **SSD vs HDD 전략**: 자주 서빙하는 에셋(GLB, 바디 프리셋, 썸네일)은 SSD에 배치하여 빠른 로딩을 보장하고, 백업/아카이브/원본 이미지는 HDD에 저장하여 대용량을 활용한다.

### 7.2 배포 절차

```bash
# 1. 서버 접속 후 Docker & Docker Compose 설치
sudo apt update && sudo apt install -y docker.io docker-compose-v2

# 2. 프로젝트 클론
git clone <repo-url> && cd autofit-v2

# 3. 환경 변수 설정
cp .env.example .env
# .env 파일에 DB_PASSWORD, JWT_SECRET_KEY 설정

# 4. 프론트엔드 빌드
cd frontend && pnpm install && pnpm build
# 빌드 결과물을 Docker 볼륨으로 복사

# 5. 서비스 시작
docker compose up -d

# 6. DB 마이그레이션
docker compose exec backend alembic upgrade head

# 7. 바디 프리셋 배포 (사전 제작된 12종 VRM)
cp assets/body-presets/*.vrm /data/assets/body-presets/

# 8. TLS 인증서 설정 (Let's Encrypt)
certbot --nginx -d autofit.example.com
```

### 7.3 모노레포 구조

프론트엔드와 백엔드를 단일 레포에서 관리한다.

```
autofit-v2/                          # 모노레포 루트
├── frontend/                        # React + R3F 프론트엔드
│   ├── src/
│   ├── package.json
│   ├── pnpm-lock.yaml
│   ├── Dockerfile
│   └── vite.config.ts
│
├── backend/                         # FastAPI 백엔드
│   ├── app/
│   ├── alembic/
│   ├── pyproject.toml
│   ├── Dockerfile
│   └── uv.lock
│
├── nginx/                           # Nginx 설정
│   └── conf.d/
│       └── default.conf
│
├── docker-compose.yml               # 전체 서비스 구성
├── docker-compose.monitoring.yml    # 모니터링 (선택)
├── Jenkinsfile                      # Jenkins 파이프라인 정의
└── .env.example                     # 환경 변수 템플릿
```

### 7.4 CI/CD (Jenkins)

Jenkins를 사용하여 모노레포 내 변경된 모듈만 선별적으로 빌드/배포한다.

#### Jenkins 서버 구성

| 항목 | 설명 |
|------|------|
| Jenkins 버전 | 2.440+ LTS |
| 설치 위치 | 배포 서버와 동일 VM 또는 별도 VM |
| 플러그인 | Pipeline, Docker Pipeline, Git, Credentials, SSH Agent |
| 트리거 | GitLab/GitHub Webhook (push to main/develop) |
| 에이전트 | 빌트인 에이전트 (단일 서버 MVP) |

#### Jenkinsfile (Declarative Pipeline)

```groovy
// Jenkinsfile
pipeline {
    agent any

    environment {
        DOCKER_REGISTRY = 'autofit'
        DEPLOY_SERVER   = credentials('deploy-server-ssh')
        DEPLOY_PATH     = '/opt/autofit'
    }

    stages {
        // ─── 1단계: 변경 감지 ───
        stage('Detect Changes') {
            steps {
                script {
                    def changes = sh(
                        script: "git diff --name-only HEAD~1 HEAD",
                        returnStdout: true
                    ).trim()

                    env.FRONTEND_CHANGED = changes.contains('frontend/') ? 'true' : 'false'
                    env.BACKEND_CHANGED  = changes.contains('backend/')  ? 'true' : 'false'
                    env.NGINX_CHANGED    = changes.contains('nginx/')    ? 'true' : 'false'
                    env.COMPOSE_CHANGED  = changes.contains('docker-compose') ? 'true' : 'false'

                    echo "Changes detected — FE: ${env.FRONTEND_CHANGED}, BE: ${env.BACKEND_CHANGED}"
                }
            }
        }

        // ─── 2단계: 프론트엔드 빌드 (변경 시만) ───
        stage('Frontend Build') {
            when {
                expression { env.FRONTEND_CHANGED == 'true' }
            }
            steps {
                dir('frontend') {
                    sh 'pnpm install --frozen-lockfile'
                    sh 'pnpm lint'
                    sh 'pnpm test -- --run'
                    sh 'pnpm build'
                }
            }
        }

        // ─── 3단계: 백엔드 테스트 (변경 시만) ───
        stage('Backend Test') {
            when {
                expression { env.BACKEND_CHANGED == 'true' }
            }
            steps {
                dir('backend') {
                    sh 'uv sync'
                    sh 'uv run ruff check .'
                    sh 'uv run pytest --tb=short -q'
                }
            }
        }

        // ─── 4단계: Docker 이미지 빌드 (변경된 서비스만) ───
        stage('Docker Build') {
            parallel {
                stage('Build Frontend Image') {
                    when {
                        expression { env.FRONTEND_CHANGED == 'true' }
                    }
                    steps {
                        sh "docker build -t ${DOCKER_REGISTRY}/frontend:${BUILD_NUMBER} ./frontend"
                        sh "docker tag ${DOCKER_REGISTRY}/frontend:${BUILD_NUMBER} ${DOCKER_REGISTRY}/frontend:latest"
                    }
                }
                stage('Build Backend Image') {
                    when {
                        expression { env.BACKEND_CHANGED == 'true' }
                    }
                    steps {
                        sh "docker build -t ${DOCKER_REGISTRY}/backend:${BUILD_NUMBER} ./backend"
                        sh "docker tag ${DOCKER_REGISTRY}/backend:${BUILD_NUMBER} ${DOCKER_REGISTRY}/backend:latest"
                    }
                }
            }
        }

        // ─── 5단계: 배포 ───
        stage('Deploy') {
            when {
                branch 'main'
                anyOf {
                    expression { env.FRONTEND_CHANGED == 'true' }
                    expression { env.BACKEND_CHANGED == 'true' }
                    expression { env.NGINX_CHANGED == 'true' }
                    expression { env.COMPOSE_CHANGED == 'true' }
                }
            }
            steps {
                sshagent(credentials: ['deploy-server-ssh']) {
                    sh """
                        ssh -o StrictHostKeyChecking=no deploy@\${DEPLOY_SERVER} << 'ENDSSH'
                            cd ${DEPLOY_PATH}
                            git pull origin main

                            # 변경된 서비스만 재시작
                            if [ "${env.FRONTEND_CHANGED}" = "true" ] || [ "${env.NGINX_CHANGED}" = "true" ]; then
                                docker compose up -d --build --no-deps nginx
                            fi
                            if [ "${env.BACKEND_CHANGED}" = "true" ]; then
                                docker compose up -d --build --no-deps backend
                                docker compose exec -T backend alembic upgrade head
                            fi
                            if [ "${env.COMPOSE_CHANGED}" = "true" ]; then
                                docker compose up -d --build
                            fi

                            docker image prune -f
                        ENDSSH
                    """
                }
            }
        }
    }

    post {
        success {
            echo "Pipeline completed successfully — Build #${BUILD_NUMBER}"
        }
        failure {
            echo "Pipeline failed — Build #${BUILD_NUMBER}"
            // 선택: Slack/이메일 알림
            // slackSend channel: '#deploy', message: "❌ 배포 실패: Build #${BUILD_NUMBER}"
        }
        always {
            cleanWs()
        }
    }
}
```

#### 모노레포 변경 감지 전략

Jenkins에서 모노레포의 변경된 모듈만 선별적으로 빌드/배포한다.

```
git diff --name-only HEAD~1 HEAD
```

| 변경 경로 | 트리거 대상 | 동작 |
|----------|-----------|------|
| `frontend/**` | 프론트엔드만 | pnpm build → Docker 이미지 → nginx 재시작 |
| `backend/**` | 백엔드만 | pytest → Docker 이미지 → backend 재시작 + DB 마이그레이션 |
| `nginx/**` | Nginx만 | nginx 컨테이너 재시작 |
| `docker-compose.yml` | 전체 | 전체 서비스 재시작 |
| `frontend/** + backend/**` | 둘 다 | 병렬 빌드 → 각각 재시작 |

#### Jenkins 설치 (배포 서버에 함께 설치하는 경우)

```bash
# Jenkins 설치 (Ubuntu 22.04)
sudo apt update
sudo apt install -y openjdk-17-jre-headless

curl -fsSL https://pkg.jenkins.io/debian-stable/jenkins.io-2023.key | \
  sudo tee /usr/share/keyrings/jenkins-keyring.asc > /dev/null

echo deb [signed-by=/usr/share/keyrings/jenkins-keyring.asc] \
  https://pkg.jenkins.io/debian-stable binary/ | \
  sudo tee /etc/apt/sources.list.d/jenkins.list > /dev/null

sudo apt update && sudo apt install -y jenkins
sudo systemctl enable --now jenkins

# Jenkins에서 Docker 사용을 위해 jenkins 유저를 docker 그룹에 추가
sudo usermod -aG docker jenkins
sudo systemctl restart jenkins
```

#### Jenkins Docker Compose로 설치하는 경우 (선택)

```yaml
# docker-compose.jenkins.yml
services:
  jenkins:
    image: jenkins/jenkins:lts-jdk17
    ports:
      - "8080:8080"       # Jenkins 웹 UI
      - "50000:50000"     # 에이전트 연결
    volumes:
      - jenkins_data:/var/jenkins_home
      - /var/run/docker.sock:/var/run/docker.sock   # Docker-in-Docker
    environment:
      - JAVA_OPTS=-Xmx512m
    restart: unless-stopped

volumes:
  jenkins_data:
```

#### Webhook 설정

| Git 서비스 | 설정 |
|-----------|------|
| GitHub | Settings → Webhooks → `http://<jenkins-ip>:8080/github-webhook/` |
| GitLab | Settings → Webhooks → `http://<jenkins-ip>:8080/project/<job-name>` |
| Gitea | Settings → Webhooks → Jenkins hook URL |

> main 브랜치 push 시 자동 트리거. develop 브랜치는 테스트만 실행하고 배포하지 않도록 `when { branch 'main' }` 조건 적용.

---

## 8. 모니터링 (선택)

MVP에서는 선택사항이며, 필요 시 추가한다.

### 8.1 Prometheus + Grafana

```yaml
# docker-compose.monitoring.yml (선택적 오버라이드)
services:
  prometheus:
    image: prom/prometheus:v2.48.0
    volumes:
      - ./monitoring/prometheus.yml:/etc/prometheus/prometheus.yml:ro
    ports:
      - "9090:9090"

  grafana:
    image: grafana/grafana:10.2.0
    volumes:
      - grafana_data:/var/lib/grafana
    ports:
      - "3000:3000"
    environment:
      - GF_SECURITY_ADMIN_PASSWORD=${GRAFANA_PASSWORD}
```

### 8.2 모니터링 지표

| 지표 | 목표 | 알림 임계치 |
|------|------|-----------|
| API 응답 시간 (p95) | < 200ms | > 500ms |
| API 에러율 | < 1% | > 5% |
| 디스크 사용률 | < 80% | > 90% |
| DB 연결 수 | < 80% of max | > 90% |
| 에셋 요청 응답 시간 | < 100ms | > 500ms |

---

## 9. 백업 및 복구

### 9.1 백업 전략

| 대상 | 방법 | 주기 | 보관 기간 |
|------|------|------|----------|
| PostgreSQL | `pg_dump` → gzip 압축 → HDD `/mnt/hdd/backups/` | 매일 03:00 | 30일 |
| 에셋 스토리지 | rsync SSD → HDD 아카이브 | 매일 04:00 | 30일 |
| Redis | 별도 백업 불필요 (캐시이므로 유실 허용) | - | - |

### 9.2 백업 스크립트

```bash
#!/bin/bash
# scripts/backup.sh — SSD 데이터를 HDD에 백업
DATE=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR=/mnt/hdd/backups

mkdir -p $BACKUP_DIR

# PostgreSQL 백업 (SSD → HDD)
docker compose exec -T db pg_dump -U autofit autofit | gzip > $BACKUP_DIR/db_$DATE.sql.gz

# 활성 에셋 백업 (SSD → HDD, 증분)
rsync -az /data/assets/ /mnt/hdd/archive/assets_mirror/

# 30일 이전 DB 백업 삭제
find $BACKUP_DIR -name "db_*.sql.gz" -mtime +30 -delete

echo "[$(date)] Backup completed: db_$DATE.sql.gz → HDD"
```

### 9.3 복구 절차

```bash
# DB 복구 (HDD → PostgreSQL)
gunzip -c /mnt/hdd/backups/db_20260310_030000.sql.gz | \
  docker compose exec -T db psql -U autofit autofit

# 에셋 복구 (HDD → SSD)
rsync -az /mnt/hdd/archive/assets_mirror/ /data/assets/
```

---

## 10. 확장성 로드맵

### 10.1 MVP (현재)

```
EC2 xlarge (4 vCPUs, 16GB RAM, 320GB SSD + 6TB HDD)
├── Nginx
├── FastAPI (단일 인스턴스)
├── PostgreSQL (SSD)
├── Redis (SSD, 512MB)
├── Jenkins
├── 활성 에셋 (SSD /data/)
└── 아카이브/백업 (HDD /mnt/hdd/)
```

- 동시 접속 100명 목표
- 의류 카탈로그 10,000건 이상
- GPU 없음 — AI는 전부 Colab
- 6TB HDD로 에셋/백업 용량 충분

### 10.2 성장 단계 (MVP 이후, 필요 시)

| 병목 | 대응 방안 |
|------|----------|
| API 부하 증가 | FastAPI 인스턴스 수평 확장 (Nginx 로드밸런싱) |
| 에셋 트래픽 증가 | CDN 도입 (CloudFront / Cloud CDN) |
| DB 부하 증가 | Read Replica 추가 |
| 에셋 용량 증가 | 오브젝트 스토리지 (S3 / GCS) 전환 |
| Colab 세션 만료 문제 | 셀프호스트 GPU 서버 (RunPod / Lambda Labs) 전환 |
| 동시 접속 1,000명+ | Kubernetes 전환 검토 |

### 10.3 Colab → 셀프호스트 전환 시점

Colab은 프로토타입/MVP 단계에서 비용 효율적이나, 다음 한계가 있다:

| Colab 한계 | 영향 | 전환 트리거 |
|-----------|------|-----------|
| 세션 만료 (최대 12시간) | Gradio URL 무효화 | 프로덕션 SLA 필요 시 |
| GPU 가용성 불확실 | 피크 타임에 GPU 할당 실패 | 안정적 서비스 필요 시 |
| 동시 요청 처리 한계 | 단일 노트북 = 단일 워커 | 동시 에셋 생성 10건+ |
| 네트워크 속도 | 대용량 GLB 업로드 지연 | 에셋 생성 빈도 높을 때 |

> **권장**: MVP에서는 Colab으로 시작하고, 프로덕션 전환 시 RunPod 또는 Lambda Labs의 A100 인스턴스를 시간 단위로 임대하여 Gradio 서빙을 유지하면 코드 변경 최소화.

---

## 11. 비용 추정 (MVP)

| 항목 | 월 비용 | 비고 |
|------|:------:|------|
| EC2 xlarge 서버 | **$0** | 제공받은 서버 (4 vCPUs, 16GB RAM, 320GB SSD, 6TB HDD) |
| Jenkins | $0 | 오픈소스, EC2 서버에 함께 설치 |
| 도메인 + TLS | $0 | Let's Encrypt (무료) |
| Google Colab Pro+ | $50 | A100 접근, 24시간 세션 |
| **합계** | **~$50/월** | 서버 제공 + GPU 없이 Colab 활용 |

> **핵심**: 서버를 제공받고, AI 연산은 Colab에서 수행하므로 인프라 비용이 거의 $0에 가깝다. Colab Pro+ 구독만 유일한 유료 항목이다.

---

## 부록 A: 인프라 체크리스트

### 배포 전 체크리스트

- [ ] Docker Compose 서비스 전체 기동 확인
- [ ] HTTPS 인증서 설정 (Let's Encrypt)
- [ ] .env 파일 민감정보 설정 (DB_PASSWORD, JWT_SECRET_KEY)
- [ ] DB 마이그레이션 완료 (Alembic upgrade head)
- [ ] 바디 프리셋 VRM 12종 배포
- [ ] Nginx 라우팅 정상 동작 확인 (/, /api/v1/*, /assets/*)
- [ ] CORS 설정 확인
- [ ] Rate Limiting 동작 확인
- [ ] 방화벽 포트 설정 (80, 443만 개방)
- [ ] 백업 cron 설정
- [ ] Colab Gradio URL 연결 확인

### 운영 체크리스트

- [ ] 일일 DB 백업 정상 실행 확인
- [ ] 디스크 사용률 모니터링 (< 80%)
- [ ] API 에러율 모니터링 (< 1%)
- [ ] Colab 세션 상태 확인 (Gradio URL 유효성)
- [ ] 에셋 스토리지 용량 확인

---

> **문서 끝**

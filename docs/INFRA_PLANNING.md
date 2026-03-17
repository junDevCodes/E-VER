# 인프라 기획서 — AutoFit v2 WebAR

> **문서 버전**: 2.1
> **작성일**: 2026-03-17 (v2.1 개정)
> **v2.0 작성일**: 2026-03-11
> **v1.0 작성일**: 2026-03-10
> **프로젝트명**: WebAR 기반 가상 의류 시착 웹 애플리케이션
> **개발 기간**: 2026.02.19 ~ 2026.04.03 (6주)
> **팀 규모**: 6명

---

## 1. 인프라 설계 원칙

### 1.1 핵심 원칙

본 인프라는 **Launch 경로에서 최소한의 역할만 수행**하도록 설계한다.

> 아래 Colab/GPU 항목은 `Post-Launch/internal` 경로 기준이며, Launch 카탈로그 시착은 사전 등록된 GLB/VRM 에셋만 사용한다.

| 역할 | 인프라 담당 | Colab 담당 |
|------|:---------:|:---------:|
| 프론트엔드 웹페이지 서빙 | **O** | - |
| 의류 데이터(사진, 사이즈 차트) 저장 | **O** | - |
| 사용자 인증/세션 관리 | **O** | - |
| REST API (카탈로그, 사용자, 세션) | **O** | - |
| AI 이미지 생성 (FLUX.2, Post-Launch/internal) | - | **O** |
| 3D 모델 생성 (TRELLIS.2, Post-Launch/internal) | - | **O** |
| T-Pose 정규화 (FLUX.2 Klein, Post-Launch/internal) | - | **O** |
| VLM 의류 분석 (Qwen2.5-VL, Post-Launch/internal) | - | **O** |
| 3D 바디 아바타 생성 (SAM 3D Body, Post-Launch/internal) | - | **O** |
| 이미지 가상 시착 + 사이즈 제어 (FLUX.2 VTON, Post-Launch/internal) | - | **O** |
| 핏 분석 파이프라인 (Post-Launch/internal) | - | **O** |
| AR 바디 트래킹 (MediaPipe) | - | 브라우저 클라이언트 |

### 1.2 설계 근거

- **Launch 경로 GPU 서버 불필요**: 카탈로그 시착은 사전 등록 에셋만 사용하므로 런타임 GPU 서버가 필요 없다
- **인프라 = 정적 서빙 + 데이터 저장소**: 프론트엔드 빌드 결과물 서빙 + 의류 메타데이터/이미지 저장
- **AR은 클라이언트 사이드**: MediaPipe, Three.js, Kalidokit 등 모든 AR 처리는 사용자 브라우저에서 실행
- **Post-Launch/internal GPU 경로 분리**: Colab 또는 전용 GPU gateway는 Launch 외부 경로로 분리하고, 생성 에셋만 검수 후 인프라에 반입한다
- **`/home/` 기반 퍼미션 관리**: 제공 서버에서 시스템 디렉토리(`/data/`, `/mnt/`, `/opt/` 등) 권한을 임의로 변경할 수 없으므로, 모든 프로젝트 데이터와 볼륨은 `/home/ubuntu/autofit/` 하위에 배치한다. 별도 HDD 없이 루트 디스크(SSD 320GB) 단일 구성으로 운영한다
- **네트워크 계층 격리**: 앱(프론트엔드 프록시), 백엔드(데이터), CI/CD, 모니터링을 각각 독립 Docker 네트워크로 분리하여 최소 권한 원칙을 적용한다

---

## 2. 인프라 구성도

### 2.1 전체 아키텍처

```
┌──────────────────────────────────────────────────────────────────┐
│                     사용자 브라우저                                │
│                                                                  │
│  ┌────────────┐  ┌──────────────┐  ┌──────────────────────────┐ │
│  │ Next.js    │  │ MediaPipe    │  │ Three.js + R3F           │ │
│  │ (카탈로그,  │  │ (바디트래킹,  │  │ (3D 렌더링, 가상 시착)    │ │
│  │  관리 대시) │  │  클라이언트)  │  │                          │ │
│  └─────┬──────┘  └──────────────┘  └──────────────────────────┘ │
│        │                                                         │
└────────┼─────────────────────────────────────────────────────────┘
         │ HTTPS
         ▼
┌──────────────────────────────────────────────────────────────────┐
│              인프라 서버 (EC2 xlarge · SSD 320GB)                  │
│                                                                  │
│  ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ app_frontend 네트워크 ─ ─ ─ ─ ─ ─ ─ ─ ┐  │
│  │ ┌─────────────────────────────────────────────────────┐   │  │
│  │ │              Nginx (단일 진입점 :80/:443)             │   │  │
│  │ │  ├── /              → Next.js 서빙                   │   │  │
│  │ │  ├── /api/v1/*      → FastAPI 프록시                 │   │  │
│  │ │  ├── /assets/*      → 에셋 파일 서빙 (GLB, 이미지)   │   │  │
│  │ │  ├── /jenkins/*     → Jenkins 프록시 (127.0.0.1:8080)│   │  │
│  │ │  └── /grafana/*     → Grafana 프록시 (127.0.0.1:3000)│   │  │
│  │ └─────────────────────────────────────────────────────┘   │  │
│  │                            │                              │  │
│  │                            ▼                              │  │
│  │ ┌──────────────────────────────────────────────────────┐  │  │
│  │ │  FastAPI (REST API) — 프론트/백엔드 네트워크 브릿지     │  │  │
│  │ │  ├ 인증  ├ 카탈로그  ├ 에셋관리  └ 통계               │  │  │
│  │ └──────────────────────────────────────────────────────┘  │  │
│  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘  │
│                            │                                     │
│  ┌ ─ ─ ─ ─ app_backend 네트워크 (internal: true) ─ ─ ─ ─ ─ ┐  │
│  │                            ▼                              │  │
│  │ ┌──────────────┐   ┌──────────────────┐                   │  │
│  │ │ PostgreSQL 16│   │    Redis 7       │                   │  │
│  │ │ 의류/사용자   │   │  (캐시/세션)      │                   │  │
│  │ │ 세션 데이터   │   │                  │                   │  │
│  │ └──────────────┘   └──────────────────┘                   │  │
│  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘  │
│                                                                  │
│  ┌ ─ ─ ─ ─ ─ ─ cicd 네트워크 (독립 매니페스트) ─ ─ ─ ─ ─ ─ ┐  │
│  │ ┌──────────────────────────────────────────────────────┐  │  │
│  │ │  Jenkins (127.0.0.1:8080) — Nginx /jenkins/ 경유     │  │  │
│  │ └──────────────────────────────────────────────────────┘  │  │
│  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘  │
│                                                                  │
│  ┌ ─ ─ ─ ─ monitoring 네트워크 (독립 매니페스트) ─ ─ ─ ─ ─ ┐  │
│  │ ┌──────────────┐   ┌──────────────────┐                   │  │
│  │ │ Prometheus   │   │  Grafana         │                   │  │
│  │ │ (메트릭 수집) │   │ (127.0.0.1:3000) │                   │  │
│  │ │              │   │ Nginx /grafana/  │                   │  │
│  │ └──────────────┘   └──────────────────┘                   │  │
│  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘  │
│                                                                  │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │  에셋 스토리지 (/home/ubuntu/autofit/data/)               │  │
│  │  ├ assets/  — 의류 이미지, 3D GLB, 바디 프리셋 (서빙용)    │  │
│  │  ├ archive/ — 원본 이미지 아카이브                         │  │
│  │  ├ backups/ — DB 백업 (14일 보관)                         │  │
│  │  └ logs/    — 서비스 로그                                 │  │
│  └──────────────────────────────────────────────────────────┘  │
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
│  │  ├── T-Pose 정규화 (FLUX.2 Klein 9B) — /convert          │   │
│  │  ├── Image-to-3D (TRELLIS.2 4B) — Gradio API            │   │
│  │  ├── 의류 인식/분석 (Qwen2.5-VL-3B)                      │   │
│  │  ├── 3D 바디 아바타 (SAM 3D Body DINOv3) — Gradio API   │   │
│  │  ├── 이미지 가상 시착 (FLUX.2 VTON) — 사이즈 제어        │   │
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
[Launch 상품 등록 흐름]
업체/운영자 → 관리 대시보드 → FastAPI → PostgreSQL (메타데이터 저장)
                                      → 에셋 스토리지 (이미지/GLB 저장)
                                      → PostgreSQL (상태: ready)

[Post-Launch/internal 자동 생성 흐름]
운영자 → 내부 GPU 파이프라인 트리거 → Colab/GPU gateway
                                     │
                                     ▼
                              생성 완료 GLB 검수
                                     │
                                     ▼
                              FastAPI → 에셋 스토리지 저장 + PostgreSQL 반영

[소비자 시착 흐름]
소비자 → Next.js → FastAPI (카탈로그 조회)
                   → Nginx /assets/* (GLB 다운로드)
                   → 브라우저에서 MediaPipe + Three.js로 AR 시착
                     (서버 연산 없음, 전부 클라이언트)

[바디 아바타 생성 흐름 — Post-Launch/internal]
운영자/소비자 → 전신 사진 업로드 → Colab SAM 3D Body Gradio API
                                        │
                                        ▼
                                 SAM 3D Body 추론 → MHR T-Pose → Blender 리깅
                                        │
                                        ▼
                                 리깅 GLB → 에셋 스토리지 or 브라우저 직접 사용

[이미지 가상 시착 + 사이즈 제어 흐름 — Post-Launch/internal]
소비자 → Next.js → Colab FLUX.2 VTON Gradio API (사진 + 의류 + 사이즈)
                          │
                          ▼
                   FLUX.2 Klein + VTON LoRA → 사이즈별 시착 이미지 생성
                          │
                          ▼
                   사이즈별 시착 PNG → 브라우저에 반환

[핏 분석 + 이미지 생성 흐름]
소비자 → Next.js → Colab Gradio API (전신 사진 + 상품 선택)
                          │
                          ▼
                   Colab에서 핏 분석 + FLUX.2 이미지 생성
                          │
                          ▼
                   결과 이미지 + 핏 데이터 → Next.js에 반환
```

---

## 3. 인프라 컴포넌트 상세

### 3.1 Nginx (정적 서빙 + 리버스 프록시)

| 항목 | 설명 |
|------|------|
| 역할 | 프론트엔드 정적 파일 서빙, API 리버스 프록시, 에셋 파일 서빙, Jenkins/Grafana 리버스 프록시 (단일 진입점) |
| 버전 | Nginx 1.25+ |
| TLS | HTTPS 필수 (카메라 API 요구사항), Let's Encrypt 또는 자체 인증서 |
| 캐싱 | GLB/이미지 에셋에 Cache-Control 헤더 설정 (`max-age=604800`, 해시 파일명 전제) |
| CORS | 프론트엔드 → API, Colab Gradio → API 허용 |

**라우팅 규칙:**

```nginx
server {
    listen 443 ssl http2;
    server_name autofit.example.com;

    # TLS 설정
    ssl_certificate     /etc/letsencrypt/live/autofit.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/autofit.example.com/privkey.pem;
    ssl_protocols TLSv1.3;

    # 프론트엔드 (Next.js 프록시)
    location / {
        proxy_pass http://frontend:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # 정적 에셋 캐싱
    location /_next/static/ {
        proxy_pass http://frontend:3000;
        expires 30d;
        add_header Cache-Control "public, immutable";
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
        expires 7d;
        add_header Cache-Control "public, max-age=604800, immutable";

        # CORS (브라우저에서 GLB 로드 시 필요)
        add_header Access-Control-Allow-Origin "*";
    }

    # ─── Jenkins 리버스 프록시 (독립 매니페스트 → 127.0.0.1:8080 경유) ───
    location /jenkins/ {
        proxy_pass http://host.docker.internal:8080/jenkins/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Jenkins WebSocket 지원 (빌드 콘솔 로그 등)
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }

    # ─── Grafana 리버스 프록시 (독립 매니페스트 → 127.0.0.1:3000 경유) ───
    location /grafana/ {
        proxy_pass http://host.docker.internal:3000/grafana/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

### 3.2 FastAPI (백엔드 API)

| 항목 | 설명 |
|------|------|
| 역할 | REST API — 인증, 카탈로그 CRUD, 3D/2D 시착 세션, 에셋 관리, 통계 |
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
| `POST /api/v1/garments/{garment_id}/variants` | 변형 + 사이즈 치수 등록 | 내부적으로 `garment_sizes` upsert |
| `GET /api/v1/body-presets` | 바디 프리셋 목록 | taxonomy 기반 representative anchor 12종 |
| `POST /api/v1/fitting-sessions` | 피팅 세션 기록 저장 | 사용자 시착 이력 |
| `GET/POST /api/v1/image-fitting-sessions*` | 2D 이미지 시착 세션 | Post-MVP experimental, private storage + signed URL |
| `GET/POST /api/v1/fit-evaluations` | 핏 평가 결과 저장/조회 | 로그인 + 동의 세션만 저장 |
| `GET /api/v1/favorites/*` | 즐겨찾기 관리 | 사용자별 |
| `GET /api/v1/stats/fitting-sessions` | 관리 대시보드 통계 | 시착 횟수, 인기 의류 |
| `POST /api/v1/assets/upload` | 운영자/내부 파이프라인 에셋 수신 | GLB, body preset, 썸네일 |

**인프라에서 담당하지 않는 것:**

| 기능 | 처리 위치 | 연동 방식 |
|------|----------|----------|
| 3D 의류 모델 생성 (TRELLIS.2) | Colab | Gradio API → 결과 GLB를 인프라에 업로드 |
| T-Pose 정규화 (FLUX.2 Klein) | Colab | Gradio API `/convert` |
| 의류 인식/분석 (Qwen2.5-VL) | Colab | Gradio API |
| 3D 바디 아바타 생성 (SAM 3D Body) | Colab | Gradio API → 리깅 GLB를 인프라에 업로드 또는 브라우저 직접 반환 |
| 이미지 가상 시착 (FLUX.2 VTON) | Colab | Gradio API → 사이즈별 시착 PNG를 브라우저에 직접 반환 |
| 핏 분석 + 이미지 생성 | Colab | Gradio API → FastAPI가 private storage 저장 후 signed URL 반환 |
| AR 바디 트래킹 | 브라우저 | 서버 연산 없음 |
| 3D 렌더링 | 브라우저 | 서버 연산 없음 |

### 3.3 PostgreSQL 16 (데이터베이스)

| 항목 | 설명 |
|------|------|
| 역할 | 의류 메타데이터, 사용자, 세션, 핏 평가 등 영구 데이터 저장 |
| 버전 | PostgreSQL 16 |
| 볼륨 | Docker named volume (`pg_data`) |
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
| `garment_attributes` | 2D 시착용 Fashionpedia 속성 캐시 | 상품당 0~1건 |
| `body_presets` | 바디 프리셋 (taxonomy 기반 representative anchor) | 12건 (초기 anchor) |
| `fitting_sessions` | 피팅 세션 기록 | 증가 |
| `image_fitting_sessions` | 2D 이미지 시착 세션 기록 | Post-MVP 증가 |
| `body_measurements` | 신체 측정 결과 (11개 치수 + measurement_method + accuracy_grade) | 세션당 1건 |
| `fit_evaluations` | 핏 평가 결과 (적합도, 핏 타입) | 세션당 1건 |
| `image_fit_analyses` | 2D Ease 기반 핏 분석 결과 | image session당 N건 |
| `favorites` | 즐겨찾기 | 사용자당 N건 |
| `tags`, `garment_tags` | 태그 기반 검색 | 상품당 N개 |

> 상세 스키마는 `docs/ERD.md` 및 `docs/dbdiagram.dbml` 참조.

### 3.4 Redis 7 (캐시)

| 항목 | 설명 |
|------|------|
| 역할 | API 응답 캐시, 세션 임시 데이터 |
| 버전 | Redis 7 |
| 용도 | 카탈로그 목록 캐시, 에셋 URL 캐시, Rate Limiting 카운터 |
| 메모리 | 512MB (maxmemory, allkeys-lru 정책) |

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
| 방식 | 호스트 바인드 마운트 (`/home/ubuntu/autofit/data/assets/`), Nginx에서 `/assets/`로 서빙 |
| 용량 목표 | ~100~150GB (SSD 320GB 단일 구성 내) |

**디렉토리 구조 (루트 디스크 단일 구성):**

> **경로 정책**: 시스템 디렉토리(`/data/`, `/mnt/`, `/opt/` 등)는 권한 제약으로 사용하지 않는다.
> 모든 프로젝트 데이터는 `/home/ubuntu/autofit/` 하위에 배치한다.
> 별도 HDD 마운트 없이 루트 디스크(SSD 320GB) 단일 구성으로 운영한다.

```
/home/ubuntu/autofit/
├── data/
│   ├── assets/                          # 활성 에셋 (Nginx에서 서빙)
│   │   ├── images/                      # 상품 이미지 썸네일/리사이즈 (서빙용)
│   │   │   └── garments/{garment_id}/
│   │   │       ├── front_001.jpg
│   │   │       ├── back_001.jpg
│   │   │       └── detail_001.jpg
│   │   │
│   │   ├── garments/                    # 3D GLB 파일 (Colab에서 생성 → 업로드)
│   │   │   └── {garment_id}/
│   │   │       └── {variant_id}.glb     # Draco 압축 + KTX2 텍스처
│   │   │
│   │   ├── body-presets/                # 바디 프리셋 VRM (사전 배포, 정적 12종)
│   │   │   ├── body_male_xs_narrow_balanced.vrm
│   │   │   ├── ...
│   │   │   └── body_female_xxl_balanced_full.vrm   # representative anchor 12종
│   │   │
│   │   ├── avatars/                     # AI 개인화 아바타 GLB (SAM 3D Body, Post-Launch)
│   │   │   └── {user_id}/
│   │   │       └── {avatar_id}.glb     # 리깅 GLB (스켈레톤 + 스키닝, 50~200KB)
│   │   │
│   │   ├── generated/                   # AI 생성 착장 이미지 (Colab에서 생성)
│   │   │   └── {session_id}/
│   │   │       ├── size_S.png
│   │   │       ├── size_M.png
│   │   │       └── size_L.png
│   │   │
│   │   └── tpose/                       # T-Pose 정규화 이미지 (Colab에서 생성)
│   │       └── {garment_id}/
│   │           ├── front_tpose.png
│   │           └── back_tpose.png
│   │
│   ├── archive/                         # 원본 이미지 아카이브
│   │   └── garments/{garment_id}/
│   │       └── original_*.jpg           # 업체 업로드 원본 (최대 10MB/장)
│   │
│   ├── backups/                         # DB 백업
│   │   ├── db_20260310_030000.sql.gz
│   │   └── ...                          # 14일 보관 (디스크 절약)
│   │
│   └── logs/                            # 서비스 로그 보관
│       ├── nginx/
│       ├── backend/
│       └── jenkins/
│
├── docker-compose.yml                   # 앱 코어
├── docker-compose.cicd.yml              # CI/CD
├── docker-compose.monitoring.yml        # 모니터링
└── .env                                 # 환경 변수
```

> **디스크 용량 관리 (320GB SSD 단일):**
> - OS + Docker 이미지/컨테이너: ~30~50GB
> - PostgreSQL + Redis: ~5~10GB
> - 활성 에셋 + 아카이브: ~100~150GB (GLB 평균 2MB × 10,000건 + 이미지)
> - DB 백업: ~5GB (14일 보관으로 단축)
> - Jenkins 워크스페이스: ~10~20GB
> - **여유**: ~90~170GB
> - 디스크 사용률 80% 초과 시 오래된 아카이브/백업 정리 필요

**에셋 크기 기준:**

| 에셋 유형 | 크기 목표 | 비고 |
|----------|----------|------|
| 의류 GLB (모바일) | < 2MB | Draco + KTX2 압축 후 |
| 의류 GLB (데스크톱) | < 5MB | Draco + KTX2 압축 후 |
| 바디 프리셋 VRM | < 3MB | taxonomy 기반 representative anchor 12종 |
| 상품 이미지 | < 10MB/장 | JPEG/PNG/WEBP |
| 착장 이미지 | ~500KB/장 | 1024×768 PNG |

---

## 4. Docker Compose 구성

### 4.1 매니페스트 분리 전략

#### Compose Profiles vs 독립 매니페스트

Docker Compose에서 서비스를 그룹화하는 방법은 두 가지이다.

| 기준 | Compose Profiles (`--profile`) | 독립 매니페스트 (별도 파일) |
|------|-------------------------------|--------------------------|
| 파일 구성 | 단일 `docker-compose.yml` + `profiles:` 키 | `docker-compose.yml`, `docker-compose.cicd.yml`, ... |
| 네트워크 격리 | 같은 파일 안의 `networks:`를 공유 — **프로파일이 달라도 같은 네트워크 풀에 속함** | 파일별 독립 `networks:` 정의 — **물리적으로 격리** |
| 시작/중지 | `docker compose --profile cicd up -d` | `docker compose -f docker-compose.cicd.yml up -d` |
| 라이프사이클 | `docker compose down`이 **모든 프로파일을 함께 내림** | 파일별 독립 `down` 가능 — 앱 재시작해도 Jenkins 무영향 |
| 볼륨 충돌 | 같은 프로젝트 이름 공유 → named volume 이름 충돌 가능 | 프로젝트 이름 분리 가능 (`-p` 또는 `name:`) |
| 적합 케이스 | 개발 환경에서 선택적 기동 (예: DB만 켜기) | **프로덕션 환경에서 역할별 완전 격리** |

**결정: 독립 매니페스트 방식 채택**

> - 프로파일은 편의 기능이지 격리 기능이 아니다. `docker compose down` 시 모든 프로파일 서비스가 함께 내려가므로, Jenkins 재시작이 앱 서비스에 영향을 줄 수 있다.
> - 독립 매니페스트는 파일별로 `networks:`를 완전히 분리할 수 있어, Jenkins가 DB 네트워크에 접근하는 것을 **구조적으로 불가능**하게 만든다.
> - CI/CD 매니페스트를 재시작(`down` → `up`)해도 앱 코어 서비스는 전혀 영향받지 않는다.

서비스를 **역할별 독립 매니페스트**로 분리하여, 각 관심사(앱, CI/CD, 모니터링)를 독립적으로 배포·재시작할 수 있도록 한다.

| 매니페스트 | 파일명 | 포함 서비스 | 네트워크 |
|-----------|--------|-----------|---------|
| **앱 코어** | `docker-compose.yml` | Nginx, FastAPI, PostgreSQL, Redis | `app_frontend`, `app_backend` |
| **CI/CD** | `docker-compose.cicd.yml` | Jenkins | `cicd` |
| **모니터링** | `docker-compose.monitoring.yml` | Prometheus, Grafana | `monitoring` |

> **분리 근거:**
> - CI/CD(Jenkins)가 DB·Redis에 접근할 이유가 없다 — 빌드/배포에만 Docker 소켓이 필요
> - 모니터링도 앱 데이터 계층과 무관 — 메트릭은 FastAPI `/metrics` 엔드포인트를 통해 수집
> - 각 매니페스트를 독립 재시작해도 다른 서비스에 영향 없음

### 4.2 네트워크 격리 설계

```
┌─ app_frontend ──────────────────────┐
│  Nginx ←→ FastAPI (프록시 통신)      │
└─────────────────────────────────────┘
        ↑ Nginx만 외부 포트(80/443) 노출
        │ FastAPI, DB, Redis는 외부 포트 미노출

┌─ app_backend ───────────────────────┐
│  FastAPI ←→ PostgreSQL              │
│  FastAPI ←→ Redis                   │
│  (데이터 계층 — 외부 접근 불가)       │
└─────────────────────────────────────┘

┌─ cicd ──────────────────────────────┐
│  Jenkins                            │
│  (Docker 소켓만 마운트, DB 접근 없음) │
└─────────────────────────────────────┘

┌─ monitoring ────────────────────────┐
│  Prometheus ←→ Grafana              │
│  (메트릭 수집 전용)                   │
└─────────────────────────────────────┘
```

> **핵심 원칙:**
> - FastAPI는 `app_frontend` + `app_backend` 두 네트워크에 모두 연결 (Nginx ↔ FastAPI ↔ DB/Redis 브릿지 역할)
> - PostgreSQL, Redis는 `app_backend`에만 연결 → Nginx, Jenkins에서 DB 직접 접근 불가
> - Jenkins는 `cicd` 네트워크에만 연결 → DB/Redis에 접근할 수 없음
> - 모니터링은 `monitoring` 네트워크에서 독립 운영

### 4.3 앱 코어 (docker-compose.yml)

```yaml
# docker-compose.yml — 앱 코어 서비스
services:
  # ─── Nginx: 정적 서빙 + 통합 리버스 프록시 ───
  #   외부에서 접근하는 유일한 진입점 (80/443)
  #   FastAPI, Jenkins, Grafana 모두 Nginx를 경유
  nginx:
    image: nginx:1.25-alpine
    ports:
      - "80:80"
      - "443:443"
    extra_hosts:
      - "host.docker.internal:host-gateway"   # 호스트 포트로 Jenkins/Grafana 프록시
    volumes:
      - ./nginx/conf.d:/etc/nginx/conf.d:ro
      - ./nginx/ssl:/etc/nginx/ssl:ro
      - frontend_build:/usr/share/nginx/html:ro
      - /home/ubuntu/autofit/data/assets:/data/assets:ro
    networks:
      - app_frontend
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
      - /home/ubuntu/autofit/data/assets:/data/assets
      - /home/ubuntu/autofit/data/archive:/data/archive
    networks:
      - app_frontend    # Nginx와 통신
      - app_backend     # DB, Redis와 통신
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
      - pg_data:/var/lib/postgresql/data
    networks:
      - app_backend     # 백엔드 전용 — Nginx, Jenkins에서 접근 불가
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
      - redis_data:/data
    networks:
      - app_backend     # 백엔드 전용
    restart: unless-stopped

networks:
  app_frontend:
    name: autofit_app_frontend
    driver: bridge
  app_backend:
    name: autofit_app_backend
    driver: bridge
    internal: true      # 외부 인터넷 접근 차단 (DB/Redis 보호)

volumes:
  pg_data:
  redis_data:
  frontend_build:
```

> **`app_backend` 네트워크의 `internal: true`:**
> - Docker의 `internal` 플래그는 해당 네트워크에서 외부(인터넷) 접근을 차단한다
> - DB, Redis는 이 네트워크에만 연결되므로 외부에서 직접 접근이 원천 불가
> - FastAPI는 `app_frontend`도 연결되어 있으므로 외부 통신 가능 (Colab API 호출 등)

### 4.4 CI/CD (docker-compose.cicd.yml)

```yaml
# docker-compose.cicd.yml — CI/CD 서비스 (독립 네트워크)
services:
  jenkins:
    image: jenkins/jenkins:lts-jdk17
    ports:
      - "127.0.0.1:8080:8080"    # 로컬호스트만 바인드 → Nginx 프록시 경유 접근
      - "127.0.0.1:50000:50000"  # 에이전트 연결 (내부용)
    volumes:
      - jenkins_data:/var/jenkins_home
      - /var/run/docker.sock:/var/run/docker.sock   # Docker 빌드용
    environment:
      - JAVA_OPTS=-Xmx512m
      - JENKINS_OPTS=--prefix=/jenkins    # 서브패스 프리픽스
    networks:
      - cicd              # DB/Redis와 격리된 독립 네트워크
    restart: unless-stopped

networks:
  cicd:
    name: autofit_cicd
    driver: bridge

volumes:
  jenkins_data:
```

> **Jenkins 네트워크 격리 + Nginx 프록시 근거:**
> - Jenkins 포트를 `127.0.0.1`에만 바인드 → 외부에서 직접 접근 불가, Nginx 프록시로만 접근
> - Jenkins는 Docker 이미지 빌드 + 배포 스크립트 실행만 담당
> - DB(PostgreSQL)나 캐시(Redis)에 접근할 필요가 전혀 없음
> - Docker 소켓(`/var/run/docker.sock`)만 마운트하여 빌드 기능 제공
> - 보안 사고 시(Jenkins 취약점 악용 등) DB 직접 접근 경로가 존재하지 않음

### 4.5 모니터링 (docker-compose.monitoring.yml)

```yaml
# docker-compose.monitoring.yml — 모니터링 서비스 (독립 네트워크)
services:
  prometheus:
    image: prom/prometheus:v2.48.0
    extra_hosts:
      - "host.docker.internal:host-gateway"   # FastAPI 메트릭 스크랩용
    volumes:
      - ./monitoring/prometheus.yml:/etc/prometheus/prometheus.yml:ro
      - prometheus_data:/prometheus
    networks:
      - monitoring
    restart: unless-stopped

  grafana:
    image: grafana/grafana:10.2.0
    ports:
      - "127.0.0.1:3000:3000"    # 로컬호스트만 바인드 → Nginx 프록시 경유 접근
    volumes:
      - grafana_data:/var/lib/grafana
    environment:
      - GF_SECURITY_ADMIN_PASSWORD=${GRAFANA_PASSWORD}
      - GF_SERVER_ROOT_URL=https://autofit.example.com/grafana/
      - GF_SERVER_SERVE_FROM_SUB_PATH=true
    networks:
      - monitoring
    depends_on:
      - prometheus
    restart: unless-stopped

networks:
  monitoring:
    name: autofit_monitoring
    driver: bridge

volumes:
  prometheus_data:
  grafana_data:
```

> **Nginx 통합 프록시 구조:**
> - Jenkins(8080), Grafana(3000)는 `127.0.0.1`에만 바인드 → 외부 직접 접근 차단
> - Nginx가 유일한 외부 진입점(80/443)으로, `/jenkins/`와 `/grafana/` 경로로 프록시
> - Prometheus는 외부 포트 미노출 (Grafana에서 내부 접근)

> **메트릭 수집 방식:**
> - Prometheus는 FastAPI의 `/metrics` 엔드포인트를 `host.docker.internal` 경유로 스크랩
> - Prometheus 설정: `targets: ['host.docker.internal:8000']`
> - 앱 코어 네트워크에 직접 연결하지 않으므로 DB/Redis 접근 경로 없음

### 4.6 개발 / 프로덕션 환경 구분

#### 환경별 매니페스트 구조

| 파일 | 역할 | 사용 환경 |
|------|------|----------|
| `docker-compose.yml` | 앱 코어 서비스 (공통 베이스) | 공통 |
| `docker-compose.override.yml` | 개발 환경 오버라이드 (자동 적용) | **개발** |
| `docker-compose.prod.yml` | 프로덕션 환경 오버라이드 | **프로덕션** |
| `docker-compose.cicd.yml` | CI/CD (독립 매니페스트) | 프로덕션 |
| `docker-compose.monitoring.yml` | 모니터링 (독립 매니페스트) | 프로덕션 (선택) |

> **Docker Compose 자동 오버라이드 규칙:**
> - `docker compose up -d`만 실행하면 `docker-compose.yml` + `docker-compose.override.yml`이 자동으로 병합된다
> - 프로덕션에서는 `-f`로 명시하여 override를 건너뛴다: `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d`

#### 개발 환경 (docker-compose.override.yml)

```yaml
# docker-compose.override.yml — 개발 환경 오버라이드 (로컬에서 자동 적용)
services:
  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile
      target: dev                          # 멀티스테이지 빌드의 dev 타겟
    volumes:
      - ./backend/app:/app/app             # 소스 코드 핫 리로드
    environment:
      - DEBUG=true
      - CORS_ORIGINS=http://localhost:3000,http://localhost:5173
    command: uv run uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

  nginx:
    ports:
      - "80:80"
      # 개발 환경에서는 TLS 미적용 (localhost)
    volumes:
      - ./nginx/conf.d/dev.conf:/etc/nginx/conf.d/default.conf:ro

  db:
    ports:
      - "127.0.0.1:5432:5432"             # 개발 시 DB 직접 접속 허용 (로컬만)

  redis:
    ports:
      - "127.0.0.1:6379:6379"             # 개발 시 Redis 직접 접속 허용 (로컬만)
```

#### 프로덕션 환경 (docker-compose.prod.yml)

```yaml
# docker-compose.prod.yml — 프로덕션 환경 오버라이드
services:
  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile
      target: prod                         # 멀티스테이지 빌드의 prod 타겟
    environment:
      - DEBUG=false
    command: uv run uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 4
    deploy:
      resources:
        limits:
          memory: 2G

  nginx:
    volumes:
      - ./nginx/conf.d/prod.conf:/etc/nginx/conf.d/default.conf:ro
      - ./nginx/ssl:/etc/nginx/ssl:ro      # TLS 인증서

  db:
    # 프로덕션에서는 외부 포트 미노출 (app_backend 네트워크에서만 접근)
    deploy:
      resources:
        limits:
          memory: 4G

  redis:
    # 프로덕션에서는 외부 포트 미노출
    deploy:
      resources:
        limits:
          memory: 512M
```

#### 환경 변수 (.env)

```bash
# .env.example (Git 추적 — 템플릿)
DB_PASSWORD=
JWT_SECRET_KEY=
GRAFANA_PASSWORD=
DEBUG=false

# .env.dev (개발 환경)
DB_PASSWORD=devpassword
JWT_SECRET_KEY=devsecret
DEBUG=true

# .env (프로덕션 — Git 미추적, .gitignore에 포함)
DB_PASSWORD=<strong-random-password>
JWT_SECRET_KEY=<strong-random-secret>
GRAFANA_PASSWORD=<strong-random-password>
DEBUG=false
```

#### 환경별 실행 명령어

```bash
# ─── 개발 환경 ───
# docker-compose.override.yml이 자동 적용됨
# 앱 코어(Nginx, FastAPI, DB, Redis)만 기동 — Jenkins/모니터링 불필요
docker compose up -d

# ─── 프로덕션 환경 ───
# override 건너뛰고 prod 오버라이드 명시 적용
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d

# CI/CD, 모니터링은 프로덕션에서만 기동
docker compose -f docker-compose.cicd.yml up -d
docker compose -f docker-compose.monitoring.yml up -d     # 선택
```

| 항목 | 개발 환경 | 프로덕션 환경 |
|------|----------|-------------|
| 기동 서비스 | **앱 코어만** (Nginx, FastAPI, DB, Redis) | 앱 코어 + CI/CD + 모니터링 |
| 소스 마운트 | O (핫 리로드) | X (이미지에 포함) |
| DB/Redis 포트 노출 | O (127.0.0.1만, 로컬 디버깅) | X |
| TLS | X (http://localhost) | O (HTTPS 필수) |
| Uvicorn 워커 | 1 (리로드 모드) | 4 |
| DEBUG | true | false |
| CORS | localhost 허용 | 프로덕션 도메인만 |
| Jenkins | **X — 불필요** | O (독립 매니페스트) |
| Prometheus / Grafana | **X — 불필요** | O (선택, 독립 매니페스트) |

> **개발 환경에서 CI/CD·모니터링을 제외하는 근거:**
> - 개발 시에는 로컬에서 직접 테스트 → Jenkins 파이프라인 불필요
> - 메트릭 수집은 프로덕션 운영 단계에서만 의미 있음
> - 불필요한 컨테이너를 띄우지 않아 로컬 자원(CPU, RAM) 절약

> **볼륨 배치 전략 (SSD 320GB 단일):**
> - **PostgreSQL, Redis**: Docker named volume (Docker 엔진이 관리)
> - **에셋/아카이브/백업/로그**: `/home/ubuntu/autofit/data/` 하위에 호스트 바인드 마운트
> - RAM 16GB이므로 Redis maxmemory를 512MB로 설정 (카탈로그 캐시 여유 확보)

### 4.7 매니페스트 운영 명령어

```bash
# ─── 개발 환경 (앱 코어만) ───
docker compose up -d                   # override.yml 자동 적용
docker compose down
docker compose logs -f backend         # 백엔드 로그 추적

# ─── 프로덕션 환경 ───
# 앱 코어 (prod 오버라이드)
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
docker compose -f docker-compose.yml -f docker-compose.prod.yml down

# CI/CD (프로덕션에서만, 앱과 독립)
docker compose -f docker-compose.cicd.yml up -d
docker compose -f docker-compose.cicd.yml down

# 모니터링 (프로덕션에서만, 앱과 독립)
docker compose -f docker-compose.monitoring.yml up -d
docker compose -f docker-compose.monitoring.yml down
```

---

## 5. Colab ↔ 인프라 연동 (Post-Launch/internal)

### 5.1 연동 구조

Colab 또는 전용 GPU gateway에서 실행되는 AI 파이프라인과 인프라 간 데이터를 주고받는 방식이다. Launch 공식 카탈로그 시착 경로에는 포함되지 않는다.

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

### 5.2 에셋 생성 연동 (Post-Launch/internal `generate-3d`)

Launch에서는 이 경로를 vendor self-service로 노출하지 않는다. 카탈로그 의류는 Launch 전에 `상품 + 이미지 + 3D 에셋`을 사전 등록하며, 아래 흐름은 Post-Launch/internal 자동 생성 참고안이다.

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
| `pending` | 이미지만 업로드됨, 생성 대기 |
| `processing` | 에셋 처리 중 |
| `ready` | 생성 완료, 시착 가능 |
| `failed` | 생성 실패 |

> DB 공개 상태값은 위 4단계로 한정한다 (`ERD.md` 기준).
> 세부 파이프라인 단계(T-Pose, TRELLIS.2, rigging, optimize)는 애플리케이션 로그/trace 필드에서만 추적한다.

### 5.3 Post-MVP 실험: 핏 분석 + 이미지 생성 연동

소비자 전신 사진 업로드 기반 핏 분석 및 착장 이미지 생성은 **Launch MVP 범위에 포함되지 않는다** (`IMAGE_PIPELINE.md` 참조).
도입 시에도 브라우저가 공개 Colab URL을 직접 호출하지 않고, 반드시 FastAPI 프록시 뒤에서만 처리한다.

```
1. 소비자 → Next.js에서 전신 사진 업로드 + 상품 선택
2. Next.js → `POST /api/v1/image-fitting-sessions` 호출
3. FastAPI → 내부 GPU gateway / Colab proxy 호출
   (전신 사진 + 키/몸무게/성별 + 의류 사진 URL + 사이즈 차트)
4. GPU runtime:
   a. Gate 1: 전신 사진 검증 (MediaPipe)
   b. Phase 1-B: 착장 인식 (Qwen2.5-VL)
   c. Phase 2: 신체 치수 추정
   d. Phase 3: Ease 기반 핏 분석
   e. Phase 4: FLUX.2 착장 이미지 생성
5. FastAPI → private storage에 사용자 사진/생성 이미지 저장
   (공개 `/assets/*` 사용 금지, object key + signed URL 정책)
6. FastAPI → PostgreSQL에 object key/분석 결과로 `image_fitting_sessions` + `image_fit_analyses` 저장
7. FastAPI → Next.js에 결과 반환
   (사이즈별 signed image URL + 핏 분석 결과 + guest viewer_token(optional))
```

### 5.4 Colab Gradio API 엔드포인트 (Post-Launch/internal)

| 엔드포인트 | 기능 | 입력 | 출력 |
|-----------|------|------|------|
| `/convert` | T-Pose 정규화 | front_image, back_image, seed | front_tpose, back_tpose, info |
| `/generate-3d` | Image-to-3D 생성 | tpose_image, metadata | glb_file, status |
| `/fit-analysis` | 핏 분석 + 이미지 생성 | person_photo, side_photo?, height, weight, gender, garment_id | fit_result, images[] (FastAPI가 signed URL로 변환) |

> `share=True` 공개 URL은 내부 데모/폐쇄형 검증에서는 허용할 수 있으나, Launch MVP의 엔드유저 경로에 노출하지 않는다.
> Colab 세션이 만료되면 Gradio URL도 무효화되므로, 외부 파일럿/프로덕션 전환 시에는 셀프호스트 GPU 서버 또는 전용 GPU gateway로 대체한다.

---

## 6. 네트워크 및 보안

### 6.1 네트워크 구성

```
인터넷
  │
  ▼
[방화벽] ── 포트 80 (→ 443 리다이렉트), 포트 443만 개방
         ※ Jenkins(8080), Grafana(3000)는 127.0.0.1 바인드 → Nginx 프록시 경유
  │
  ▼
┌─────────────────────────────────────────────────────────────┐
│  app_frontend 네트워크                                       │
│                                                             │
│  Nginx (80/443) ←→ FastAPI (8000)                           │
│  ├── / → Next.js (프록시)                                    │
│  ├── /api/v1/* → FastAPI 프록시                              │
│  └── /assets/* → 에셋 스토리지 (로컬 볼륨)                    │
└─────────────────────────────────────────────────────────────┘
                         │
                    FastAPI (브릿지)
                         │
┌─────────────────────────────────────────────────────────────┐
│  app_backend 네트워크 (internal: true — 외부 접근 차단)        │
│                                                             │
│  FastAPI (8000) ←→ PostgreSQL (5432)                        │
│                 ←→ Redis (6379)                              │
│                                                             │
│  ※ Nginx, Jenkins에서 DB/Redis 직접 접근 불가                │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│  cicd 네트워크 (독립 매니페스트: docker-compose.cicd.yml)       │
│                                                             │
│  Jenkins (127.0.0.1:8080) — Nginx /jenkins/ 경유 접근         │
│  ※ DB/Redis 네트워크와 완전 격리                              │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│  monitoring 네트워크 (독립 매니페스트: docker-compose.monitoring.yml) │
│                                                             │
│  Prometheus (내부) ←→ Grafana (127.0.0.1:3000)              │
│  ※ Grafana: Nginx /grafana/ 경유 접근                        │
│  ※ Prometheus → FastAPI 메트릭: host.docker.internal 경유    │
└─────────────────────────────────────────────────────────────┘
```

### 6.2 보안 설정

| 항목 | 설정 |
|------|------|
| HTTPS | 필수 (카메라 API 요구사항), TLS 1.3 |
| CORS | 프론트엔드 도메인만 허용 |
| CSRF | Refresh Token 쿠키에 SameSite=Strict |
| Rate Limiting | 분당 60회 (Redis 카운터) |
| DB 접근 | `app_backend` 네트워크(internal)에서만 접근, 외부 포트 미개방, Jenkins/Nginx에서 접근 불가 |
| Redis 접근 | `app_backend` 네트워크(internal)에서만 접근, 외부 포트 미개방, Jenkins/Nginx에서 접근 불가 |
| 파일 업로드 | 확장자/MIME 검증 (이미지: JPEG/PNG/WEBP ≤ 10MB, GLB ≤ 50MB) |
| SQL Injection | SQLAlchemy ORM 사용 (매개변수화 쿼리) |
| XSS | Next.js(React) 자동 이스케이핑 + CSP 헤더 |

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
| SSD | 320GB (루트 디스크 단일 구성) |
| OS | Ubuntu 22.04 LTS |
| GPU | **없음** (AI 연산은 전부 Colab에서 수행) |

**스토리지 용도 분배 (SSD 320GB 단일):**

| 용도 | 경로 | 예상 사용량 |
|------|------|-----------|
| OS + Docker 엔진 | `/` | ~30~50GB |
| 프로젝트 전체 | `/home/ubuntu/autofit/` | - |
| 활성 에셋 (GLB/이미지/VRM) | `/home/ubuntu/autofit/data/assets/` | ~100~150GB |
| 원본 이미지 아카이브 | `/home/ubuntu/autofit/data/archive/` | ~20~30GB |
| DB 백업 (14일 보관) | `/home/ubuntu/autofit/data/backups/` | ~5GB |
| 로그 보관 | `/home/ubuntu/autofit/data/logs/` | ~5GB |
| Docker 볼륨 (PG/Redis) | Docker 관리 | ~5~10GB |
| Jenkins 워크스페이스 | Docker 관리 | ~10~20GB |
| **여유** | - | **~50~140GB** |

> **디스크 관리 정책**: 별도 HDD 없이 루트 디스크만 사용하므로, DB 백업 보관 기간을 30일 → 14일로 단축하고, 디스크 사용률 80% 초과 시 오래된 아카이브/로그를 정리한다. `/home/ubuntu/` 경로만 사용하여 시스템 디렉토리 권한 문제를 회피한다.

### 7.2 배포 절차

```bash
# 1. 서버 접속 후 Docker & Docker Compose 설치
sudo apt update && sudo apt install -y docker.io docker-compose-v2
sudo usermod -aG docker $USER  # 로그아웃 후 재접속

# 2. 프로젝트 디렉토리 준비 (/home/ 하위에 배치)
mkdir -p /home/ubuntu/autofit/data/{assets,archive,backups,logs}
mkdir -p /home/ubuntu/autofit/data/assets/{images,garments,body-presets,generated,tpose}

# 3. 프로젝트 클론
cd /home/ubuntu/autofit
git clone <repo-url> .

# 4. 환경 변수 설정
cp .env.example .env
# .env 파일에 DB_PASSWORD, JWT_SECRET_KEY, GRAFANA_PASSWORD 설정

# 5. 프론트엔드 빌드
cd frontend && pnpm install && pnpm build
# 빌드 결과물을 Docker 볼륨으로 복사

# 6. 앱 코어 서비스 시작 (프로덕션 오버라이드 적용)
cd /home/ubuntu/autofit
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d

# 7. DB 마이그레이션
docker compose exec backend alembic upgrade head

# 8. 바디 프리셋 배포 (사전 제작된 representative anchor 12종 VRM)
cp assets/body-presets/*.vrm /home/ubuntu/autofit/data/assets/body-presets/

# 9. CI/CD 서비스 시작 (독립 매니페스트)
docker compose -f docker-compose.cicd.yml up -d

# 10. 모니터링 서비스 시작 (독립 매니페스트, 선택)
docker compose -f docker-compose.monitoring.yml up -d

# 11. TLS 인증서 설정 (Let's Encrypt)
certbot --nginx -d autofit.example.com
```

### 7.3 모노레포 구조

프론트엔드와 백엔드를 단일 레포에서 관리한다.

```
autofit-v2/                          # 모노레포 루트
├── frontend/                        # Next.js + R3F 프론트엔드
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
│       ├── default.conf             # 공통 라우팅 (API, 에셋, SPA)
│       ├── dev.conf                 # 개발 환경 (HMR 프록시 등)
│       └── prod.conf                # 프로덕션 환경 (TLS, Jenkins/Grafana 프록시)
│
├── monitoring/                      # 모니터링 설정
│   └── prometheus.yml
│
├── docker-compose.yml               # 앱 코어 (공통 베이스)
├── docker-compose.override.yml      # 개발 환경 오버라이드 (자동 적용)
├── docker-compose.prod.yml          # 프로덕션 환경 오버라이드
├── docker-compose.cicd.yml          # CI/CD (Jenkins — 독립 네트워크)
├── docker-compose.monitoring.yml    # 모니터링 (Prometheus + Grafana — 독립 네트워크)
├── Jenkinsfile                      # Jenkins 파이프라인 정의
├── .env.example                     # 환경 변수 템플릿
└── .env.dev                         # 개발 환경 변수
```

### 7.4 CI/CD (Jenkins)

Jenkins를 사용하여 모노레포 내 변경된 모듈만 선별적으로 빌드/배포한다.

#### Jenkins 서버 구성

| 항목 | 설명 |
|------|------|
| Jenkins 버전 | 2.440+ LTS |
| 설치 위치 | 배포 서버와 동일 VM (독립 매니페스트 `docker-compose.cicd.yml`로 격리) |
| 플러그인 | Pipeline, Docker Pipeline, Git, Credentials, SSH Agent |
| 트리거 | GitLab Webhook (push to main/develop) |
| 에이전트 | 빌트인 에이전트 (단일 서버 MVP) |

#### Jenkinsfile (Declarative Pipeline)

```groovy
// Jenkinsfile
pipeline {
    agent any

    environment {
        DOCKER_REGISTRY = 'autofit'
        DEPLOY_SERVER   = credentials('deploy-server-ssh')
        DEPLOY_PATH     = '/home/ubuntu/autofit'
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

                            # 프로덕션 오버라이드로 변경된 서비스만 재시작
                            # Jenkins/모니터링 매니페스트는 별도 라이프사이클
                            COMPOSE="docker compose -f docker-compose.yml -f docker-compose.prod.yml"

                            if [ "${env.FRONTEND_CHANGED}" = "true" ] || [ "${env.NGINX_CHANGED}" = "true" ]; then
                                \$COMPOSE up -d --build --no-deps nginx
                            fi
                            if [ "${env.BACKEND_CHANGED}" = "true" ]; then
                                \$COMPOSE up -d --build --no-deps backend
                                \$COMPOSE exec -T backend alembic upgrade head
                            fi
                            if [ "${env.COMPOSE_CHANGED}" = "true" ]; then
                                \$COMPOSE up -d --build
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

#### Jenkins 설치

Jenkins는 **독립 매니페스트(`docker-compose.cicd.yml`)** 로 Docker 컨테이너로 운영한다.
시스템에 직접 설치하지 않고 컨테이너로 관리하여, 앱 코어 서비스와 완전히 분리된 라이프사이클을 갖는다.

```bash
# Jenkins 시작 (독립 매니페스트)
cd /home/ubuntu/autofit
docker compose -f docker-compose.cicd.yml up -d

# 초기 비밀번호 확인
docker compose -f docker-compose.cicd.yml exec jenkins cat /var/jenkins_home/secrets/initialAdminPassword
```

> **네이티브 설치(apt) 대신 Docker 컨테이너를 선택한 근거:**
> - `/home/` 디렉토리 외 시스템 경로 권한 불필요 (systemd 등록, JDK 설치 불필요)
> - `docker-compose.cicd.yml`로 독립 관리 → 앱 서비스와 라이프사이클 분리
> - `cicd` 네트워크에만 연결 → DB/Redis 접근 경로 원천 차단
> - Docker 소켓 마운트로 이미지 빌드 가능 (DinD 불필요)

> **참고**: 매니페스트 정의는 Section 4.4 참조.

#### Webhook 설정

| Git 서비스 | 설정 |
|-----------|------|
| GitLab | Settings → Webhooks → `https://autofit.example.com/jenkins/project/<job-name>` |

> main 브랜치 push 시 자동 트리거. develop 브랜치는 테스트만 실행하고 배포하지 않도록 `when { branch 'main' }` 조건 적용.

---

## 8. 모니터링 (선택)

MVP에서는 선택사항이며, 필요 시 **독립 매니페스트(`docker-compose.monitoring.yml`)** 로 추가한다.
앱 코어와 완전히 분리된 네트워크(`monitoring`)에서 운영되므로, 앱 서비스에 영향을 주지 않고 독립적으로 시작/중지할 수 있다.

### 8.1 Prometheus + Grafana

매니페스트 정의는 Section 4.5 참조.

```bash
# 모니터링 시작 (앱과 독립)
docker compose -f docker-compose.monitoring.yml up -d

# 모니터링 중지 (앱 서비스에 무영향)
docker compose -f docker-compose.monitoring.yml down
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
| PostgreSQL | `pg_dump` → gzip 압축 → `/home/ubuntu/autofit/data/backups/` | 매일 03:00 | 14일 (디스크 절약) |
| 에셋 스토리지 | `/home/ubuntu/autofit/data/assets/` → 동일 디스크 내 아카이브 복사 | 매일 04:00 | 최신 1회분 |
| Redis | 별도 백업 불필요 (캐시이므로 유실 허용) | - | - |

> **루트 디스크 단일 구성 주의사항:**
> - 별도 HDD가 없으므로 백업 보관 기간을 30일 → 14일로 단축
> - 에셋 증분 백업은 동일 디스크 내이므로 디스크 장애 시 데이터 유실 위험 존재
> - 프로덕션 환경에서는 외부 스토리지(S3, GCS 등)로 원격 백업 추가 권장

### 9.2 백업 스크립트

```bash
#!/bin/bash
# scripts/backup.sh — DB 백업 + 에셋 아카이브 (루트 디스크 내)
DATE=$(date +%Y%m%d_%H%M%S)
DEPLOY_HOME=/home/ubuntu/autofit
BACKUP_DIR=$DEPLOY_HOME/data/backups
ARCHIVE_DIR=$DEPLOY_HOME/data/archive

mkdir -p $BACKUP_DIR $ARCHIVE_DIR

# PostgreSQL 백업
docker compose -f $DEPLOY_HOME/docker-compose.yml exec -T db \
  pg_dump -U autofit autofit | gzip > $BACKUP_DIR/db_$DATE.sql.gz

# 활성 에셋 아카이브 (증분 복사)
rsync -az $DEPLOY_HOME/data/assets/ $ARCHIVE_DIR/assets_mirror/

# 14일 이전 DB 백업 삭제 (디스크 절약)
find $BACKUP_DIR -name "db_*.sql.gz" -mtime +14 -delete

echo "[$(date)] Backup completed: db_$DATE.sql.gz"
```

### 9.3 복구 절차

```bash
DEPLOY_HOME=/home/ubuntu/autofit

# DB 복구
gunzip -c $DEPLOY_HOME/data/backups/db_20260310_030000.sql.gz | \
  docker compose -f $DEPLOY_HOME/docker-compose.yml exec -T db psql -U autofit autofit

# 에셋 복구 (아카이브 → 활성 에셋)
rsync -az $DEPLOY_HOME/data/archive/assets_mirror/ $DEPLOY_HOME/data/assets/
```

---

## 10. 확장성 로드맵

### 10.1 MVP (현재)

```
EC2 xlarge (4 vCPUs, 16GB RAM, 320GB SSD)
│
├─ [docker-compose.yml — app_frontend + app_backend 네트워크]
│  ├── Nginx         (app_frontend)
│  ├── FastAPI       (app_frontend + app_backend)
│  ├── PostgreSQL    (app_backend — 격리)
│  └── Redis         (app_backend — 격리)
│
├─ [docker-compose.cicd.yml — cicd 네트워크]
│  └── Jenkins       (cicd — DB 접근 불가)
│
├─ [docker-compose.monitoring.yml — monitoring 네트워크]
│  ├── Prometheus    (monitoring)
│  └── Grafana       (monitoring)
│
└─ 데이터: /home/ubuntu/autofit/data/ (에셋 + 아카이브 + 백업)
```

- 동시 접속 100명 목표
- 의류 카탈로그 10,000건 이상
- GPU 없음 — AI는 전부 Colab
- SSD 320GB 단일 — 디스크 사용률 모니터링 필수
- 네트워크 4개 계층 격리 (frontend / backend / cicd / monitoring)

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
| EC2 xlarge 서버 | **$0** | 제공받은 서버 (4 vCPUs, 16GB RAM, 320GB SSD) |
| Jenkins | $0 | 오픈소스, EC2 서버에 함께 설치 |
| 도메인 + TLS | $0 | Let's Encrypt (무료) |
| Google Colab Pro+ | $50 | A100 접근, 24시간 세션 |
| **합계** | **~$50/월** | 서버 제공 + GPU 없이 Colab 활용 |

> **핵심**: 서버를 제공받고, AI 연산은 Colab에서 수행하므로 인프라 비용이 거의 $0에 가깝다. Colab Pro+ 구독만 유일한 유료 항목이다.

---

## 부록 A: 인프라 체크리스트

### 배포 전 체크리스트

- [ ] `/home/ubuntu/autofit/data/` 디렉토리 구조 생성 확인
- [ ] 앱 코어 서비스 기동 확인 (`docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d`)
- [ ] CI/CD 서비스 기동 확인 (`docker compose -f docker-compose.cicd.yml up -d`)
- [ ] 네트워크 격리 확인 — Jenkins 컨테이너에서 DB 접근 불가 테스트
- [ ] HTTPS 인증서 설정 (Let's Encrypt)
- [ ] .env 파일 민감정보 설정 (DB_PASSWORD, JWT_SECRET_KEY, GRAFANA_PASSWORD)
- [ ] DB 마이그레이션 완료 (Alembic upgrade head)
- [ ] 바디 프리셋 VRM 12종 배포 (`/home/ubuntu/autofit/data/assets/body-presets/`)
- [ ] Nginx 라우팅 정상 동작 확인 (/, /api/v1/*, /assets/*, /jenkins/*, /grafana/*)
- [ ] CORS 설정 확인
- [ ] Rate Limiting 동작 확인
- [ ] 방화벽 포트 설정 (80, 443만 개방 — Jenkins/Grafana는 Nginx 프록시 경유)
- [ ] 백업 cron 설정
- [ ] Colab Gradio URL 연결 확인

### 운영 체크리스트

- [ ] 일일 DB 백업 정상 실행 확인
- [ ] **디스크 사용률 모니터링 (< 80%)** — SSD 320GB 단일 구성이므로 특히 중요
- [ ] 14일 이전 DB 백업 자동 삭제 확인
- [ ] API 에러율 모니터링 (< 1%)
- [ ] Colab 세션 상태 확인 (Gradio URL 유효성)
- [ ] 에셋 스토리지 용량 확인 (`du -sh /home/ubuntu/autofit/data/assets/`)

---

> **문서 끝**

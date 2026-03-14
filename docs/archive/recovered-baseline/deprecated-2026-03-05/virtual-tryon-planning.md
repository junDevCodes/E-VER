# 가상 의류 피팅 서비스 — 기술 스택 기획 문서

> 작성일: 2025.02.24  
> 팀 구성: 6인 (백엔드 1 / 프론트엔드 2 / 데이터 1 / 인프라 1 / 임베디드 비전+Flex 1)  
> 서비스 형태: B2B SaaS 우선 → B2C 확장

---

## 목차

1. [서비스 개요](#1-서비스-개요)
2. [Layer 1 — AI 파이프라인](#2-layer-1--ai-파이프라인)
3. [Layer 2 — 서비스 기술 스택](#3-layer-2--서비스-기술-스택)
4. [Layer 3 — 인프라 / 클라우드](#4-layer-3--인프라--클라우드)
5. [Layer 4 — B2B SaaS 구조](#5-layer-4--b2b-saas-구조)
6. [전체 아키텍처 흐름](#6-전체-아키텍처-흐름)
7. [실시간 근접 구현 전략](#7-실시간-근접-구현-전략)
8. [MVP 로드맵](#8-mvp-로드맵)
9. [팀별 역할 분담](#9-팀별-역할-분담)
10. [GPU 최적화 전략](#10-gpu-최적화-전략)
11. [리스크 관리](#11-리스크-관리)
12. [최종 기술 스택 확정 요약](#12-최종-기술-스택-확정-요약)

---

## 1. 서비스 개요

### 핵심 서비스
웹캠 기반 가상 의류 피팅 서비스. 사용자가 쇼핑몰에서 의류를 실시간으로 착용해볼 수 있는 AI 피팅 솔루션.

### 비즈니스 모델
- **1차 타겟**: B2B SaaS — 국내 쇼핑몰, 패션 플랫폼(무신사/지그재그), 오프라인 브랜드
- **2차 타겟**: B2C 직접 서비스, 글로벌 커머스 확장

### 배포 전략
| 채널 | 방식 | 타겟 |
|------|------|------|
| 온라인 쇼핑몰 | 브라우저 JS 위젯 SDK | MVP 우선 |
| 오프라인 매장 | Jetson Orin 키오스크 (온디바이스) | Phase 2 이후 |

---

## 2. Layer 1 — AI 파이프라인

### 1-1. 포즈 추정 ✅ 확정

**선택: MediaPipe Pose**

| 항목 | 내용 |
|------|------|
| 라이선스 | Apache 2.0 (상업 무료) |
| 키포인트 | 33개 (3D 포함) |
| 실행 환경 | 브라우저 WASM 네이티브 |
| 속도 | 30fps (모바일 포함) |

**선택 이유**
- 브라우저 네이티브 실행으로 B2B 위젯 SDK 핵심 요건 충족
- 3D 깊이 정보로 피팅 품질 향상
- 상업화 라이선스 전환 비용 없음

**비교 검토 후 제외**
- YOLO Pose: AGPL-3.0 라이선스, 키포인트 17개 부족
- DWPose: GPU 필수, 브라우저 실행 불가
- OpenPose: 상업 라이선스 유료
- MoveNet: 2D만 지원

---

### 1-2. 인체 파싱 ✅ 확정

**선택: SCHP (1차) → SAM2 fallback**

#### SCHP
| 항목 | 내용 |
|------|------|
| 라이선스 | MIT |
| 출력 | 20개 신체 파트 |
| 속도 | 0.5~1초/장 (GPU) |
| 특징 | HR-VITON, IDM-VTON 등 주요 피팅 모델 표준 전처리 |

#### SAM2 (Meta) — Fallback
| 항목 | 내용 |
|------|------|
| 라이선스 | Apache 2.0 |
| 용도 | SCHP 신뢰도 낮을 때 정밀 재처리 |
| 재사용 | 1-3 의류 세그멘테이션과 인스턴스 공유 |

**캐스케이드 구조**: SCHP 빠른 자동 파싱 → 신뢰도 낮으면 SAM2 재처리

#### 폴백 트리거 룰셋 (규칙기반 임계값 고정)

`fallback=true` 조건: 아래 규칙 중 **2개 이상** 충족

1. `R1`: 마스크 면적 비율 `<3%` 또는 `>85%`
2. `R2`: 최대 연결요소 비율 `<0.70`
3. `R3`: 경계 품질 점수 임계치 미달
4. `R4`: 핵심 파트(상의 기준 torso/arm) 누락

운영 규칙:
- 판정 로그에 `rule_hits` (`R1..R4`) 저장
- 규칙 미충족 시 SCHP 결과를 유지
- 규칙 충족 시 SAM2 재처리 후 결과 교체

---

### 1-3. 의류 세그멘테이션 ✅ 확정

**선택: rembg (1차) → SAM2 fallback**

#### rembg (u2net 기반)
| 항목 | 내용 |
|------|------|
| 라이선스 | MIT |
| 실행 | CPU 가능 (GPU 비용 없음) |
| 속도 | 0.5~1초/장 (CPU) |

#### SAM2 재사용
- 1-2에서 이미 채택한 인스턴스 재사용 → 추가 비용 없음
- 투명 소재, 복잡한 배경 등 어려운 케이스 처리

#### 폴백 트리거 룰셋 (규칙기반 임계값 고정)

의류 세그멘테이션도 인체 파싱과 동일하게 `R1~R4` 기준을 사용하며, 규칙 2개 이상 충족 시 SAM2 폴백을 수행한다.

운영 규칙:
- 결과 로그에 `component=REMBG`, `rule_hits` 저장
- 폴백 비율이 20%를 초과하면 임계값 재튜닝 점검

---

### 1-4. 가상 피팅 모델 🔄 검증 중

**현재: SwiftTry 프로토타입 테스트 중**

#### 후보군 전체 비교

| 모델 | 라이선스 | 추론 시간 | VRAM | 비고 |
|------|---------|---------|------|------|
| **SwiftTry** | BSD-3 ✅ | 미실측 | 미공개 | 🔄 프로토타입 테스트 중 |
| **FitDiT** | ⚠️ 접근 신청 필요 | 4.57초 | 6~16GB | 속도+품질 최고 균형 |
| **CatV2TON** | Apache 2.0 ✅ | 미공개 | 미공개 | 2025.02.24 발표, 이미지+비디오 통합 |
| **CatVTON** | Apache 2.0 ✅ | 5~10초 | 8GB | 직접 경험, 추론 느림 확인 |
| **HR-VITON** | MIT ✅ | 2~5초 | 8~12GB | 속도 최고, 품질 한계 |
| **IDM-VTON** | Apache 2.0 ✅ | 8~15초 | 24GB+ | VRAM 부담 큼 |
| **OOTDiffusion** | ❌ 비상업 | 10~20초 | 24GB+ | 라이선스 제외 |

#### SwiftTry 결과에 따른 분기 전략

```
✅ 성공 (품질 + 속도 모두 OK)
   → SwiftTry 확정 + 최적화 적용

⚠️ 품질 OK, 속도 문제
   → FP16 + DPM-Solver++ + TensorRT 풀 적용
   → 그래도 부족 시 FitDiT 전환

⚠️ 속도 OK, 품질 문제
   → CatV2TON 전환 (Apache 2.0 확정)

❌ 전체 실패
   → 이미지 기반 전략 전환
   → MVP: FitDiT or CatVTON + 최적화
```

#### SwiftTry 프로토타입 체크리스트

```
품질 검증
  □ 단순 패턴 의류 (무지 티셔츠) 피팅 품질
  □ 복잡한 패턴 의류 (체크, 프린트) 품질
  □ 움직임 중 시간적 일관성 (옷 떨림 여부)
  □ 포즈 급변 시 (팔 올리기 등) 대응력
  □ 조명 변화 대응력

속도 검증
  □ H200 기준 실측 추론 시간
  □ FP16 적용 후 속도 변화
  □ 프레임 처리 간격 (fps 환산)

안정성 검증
  □ 긴 시간 스트리밍 중 품질 유지
  □ 메모리 누수 여부
  □ OOM 발생 케이스 기록
```

---

### 1-5. 클라이언트 추론 엔진 ✅ 확정

**선택: MediaPipe Tasks + WebGL(PixiJS) + ONNX Runtime Web**

#### 역할별 분리 구조

| 담당 | 기술 | 역할 |
|------|------|------|
| 포즈 추정 | MediaPipe Tasks Web | 30fps 실시간, 이미 확정 |
| 의류 워핑 프리뷰 | WebGL (PixiJS) | TPS 기하 변환, 16ms 이하 |
| 커스텀 모델 | ONNX Runtime Web + WebGPU | 경량 전처리 보조, 향후 확장 |
| 서버 결과 렌더링 | WebGL 합성 레이어 | 프리뷰 → 고품질 교체 |

#### 배포 전략
- **MVP (온라인 쇼핑몰)**: 브라우저 Client 처리 우선
- **Phase 2 (오프라인 매장)**: Jetson Orin 온디바이스 확장
- **설계 원칙**: Core Pipeline 공통화, 배포 타겟만 분기

#### MVP 브라우저 지원/폴백 매트릭스 (노트북 웹캠 기준)

| 항목 | Chrome Desktop | Edge Desktop | Safari Desktop | Firefox Desktop |
|------|----------------|--------------|----------------|-----------------|
| 공식 지원 | ✅ | ✅ | ❌ (Phase 2 검토) | ❌ (Phase 2 검토) |
| 필수 WebGL2 | ✅ | ✅ | - | - |
| 필수 getUserMedia | ✅ | ✅ | - | - |
| WebGPU | 선택 | 선택 | 비공식 | 비공식 |
| ONNX WASM 폴백 | ✅ | ✅ | ✅ (비공식) | ✅ (비공식) |

정책:
- 공식 지원은 Chrome/Edge 데스크톱으로 고정
- WebGPU 미지원 시 ONNX WASM으로 자동 폴백
- 비공식 브라우저는 안내 배너 후 제한 모드로 동작

```python
# 추상화 레이어 예시
class FittingPipeline:
    def run(self, person_img, cloth_img): ...

class ServerFittingPipeline(FittingPipeline):   # 브라우저
    ...

class EdgeFittingPipeline(FittingPipeline):      # Jetson 온디바이스
    ...
```

---

## 3. Layer 2 — 서비스 기술 스택

### 2-1. 프론트엔드 ✅ 확정

**선택: Next.js + Vanilla JS SDK (Turborepo 모노레포)**

#### 3가지 독립된 결과물

| 산출물 | 기술 | 비고 |
|--------|------|------|
| B2B 대시보드 | Next.js (App Router) | 고객사 관리, 사용량 통계 |
| 임베드 위젯 SDK | Vanilla JS + Web Components | Shadow DOM 격리 |
| 랜딩 페이지 | Next.js | B2B 세일즈 페이지 |

#### Turborepo 패키지 구조

```
packages/
  ├── widget-core     # Vanilla JS 코어 (프레임워크 독립)
  ├── widget-react    # React 래퍼 (대형 플랫폼용)
  ├── widget-vue      # Vue 래퍼 (필요 시)
  └── sdk-js          # 번들 빌드 결과
```

---

### 2-2. 백엔드 ✅ 확정

**선택: FastAPI (Python)**

| 항목 | 내용 |
|------|------|
| 언어 | Python 3.10+ |
| 비동기 | asyncio 네이티브 |
| API 문서 | 자동 Swagger UI 생성 |
| WebSocket | 네이티브 지원 |
| AI 통합 | Python 동일 환경 직접 호출 |

**선택 이유**
- AI 파이프라인 전체가 Python → 단일 코드베이스 관리
- Data 포지션과 코드베이스 공유, 파이프라인 디버깅 용이
- 자동 OpenAPI 문서 → B2B 고객사 API 연동 문서 즉시 제공

**부가 구성**
- Admin UI: SQLAdmin (FastAPI 기반, Django 없이 동일 스택)

---

### 2-3. 데이터베이스 ✅ 확정

**선택: PostgreSQL + pgvector / Valkey**

#### 메인 DB — PostgreSQL + pgvector

| 항목 | 내용 |
|------|------|
| 라이선스 | PostgreSQL License (완전 무료) |
| JSON 지원 | JSONB (인덱싱 가능) |
| 벡터 검색 | pgvector 확장 (포즈 유사도 검색) |
| ORM | SQLAlchemy + asyncpg |
| 운영 | AWS RDS PostgreSQL (관리형) |
| 개발 환경 | SQLite (설정 최소화) |

#### 캐시 DB — Valkey

| 항목 | 내용 |
|------|------|
| 정의 | Redis 7.2 포크 (Linux Foundation) |
| 라이선스 | Apache 2.0 (Redis RSAL 우회) |
| Redis 호환성 | 100% API 호환 (코드 변경 없음) |
| 역할 | L1 캐시 / L2 유사 포즈 캐시 / Celery 브로커 / 인증 캐시 |

> **핵심**: Valkey는 Redis와 완전히 동일하게 사용. 라이선스만 더 안전한 Redis.

---

### 2-4. 비동기 작업 큐 ✅ 확정

**선택: Celery + Valkey + Flower**

#### 파이프라인 체이닝 구조

```python
from celery import chain

pipeline = chain(
    segmentation_task.s(image),   # rembg → SAM2
    parsing_task.s(),              # SCHP → SAM2
    fitting_task.s(cloth_image),   # SwiftTry
    notify_task.s(client_id)       # WebSocket 알림
)
pipeline.apply_async(priority=8)   # 고객사 등급별 우선순위
```

#### 우선순위 큐 설계

| 큐 | 우선순위 | 대상 |
|----|---------|------|
| gpu_high | 9 | 프리미엄 고객사 |
| gpu_normal | 5 | 일반 고객사 |
| gpu_low | 1 | 무료 POC |

---

### 2-5. 스토리지 ✅ 확정

**선택: AWS S3 + Cloudflare R2 (하이브리드)**

#### 비사용자 유래 자산 (장기 보관)

| 자산 유형 | 스토리지 | 보관 정책 |
|----------|---------|-----------|
| AI 모델 체크포인트 | AWS S3 | 버전 보관, 릴리즈 단위 관리 |
| 상품 의류 마스크(사전계산) | AWS S3 | `garment_id+image_hash+seg_model_version` 키 기준 갱신 |
| 위젯 SDK JS | Cloudflare R2 | 버전별 영구 캐시 |

#### 사용자 유래 자산 (단기/최소 보관)

| 자산 유형 | 스토리지 | 보관 정책 |
|----------|---------|-----------|
| 원본 웹캠 프레임 | 저장 금지 | 서버 메모리 처리 후 즉시 폐기 |
| 전처리 중간 산출물 | AWS S3 | TTL `24h` 자동 삭제 |
| 피팅 결과 이미지 | Cloudflare R2 | TTL 7일 (고객사 정책으로 단축 가능) |
| 품질/오류 메타데이터 | PostgreSQL/Valkey | 서비스 운영 로그 보관 정책 준수 |

보안/컴플라이언스 원칙:
- 원본 프레임 영구 저장 0건
- 저장 로그는 품질지표/처리시간/오류코드 중심
- 접근은 최소 권한 원칙 적용

### 2-6. 파이프라인 I/O 계약 ✅ 확정

**선택: 버전드 스키마 엄격검증 (`contract_version = v1`)**

검증 정책:
- 모든 worker 단계 입출력은 v1 schema validation 필수
- schema mismatch는 재시도 없이 fail-fast
- 표준 오류코드: `SCHEMA_MISMATCH`

핵심 타입:
1. `CaptureQualityResultV1`
   `stability_frames`, `kp_conf_mean`, `motion_score`, `luma_mean`, `blur_score`, `gate_pass`, `reject_reason`
2. `FallbackDecisionV1`
   `component` (`SCHP`/`REMBG`), `rule_hits` (`R1..R4`), `fallback_required`
3. `ClothMaskAssetV1`
   `garment_id`, `image_hash`, `seg_model_version`, `mask_uri`, `quality_score`, `created_at`
4. `PreprocessBundleV1`
   `contract_version`, `pose_meta`, `human_parse_uri`, `cloth_mask_uri`, `trace_id`

---

## 4. Layer 3 — 인프라 / 클라우드

### 3-1. 클라우드 플랫폼 ✅ 확정

**선택: SSAFY 제공 환경 (메인) + RunPod (학습 전용)**

| 환경 | 용도 |
|------|------|
| SSAFY EC2 (CPU) | FastAPI / Celery / DB / Nginx |
| SSAFY H200 (GPU) | AI 추론 (SwiftTry / SAM2 / SCHP) |
| RunPod A100 | 모델 파인튜닝 ($2.49/시간, 간헐적) |
| AWS S3 | 모델 체크포인트 저장 |
| Cloudflare R2 | 결과 이미지 + SDK 정적 파일 |

---

### 3-2. GPU 인프라 ✅ 확정

**선택: SSAFY H200**

#### GPU 비교 결과

| | V100S | L40S | **H200** |
|--|--|--|--|
| 총 VRAM | 32GB | 48GB | **141GB** |
| 8명 공유 시 | 4GB/인 | 6GB/인 | **17.6GB/인** |
| SwiftTry 실행 | ❌ | ❌ | **✅** |
| 전체 파이프라인 | ❌ | ❌ | **✅** |
| MIG 파티션 | ❌ | ❌ | **✅** |
| 추론 속도 | △ | ✅ | **✅ 최상** |

**H200 선택 이유**
- 유일하게 SwiftTry(14GB) 실행 가능한 환경
- MIG로 8명이 독립 파티션(17.6GB) 사용 가능
- 메모리 대역폭 4,800 GB/s (V100S 대비 4.2배)

#### VRAM 최적화 전략 (17.6GB 기준)

```
순차 처리 구조 (동시 실행 아닌 순차)

Step 1: SCHP 실행 (4GB) → 완료 후 메모리 해제
Step 2: SAM2 실행 (6GB) → 완료 후 메모리 해제
Step 3: SwiftTry FP16 (8GB) → 결과 저장

최대 동시 VRAM 사용량: ~8GB (17.6GB 내 안정적)
```

---

### 3-3. 컨테이너 오케스트레이션 ✅ 확정

**선택: Docker Compose (EC2) + Supervisor (H200)**

#### EC2 서버 구성

```yaml
# docker-compose.yml (EC2)
services:
  api:         # FastAPI
  celery_beat: # 스케줄러
  flower:      # 모니터링 UI (포트 5555)
  db:          # PostgreSQL + pgvector
  valkey:      # 캐시 + 브로커
  nginx:       # 리버스 프록시
```

#### H200 GPU 서버 구성

```yaml
# docker-compose.gpu.yml (H200)
services:
  celery_gpu_worker:
    command: celery worker -Q gpu_high,gpu_normal,gpu_low -c 1 --pool=solo
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: 1
              capabilities: [gpu]
```

#### CI/CD 파이프라인

```
GitHub Actions
  main 푸시 시
  → EC2 SSH → docker compose pull + up -d
  → H200 SSH → docker compose -f gpu pull + up -d
  → Health check → Slack 알림
```

---

### 3-4. CDN / 네트워크 ✅ 확정

**선택: Cloudflare CDN + Nginx + AWS CloudFront**

#### 트래픽 유형별 라우팅

| 트래픽 | 경로 | 비고 |
|--------|------|------|
| 위젯 SDK JS | Cloudflare R2 → CDN | 버전별 영구 캐시 |
| 피팅 결과 이미지 | R2 → Cloudflare CDN | TTL 7일, Egress 무료 |
| API 요청 | CloudFront → Nginx → FastAPI | HTTPS 보안 |
| WebSocket | EC2 Nginx → FastAPI | upgrade 헤더 필수 |

#### Nginx WebSocket 핵심 설정

```nginx
location /ws/ {
    proxy_pass http://fastapi;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 86400;
}
```

---

## 5. Layer 4 — B2B SaaS 구조

### 4-1. SDK 임베드 방식 ✅ 확정

**선택: JS 스니펫 + Shadow DOM (소규모) / NPM 패키지 (대형)**

#### 고객사 유형별 전략

| 고객사 유형 | 방식 | 도입 방법 |
|------------|------|----------|
| 소규모 국내 쇼핑몰 | JS 스니펫 + Shadow DOM | 스크립트 태그 1줄 |
| 대형 플랫폼 (무신사 등) | NPM 패키지 (React/Vue 래퍼) | npm install |

#### 위젯 삽입 예시

```html
<!-- 고객사 상품 페이지 -->
<script
  src="https://cdn.fitai.io/widget.v1.min.js"
  data-api-key="cus_live_xxxxx"
  data-product-id="{{ product.id }}"
  data-product-image="{{ product.image_url }}"
  async
></script>
```

#### 위젯 동작 흐름

```
스크립트 로드 → API Key 검증 → Shadow DOM 생성 → 피팅 버튼 삽입
     ↓
"피팅해보기" 클릭 → 웹캠 권한 → MediaPipe 시작 → WebGL 프리뷰
     ↓
포즈 안정화 감지 → FastAPI 요청 → WebSocket 대기 → 결과 교체
```

---

### 4-2. 인증 / API Key 관리 ✅ 확정

**선택: JWT (대시보드) + 자체 API Key (위젯)**

#### JWT 인증 구조

| 항목 | 설정 |
|------|------|
| Access Token | 15분 만료 |
| Refresh Token | 30일, HttpOnly Cookie |
| 라이브러리 | python-jose + passlib (bcrypt) |
| 로그아웃 | Valkey 블랙리스트 등록 |

#### API Key 네이밍 구조

```
cus_live_sk_xxxxxxxxxxxxxx  →  프로덕션 키
cus_test_sk_xxxxxxxxxxxxxx  →  테스트 키

구성: 고객사 식별자 + 환경 + Secret Key 타입 + 32자리 랜덤
```

#### Rate Limiting (Valkey Sliding Window)

| 플랜 | 일일 요청 제한 |
|------|--------------|
| Free | 100 req/일 |
| Starter | 1,000 req/일 |
| Pro | 10,000 req/일 |
| Enterprise | 무제한 (커스텀) |

#### 보안 체크리스트

- API Key 원본 DB 저장 안함 (bcrypt 해시만)
- Key 발급 시 1회만 노출 (이후 재조회 불가)
- 도메인 화이트리스트 검증
- HTTPS 전용 (Secure 플래그)
- Cloudflare DDoS 방어 기본 적용

---

### 4-3. 과금 / 사용량 추적 ✅ 확정

**선택: 수동 청구 (MVP) → Stripe + 토스페이먼츠 (Phase 2)**

#### 플랜 설계

| 플랜 | 가격 | 월 요청 | 도메인 | 지원 |
|------|------|---------|--------|------|
| Free | 무료 | 100건 | 1개 | 워터마크 포함 |
| Starter | ₩49,000/월 | 1,000건 | 3개 | 이메일 |
| Pro | ₩199,000/월 | 10,000건 | 10개 | 슬랙 + 우선 큐 |
| Enterprise | 협의 | 무제한 | 무제한 | 전담 매니저 + SLA |

#### 사용량 추적 DB 스키마 (핵심)

```sql
-- 이벤트 로그 (append-only, 월별 파티션)
CREATE TABLE usage_events (
    id          UUID,
    customer_id UUID,
    event_type  VARCHAR(50),   -- fitting_request / fitting_complete / fitting_failed
    model_used  VARCHAR(50),   -- swifttry / catvton / hr_viton
    process_ms  INTEGER,
    status      VARCHAR(20),   -- success / failed / cached
    created_at  TIMESTAMPTZ
) PARTITION BY RANGE (created_at);
```

#### 과금 전환 로드맵

```
MVP 단계
  수동 청구 (인보이스 + 계좌이체)
  → 고객사 5개 미만, 세일즈 집중

Phase 2
  Stripe Metered Billing (글로벌)
  + 토스페이먼츠 (국내 세금계산서)
  → usage_events 데이터 MVP부터 수집 중이라 연동만 추가
```

---

## 6. 전체 아키텍처 흐름

```
[상품 등록/변경 Onboarding]
  의류 이미지 업로드
   → rembg 1차 세그멘테이션
   → (R1~R4 규칙 2개 이상 충족 시) SAM2 폴백
   → ClothMaskAssetV1 저장
      (cache key: garment_id+image_hash+seg_model_version)
        ↓
[고객사 쇼핑몰 사용자]
        ↓
[Cloudflare CDN + DDoS 방어]
        ↓
[위젯 JS 로드] ← Cloudflare R2
        ↓
[브라우저 CLIENT]
  MediaPipe Pose (30fps 실시간)
  입력 품질 게이트(균형형) 통과 시 서버 트리거
  실패 시 코드별 UI 가이드(LOW_LIGHT/MOTION_BLUR/UNSTABLE_POSE)
        ↓ WebSocket / HTTPS
[AWS CloudFront → Nginx → FastAPI]
  API Key 인증 + 도메인 검증 + Rate Limit 체크
  계약 v1 schema validation
  의류 마스크 캐시 조회 (miss 시 1회 지연계산 + write-through)
  Celery 작업 큐 등록 (즉시 반환)
        ↓
[Celery Worker (EC2)]
  우선순위 큐 디스패치
  GPU 서버로 작업 전달
        ↓
[SSAFY H200 GPU Worker]
  Step 1: SCHP → (R1~R4 충족 시) SAM2 (인체 파싱)
  Step 2: SwiftTry FP16 (가상 피팅 추론)
        ↓
  결과 → Cloudflare R2 업로드
        ↓
  WebSocket → EC2 → 클라이언트 알림
        ↓
[브라우저] WebGL 프리뷰 → 고품질 결과로 교체
```

---

## 7. 실시간 근접 구현 전략

### 목표 기준

| 체감 | 목표 |
|------|------|
| 3초 이하 | "빠르다"고 느낌 |
| 5초 이하 | "기다릴 만하다" |
| 10초 이상 | "느리다" 이탈 발생 |

### Part 1. 모델 추론 속도 단축

#### 양자화

| 수준 | 속도 향상 | VRAM 절감 | 품질 손실 | 권고 |
|------|---------|---------|---------|------|
| FP16 | 1.5~2배 | 50% | 거의 없음 | ✅ 즉시 적용 |
| INT8 | 2~3배 | 75% | 소폭 | △ 품질 확인 후 |

#### Diffusion Step 감소

```
기본 50 steps → DPM-Solver++ 20 steps
  → 동일 품질, 속도 2.5배 향상

LCM (Latent Consistency Model) 적용
  → 4~8 steps만으로 수렴
  → 이론상 1~2초 달성 가능
  → 단, 파인튜닝 추가 작업 필요
```

#### TensorRT 최적화
- Diffusion UNet 기준 추가 2~4배 속도 향상
- 특정 GPU 아키텍처 종속 → 배포 환경 GPU 고정 필요

### Part 2. 파이프라인 구조로 체감 속도 단축

#### 비동기 파이프라인 + WebGL 프리뷰

```
사용자 포즈 확정
  → 즉시: WebGL 워핑 프리뷰 표시 (0 latency)
  → 백그라운드: 서버 Diffusion 추론 (3~10초)
  → 완료: 프리뷰 → 고품질 결과로 자동 교체

사용자 체감 = WebGL 프리뷰 응답 시간 (즉시)
```

#### 결과 캐싱 레이어

```
L1 캐시: 동일 의류 + 동일 포즈 → 즉시 반환 (TTL 24h)
L2 캐시: 유사 포즈 (pgvector 코사인 유사도) → 근사 결과 반환
L3 캐시: 자주 요청 의류 표준 포즈 미리 렌더링

목표 캐시 히트율: 50~70%
```

#### 포즈 안정화 트리거 (균형형 게이트 수치 고정)

| 게이트 항목 | 기준 |
|------|------|
| 안정화 프레임 수 | `N=10` 연속 프레임 |
| 키포인트 가시성 | 필수 관절 평균 신뢰도 `>=0.60` |
| 프레임 이동량 | 정규화 이동 평균 `<0.015` |
| 조도 | 평균 luma `60~200` |
| 블러 | Laplacian variance `>=80` |

동작:
1. 모든 조건 충족 시에만 서버 추론 요청 트리거
2. 조건 미충족 시 원인코드 기반 UX 가이드 출력

실패 코드 UX:
- `LOW_LIGHT`: 조명 보정 가이드
- `MOTION_BLUR`: 카메라 고정/움직임 완화 가이드
- `UNSTABLE_POSE`: 정면 자세 유지 가이드

### Part 3. 현실적 속도 목표

| 단계 | 구성 | 체감 시간 |
|------|------|---------|
| 기본 | SwiftTry FP32 | 실측 필요 |
| 1단계 | + FP16 + xFormers + DPM 20step | 3~5초 |
| 2단계 | + 캐시 + 포즈 트리거 + WebGL 프리뷰 | 체감 1~2초 |
| 3단계 | + TensorRT + LCM | 1초 이하 목표 |

---

## 8. MVP 로드맵

### Phase 1 — 프로토타입 검증 (Week 1~3)

**목표: 기술 검증 + 인프라 기반 구축**

- [ ] SwiftTry H200 환경 실측 (추론 시간 / 품질 / 안정성)
- [ ] AI 파이프라인 통합 (SCHP → rembg → SAM2 → SwiftTry Celery 체이닝)
- [ ] FP16 + xFormers 즉시 최적화 적용
- [ ] Docker Compose 환경 구성 (EC2 + H200)
- [ ] PostgreSQL + Valkey 세팅
- [ ] GitHub Actions CI/CD 기본 구성
- [ ] **피팅 모델 최종 확정 (SwiftTry 결과 기반)**

### Phase 2 — MVP 출시 (Week 4~8)

**목표: 첫 B2B 고객사 POC 진입**

- [ ] Vanilla JS 위젯 SDK 개발 (Shadow DOM + MediaPipe + WebGL)
- [ ] FastAPI API 서버 + WebSocket 구현
- [ ] JWT + API Key 인증 시스템
- [ ] Next.js B2B 대시보드 (사용량 / API Key 관리)
- [ ] Cloudflare R2 + CDN 연동
- [ ] POC 고객사 3곳 테스트 진행
- [ ] DPM-Solver++ + 포즈 안정화 트리거 + Valkey 캐시 적용

### Phase 3 — 고도화 (Week 9~16)

**목표: 유료 전환 + 실시간 최적화 + 오프라인 확장**

- [ ] Stripe Metered Billing 연동 + 토스페이먼츠
- [ ] TensorRT 최적화 적용
- [ ] LCM 파인튜닝 (4~8 steps)
- [ ] pgvector L2 유사 포즈 캐시
- [ ] NPM 패키지 (React/Vue 래퍼) 출시
- [ ] Jetson Orin 온디바이스 모듈 (오프라인 브랜드 타겟)
- [ ] CatV2TON 비디오 모델 적용 검토

---

## 9. 팀별 역할 분담

### 백엔드 (1명)
- FastAPI API 서버 구현
- JWT + API Key 인증 시스템
- WebSocket 피팅 완료 알림
- Celery 파이프라인 오케스트레이션
- PostgreSQL 스키마 설계

### 프론트엔드 (2명)
- Next.js B2B 대시보드
- Vanilla JS 위젯 SDK (Shadow DOM)
- MediaPipe 포즈 추정 클라이언트 연동
- WebGL 워핑 프리뷰 레이어 (PixiJS)
- ONNX Runtime Web 경량 추론

### 데이터 / AI (1명)
- SCHP / SAM2 / rembg 전처리 파이프라인
- SwiftTry 파인튜닝 (RunPod)
- FP16 / xFormers / TensorRT 최적화 실험
- 모델 품질 평가 및 벤치마킹
- 피팅 모델 분기 전략 실행

### 인프라 / DevOps (1명)
- Docker Compose 환경 구성 (EC2 + H200)
- Supervisor GPU Worker 관리
- GitHub Actions CI/CD 파이프라인
- Cloudflare R2 + CDN + Nginx 설정
- 모니터링 (Flower + CloudWatch Logs + Slack 알림)

### 임베디드 비전 + Flex (1명)
- SwiftTry 프로토타입 검증 총괄
- H200 최적화 실험 (FP16 → TensorRT → LCM)
- 기술 스택 설계 총괄
- Phase 3: Jetson Orin 온디바이스 파이프라인
- 팀 기술 의사결정 지원

---

## 10. GPU 최적화 전략

### 즉시 적용 (Day 1~3) — 2~3배 향상

```python
# 1. FP16 변환
model = model.half()

# 2. xFormers Attention 최적화
pipe.enable_xformers_memory_efficient_attention()

# 3. DPM-Solver++ 스케줄러 교체
from diffusers import DPMSolverMultistepScheduler
pipe.scheduler = DPMSolverMultistepScheduler.from_config(
    pipe.scheduler.config
)
# 50 steps → 20 steps로 감소

# 4. 모델 GPU 상주 워밍업
class ModelManager:
    _models = {}
    @classmethod
    def get_model(cls, name):
        if name not in cls._models:
            cls._models[name] = load_model(name)
        return cls._models[name]
```

### 단기 적용 (Week 1~2) — 체감 1~2초 목표

- 포즈 안정화 트리거 (불필요한 추론 80% 제거)
- Valkey L1 결과 캐시 (TTL 24시간)
- WebGL 저화질 프리뷰 레이어
- 512×384 저해상도 빠른 프리뷰 → 1024×768 고화질 교체

### 중기 적용 (Week 3~6) — 고품질 1초 이하

- TensorRT 엔진 빌드 (+40% 향상)
- LCM 파인튜닝 (4~8 steps, 5배 향상)
- pgvector 유사 포즈 L2 캐시
- 배치 사이즈 최적화

---

## 11. 리스크 관리

| 리스크 | 수준 | 대응 전략 |
|--------|------|---------|
| SwiftTry 프로토타입 실패 | 🔴 HIGH | FitDiT 라이선스 확인 → CatV2TON 전환. HR-VITON fallback 유지 |
| H200 17.6GB 파티션 OOM | 🔴 HIGH | MIG 파티션 설정 SSAFY 요청. SAM2-tiny + 순차 처리 |
| FitDiT 라이선스 불가 | 🟡 MID | CatV2TON (Apache 2.0) 즉시 전환. HR-VITON (MIT) 속도 우선 |
| WebGPU Safari 미지원 | 🟡 MID | WebGL 폴백 레이어 필수 병행. ONNX WASM 백엔드 대체 |
| 개인정보/원본 프레임 보관 리스크 | 🟡 MID | 원본 프레임 미보관 원칙 고정. 사용자 유래 중간 산출물 TTL 24h 자동 삭제 |
| 고객사 CSP 차단 | 🟡 MID | 화이트리스트 가이드 제공. SRI 해시 + CNAME 프록시 |
| B2B 세일즈 초기 지연 | 🟢 LOW | Free POC 플랜으로 진입 장벽 최소화. 3곳 POC → 1곳 유료 전환 목표 |

### PENDING 작업

- [ ] FitDiT Hugging Face 접근 신청 → 상업 라이선스 조건 확인
- [ ] CatV2TON 실제 추론 속도 공개 시 재평가
- [ ] SwiftTry 프로토타입 결과 → 1-4 피팅 모델 최종 확정
- [ ] H200 MIG 파티션 설정 SSAFY 관리자 협의

---

## 12. 최종 기술 스택 확정 요약

| 레이어 | 항목 | 확정 기술 | 상태 |
|--------|------|----------|------|
| 1-1 | 포즈 추정 | MediaPipe Pose | ✅ 확정 |
| 1-2 | 인체 파싱 | SCHP → SAM2 | ✅ 확정 |
| 1-3 | 의류 세그멘테이션 | rembg → SAM2 | ✅ 확정 |
| 1-4 | 가상 피팅 모델 | SwiftTry | 🔄 검증 중 |
| 1-5 | 클라이언트 추론 | MediaPipe + WebGL + ONNX | ✅ 확정 (Chrome/Edge MVP) |
| 1-6 | 입력 품질 게이트 | 균형형 수치 게이트 (N=10, kp>=0.60, motion<0.015, luma 60~200, blur>=80) | ✅ 확정 |
| 2-1 | 프론트엔드 | Next.js + Vanilla JS SDK (Turborepo) | ✅ 확정 |
| 2-2 | 백엔드 | FastAPI (Python) | ✅ 확정 |
| 2-3 | 데이터베이스 | PostgreSQL + pgvector / Valkey | ✅ 확정 |
| 2-4 | 작업 큐 | Celery + Valkey + Flower | ✅ 확정 |
| 2-5 | 스토리지 | AWS S3 + Cloudflare R2 (사용자/비사용자 유래 분리 정책) | ✅ 확정 |
| 2-6 | 파이프라인 계약 | 버전드 schema validation (`contract_version=v1`) | ✅ 확정 |
| 3-1 | 클라우드 | SSAFY EC2/H200 + RunPod | ✅ 확정 |
| 3-2 | GPU | SSAFY H200 (MIG 17.6GB/인) | ✅ 확정 |
| 3-3 | 컨테이너 | Docker Compose + Supervisor | ✅ 확정 |
| 3-4 | CDN/네트워크 | Cloudflare CDN + Nginx + CloudFront | ✅ 확정 |
| 4-1 | SDK 임베드 | JS 스니펫 + Shadow DOM / NPM 패키지 | ✅ 확정 |
| 4-2 | 인증 | JWT + 자체 API Key + Valkey 캐시 | ✅ 확정 |
| 4-3 | 과금 | 수동 청구 → Stripe + 토스페이먼츠 | ✅ 확정 |
| 4-4 | 개인정보 정책 | 원본 웹캠 프레임 미보관 + 사용자 유래 중간 산출물 TTL 24h | ✅ 확정 |

---

*Virtual Try-On Service Technical Planning Document · v1.0 · 2025.02.24*

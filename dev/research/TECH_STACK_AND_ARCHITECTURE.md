# 기술 스택 및 아키텍처 결정 근거 문서 (v2.0 — WebAR)

> **문서 버전**: 2.0
> **최종 갱신**: 2026-02-28
> **작성 기준**: 순수 엔지니어링 관점 — 라이선스, 성능, 생태계, 팀 역량

---

## 1. 개요

### 1.1 v1 → v2 전환 배경

v1(매장 미러)은 NVIDIA GPU가 장착된 전용 디바이스를 전제로 설계되었다.
TensorRT, CUDA-GL interop, Warp XPBD 등 네이티브 GPU 스택에 의존하여
고성능을 달성했으나, 다음 한계가 명확했다.

| 항목 | v1 매장 미러 | v2 WebAR |
|------|-------------|----------|
| 배포 단위 | 매장별 전용 디바이스 | 브라우저 URL 접속 |
| 하드웨어 의존 | NVIDIA GPU 필수 | GPU 없어도 동작 |
| 사용자 접근성 | 매장 방문 필수 | 온라인 어디서나 |
| 유지보수 | 매장별 원격 관리 | 서버 배포 1회 |
| 확장성 | 디바이스 수 = 매장 수 | 동시 접속 무제한 |

**결론**: 온라인 의류 쇼핑몰 연동을 목표로, 브라우저 기반 WebAR로 전환한다.

### 1.2 기술 선정 기준

1. **라이선스**: MIT/Apache 2.0 우선, AGPL/상업용 라이선스 제외
2. **성능**: 모바일 30fps 이상 렌더링 + 트래킹 동시 달성
3. **생태계**: npm 주간 다운로드 수, GitHub 스타, 문서 품질, 커뮤니티 활성도
4. **팀 역량**: React/TypeScript 경험 활용 극대화

---

## 2. 기술 스택 상세

### 2.1 3D 렌더링: Three.js + react-three-fiber (R3F)

**선정 근거**:
- WebGL 2.0 기본 지원 + WebGPU renderer 공식 개발 중
- React 컴포넌트 모델과 완벽 통합 (선언적 씬 그래프)
- 가상 시착 오픈소스 레퍼런스 최다 (Shopify AR, Snap AR 등 참조)
- npm 주간 다운로드 200만+ (2026년 2월 기준)
- glTF/GLB 네이티브 로더, Draco/KTX2 확장 지원

**대안 비교**:

| 라이브러리 | 장점 | 탈락 사유 |
|-----------|------|----------|
| Babylon.js | PBR 품질 우수, WebGPU 지원 | 번들 크기 1.5MB+(gzip), React 통합 비공식 |
| PlayCanvas | 에디터 내장, 모바일 최적화 | SaaS 종속(에디터), 자체 호스팅 제한 |
| A-Frame | 선언적 HTML 태그 | 대규모 씬 성능 제한, 커스텀 셰이더 어려움 |

**라이선스**: MIT

---

### 2.2 Body Tracking: MediaPipe Pose Landmarker (Heavy)

**선정 근거**:
- 33개 키포인트 + 3D 좌표(x, y, z) + 월드 좌표(미터 단위)
- 모바일 30~60fps, 데스크톱 60fps 안정
- 브라우저 네이티브 실행 (WASM + WebGL delegate)
- Google 공식 지원, 장기 유지보수 보장

**대안 비교**:

| 라이브러리 | 키포인트 | 3D 지원 | FPS(모바일) | 라이선스 | 탈락 사유 |
|-----------|---------|---------|------------|---------|----------|
| MediaPipe Heavy | 33 | O (월드 좌표) | 30-60 | Apache 2.0 | **채택** |
| TF.js MoveNet | 17 | X (2D만) | 30-50 | Apache 2.0 | 3D 미지원, 키포인트 부족 |
| OpenPose | 25 | O | N/A(웹 미지원) | AGPL | 라이선스 불가, 웹 미지원 |
| BodyPix | 17 | X | 15-25 | Apache 2.0 | 성능 부족, 단종 예정 |

**라이선스**: Apache 2.0

---

### 2.3 포즈→본 매핑: Kalidokit

**선정 근거**:
- MediaPipe 33 키포인트 랜드마크 → Three.js 본 회전값(쿼터니언/오일러) 자동 변환
- 상반신/하반신/얼굴 회전 모두 지원
- 소스 350줄 미만, 의존성 제로 — 필요 시 포크 후 커스텀 용이
- VTuber/바디 트래킹 분야에서 검증된 정확도

**라이선스**: MIT

---

### 2.4 Cloth Simulation: 우선순위 기반 계층화

> 상세 설계는 `docs/CLOTH_SIMULATION.md` 참조

**우선순위 계층**:

| 우선순위 | 방식 | 설명 |
|---------|------|------|
| **P0 (MVP)** | SkinnedMesh 본 바인딩 | Kalidokit 본 회전으로 의류 SkinnedMesh 변형, VRM 아바타 본 구조에 의류 바인딩 |
| **P1** | Normal Map Animation | 관절 각도 → 주름 노멀맵 블렌딩, 시각 품질 보완 |
| **P2** | VAT 프리베이크 | Blender cloth sim → glTF VAT, 물리 연산 제로 |
| **P3 (스코프 아웃)** | 런타임 물리 (WebGPU XPBD) | 6주 6명 팀에서 구현 비현실적, 도전 과제로 분류 |

**선정 근거**:
- SkinnedMesh 본 바인딩만으로도 시착 경험의 80%를 달성 가능
- Normal Map으로 주름 디테일을 보완하면 충분한 시각 품질 확보
- 런타임 물리는 MVP 범위 밖으로 분류하여 개발 리스크 제거

---

### 2.5 물리 엔진: Rapier.js (@react-three/rapier)

**선정 근거**:
- Rust WASM 네이티브 빌드로 Ammo.js 대비 2~3배 빠른 성능
- TypeScript 타입 정의 내장, R3F 공식 통합 (@react-three/rapier)
- 충돌 감지(의류-바디 관통 방지) + 강체 물리(액세서리) 용도
- Cloth sim을 SkinnedMesh+Normal Map+VAT로 대체하므로 SoftBody 불필요

**대안 비교**:

| 라이브러리 | 장점 | 단점 | 비고 |
|-----------|------|------|------|
| **Rapier.js** | Rust WASM 네이티브, 빠르고 가벼움, TS 타입 내장, R3F 공식 통합 | SoftBody 미지원 | **채택** |
| Ammo.js | C++ Bullet 포팅, SoftBody(btSoftBody) 지원 | 무거움(1MB+ WASM), API 혼란(C++ 직접 매핑), TS 타입 미흡 | SoftBody 불필요하므로 탈락 |
| Cannon-es | 경량, TS 지원 | 기능 부족, 유지보수 불안정 | 생태계 부족 |

**라이선스**: MIT (Apache 2.0 dual)

---

### 2.6 아바타: three-vrm + VRM

**선정 근거**:
- VRM 포맷은 일본 pixiv에서 유지보수하는 3D 아바타 표준 (glTF 확장)
- Kalidokit과 네이티브 호환 — VRM 본 구조(VRMHumanoid)가 Kalidokit 출력과 직접 매핑
- 풀바디 리깅 + 표정(BlendShape) + 시선(LookAt) 내장
- three-vrm은 Three.js 공식 생태계, R3F에서 바로 사용 가능
- VTuber 분야에서 검증된 안정성 (Wawa Sensei 튜토리얼 등 레퍼런스 다수)

**라이선스**: MIT

---

### 2.7 프론트엔드

| 항목 | 선택 | 근거 |
|------|------|------|
| 프레임워크 | React 18 | 팀 전원 경험 보유, R3F 통합 |
| 언어 | TypeScript (strict) | 타입 안전성, 3D 좌표/본 타입 필수 |
| 빌드 | Vite | HMR 속도, ESM 네이티브 |
| 상태 관리 | Zustand | 경량, 3D 씬 상태 연동 용이 |
| 스타일 | Tailwind CSS | 유틸리티 퍼스트, 반응형 |
| 3D | Three.js + R3F + drei | 씬 그래프 선언적 관리 |
| UI 컴포넌트 | Shadcn/ui | 커스텀 용이, Tailwind 기반 |

---

### 2.8 백엔드

| 항목 | 선택 | 근거 |
|------|------|------|
| 프레임워크 | FastAPI | async 네이티브, OpenAPI 자동 생성 |
| ORM | SQLAlchemy 2.0 + Alembic | async 세션, 마이그레이션 관리 |
| 인증 | JWT (python-jose + passlib) | 무상태 인증, 프론트엔드 호환 |
| 캐시/Pub-Sub | Redis 7 | 에셋 메타 캐시, 세션 이벤트 |

---

### 2.9 데이터베이스

| 항목 | 선택 | 근거 |
|------|------|------|
| RDBMS | PostgreSQL 16 | 의류 카탈로그, 피팅 세션, JSON 필드 |
| 캐시 | Redis 7 | 에셋 URL 캐시, 세션 임시 데이터 |

---

### 2.10 3D 에셋 포맷

| 항목 | 선택 | 근거 |
|------|------|------|
| 메쉬 | glTF 2.0 / GLB | 웹 3D 표준, Three.js 네이티브 지원 |
| 압축 | Draco | 메쉬 크기 80~90% 감소 |
| 텍스처 | KTX2 (Basis Universal) | GPU 직접 디코딩, 메모리 75% 절약 |
| 리깅 | glTF 스킨 + 본 | 표준 리깅, Mixamo 호환 |

---

### 2.11 패키지 관리

| 영역 | 도구 | 근거 |
|------|------|------|
| Python (BE) | uv | pip 대비 10~100배 빠른 설치 |
| Node.js (FE) | pnpm | 디스크 효율적, 엄격한 의존성 |

---

### 2.12 테스트

| 영역 | 도구 | 근거 |
|------|------|------|
| BE 단위/BDD | pytest + pytest-bdd | Given/When/Then 시나리오 |
| FE 단위 | Vitest | Vite 네이티브, Jest 호환 |
| FE E2E | Playwright | 크로스 브라우저, WebGL 캔버스 캡처 |
| 3D 시각 회귀 | Playwright + 스크린샷 비교 | 렌더링 결과 픽셀 비교 |

---

### 2.13 인프라

| 항목 | 선택 | 근거 |
|------|------|------|
| 컨테이너 | Docker Compose | BE + DB + Redis 통합 |
| 정적 서빙 | Nginx | FE 빌드 결과물 + 리버스 프록시 |
| 모니터링 | Prometheus + Grafana | API 레이턴시, 에셋 로드 시간 |
| CI/CD | GitHub Actions | PR 자동 테스트, 빌드, 배포 |

---

## 3. 아키텍처 다이어그램

### 3.1 전체 데이터 플로우

```
┌─────────────────────────────────────────────────────────────────────┐
│                        브라우저 (React + R3F)                        │
│                                                                     │
│  ┌──────────┐    ┌───────────┐    ┌───────────┐    ┌─────────────┐ │
│  │ 웹캠     │───▶│ MediaPipe │───▶│ Kalidokit │───▶│ Three.js    │ │
│  │ (Camera  │    │ Pose      │    │ 포즈→본   │    │ 본 리깅     │ │
│  │  API)    │    │ Landmarker│    │ 매핑      │    │ + 렌더링    │ │
│  └──────────┘    └───────────┘    └───────────┘    └──────┬──────┘ │
│                                                           │        │
│  ┌──────────────────────────────────────────────────────┐ │        │
│  │              Cloth Simulation Layer                   │ │        │
│  │  P0: SkinnedMesh 본 바인딩 + P1: NormalMap + P2: VAT │◀┘        │
│  └──────────────────────────────────────────────────────┘          │
│                                                                     │
│  ┌──────────────────────┐    ┌──────────────────────┐              │
│  │ UI (카탈로그/사이즈) │    │ 상태관리 (Zustand)   │              │
│  └──────────────────────┘    └──────────────────────┘              │
└────────────────────────────────────┬────────────────────────────────┘
                                     │ REST API (HTTPS)
                                     ▼
┌─────────────────────────────────────────────────────────────────────┐
│                         서버 인프라                                  │
│                                                                     │
│  ┌────────────┐    ┌──────────┐    ┌──────────┐    ┌────────────┐  │
│  │   Nginx    │───▶│ FastAPI  │───▶│PostgreSQL│    │   Redis    │  │
│  │ (정적서빙 │    │ (BE API) │    │   16     │    │     7      │  │
│  │ +리버스PX)│    │          │◀──▶│          │    │(캐시/PubSub)│  │
│  └────────────┘    └──────────┘    └──────────┘    └────────────┘  │
│                                                                     │
│  ┌──────────────────────┐    ┌──────────────────────┐              │
│  │ Prometheus + Grafana │    │    에셋 스토리지      │              │
│  │   (모니터링)         │    │  (glTF/GLB/KTX2)     │              │
│  └──────────────────────┘    └──────────────────────┘              │
└─────────────────────────────────────────────────────────────────────┘
```

### 3.2 렌더링 파이프라인 상세

```
매 프레임 (requestAnimationFrame):

1. 카메라 프레임 캡처
   │
2. MediaPipe Pose Landmarker 추론
   │  33 키포인트 (x, y, z, visibility, presence)
   │  월드 좌표 (미터 단위)
   │
3. EMA 스무딩 필터 적용
   │
4. Kalidokit 포즈→본 매핑
   │  각 본의 쿼터니언/오일러 회전값
   │
5. VRM 아바타 본 업데이트 (three-vrm VRMHumanoid)
   │
6. 의류 SkinnedMesh 본 바인딩 (P0)
   │  아바타 스켈레톤 공유, 포즈 추종
   │
7. Normal Map 블렌딩 (P1, 관절 각도 기반)
   │
8. R3F 렌더 (WebGL/WebGPU)
   │
9. Canvas 출력 (카메라 피드 + 3D 오버레이)
```

---

## 4. 브라우저 호환성 매트릭스

| 브라우저 | Cloth 모드 | 예상 FPS | 비고 |
|---------|-----------|---------|------|
| **데스크톱 Chrome 120+** | SkinnedMesh + NormalMap | 60fps | 최적 경험 |
| **데스크톱 Edge 120+** | SkinnedMesh + NormalMap | 60fps | Chromium 기반, Chrome과 동일 |
| **데스크톱 Firefox 최신** | SkinnedMesh + NormalMap | 45-60fps | WebGL 2.0 기반 |
| **데스크톱 Safari 17.4+** | SkinnedMesh + NormalMap | 45-60fps | WebGL 2.0 기반 |
| **Android Chrome 120+** | SkinnedMesh + NormalMap | 30-45fps | 모바일 GPU 제한 |
| **Android Chrome (저사양)** | SkinnedMesh only | 30-60fps | NormalMap 생략 가능 |
| **iOS Safari 17+** | SkinnedMesh + NormalMap | 30-45fps | WebGL 2.0 기반 |
| **iOS Safari 16 이하** | SkinnedMesh only | 25-30fps | MediaPipe 성능 제한 |

### 기능 감지 및 자동 선택

```typescript
// 런타임 기능 감지 순서
const tier = detectRenderTier();

function detectRenderTier(): 'skinned-normalmap' | 'skinned-only' {
  // 1단계: WebGL 2.0 + GPU 성능 확인
  const gl = document.createElement('canvas').getContext('webgl2');
  if (gl && estimateGPUTier(gl) >= 2) {
    return 'skinned-normalmap';  // SkinnedMesh + Normal Map
  }

  // 2단계: 최소 모드 (NormalMap 생략)
  return 'skinned-only';
}
```

---

## 5. v1 → v2 기술 매핑

| v1 (매장 미러) | v2 (WebAR) | 전환 근거 |
|---------------|-----------|----------|
| RTMPose + TensorRT | MediaPipe Pose Landmarker | 브라우저 네이티브, GPU 불필요 |
| CUDA-GL interop | WebGL/WebGPU | 브라우저 표준 그래픽 API |
| Warp XPBD (NVIDIA) | SkinnedMesh + NormalMap + VAT | 본 바인딩 MVP, 런타임 물리 스코프 아웃 |
| OpenGL + moderngl | Three.js + R3F | React 통합, 선언적 씬 그래프 |
| PySide6 + QML | React + Tailwind | 웹 UI, 모바일 반응형 |
| CUDA 스트림 파이프라이닝 | requestAnimationFrame 루프 | 브라우저 이벤트 루프 기반 |
| systemd 서비스 | Nginx 정적 서빙 | 서버 배포 1회, CDN 가능 |

---

## 부록 A: 의존성 라이선스 요약

| 패키지 | 라이선스 | 상업 이용 |
|--------|---------|----------|
| Three.js | MIT | O |
| react-three-fiber | MIT | O |
| @react-three/drei | MIT | O |
| MediaPipe | Apache 2.0 | O |
| Kalidokit | MIT | O |
| Rapier.js | MIT / Apache 2.0 | O |
| three-vrm | MIT | O |
| React | MIT | O |
| Vite | MIT | O |
| Tailwind CSS | MIT | O |
| Zustand | MIT | O |
| FastAPI | MIT | O |
| SQLAlchemy | MIT | O |
| PostgreSQL | PostgreSQL License | O |
| Redis | BSD-3 | O |

> 모든 핵심 의존성이 MIT/Apache 2.0/BSD 계열로, 상업적 사용에 제한 없음.

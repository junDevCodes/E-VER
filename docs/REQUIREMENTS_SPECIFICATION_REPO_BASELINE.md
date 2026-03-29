# 저장소 전수 분석 기반 요구사항 명세서 (Repository Baseline SRS) — E-VER

> 문서 버전: 1.0  
> 작성일: 2026-03-27  
> 대상 저장소: `S14P21M104`  
> 목적: `docs/`, `ever/`, 설정 파일, 테스트 코드까지 포함한 현재 저장소 전체를 기준으로 제품 요구사항을 재정의하고, 문서-코드 간 스코프 충돌을 정리한 저장소 기준 요구사항 명세를 남긴다.

---

## 1. 문서 목적과 판단 기준

### 1.1 목적

- 본 문서는 현재 저장소에 존재하는 기획 문서, 백엔드/프론트엔드/SDK 코드, 파이프라인 코드, 인프라 설정, 테스트 자산을 함께 분석해 도출한 **저장소 기준 요구사항 명세서**이다.
- 기존 `docs/REQUIREMENTS_SPECIFICATION.md`가 Launch 계약 중심 문서라면, 본 문서는 **현재 구현 상태와 문서상의 목표를 함께 반영한 심층 분석형 SRS**다.
- 특히 아래 세 가지를 동시에 정리한다.
  - 현재 제품이 실제로 무엇을 제공하려고 하는가
  - 저장소에서 실제로 구현된 것은 어디까지인가
  - 문서 간 충돌이 있을 때 어떤 해석이 가장 방어 가능한가

### 1.2 분석 범위

- 문서: `docs/README.md`, `docs/BUSINESS_PLANNING_DOCUMENT.md`, `docs/FINAL_PLANNING_DOCUMENT.md`, `docs/API_SPECIFICATION.md`, `docs/ERD.md`, `docs/MVP_PLANNING_FINAL.md`, `docs/TECH_STACK_AND_ARCHITECTURE.md`, `docs/WEBAR_ARCHITECTURE.md`, `docs/AR_BODY_TRACKING.md`, `docs/ASSET_PIPELINE.md`, `docs/CLOTH_SIMULATION.md`, `docs/INFRA_PLANNING.md`, `docs/COLAB_HTTP_CONTRACT.md`, `docs/docs_plan.md`
- 제품 코드: `ever/backend`, `ever/frontend`, `ever/sdk`, `ever/colab`
- 운영 코드: `ever/docker-compose*.yml`, `ever/Jenkinsfile`, `ever/SETUP_GUIDE.md`, `ever/nginx`, `ever/monitoring`
- 테스트 근거: `ever/backend/tests`, `ever/frontend/tests`, `ever/sdk/src/**/*.test.ts*`

### 1.3 판단 우선순위

문서와 코드가 충돌할 때는 아래 우선순위로 해석한다.

| 우선순위 | 기준 | 용도 |
| --- | --- | --- |
| 1 | `docs/FINAL_PLANNING_DOCUMENT.md` | Launch 범위와 우선순위 판단 |
| 2 | `docs/API_SPECIFICATION.md`, `docs/ERD.md` | API/데이터 계약 판단 |
| 3 | `ever/backend`, `ever/frontend`, `ever/sdk` 실제 구현 | 저장소 현행 상태 판단 |
| 4 | `docs/BUSINESS_PLANNING_DOCUMENT.md` 및 전문 설계 문서 | 설명/보강 자료 |
| 5 | `docs/archive`, 폐기된 파이프라인 관련 문서 | 역사적 참고만 허용 |

### 1.4 상태 분류

| 레이블 | 의미 |
| --- | --- |
| Launch | Launch MVP에서 공식 보장해야 하는 요구사항 |
| Internal | 운영자/개발자/내부 검수용으로만 의미가 있는 요구사항 |
| Implemented-Not-Guaranteed | 코드에는 있으나 Launch 공식 보장으로 보기 어려운 요구사항 |
| Deferred | 후속 과제로 밀린 요구사항 |
| Gap | 요구사항은 자연스럽지만 현재 저장소 상태가 비어 있거나 불일치하는 항목 |

### 1.5 현재 제품 정의

현재 저장소를 가장 보수적으로 해석하면 E-VER는 다음 다섯 층으로 구성된다.

1. 브라우저 기반 WebAR 가상 시착 웹앱
2. 카탈로그/인증/세션/에셋 관리를 담당하는 FastAPI 백엔드
3. `External VTON -> Trellis.2 -> UniRig -> Masking AI` 파이프라인
4. 외부 임베드 가능성을 남긴 React SDK
5. 내부 운영/검수용 `fit-test`, `vision-harness`, `internal asset lab`, 모니터링, CI/CD 도구

---

## 2. 시스템 개요

### 2.1 서브시스템

| 서브시스템 | 설명 | 주요 사용자 | 비고 |
| --- | --- | --- | --- |
| Web Frontend | Next.js 기반 웹 UI, 쇼케이스/로그인/시착/문서/내부도구 제공 | 일반 사용자, 운영자, 개발자 | 현재 공개 사용자 흐름은 `showcase` 경로가 가장 완성도가 높다 |
| Backend API | FastAPI 기반 인증, 카탈로그, 세션, 에셋, SDK, 측정 관련 API | 프론트엔드, 운영도구, 향후 SDK 소비자 | Prometheus metrics, health 포함 |
| SDK | `@ssafy-mhk/e-ver` React SDK | 외부 쇼핑몰/통합 개발자 | 일부 훅과 기능은 MVP 수준 또는 placeholder |
| Asset Pipeline | 의류 이미지를 시착용 GLB로 변환하는 GPU 파이프라인 | 운영자, 내부 검수 | Colab/외부 GPU 서비스 의존 |
| Internal Asset Lab | 내부 파이프라인 시험/아티팩트 수집 도구 | 운영자, 개발자 | feature flag 기본 비활성 |
| Monitoring/CI-CD | Nginx, Jenkins, Prometheus, Grafana, Docker Compose 운영 체계 | 운영자, 인프라 담당자 | 배포/관측 체계 포함 |

### 2.2 이해관계자

| 역할 | 설명 | 핵심 관심사 |
| --- | --- | --- |
| guest | 비로그인 체험 사용자 | 카메라 허용 후 즉시 시착, 기록 비저장 |
| user | 로그인 사용자 | 시착, 즐겨찾기, 세션 이력, 프로필/측정 활용 |
| vendor | 브랜드 담당자 | 자기 브랜드 상품/이미지/사이즈/에셋 관리 |
| manager | 운영 담당자 | 전체 카탈로그, 통계, 모니터링, 운영 제어 |
| admin | 시스템 관리자 | 사용자/권한/브랜드/SDK 설정 전역 관리 |
| developer/operator | 개발자/운영자 | 런타임 검증, 파이프라인 디버깅, 관측 |

### 2.3 핵심 사용자 시나리오

| 시나리오 | 설명 |
| --- | --- |
| 소비자 실시간 시착 | 의류 선택 -> 카메라 허용 -> AR 오버레이 확인 -> 필요 시 외부 구매 페이지 이동 |
| 카메라 거부 대체 흐름 | 카메라 미허용 -> 마네킹/정적 3D 뷰 또는 카탈로그 중심 확인 |
| 회원 사용자 재방문 | 로그인 -> 과거 세션/즐겨찾기 기반 재시착 |
| 벤더 온보딩 | 상품 등록 -> 이미지 업로드 -> 사이즈/변형 입력 -> GLB 연결 또는 파이프라인 실행 |
| 운영 검수 | 파이프라인 상태 추적 -> 아티팩트 검수 -> 배포 자산 서빙 |
| 개발 검증 | `fit-test`, `vision-harness`, `internal asset lab`로 런타임/파이프라인 품질 확인 |

---

## 3. 범위 기준선

### 3.1 Launch 공식 범위

- 단일 사용자 기준 브라우저 WebAR 시착
- 상의 중심의 masked rigged GLB 오버레이
- 카탈로그 조회, 상품 상세, 시착 진입
- 회원가입/로그인/이메일 인증/리프레시 토큰 기반 세션 유지
- 벤더/운영자/관리자 RBAC
- 의류/이미지/사이즈/변형/에셋 관리
- 비동기 에셋 파이프라인 운영
- 모니터링/배포/헬스체크/메트릭 수집

### 3.2 Internal 범위

- `fit-test` 런타임 플레이그라운드
- `vision-harness` 품질/측정 진단 페이지
- `internal asset lab` 내부 작업/아티팩트 관리
- 공개용이 아닌 SDK 설정/검증 API

### 3.3 구현되어 있으나 Launch 보장으로 보기 어려운 범위

- `body_measurements` API 및 관련 저장
- `user_body_profiles` CRUD
- body preset 매칭 및 프리셋 모델 URL 동기화
- SDK 공개 카탈로그 API와 API Key 인증
- 프론트엔드 내 측정/사이즈 비교용 훅과 패널

### 3.4 Deferred 또는 스코프 아웃

- 정식 소비자용 자동 사이즈 추천
- 정식 `fit_evaluations` API
- 개인화 avatar 생성
- 2D 이미지 기반 별도 image fitting 트랙
- 오프라인 지원
- 외부 쇼핑몰용 정식 SDK 상용 배포 보장
- 개인 사용자의 의류 사진 직접 업로드 기반 실시간 3D 생성

---

## 4. 기능 요구사항

## 4.1 FR-001 제품 진입면과 사용자 플로우

| ID | 요구사항 | 우선순위 | 범위 상태 | 저장소 상태 | 수용 기준 |
| --- | --- | --- | --- | --- | --- |
| FR-001-01 | 서비스는 앱 설치 없이 브라우저 URL만으로 접근 가능해야 한다 | P0 | Launch | Implemented | 모바일/데스크톱 브라우저에서 직접 진입 가능해야 한다 |
| FR-001-02 | 사용자는 의류 목록을 탐색할 수 있는 공개 진입면을 가져야 한다 | P0 | Launch | Partial | 사용자 관점의 카탈로그 홈 또는 동등한 공개 진입면이 존재해야 한다 |
| FR-001-03 | 사용자는 상품 상세 화면에서 이미지, 가격, 소재, 브랜드, 색상/사이즈 후보를 확인할 수 있어야 한다 | P0 | Launch | Implemented | 상품 상세에서 시착 진입 전 핵심 상품 정보가 제공되어야 한다 |
| FR-001-04 | 사용자는 상품 상세에서 전용 시착 화면으로 이동할 수 있어야 한다 | P0 | Launch | Implemented | 선택된 상품 맥락이 시착 화면으로 전달되어야 한다 |
| FR-001-05 | 사용자는 카메라 미사용 상황에서도 3D 확인 또는 대체 확인 경로를 제공받아야 한다 | P0 | Launch | Partial | 카메라 거부 시 서비스가 중단되지 않고 대체 UI를 보여야 한다 |
| FR-001-06 | 서비스는 로그인/회원가입/인증 완료 흐름을 위한 전용 화면을 제공해야 한다 | P0 | Launch | Partial | 가입, 로그인, 인증 결과 확인이 독립 페이지로 연결되어야 한다 |
| FR-001-07 | 서비스는 개발자용 문서 화면을 제공할 수 있어야 한다 | P2 | Internal | Implemented | SDK 문서, REST 문서 또는 동등한 개발자 참고 UI가 있어야 한다 |
| FR-001-08 | 서비스는 운영자/개발자가 내부 검증용 화면으로 접근할 수 있어야 한다 | P1 | Internal | Implemented | `fit-test`, `vision-harness`, `internal asset lab`과 같은 내부 도구가 분리되어야 한다 |
| FR-001-09 | 서비스는 Launch 기준 메인 홈 경로를 명확히 가져야 한다 | P0 | Gap | Placeholder | 루트 경로가 빈 화면이 아니어야 하며 실제 제품 랜딩 역할을 수행해야 한다 |

## 4.2 FR-002 인증, 계정, 접근 제어

| ID | 요구사항 | 우선순위 | 범위 상태 | 저장소 상태 | 수용 기준 |
| --- | --- | --- | --- | --- | --- |
| FR-002-01 | 사용자는 이메일/비밀번호로 회원가입할 수 있어야 한다 | P0 | Launch | Implemented | 이메일 형식, 비밀번호 길이 및 기본 유효성 검사가 동작해야 한다 |
| FR-002-02 | 이메일 가입 후 이메일 인증 절차를 거쳐야 한다 | P0 | Launch | Implemented | 인증 전 로그인 제한 또는 동등한 보호가 적용되어야 한다 |
| FR-002-03 | 사용자는 이메일/비밀번호로 로그인할 수 있어야 한다 | P0 | Launch | Implemented | 액세스 토큰과 사용자 정보가 반환되어야 한다 |
| FR-002-04 | 서비스는 Refresh Token 기반 세션 갱신을 지원해야 한다 | P0 | Launch | Implemented | 쿠키 기반 refresh 요청으로 access token 재발급이 가능해야 한다 |
| FR-002-05 | 사용자는 로그아웃할 수 있어야 한다 | P0 | Launch | Implemented | refresh token 폐기와 세션 종료가 이루어져야 한다 |
| FR-002-06 | 서비스는 현재 로그인 사용자 정보를 조회할 수 있어야 한다 | P0 | Launch | Implemented | `/me` 수준의 현재 세션 조회가 가능해야 한다 |
| FR-002-07 | 서비스는 guest 사용자에게 핵심 시착 기능을 제공해야 한다 | P0 | Launch | Implemented | 비회원도 카탈로그 조회와 1회성 시착을 사용할 수 있어야 한다 |
| FR-002-08 | guest 사용자의 개인 이력은 영구 보관하지 않아야 한다 | P0 | Launch | Implemented | `user_id = NULL` 세션 처리 또는 동등한 익명 처리 방식을 사용해야 한다 |
| FR-002-09 | 시스템은 `user`, `vendor`, `manager`, `admin` RBAC를 강제해야 한다 | P0 | Launch | Implemented | 역할별 접근 제어가 API 레벨에서 검증되어야 한다 |
| FR-002-10 | vendor는 자기 브랜드 범위만 수정할 수 있어야 한다 | P0 | Launch | Implemented | 타 브랜드 자원 접근 시 403이 반환되어야 한다 |
| FR-002-11 | 관리자는 사용자 생성/수정/권한 부여를 수행할 수 있어야 한다 | P1 | Launch | Implemented | 운영자/관리자 전용 사용자 관리 API가 있어야 한다 |
| FR-002-12 | Google OAuth 로그인은 선택적으로 지원할 수 있어야 한다 | P2 | Implemented-Not-Guaranteed | Implemented | 환경변수 구성 시 authorize/callback 흐름이 동작해야 한다 |

## 4.3 FR-003 카탈로그와 상품 도메인

| ID | 요구사항 | 우선순위 | 범위 상태 | 저장소 상태 | 수용 기준 |
| --- | --- | --- | --- | --- | --- |
| FR-003-01 | 사용자는 공개 의류 목록을 조회할 수 있어야 한다 | P0 | Launch | Implemented | 페이지네이션 가능한 의류 목록 API와 UI가 존재해야 한다 |
| FR-003-02 | 사용자는 카테고리 기준으로 의류를 탐색할 수 있어야 한다 | P0 | Launch | Implemented | top, bottom, dress, outer, accessory 범주가 유지되어야 한다 |
| FR-003-03 | 사용자는 이름/카테고리/태그 기준 검색 또는 필터를 사용할 수 있어야 한다 | P1 | Launch | Implemented | 검색 파라미터 또는 동등한 필터링 계약이 존재해야 한다 |
| FR-003-04 | 상품은 브랜드, 이름, 설명, 소재, 가격, 외부 링크를 포함할 수 있어야 한다 | P0 | Launch | Implemented | 상품 상세와 API 응답에 핵심 메타데이터가 포함되어야 한다 |
| FR-003-05 | 상품은 다중 이미지를 가질 수 있어야 한다 | P0 | Launch | Implemented | front/back/detail/vton_fullbody 등 이미지 타입을 관리할 수 있어야 한다 |
| FR-003-06 | 상품은 사이즈 정보를 독립 엔티티로 관리해야 한다 | P0 | Launch | Implemented | garment와 garment_size가 분리되어야 하며 사이즈별 실측 저장이 가능해야 한다 |
| FR-003-07 | 상품은 색상/패턴 등 variant를 가질 수 있어야 한다 | P1 | Launch | Implemented | variant CRUD 및 사이즈와의 관계가 유지되어야 한다 |
| FR-003-08 | 상품은 썸네일 및 시착용 3D 모델 경로를 연결할 수 있어야 한다 | P0 | Launch | Implemented | thumbnail/model URL이 상품 또는 변형 레벨에서 제공되어야 한다 |
| FR-003-09 | 서비스는 즐겨찾기용 CTA를 카탈로그/시착 흐름에 연결해야 한다 | P1 | Launch | Partial | 로그인 사용자에게 즐겨찾기 추가/해제 UI와 저장 경로가 제공되어야 한다 |
| FR-003-10 | 서비스는 Launch 범위의 대표 공개 사용자 흐름을 동적 카탈로그와 정합되게 유지해야 한다 | P0 | Gap | Partial | 정적 showcase 데모와 실제 API 기반 카탈로그 간 역할이 분리 또는 통합되어야 한다 |

## 4.4 FR-004 실시간 WebAR 트래킹과 렌더링

| ID | 요구사항 | 우선순위 | 범위 상태 | 저장소 상태 | 수용 기준 |
| --- | --- | --- | --- | --- | --- |
| FR-004-01 | 서비스는 카메라 권한을 요청하고 스트림을 획득해야 한다 | P0 | Launch | Implemented | 권한 허용 시 비디오 스트림이 연결되고 거부 시 안내가 표시되어야 한다 |
| FR-004-02 | 서비스는 MediaPipe Pose 기반 33개 랜드마크를 실시간 추적해야 한다 | P0 | Launch | Implemented | 2D/3D landmark와 visibility 정보를 얻어야 한다 |
| FR-004-03 | 서비스는 world landmark를 활용할 수 있어야 한다 | P1 | Launch | Implemented | 월드 좌표를 후속 정렬/스케일/측정 입력으로 사용할 수 있어야 한다 |
| FR-004-04 | 서비스는 랜드마크 지터 완화를 위한 스무딩을 적용해야 한다 | P0 | Launch | Implemented | 1-Euro filter 또는 동등한 적응형 스무딩이 적용되어야 한다 |
| FR-004-05 | 서비스는 visibility 기반 occlusion/소실 대응을 수행해야 한다 | P0 | Launch | Implemented | landmark 품질 저하 시 이전 프레임 유지/블렌딩이 가능해야 한다 |
| FR-004-06 | 서비스는 다중 인원 상황에서 기준 사용자를 잠그고 경고해야 한다 | P0 | Launch | Implemented | single-user 기준 흐름이 유지되며 다중 인원 경고가 노출되어야 한다 |
| FR-004-07 | 서비스는 의류 GLB를 포즈에 맞춰 오버레이해야 한다 | P0 | Launch | Implemented | 포즈 갱신 후 시각적으로 즉시 반영되어야 한다 |
| FR-004-08 | 서비스는 masked rigged GLB를 최종 시착 에셋으로 사용해야 한다 | P0 | Launch | Implemented | 런타임은 final masked rigged GLB를 로딩해야 한다 |
| FR-004-09 | 서비스는 조명, 가림, 배경 합성을 고려한 렌더링을 수행해야 한다 | P1 | Launch | Implemented | ambient/directional light, segmentation 또는 기하 기반 가림 복원이 적용되어야 한다 |
| FR-004-10 | 서비스는 카메라 미사용 또는 저사양 상황에서 graceful fallback을 제공해야 한다 | P0 | Launch | Implemented | 카탈로그 전용, 마네킹 뷰, 경량 모드 등 대체 경로가 있어야 한다 |
| FR-004-11 | 서비스는 공식 품질 보장 범위를 단일 사용자, 제한된 조명/시점/거리로 한정해야 한다 | P0 | Launch | Implemented | 문서와 제품 설명에서 비보장 범위를 명시해야 한다 |
| FR-004-12 | 서비스는 상의 1벌 시착을 Launch 공식 보장 범위로 삼아야 한다 | P0 | Launch | Implemented | 다중 의류는 Stretch 또는 후속 범위로 분리해야 한다 |
| FR-004-13 | 서비스는 상의+하의 동시 렌더링을 확장 목표로 유지할 수 있어야 한다 | P2 | Implemented-Not-Guaranteed | Implemented | 동시 렌더링 경로가 존재하더라도 공식 보장 범위와 구분되어야 한다 |
| FR-004-14 | 서비스는 런타임 성능/품질 진단 정보를 내부 도구에서 노출할 수 있어야 한다 | P2 | Internal | Implemented | FPS, 품질 게이트, 상태 로그 등 디버깅 지표를 확인할 수 있어야 한다 |

## 4.5 FR-005 세션, 즐겨찾기, 사용자 데이터

| ID | 요구사항 | 우선순위 | 범위 상태 | 저장소 상태 | 수용 기준 |
| --- | --- | --- | --- | --- | --- |
| FR-005-01 | 서비스는 피팅 세션을 생성할 수 있어야 한다 | P0 | Launch | Implemented | guest 또는 user 기준 세션 생성이 가능해야 한다 |
| FR-005-02 | 서비스는 피팅 세션에 의류, 변형, 시간, 상태 정보를 저장할 수 있어야 한다 | P0 | Launch | Implemented | 세션 엔티티에 최소 의류/사용자/시간/선택값이 연결되어야 한다 |
| FR-005-03 | 로그인 사용자는 자신의 피팅 세션 이력을 조회할 수 있어야 한다 | P1 | Launch | Implemented | 본인 세션 목록/상세가 제공되어야 한다 |
| FR-005-04 | 운영자는 운영 목적의 세션 통계를 조회할 수 있어야 한다 | P1 | Launch | Implemented | 관리자 범위에서 전체 또는 브랜드 범위 세션 조회가 가능해야 한다 |
| FR-005-05 | 로그인 사용자는 즐겨찾기를 추가/삭제/조회할 수 있어야 한다 | P1 | Launch | Implemented | favorites 테이블 또는 동등한 저장소와 CRUD API가 존재해야 한다 |
| FR-005-06 | 서비스는 사용자 body profile을 저장할 수 있어야 한다 | P2 | Implemented-Not-Guaranteed | Implemented | 다중 프로필 생성/수정/조회가 가능해야 한다 |
| FR-005-07 | 서비스는 세션 단위 body measurement를 저장할 수 있어야 한다 | P2 | Implemented-Not-Guaranteed | Implemented | 측정값이 세션과 연결되어 저장/조회되어야 한다 |
| FR-005-08 | 서비스는 스크린샷 또는 부가 산출물을 선택적으로 저장할 수 있어야 한다 | P2 | Implemented-Not-Guaranteed | Partial | 선택 저장과 접근 제어 정책이 필요하다 |
| FR-005-09 | guest 사용자의 이력/즐겨찾기는 회원 수준 기능으로 승격되기 전까지 최소화되어야 한다 | P0 | Launch | Implemented | 비회원에게 영구 개인 데이터 기능을 강제하지 않아야 한다 |
| FR-005-10 | 프론트엔드는 즐겨찾기 전용 화면 또는 동등한 조회 흐름을 제공해야 한다 | P1 | Gap | Partial | 즐겨찾기 링크가 실제 라우트로 연결되어야 한다 |

## 4.6 FR-006 브랜드, 벤더, 관리자 운영 기능

| ID | 요구사항 | 우선순위 | 범위 상태 | 저장소 상태 | 수용 기준 |
| --- | --- | --- | --- | --- | --- |
| FR-006-01 | 관리자는 브랜드를 생성/수정/삭제할 수 있어야 한다 | P1 | Launch | Implemented | 브랜드 CRUD API가 존재해야 한다 |
| FR-006-02 | vendor는 자기 브랜드 범위에서 상품을 생성/수정/삭제할 수 있어야 한다 | P0 | Launch | Implemented | 브랜드 범위 검증이 동작해야 한다 |
| FR-006-03 | 서비스는 vendor self-onboarding 또는 동등한 진입 흐름을 지원해야 한다 | P1 | Launch | Implemented | vendor 계정 생성 또는 승격 흐름이 제공되어야 한다 |
| FR-006-04 | 서비스는 상품 이미지 업로드를 지원해야 한다 | P0 | Launch | Implemented | multipart 업로드, 타입 검증, 저장 경로가 제공되어야 한다 |
| FR-006-05 | 서비스는 상품별 실측 치수 입력을 지원해야 한다 | P0 | Launch | Implemented | 사이즈별 필수 필드 저장이 가능해야 한다 |
| FR-006-06 | 서비스는 상품 variant CRUD를 지원해야 한다 | P1 | Launch | Implemented | 색상/패턴/모델 연결이 가능해야 한다 |
| FR-006-07 | 서비스는 상품/variant 레벨의 GLB attach/detach를 지원해야 한다 | P0 | Launch | Implemented | 특정 자산을 연결/해제할 수 있어야 한다 |
| FR-006-08 | 서비스는 썸네일 및 공개 자산 경로를 관리해야 한다 | P1 | Launch | Implemented | 공개 정적 경로가 운영될 수 있어야 한다 |
| FR-006-09 | 운영자는 사용자 목록, 활동, 마지막 로그인 등 관리 정보를 조회할 수 있어야 한다 | P1 | Launch | Implemented | 관리자 전용 조회 API가 존재해야 한다 |
| FR-006-10 | 운영자는 시스템 상태를 모니터링할 수 있어야 한다 | P1 | Launch | Implemented | health/metrics 및 모니터링 도구가 존재해야 한다 |
| FR-006-11 | 운영용 대시보드 화면은 Launch 범위와 정합되어야 한다 | P1 | Gap | Partial | API만이 아니라 실제 운영 UI도 핵심 시나리오를 지원해야 한다 |

## 4.7 FR-007 3D 에셋 파이프라인과 자산 관리

| ID | 요구사항 | 우선순위 | 범위 상태 | 저장소 상태 | 수용 기준 |
| --- | --- | --- | --- | --- | --- |
| FR-007-01 | 파이프라인은 `External VTON -> Trellis.2 -> UniRig -> Masking AI` 선형 구조여야 한다 | P0 | Launch | Implemented | 최종 산출물은 masked rigged GLB여야 한다 |
| FR-007-02 | front 이미지 업로드 시 파이프라인 자동 트리거를 지원해야 한다 | P1 | Launch | Implemented | 설정 활성 시 front 업로드가 처리 흐름으로 연결되어야 한다 |
| FR-007-03 | 파이프라인은 비동기 상태 전이를 제공해야 한다 | P0 | Launch | Implemented | `pending/processing/ready/failed` 또는 동등한 공개 상태가 추적 가능해야 한다 |
| FR-007-04 | 파이프라인은 재시도와 백그라운드 스캐너를 통해 미완료 작업을 복구해야 한다 | P1 | Launch | Implemented | 일시 실패나 누락 작업을 주기적으로 복구할 수 있어야 한다 |
| FR-007-05 | Trellis/UniRig/Masking/VTON은 외부 HTTP 또는 Colab 게이트웨이와 연동해야 한다 | P0 | Launch | Implemented | health-check, submit, poll, download 계약이 존재해야 한다 |
| FR-007-06 | 파이프라인 산출물은 GLB 유효성 검증과 최적화를 거쳐야 한다 | P0 | Launch | Implemented | Draco 압축, 파일 검증 또는 동등한 후처리가 적용되어야 한다 |
| FR-007-07 | 최종 산출물은 공개 정적 경로 또는 CDN 성격의 경로에서 서빙 가능해야 한다 | P0 | Launch | Implemented | 프론트엔드가 URL만으로 에셋을 로드할 수 있어야 한다 |
| FR-007-08 | 운영자는 파이프라인 상태를 상품 단위로 확인하고 재시도할 수 있어야 한다 | P1 | Launch | Implemented | 상태 조회와 재시도 API/UI가 존재해야 한다 |
| FR-007-09 | 서비스는 사전 제작 GLB를 직접 업로드/연결하는 수동 경로도 지원해야 한다 | P1 | Launch | Implemented | 자동 생성이 실패해도 운영자가 수동 보정할 수 있어야 한다 |
| FR-007-10 | `generate-3d` 기능은 feature flag 및 명확한 요청 계약을 가져야 한다 | P2 | Implemented-Not-Guaranteed | Partial | 비활성 기본값, 명시적 요청 스키마, 사용자 대상 범위가 정리되어야 한다 |
| FR-007-11 | 파이프라인은 legacy SAM3D/Flux/T-pose 경로와 분리되어야 한다 | P0 | Launch | Implemented | 현재 활성 경로가 새 파이프라인으로 수렴해야 한다 |

## 4.8 FR-008 body preset, measurement, fit 계열 기능

| ID | 요구사항 | 우선순위 | 범위 상태 | 저장소 상태 | 수용 기준 |
| --- | --- | --- | --- | --- | --- |
| FR-008-01 | 서비스는 taxonomy 기반 body preset 데이터를 유지할 수 있어야 한다 | P2 | Implemented-Not-Guaranteed | Implemented | 프리셋 시드와 매칭 API가 존재해야 한다 |
| FR-008-02 | 서비스는 세션 기반 body measurement 저장을 지원할 수 있어야 한다 | P2 | Implemented-Not-Guaranteed | Implemented | 측정값 저장/조회 API가 존재해야 한다 |
| FR-008-03 | 서비스는 body measurement 처리용 별도 measurement API를 둘 수 있어야 한다 | P2 | Implemented-Not-Guaranteed | Implemented | 계산/보정/가공 엔드포인트가 존재해야 한다 |
| FR-008-04 | 서비스는 fit evaluation 엔티티를 유지할 수 있어야 한다 | P3 | Deferred | Partial | 데이터 모델은 보존하되 공식 API 없이도 후속 확장 준비가 가능해야 한다 |
| FR-008-05 | Launch 공식 범위는 자동 사이즈 추천과 실시간 fit score를 보장하지 않아야 한다 | P0 | Launch | Implemented | 사용자/심사자에게 Launch 범위를 명확히 구분해 설명해야 한다 |
| FR-008-06 | body profile과 measurement는 후속 고도화 자산으로 남길 수 있어야 한다 | P2 | Implemented-Not-Guaranteed | Implemented | 현재 코드를 제거하지 않고도 Launch와 분리해 운용 가능해야 한다 |
| FR-008-07 | 측정 기능은 카메라/품질 조건 미달 시 실패 또는 낮은 신뢰도로 강등되어야 한다 | P2 | Implemented-Not-Guaranteed | Implemented | 품질 게이트 및 fallback 규칙이 적용되어야 한다 |

## 4.9 FR-009 SDK와 외부 통합 기능

| ID | 요구사항 | 우선순위 | 범위 상태 | 저장소 상태 | 수용 기준 |
| --- | --- | --- | --- | --- | --- |
| FR-009-01 | 서비스는 React SDK 패키지를 빌드/배포 가능한 형태로 유지해야 한다 | P2 | Implemented-Not-Guaranteed | Implemented | 번들, 타입 선언, export entry가 존재해야 한다 |
| FR-009-02 | SDK는 카메라, 포즈 추적, 캔버스, 의류 모델, API client를 감싼 공용 추상화를 제공해야 한다 | P2 | Implemented-Not-Guaranteed | Implemented | 외부 앱이 최소한의 코드로 런타임을 붙일 수 있어야 한다 |
| FR-009-03 | backend는 brand 단위 SDK 설정과 API key 발급/재생성을 지원해야 한다 | P2 | Implemented-Not-Guaranteed | Implemented | sdk_configs CRUD와 API key 발급 계약이 존재해야 한다 |
| FR-009-04 | SDK 공개 호출은 allowed origins, rate limit, permission 검증을 거쳐야 한다 | P2 | Implemented-Not-Guaranteed | Implemented | `X-API-Key`와 origin 검증이 동작해야 한다 |
| FR-009-05 | 공개 SDK 호출 범위는 최소한 카탈로그 조회 수준으로 제한되어야 한다 | P2 | Implemented-Not-Guaranteed | Implemented | public catalog 계열 endpoint만 외부 노출되도록 설계되어야 한다 |
| FR-009-06 | 외부 쇼핑몰 임베드형 제품은 Launch 필수 범위가 아니어야 한다 | P3 | Deferred | Implemented | SDK 존재와 Launch 제품 정의가 혼동되지 않아야 한다 |
| FR-009-07 | SDK의 측정/카메라/매핑 훅은 placeholder 구간을 명시적으로 관리해야 한다 | P2 | Gap | Partial | dummy 구현이 운영 보장 기능으로 오인되지 않아야 한다 |

## 4.10 FR-010 내부 도구, 운영 보조 기능, 개발자 경험

| ID | 요구사항 | 우선순위 | 범위 상태 | 저장소 상태 | 수용 기준 |
| --- | --- | --- | --- | --- | --- |
| FR-010-01 | 서비스는 `fit-test` 같은 런타임 시험 화면을 제공할 수 있어야 한다 | P2 | Internal | Implemented | 수동 의류 선택, debug mode, 추적 상태 확인이 가능해야 한다 |
| FR-010-02 | 서비스는 `vision-harness` 같은 품질/측정 진단 화면을 제공할 수 있어야 한다 | P2 | Internal | Implemented | 품질 게이트, 측정 로그, 계약 상태 확인이 가능해야 한다 |
| FR-010-03 | `internal asset lab`은 feature flag로 보호되어야 한다 | P1 | Internal | Implemented | 비활성 기본값과 라우트 보호가 있어야 한다 |
| FR-010-04 | internal asset lab은 garment/avatar 작업 생성, polling, artifact 다운로드를 지원해야 한다 | P2 | Internal | Partial | 내부 검수용 작업 상태와 산출물 번들 다운로드가 가능해야 한다 |
| FR-010-05 | backend는 health와 metrics endpoint를 제공해야 한다 | P0 | Launch | Implemented | `/health`, `/api/v1/metrics` 수준의 운영 엔드포인트가 있어야 한다 |
| FR-010-06 | 서비스는 REST 문서와 SDK 문서를 프론트엔드 또는 정적 문서로 노출해야 한다 | P2 | Internal | Implemented | 개발자가 저장소 밖에서도 계약을 확인할 수 있어야 한다 |
| FR-010-07 | CI/CD와 모니터링은 프록시 경로를 통해 운영 접근이 가능해야 한다 | P1 | Launch | Implemented | Jenkins/Grafana가 Nginx 뒤에서 접근 가능해야 한다 |

---

## 5. 비기능 요구사항

## 5.1 NFR-001 성능과 실시간성

| ID | 요구사항 | 목표 |
| --- | --- | --- |
| NFR-001-01 | 모바일 포즈 트래킹 | 일반적인 Android Chrome 기준 30fps 이상 목표 |
| NFR-001-02 | 데스크톱 포즈 트래킹 | Lite/Full 기준 30fps 이상, 고성능 환경에서는 60fps 근접 목표 |
| NFR-001-03 | 모바일 렌더링 | 30fps 이상 유지 목표 |
| NFR-001-04 | 데스크톱 렌더링 | 60fps 수준 목표 |
| NFR-001-05 | 초기 페이지 로드 | 핵심 진입 화면 FCP 3초 이내 목표 |
| NFR-001-06 | GLB 로드 | 단일 의류 에셋 2초 내 로드 목표 |
| NFR-001-07 | API 응답 | 일반 CRUD P95 200ms 이내 목표 |
| NFR-001-08 | 파이프라인 | 장기 작업은 비동기 상태 전이로 처리하고 요청-응답을 블로킹하지 않아야 함 |
| NFR-001-09 | 품질 범위 | near-photoreal은 고사양 데스크톱의 제한된 조건에서만 보장 |

## 5.2 NFR-002 호환성과 fallback

| ID | 요구사항 | 목표 |
| --- | --- | --- |
| NFR-002-01 | 브라우저 | 최신 Chrome/Edge 우선, Safari/Firefox는 기능 제한을 고려한 best-effort 지원 |
| NFR-002-02 | 모바일 OS | Android 10+, iOS 15+ 이상 목표 |
| NFR-002-03 | 반응형 | 최소 360px 폭부터 데스크톱까지 사용 가능 |
| NFR-002-04 | 카메라 해상도 | 최소 640x480, 권장 1280x720 |
| NFR-002-05 | fallback | 카메라 거부, WebGL 실패, 추적 실패, 에셋 로드 실패 시 단계별 폴백 제공 |
| NFR-002-06 | thermal 대응 | FPS 장기 저하 시 효과 축소/경량 모드 전환 필요 |

## 5.3 NFR-003 보안과 프라이버시

| ID | 요구사항 | 목표 |
| --- | --- | --- |
| NFR-003-01 | 인증 | JWT access token + refresh token cookie |
| NFR-003-02 | 전송 구간 | HTTPS 필수 |
| NFR-003-03 | CORS/Origin | 허용 오리진만 API 및 SDK 공개 호출 허용 |
| NFR-003-04 | 카메라 프라이버시 | 라이브 카메라 영상은 서버로 전송하지 않음 |
| NFR-003-05 | 업로드 검증 | 이미지/GLB 파일 형식, MIME, 크기 검증 |
| NFR-003-06 | RBAC | 역할 및 브랜드 범위 기반 접근 차단 |
| NFR-003-07 | Rate limiting | SDK 공개 호출과 민감 호출에 대한 제한 적용 |
| NFR-003-08 | 로그 보안 | 토큰, 민감 PII, 비밀값은 로그에 남기지 않거나 마스킹 |

## 5.4 NFR-004 접근성과 UX 안전장치

| ID | 요구사항 | 목표 |
| --- | --- | --- |
| NFR-004-01 | 키보드 사용성 | 카탈로그와 폼은 키보드로 조작 가능해야 함 |
| NFR-004-02 | 명확한 안내 | 카메라 거부, 다중 인원, 추적 소실, 에셋 로드 실패 시 메시지 제공 |
| NFR-004-03 | 색 대비와 텍스트 가독성 | 일반 UI는 WCAG AA 수준 목표 |
| NFR-004-04 | 카메라 미사용 대안 | 마네킹/정적 뷰 또는 카탈로그-only 모드 제공 |

## 5.5 NFR-005 운영, 관측, 복구

| ID | 요구사항 | 목표 |
| --- | --- | --- |
| NFR-005-01 | health check | 앱 상태를 기계적으로 확인할 수 있어야 함 |
| NFR-005-02 | metrics | Prometheus 수집 가능한 메트릭을 제공해야 함 |
| NFR-005-03 | tracing/logging | trace_id 기반 요청 추적 가능해야 함 |
| NFR-005-04 | 모니터링 | Grafana/Prometheus로 운영 관측 가능해야 함 |
| NFR-005-05 | 파이프라인 복구 | 스캐너, 재시도, stale job 정리 등 자동 복구 메커니즘 필요 |
| NFR-005-06 | 배포 | Docker Compose와 Nginx 기반으로 일관된 배포가 가능해야 함 |

## 5.6 NFR-006 유지보수성과 검증 가능성

| ID | 요구사항 | 목표 |
| --- | --- | --- |
| NFR-006-01 | 백엔드 테스트 | auth, garments, sessions, favorites, sdk, pipeline 등에 대한 pytest 커버 유지 |
| NFR-006-02 | 프론트엔드 테스트 | Vitest 단위 테스트와 일부 Playwright E2E 유지 |
| NFR-006-03 | SDK 테스트 | store/client/hook 테스트 유지 |
| NFR-006-04 | CI | GitLab CI 검증과 Jenkins 배포 파이프라인을 분리 운영 |
| NFR-006-05 | 문서 정합성 | Launch 계약 문서와 코드의 차이를 지속적으로 줄여야 함 |

---

## 6. 데이터 요구사항

### 6.1 Active 엔티티

| 엔티티 | 역할 | 상태 |
| --- | --- | --- |
| users | 사용자 기본 계정, 역할, 브랜드 소속 | Active |
| user_credentials | 이메일/비밀번호 인증 정보 | Active |
| user_oauth_accounts | Google OAuth 등 외부 계정 연동 | Active |
| refresh_tokens | refresh token 해시/회전 관리 | Active |
| brands | 브랜드 정보 | Active |
| garments | 상품 본체 | Active |
| garment_images | front/back/detail/vton_fullbody 등 이미지 | Active |
| garment_sizes | 사이즈별 실측 | Active |
| garment_variants | 색상/패턴/에셋 연결 단위 | Active |
| tags, garment_tags | 검색/분류 태그 | Active |
| favorites | 사용자 즐겨찾기 | Active |
| fitting_sessions | 시착 세션 기록 | Active |
| sdk_configs | 브랜드별 SDK/API Key 설정 | Active |
| body_presets | taxonomy 기반 프리셋 | Active |
| body_measurements | 세션 기반 측정 저장 | Active |
| fit_evaluations | fit score 저장용 모델 | ORM only |
| user_body_profiles | 사용자 체형 프로필 | Active |

### 6.2 비활성 또는 폐기된 엔티티/트랙

| 항목 | 상태 | 비고 |
| --- | --- | --- |
| generated_avatars | Deleted/Archived | 개인화 avatar DB 트랙 제거 |
| image_fitting_sessions | Archived | 2D image fitting 별도 트랙 제거 |
| image_fit_analyses | Archived | 위와 동일 |
| garment_attributes | Archived | image fitting 보조 테이블 제거 |
| legacy body avatar / SAM3D / flux t-pose 코드 | Removed | 저장소에서 제거 진행 중 |

### 6.3 데이터 설계 원칙

- guest 사용자는 별도 user row 없이 세션만 남길 수 있어야 한다.
- size와 variant는 분리되어야 하며, 치수와 색상/패턴 책임이 섞이지 않아야 한다.
- fit_evaluations는 데이터 모델 수준에서는 유지하되 Launch 공식 계약과 혼동하지 않아야 한다.
- 문서상 언급되는 `pipeline_jobs`는 현재 별도 Core DB 엔티티로 확정되지 않았으므로, 파이프라인 상태는 garment/asset 상태와 내부 작업 스토어로 해석한다.

---

## 7. 인터페이스 요구사항

| 인터페이스 | 프로토콜/기술 | 설명 |
| --- | --- | --- |
| Browser Camera | `getUserMedia` | 클라이언트 실시간 카메라 입력 |
| Browser AI Runtime | MediaPipe Tasks Vision | 포즈 추적, 일부 세그멘테이션/품질 신호 |
| Browser Rendering | Three.js, R3F, WebGL | WebAR 오버레이와 3D 뷰어 |
| Frontend -> Backend | REST/HTTPS | 인증, 카탈로그, 세션, 에셋, SDK, 측정 호출 |
| Backend -> PostgreSQL | SQLAlchemy Async | 영속 데이터 관리 |
| Backend -> Redis | TCP | 캐시/운영 보조 |
| Backend -> VTON/Trellis/UniRig/Masking | HTTP 비동기 태스크 계약 | 외부 GPU 파이프라인 연동 |
| Nginx -> Frontend/Backend/Grafana/Jenkins | Reverse Proxy | 단일 진입점 제공 |
| Static Assets | `/static/*`, `/assets/*` | 공개 GLB/썸네일/프리셋 자산 서빙 |

---

## 8. 현재 저장소 기준 주요 갭과 정합성 이슈

| 구분 | 이슈 | 영향 |
| --- | --- | --- |
| Web Surface | 루트 `/` 페이지가 사실상 빈 화면이다 | Launch 메인 진입면이 불명확하다 |
| Web Surface | `/panel`, `/team`은 placeholder 수준이다 | 운영/홍보용 실제 화면 완성도가 낮다 |
| Auth Flow | 회원가입 완료 후 `/signup/complete`로 이동하지만 해당 라우트가 없다 | 가입 완료 UX가 깨질 수 있다 |
| Favorites UX | 즐겨찾기 링크는 있으나 `/favorites` 페이지가 없다 | 사용자 저장 기능이 UI에서 닫히지 않는다 |
| Scope Conflict | 문서 일부는 사이즈 추천/핏 평가를 Launch처럼 설명하지만 핵심 계약 문서는 Deferred로 분류한다 | 대외 설명과 심사 대응에서 혼선이 생긴다 |
| Backend Scope | `body_measurements`, `user_body_profiles`는 활성 API이나 Launch 핵심 범위로 보기 어렵다 | 구현 범위와 발표 범위를 분리해야 한다 |
| Fit Evaluation | `fit_evaluations` ORM은 있으나 전용 API 라우터가 없다 | 문서/API/코드 정합성이 어긋난다 |
| SDK Completeness | SDK 일부 훅은 dummy 또는 simplified 구현이다 | 외부 임베드 상용 보장 수준으로 보기 어렵다 |
| Generate-3D | 엔드포인트는 있으나 기본 비활성이고 요청 스키마가 비어 있다 | 사용자 대상 기능으로 확정하기 어렵다 |
| Internal Asset Lab | garment/avatar job 흐름이 존재하지만 일부 단계는 skeletal하다 | 내부 도구로는 유효하나 제품 기능으로 포장하면 과장 위험이 있다 |
| Doc Drift | API/ERD/Business 문서 일부가 legacy image fitting 또는 body profile 범위를 다르게 적는다 | 기준 문서 재정렬이 필요하다 |

---

## 9. 출시 판정 기준

### 9.1 Must Pass

- 단일 사용자 실시간 WebAR 시착이 데스크톱/모바일 대표 환경에서 동작해야 한다.
- 카탈로그 -> 상품 상세 -> 시착 진입 흐름이 끊기지 않아야 한다.
- 회원가입, 이메일 인증, 로그인, refresh, 로그아웃이 정상 동작해야 한다.
- vendor/admin RBAC와 브랜드 범위 제한이 동작해야 한다.
- 의류 이미지/사이즈/변형/GLB 연결 관리가 가능해야 한다.
- VTON/Trellis/UniRig/Masking 파이프라인의 상태 추적과 재시도 경로가 확보되어야 한다.
- health, metrics, 배포/모니터링 경로가 운영 가능해야 한다.

### 9.2 Stretch 또는 Internal Only

- 상의+하의 동시 시착 품질 보장
- body measurement 기반 비교 UI
- SDK 외부 임베드 시나리오
- internal asset lab 완전 자동화
- fit evaluation API

---

## 10. 분석 근거 경로

| 범주 | 주요 경로 |
| --- | --- |
| 핵심 기획 | `docs/FINAL_PLANNING_DOCUMENT.md`, `docs/REQUIREMENTS_SPECIFICATION.md`, `docs/MVP_PLANNING_FINAL.md` |
| 사업/범위 설명 | `docs/BUSINESS_PLANNING_DOCUMENT.md`, `docs/docs_plan.md` |
| API/DB 계약 | `docs/API_SPECIFICATION.md`, `docs/ERD.md` |
| 런타임/기술 설계 | `docs/TECH_STACK_AND_ARCHITECTURE.md`, `docs/WEBAR_ARCHITECTURE.md`, `docs/AR_BODY_TRACKING.md`, `docs/CLOTH_SIMULATION.md`, `docs/ASSET_PIPELINE.md` |
| 프론트엔드 구현 | `ever/frontend/app`, `ever/frontend/components`, `ever/frontend/hooks`, `ever/frontend/lib` |
| 백엔드 구현 | `ever/backend/app/api`, `ever/backend/app/services`, `ever/backend/app/models`, `ever/backend/app/core` |
| SDK 구현 | `ever/sdk/src`, `ever/sdk/README.md` |
| 파이프라인/운영 | `ever/colab`, `ever/SETUP_GUIDE.md`, `ever/docker-compose*.yml`, `ever/Jenkinsfile`, `ever/nginx`, `ever/monitoring` |
| 테스트 | `ever/backend/tests`, `ever/frontend/tests`, `ever/sdk/src/**/*.test.ts*` |

---

## 11. 결론

현재 저장소를 기준으로 가장 방어 가능한 제품 정의는 다음과 같다.

- **핵심 제품**: 브라우저 기반 Live WebAR 의류 시착 서비스
- **핵심 구현 축**: FastAPI 카탈로그/인증/세션/에셋 관리 + Next.js 시착 UI + VTON/Trellis/UniRig/Masking 파이프라인
- **공식 Launch 보장 범위**: 단일 사용자, 상의 중심, 제한된 품질 범위의 실시간 AR 오버레이
- **보조/후속 축**: 측정, fit evaluation, SDK 상용화, 내부 자산 랩 고도화

즉, 이 저장소는 단순 쇼케이스가 아니라 **문서, 운영, 파이프라인, SDK 가능성까지 포함한 WebAR 가상 피팅 플랫폼 레포지토리**이며, Launch 계약과 현재 구현 상태를 동시에 설명하려면 본 문서 같은 저장소 기준 SRS가 필요하다.

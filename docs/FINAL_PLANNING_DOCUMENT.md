# WebAR 가상 시착 서비스 최종 기획서

> **문서 버전**: 1.1
> **작성일**: 2026-03-05 (갱신: 2026-03-11)
> **프로젝트명**: WebAR 기반 가상 의류 시착 웹 애플리케이션
> **개발 기간**: 2026.02.19 ~ 2026.04.03 (약 6주)
> **팀 규모**: 6명
> **문서 우선순위**: Launch 범위와 우선순위는 본 문서를 기준으로 판단하며, 상세 요구사항은 `REQUIREMENTS_SPECIFICATION.md`, API 계약은 `API_SPECIFICATION.md`, DB 계약은 `ERD.md`를 따른다.

---

## 목차

1. [프로젝트 개요](#1-프로젝트-개요)
2. [타겟 사용자 및 권한 모델](#2-타겟-사용자-및-권한-모델)
3. [시스템 범위](#3-시스템-범위)
4. [기능 요구사항](#4-기능-요구사항)
5. [비기능 요구사항](#5-비기능-요구사항)
6. [유스케이스](#6-유스케이스)
7. [시스템 아키텍처 개요](#7-시스템-아키텍처-개요)
8. [핵심 기술 전략](#8-핵심-기술-전략)
9. [데이터 모델 개요](#9-데이터-모델-개요)
10. [인터페이스 요구사항](#10-인터페이스-요구사항)
11. [브라우저 호환성](#11-브라우저-호환성)
12. [제약 조건](#12-제약-조건)
13. [우선순위 정의](#13-우선순위-정의)
14. [용어 정의](#14-용어-정의)

---

## 1. 프로젝트 개요

### 1.1 목적

본 서비스는 웹 브라우저에서 실시간 바디 트래킹과 3D 의류 렌더링을 통해 사용자가 온라인으로 의류를 가상 시착할 수 있는 WebAR 애플리케이션이다. 별도 앱 설치 없이 모바일/데스크톱 브라우저에서 즉시 의류를 가상 착용할 수 있다.

### 1.2 v1 → v2 전환 배경

v1(매장 미러)은 NVIDIA GPU가 장착된 전용 디바이스를 전제로 설계되었다. TensorRT, CUDA-GL interop, Warp XPBD 등 네이티브 GPU 스택에 의존하여 고성능을 달성했으나, 다음 한계가 명확했다.

| 항목 | v1 매장 미러 | v2 WebAR |
|------|-------------|----------|
| 배포 단위 | 매장별 전용 디바이스 | 브라우저 URL 접속 |
| 하드웨어 의존 | NVIDIA GPU 필수 | GPU 없어도 동작 |
| 사용자 접근성 | 매장 방문 필수 | 온라인 어디서나 |
| 유지보수 | 매장별 원격 관리 | 서버 배포 1회 |
| 확장성 | 디바이스 수 = 매장 수 | 동시 접속 100명+ (목표, 수평 확장 전제) |

**결론**: 온라인 의류 쇼핑몰 연동을 목표로, 브라우저 기반 WebAR로 전환한다.

### 1.3 핵심 목표

- **접근성**: 별도 설치 없이 브라우저에서 즉시 피팅
- **성능**: 모바일 기기에서 30fps 이상 실시간 렌더링
- **에셋 경량화**: Draco + KTX2 압축으로 2MB 이내 에셋
- **프라이버시**: 카메라 영상 서버 전송 금지, 클라이언트 사이드 처리

---

## 2. 타겟 사용자 및 권한 모델

### 2.1 사용자 유형

| 사용자 유형 | 설명 |
|------------|------|
| 일반 소비자 (user) | 온라인 의류 쇼핑몰에서 구매 전 가상 시착 |
| 업체 담당자 (vendor) | 상품 등록, 이미지 업로드, 사이즈 치수 입력, 3D 에셋 관리 |
| 운영자 (manager) | 의류 카탈로그 운영, 에셋/세션 통계 조회, 모니터링 |
| 시스템 관리자 (admin) | 사용자/권한/RBAC, 브랜드, SDK 설정 등 시스템 전체 관리 |

### 2.2 권한 매트릭스 (RBAC)

역할(`users.role`) 기반 접근 제어를 적용한다.

| 기능 | user | vendor | manager | admin |
|------|------|--------|---------|-------|
| 카탈로그 조회 | O | O | O | O |
| 피팅 세션 생성/조회 | 본인 | 익명/자기브랜드 통계 | 전체(운영 목적) | 전체 |
| 신체 측정/핏 평가 저장 | 본인(옵트인) | - | - | - |
| 즐겨찾기 | 본인 | - | - | - |
| 브랜드 생성/삭제 | - | - | - | O |
| 의류/이미지/변형 CRUD | - | 자기 브랜드 | O | O |
| SDK 설정 관리 | - | 자기 브랜드 | O | O |
| 사용자/권한 관리 | - | - | - | O |

> vendor의 리소스 범위는 `users.brand_id`로 강제하며, 타 브랜드 리소스 접근은 403 처리한다.

### 2.3 비회원/회원 기능 매트릭스

| 기능 | 비회원(게스트) | 회원(user) |
|------|-------------|-----------|
| 카탈로그 조회 | O | O |
| 가상 시착 (1회성) | O (사용자 이력 저장 불가, 익명 운영 세션 로그만 내부 기록 가능) | O |
| 신체 측정 결과 저장 | X | O (옵트인) |
| 핏 평가 이력 조회 | X | O |
| 즐겨찾기 | X | O |
| 사이즈 추천 이력 | X | O |

> 비회원도 핵심 경험(시착)은 제공하되, 데이터 저장/이력 기능은 로그인 유도.

---

## 3. 시스템 범위

### 3.1 포함 범위

- 실시간 바디 트래킹 (웹캠 기반 33개 키포인트 추적)
- 3D 의류 가상 시착 (카메라 피드 위 3D 오버레이)
- 의류 카탈로그 (카테고리별 의류 목록, 검색, 페이지네이션)
- 에셋 관리 (사전 제작된 3D 에셋 업로드/연결 및 검수)
- 사용자 관리 (회원가입, 로그인, 역할 기반 권한)
- 관리 대시보드 (카탈로그 CRUD, 통계, 모니터링)
- 핏 기반 사이즈 추천 (신체 치수 vs 의류 치수 비교)
- 실시간 사이즈 매칭 (추천 사이즈/accuracy_grade 오버레이, Size Matching Algorithm 기반)

### 3.2 미포함 범위

- 결제 시스템
- 재고 관리
- 배송 추적 (외부 쇼핑몰 시스템 연동)
- 개인 사용자의 의류 사진 업로드 기반 3D 생성/시착 (`generate-3d`, Post-Launch 실험 범위)
- 전신 사진 업로드 기반 2D 착장 이미지 생성 기능 (`IMAGE_PIPELINE.md` 실험 범위)
- SDK 모듈화 및 오프라인 지원 (P0 — E-VER은 SDK로 재정의됨, 외부 쇼핑몰 임베드 형태)

### 3.3 연동 대상

- 온라인 의류 쇼핑몰 (REST API 연동)
- 3D 에셋 제작 도구 (Blender, CLO3D 등에서 glTF 내보내기)

---

## 4. 기능 요구사항

### FR-001: 실시간 바디 트래킹

| 항목 | 내용 |
|------|------|
| **ID** | FR-001 |
| **우선순위** | 필수 (P0) |
| **설명** | 웹캠을 통해 사용자의 전신을 실시간으로 감지하고 추적한다 |

**세부 요구사항**:

| ID | 요구사항 | 수용 기준 |
|----|---------|----------|
| FR-001-01 | 웹캠 접근 권한을 요청하고 카메라 피드를 획득한다 | Camera API로 비디오 스트림 획득, 권한 거부 시 안내 메시지 표시 |
| FR-001-02 | 사용자 전신에서 33개 키포인트의 3D 좌표를 추출한다 | MediaPipe Pose Landmarker 33 키포인트, x/y/z + visibility + presence |
| FR-001-03 | 월드 좌표(미터 단위)를 함께 제공한다 | MediaPipe world landmarks(힙 중심 원점, 카메라 좌표계) 제공 |
| FR-001-04 | 모바일 환경에서 30fps 이상 트래킹을 유지한다 | Android Chrome 기준 30fps 이상 |
| FR-001-05 | 데스크톱 환경에서 60fps 이상 트래킹을 유지한다 | Chrome/Edge 기준 60fps 이상 |
| FR-001-06 | 트래킹 결과에 스무딩 필터를 적용하여 떨림을 제거한다 | 1-Euro Filter 적응형 스무딩 (속도 기반 컷오프 조절, CHI 2012), 시각적 지터 최소화 |
| FR-001-07 | 키포인트 오클루전 시 visibility 기반으로 처리한다 | 3단계 visibility 정책 적용: `visibility >= 0.5` 현재 값 사용, `0.3 <= visibility < 0.5` 이전 값과 블렌딩, `visibility < 0.3` 이전 값 유지 |
| FR-001-08 | Depth Anything V2 Metric Depth(선택)로 사용자-카메라 거리를 추정한다 | ONNX Runtime Web 기반, 저주기(예: 1~5Hz) 추론 + 실패 시 자동 비활성화 |
| FR-001-09 | 구조화된 사용자 입력과 depth(가능 시) + 세그멘테이션 마스크 + 키포인트를 조합하여 신체 치수 입력 계약을 구성한다 | 측정 방식 canonical 이름은 `silhouette_depth`(Path1·premium), `silhouette_bmi`(Path2·standard), `keypoint`(Path3·estimate), `user_input`이다. Launch MVP는 `structured user_input baseline`(키 필수, 몸무게 선택)을 기본 경로로 사용하고, 자동 측정은 `silhouette_bmi -> keypoint` 순으로 보강한다. 추천 핵심 필드는 어깨/가슴/허리/힙/키이며, 나머지 6개 치수와 depth 기반 정밀 보강은 단계적으로 확장한다. 품질 게이트 통과 시에만 자동 측정값을 갱신한다 |
| FR-001-10 | 사용자 존재를 자동 감지한다 | depth 사용 시 거리(0.5~4m) 기반, 미사용 시 Pose 감지 기반으로 폴백 |
| FR-001-11 | 다중 인원 환경에서 기준 사용자를 프레임 간 연속 추적한다 | IoU 기반 Person Lock, 프레임 간 대상 일관성 유지 (IoU > 0.5) |
| FR-001-12 | 기준 사용자 소실 후 재등장 시 체형 특징 기반으로 재식별한다 | 얼굴 인식 미사용. 체형 벡터(어깨/힙 비율, 신장, 팔/다리 비율) + 상반신 ROI 의류 색상 히스토그램 기반 |
| FR-001-13 | 3명 이상 감지 시 측정을 일시 중단하고 안내 메시지를 표시한다 | "1명만 화면에 서 주세요" 안내, 기준 사용자 소실 시 1.5초 유지 후 안내 |
| FR-001-14 | 카메라 피드에서 역광 여부를 감지한다 | 얼굴 ROI luma / 배경 luma 비율 `0.4~0.6` → 약한 역광, `< 0.4` → 강한 역광, 1Hz 갱신 |
| FR-001-15 | 역광 감지 시 사용자에게 안내하고 측정을 제한한다 | 약한 역광(`0.4~0.6`): 안내 + accuracy_grade 1단계 하향. 강한 역광(`< 0.4`): 안내 + 측정 reject |

---

### FR-002: 가상 시착

| 항목 | 내용 |
|------|------|
| **ID** | FR-002 |
| **우선순위** | 필수 (P0) |
| **설명** | 3D 의류 모델을 사용자 실시간 영상 위에 실제로 입은 것처럼 보이도록 합성한다 |

**세부 요구사항**:

| ID | 요구사항 | 수용 기준 |
|----|---------|----------|
| FR-002-01 | 의류 3D 모델을 MHR 126본에 리깅하여 AR 오버레이한다 | PoseMapper → MHR 스켈레톤에 SkinnedMesh 부착, 아바타는 비표시(visible=false) |
| FR-002-02 | 사용자 포즈 변경 시 의류가 실시간으로 추종한다 | 포즈 변경 후 1프레임 이내 반영 |
| FR-002-03 | 의류 변형은 SkinnedMesh 본 바인딩(P0) + Normal Map Animation(P0.5) + 런타임 물리 LBS+Spring(P0)으로 구현한다 | P0은 포즈 추종 기반 + LBS+Spring 보정, P0.5는 LBS 한계(Candy-Wrapper, 주름 부재) 보완 텍스처 디테일. P2(VAT)는 옵션. 저사양 폴백 시 P0 단독 허용 |
| FR-002-04 | 카메라 피드 위에 3D 의류를 합성하여 표시한다 | 목표는 AR 공간 연출이 아니라 실시간 영상에서 실제 착용처럼 보이는 시각적 사실성 확보 |
| FR-002-05 | Two-Phase Hybrid Fitting으로 의류를 조정한다 | Phase 1: 즉시 비전 측정 → 사이즈 매칭(S~3XL). Phase 2(선택): SAM3DBody 전신 사진 → 개인화 체형 보강. 정적 바디 프리셋 12종은 SAM3DBody로 대체한다. |
| FR-002-06 | 상의+하의 동시 시착을 지원한다 | Stage B/Stretch 범위. Launch 공식 보장은 1벌이며, 최대 2개 의류 동시 렌더링은 후속 최적화 목표로 둔다 |
| FR-002-07 | 사이즈(S~3XL)를 실시간으로 전환하여 시착한다 | 사용자가 사이즈 선택 시 해당 사이즈 독립 GLB 로드 및 표시 |
| FR-002-08 | 실시간 사이즈 매칭 결과(추천 사이즈, accuracy_grade)를 사이드바에 오버레이한다 | 사이즈 매칭 UI가 3D 씬 위에 오버레이, 1초 간격 갱신. Size Matching Algorithm 기반 |
| FR-002-09 | 백그라운드에서 주기적으로 신체 재측정하여 품질을 점진적으로 향상시킨다 | 최초 측정 후 5초 간격(품질 좋음일 때만) 재측정, 내부 `confidence_score` 상한 0.99, UI 표시값 최대 99% |
| FR-002-10 | 다중 인원 상태(감지 수, 잠금 여부)를 시착 화면에 표시한다 | 기준 사용자 외 감지 시 "다른 사람이 화면에 보입니다" 경고 |
| FR-002-11 | 추정된 조명 방향에 맞춰 3D 의류 렌더링 조명을 매칭한다 | **P0**: 고정 AmbientLight + DirectionalLight + MediaPipe segmentationMask 기반 기초 가림(Depth/Occlusion). **P1**: LightEstimator Luma 분석 → AmbientLight 강도 조절 + 방향 추정 → DirectionalLight 매칭 + Depth 합성 가림. Gate Beta = P1 구현 순서 |

---

### FR-003: 의류 카탈로그

| 항목 | 내용 |
|------|------|
| **ID** | FR-003 |
| **우선순위** | 필수 (P0) |
| **설명** | 시착 가능한 의류 목록을 카테고리별로 제공한다 |

**세부 요구사항**:

| ID | 요구사항 | 수용 기준 |
|----|---------|----------|
| FR-003-01 | 카테고리별 의류 목록을 표시한다 | top(상의), bottom(하의), dress(원피스), outer(아우터), accessory(액세서리) 5개 카테고리 |
| FR-003-02 | 의류별 사이즈를 선택할 수 있다 | XS, S, M, L, XL, 2XL, FREE 7개 사이즈 |
| FR-003-03 | 의류별 색상/패턴을 변경할 수 있다 | 텍스처 교체 방식, 최소 3개 색상 옵션 |
| FR-003-04 | 의류 상세 정보를 표시한다 | 이름, 가격, 소재, 사이즈 가이드 |
| FR-003-05 | 의류 검색 기능을 제공한다 | 이름, 카테고리, 태그 기반 검색 |
| FR-003-06 | 의류 목록을 페이지네이션/무한 스크롤로 제공한다 | 한 페이지 최대 20개, 스크롤 시 추가 로드 |

---

### FR-004: 상품 등록 및 에셋 관리

| 항목 | 내용 |
|------|------|
| **ID** | FR-004 |
| **우선순위** | 필수 (P1) |
| **설명** | 업체가 상품을 등록하고, 사전 제작되거나 내부 생성된 3D 에셋을 연결/관리한다 |

**세부 요구사항**:

| ID | 요구사항 | 수용 기준 |
|----|---------|----------|
| FR-004-01 | 업체가 상품 기본 정보를 등록한다 | 이름, 카테고리, 소재, 핏, 브랜드 입력 |
| FR-004-02 | 업체가 상품 이미지를 다중 업로드한다 | **정면(front) 필수 / 후면(back) 선택**, 디테일(detail) 선택, 최대 20장. 사람 착용샷은 제외하고 단일 의류 사진만 허용 |
| FR-004-03 | 업체가 사이즈별 실측 치수를 입력한다 | 어깨너비/가슴단면/총장/허리/힙/소매/인심/밑위, 카테고리별 필수 항목 구분 |
| FR-004-04 | 업로드된 이미지 기반으로 3D 모델을 자동 생성한다 | Image-to-3D API 호출, 비동기 처리, 상태 추적 (`pending` → `processing` → `ready`/`failed`). `processing` 내부에서는 T-Pose 정규화, TRELLIS.2 생성, 리깅, 최적화가 순차 수행될 수 있다 |
| FR-004-05 | 생성된 3D 모델을 후처리하여 최적화한다 | Blender 리토폴로지 + gltf-transform Draco 압축 |
| FR-004-06 | 최종 3D 에셋을 상품에 연결한다 | model_url 설정, 시착 화면에서 로드 가능 |
| FR-004-07 | 카메라 없이도 3D 모델 뷰어로 상품을 확인한다 | 마네킹 뷰, 360도 회전 |
| FR-004-08 | 의류 이미지(앞/뒤) + 실측 치수를 에셋 검수 기준으로 유지한다 | Launch에서는 이미지/실측 치수를 사전 제작 에셋의 품질 검수 기준으로 사용한다. 자동 `generate-3d` 경로는 Post-Launch 승격 후보로 별도 관리 |

> **Launch 경계**: 카탈로그용 의류는 Launch 전에 `상품 + 이미지 + 3D 에셋`을 사전 등록한다. 개인 사용자의 의류 사진 업로드 기반 `generate-3d`는 Launch 범위에서 제외하며, 안정 GPU gateway와 async job/status 인프라 확보 후 승격한다.

---

### FR-005: 사용자 관리

| 항목 | 내용 |
|------|------|
| **ID** | FR-005 |
| **우선순위** | 필수 (P1) |
| **설명** | 회원 기능과 피팅 세션 기록을 관리한다 |

**세부 요구사항**:

| ID | 요구사항 | 수용 기준 |
|----|---------|----------|
| FR-005-01 | 이메일/비밀번호 기반 회원가입을 지원한다 | 이메일 형식 검증, 비밀번호 8자 이상 |
| FR-005-02 | JWT 기반 로그인/로그아웃을 구현한다 | Access Token 15분, Refresh Token 7일 |
| FR-005-03 | 피팅 세션 기록을 저장한다 | 시착한 의류, 사이즈, 스크린샷(선택), 일시 |
| FR-005-04 | 의류 즐겨찾기 기능을 제공한다 | 즐겨찾기 추가/제거, 목록 조회 |
| FR-005-05 | 비회원 시착을 허용한다 | 사용자 이력 미저장, 기본 기능만 사용. 익명 운영 세션 로그는 내부 품질/통계 목적 범위에서만 기록 가능 |
| FR-005-06 | 소셜 로그인을 지원한다 (선택) | Google OAuth 2.0 (P2, 선택사항) |
| FR-005-07 | 역할 기반 접근 제어(RBAC)를 지원한다 | role: 'user', 'vendor', 'manager', 'admin' 구분. vendor는 자기 브랜드 범위만, manager/admin은 운영 범위로 접근 |

---

### FR-006: 관리 대시보드

| 항목 | 내용 |
|------|------|
| **ID** | FR-006 |
| **우선순위** | 필수 (P1) |
| **설명** | 관리자가 카탈로그, 세션, 에셋을 관리하는 대시보드 |

**세부 요구사항**:

| ID | 요구사항 | 수용 기준 |
|----|---------|----------|
| FR-006-01 | 의류 카탈로그 CRUD를 수행한다 | 생성, 조회, 수정, 삭제 + 일괄 작업 |
| FR-006-02 | 피팅 세션 통계를 시각화한다 | 일별/주별/월별 시착 횟수, 인기 의류 TOP 10 |
| FR-006-03 | 에셋 업로드/관리 인터페이스를 제공한다 | FR-004 기능의 관리자 UI |
| FR-006-04 | 사용자 목록 및 활동 이력을 조회한다 | 가입일, 마지막 접속, 시착 횟수 |
| FR-006-05 | 시스템 상태 모니터링을 제공한다 | API 응답 시간, 에러율, 동시 접속자 수 |
| FR-006-06 | 관리자 권한 관리를 지원한다 | ADMIN, MANAGER 역할 구분 |

---

### FR-007: 핏 기반 사이즈 추천

| 항목 | 내용 |
|------|------|
| **ID** | FR-007 |
| **우선순위** | 중요 (P1) |
| **설명** | 신체 측정(포즈 기반 + depth 가능 시 보강) 결과와 의류 실측 치수를 비교하여 Size Matching Algorithm으로 최적 사이즈(S~3XL)를 추천한다 |

**세부 요구사항**:

| ID | 요구사항 | 수용 기준 |
|----|---------|----------|
| FR-007-01 | 신체 측정 결과와 의류 실측 치수를 매칭하여 사이즈를 추천한다 | Launch 핵심 비교 항목은 어깨/가슴/허리/힙/키이며, 확장 항목(팔 길이, 상체 길이 등)은 세부 핏 보강용으로 사용한다 |
| FR-007-02 | 4부위 가중 매칭으로 최적 사이즈(S~3XL)를 추천한다 | 어깨 0.35 + 가슴 0.35 + 소매 0.15 + 총장 0.15 가중 매칭 → 최적 사이즈 + confidence 표시 |
| FR-007-03 | 추천 결과를 시착 화면에 실시간 표시한다 | "M 사이즈 추천 (confidence 87%)" 형태로 Size Matching Algorithm confidence를 표시 |
| FR-007-04 | 사용자가 수동으로 사이즈를 변경할 수 있다 | 추천과 무관하게 S/M/L/XL/2XL/3XL 중 직접 선택 가능 → 해당 사이즈 독립 GLB 로드 |
| FR-007-05 | 사이즈 변경 시 사이즈 매칭 결과가 실시간으로 갱신된다 | 사이즈 변경 후 1초 이내 confidence/accuracy_grade 재계산 |

---

### FR-008: Depth 기반 신체 측정

| 항목 | 내용 |
|------|------|
| **ID** | FR-008 |
| **우선순위** | 선택 (P2) |
| **설명** | Depth Anything V2 Metric Depth(가능 시)를 사용해 신체 측정 정확도를 보강한다. 미지원/불안정 환경에서는 자동 측정을 `silhouette_bmi`/`keypoint`로 하향하고, 추천은 `structured user_input baseline`으로 유지한다 |

> **우선순위 변경**: P1 → P2. Depth Anything V2 ONNX 웹 통합의 기술적 복잡도(100MB 모델, WebGPU/WebGL 폴백, focal length 미확보)를 고려하여 MVP 이후로 연기한다.
> 자동 측정은 `silhouette_bmi -> keypoint` 순으로 하향하고, 자동 측정이 불가능하면 `structured user_input baseline`으로 추천을 유지한다.

**세부 요구사항**:

| ID | 요구사항 | 수용 기준 |
|----|---------|----------|
| FR-008-01 | Depth Anything V2 Metric Depth 모델을 ONNX Runtime Web으로 로드하고 추론한다 | 모델 초기화 < 10초. 추론은 저주기(예: 1~5Hz)로 수행하며 실패 시 자동 비활성화 |
| FR-008-02 | depth map에서 사용자-카메라 거리(m)를 추출한다 | 키포인트 위치 depth 샘플링 + 중앙값 기반 거리(추정치) 산출 |
| FR-008-03 | 거리/스케일 팩터 + 키포인트 좌표를 결합하여 신체 치수(cm)를 계산한다 | 핀홀 모델 기반 역투영(가능 시) + 캘리브레이션/폴백 포함 |
| FR-008-04 | 측정 결과에 accuracy_grade(premium·standard·estimate) 및 신뢰도 점수를 부여한다 | 3-Path 측정 경로에 따라 등급 자동 결정, confidence_score 0~1 |
| FR-008-05 | 측정이 불가능한 환경(거리 초과, 조명 부족)에서 사용자에게 안내한다 | "카메라에 가까이 와주세요" 등 상황별 안내 메시지 |

---

### FR-009: 실시간 핏 평가

| 항목 | 내용 |
|------|------|
| **ID** | FR-009 |
| **우선순위** | 후순위 (P3) — FitEvaluation 적합도% 시스템은 폐기, Size Matching Algorithm으로 대체 |
| **설명** | 신체 치수(측정 방식: `silhouette_depth`/`silhouette_bmi`/`keypoint`/`user_input`)와 의류 실측 치수를 실시간으로 비교하여 핏 적합도를 평가한다 |

> FitType 3-variant(slim/regular/oversize) 기반 적합도% 평가 시스템은 폐기되었다. 대신 4부위 가중 사이즈 매칭 알고리즘(어깨 0.35, 가슴 0.35, 소매 0.15, 총장 0.15)으로 최적 사이즈(S~3XL)를 추천하고 confidence를 산출한다.

> **운영 전략**: FR-009는 신체 치수 입력을 4가지 방식으로 지원하므로 FR-008(Depth 기반 측정, P2)이 미구현이어도 독립적으로 동작한다:
> 1. **user_input** (P0): 키(필수), 몸무게/체형 힌트(선택) 기반 structured baseline
> 2. **keypoint** (P0): MediaPipe 키포인트 비율 기반 추정 (Path3·estimate ±5cm)
> 3. **silhouette_bmi** (MVP/P1): 세그멘테이션 실루엣 + BMI 보간 (Path2·standard ±2cm)
> 4. **silhouette_depth** (P2): 실루엣 + Depth Anything V2 (Path1·premium ±1cm)
>
> MVP에서는 `structured user_input baseline`으로 추천 연속성을 먼저 확보하고, 자동 측정은 `silhouette_bmi -> keypoint` 순으로 정확도를 보강한다.

**세부 요구사항**:

| ID | 요구사항 | 수용 기준 |
|----|---------|----------|
| FR-009-01 | ~~폐기~~ — 4부위 가중 사이즈 매칭 알고리즘으로 대체. 신체 치수와 의류 사이즈별(S~3XL) 실측 치수를 비교하여 최적 사이즈를 추천하고 confidence를 산출한다 | 어깨 0.35 + 가슴 0.35 + 소매 0.15 + 총장 0.15 가중 매칭 → 최적 사이즈(S~3XL) + confidence 산출 |
| FR-009-02 | ~~P3 연기~~ — 항목별(어깨/가슴/허리/힙) 적합도(%)를 산출한다 | suitability_pct는 P3 연기. P0에서는 Size Matching Algorithm confidence로 대체 |
| FR-009-03 | ~~P3 연기~~ — 종합 적합도(%)를 시착 화면에 실시간 표시한다 | P0에서는 추천 사이즈 + accuracy_grade만 표시. 적합도% 게이지는 P3 |
| FR-009-04 | ~~폐기~~ — 사이즈 매칭 상세 결과(항목별 차이cm, 사이즈별 비교)를 확장 패널로 제공한다 | 확장 패널 클릭 시 상세 표 표시 |
| FR-009-05 | 핏 평가 결과를 서버에 저장하여 이력 조회를 지원한다 | 로그인 + 옵트인 세션에서만 피팅 세션에 핏 평가 결과 연동 저장 |

---

### FR-010: 후속 과제 — SDK 및 오프라인 지원

| 항목 | 내용 |
|------|------|
| **ID** | FR-010 |
| **우선순위** | 스코프 아웃 (P3) |
| **설명** | 외부 쇼핑몰 통합을 위한 개발자 SDK와 오프라인 시착 기능을 제공한다 |

> **스코프 조정**: SDK 모듈화 및 오프라인 지원은 6주 일정 내 구현이 비현실적이므로 MVP 이후 후속 작업으로 분류한다. 현재 우선순위 P2 → **P3 (스코프 아웃)** 으로 조정.

**세부 요구사항**:

| ID | 요구사항 | 수용 기준 |
|----|---------|----------|
| FR-010-01 | 가상 시착 기능을 모듈러 ES module SDK로 제공한다 | @e-ver/core, @e-ver/body-tracker, @e-ver/fit-evaluator, @e-ver/renderer |
| FR-010-02 | SDK API 키 기반 인증과 도메인 제한을 지원한다 | sdk_configs 테이블 관리, allowed_origins 검증 |
| FR-010-03 | ONNX 모델과 GLB 에셋을 Service Worker + IndexedDB로 캐시하여 오프라인 시착을 지원한다 | 네트워크 없이 캐시된 에셋으로 시착 가능 |
| FR-010-04 | SDK 사용량 통계(API 호출 수, 시착 횟수)를 대시보드에 제공한다 | rate_limit 적용, 사용량 모니터링 |

---

## 5. 비기능 요구사항

### NFR-001: 성능

> **출시 판정 기준**: `NFR-001-01` ~ `NFR-001-10`은 Launch Must, `NFR-001-11` ~ `NFR-001-18`은 Stretch Goal이다.
> Depth/SDK/오프라인 관련 항목은 해당 기능이 활성화되는 시점부터 적용한다.

| ID | 요구사항 | 목표 | 측정 방법 |
|----|---------|------|----------|
| NFR-001-01 | 바디 트래킹 FPS (모바일) | ≥ 30fps | MediaPipe 추론 시간 측정 |
| NFR-001-02 | 바디 트래킹 FPS (데스크톱) | ≥ 60fps | MediaPipe 추론 시간 측정 |
| NFR-001-03 | 3D 렌더링 FPS (모바일) | ≥ 30fps | requestAnimationFrame 콜백 간격 |
| NFR-001-04 | 3D 렌더링 FPS (데스크톱) | ≥ 60fps | requestAnimationFrame 콜백 간격 |
| NFR-001-05 | 의류 에셋 로드 시간 (모바일) | < 2초 | 네트워크 요청 ~ 렌더 완료 |
| NFR-001-06 | 초기 페이지 로드 시간 | < 3초 | FCP (First Contentful Paint) |
| NFR-001-07 | MediaPipe 모델 초기화 | < 5초 | WASM + 모델 다운로드 ~ 첫 추론 |
| NFR-001-08 | API 응답 시간 (95th percentile) | < 200ms | Prometheus 히스토그램 |
| NFR-001-09 | 메모리 사용량 (모바일) | < 300MB | Chrome DevTools Memory |
| NFR-001-10 | 번들 크기 (gzip) | 카탈로그 진입 < 500KB, 피팅 페이지 추가 < 2.5MB | Vite 빌드 결과(라우트별 청크) |
| NFR-001-11 | 의류 2벌 동시 렌더링 FPS (모바일) | ≥ 25fps | Stage B/Stretch 목표. Launch 성능 합격 기준에는 포함하지 않음 |
| NFR-001-12 | 의류 2벌 동시 렌더링 FPS (데스크톱) | ≥ 45fps | Stage B/Stretch 목표. Launch 성능 합격 기준에는 포함하지 않음 |
| NFR-001-13 | Depth 모델 추론 시간 (데스크톱 WebGPU) | < 40ms | ONNX Runtime 프로파일링 |
| NFR-001-14 | Depth 모델 추론 시간 (모바일/WebGL) | < 200ms | ONNX Runtime 프로파일링 |
| NFR-001-15 | MediaPipe + Depth 결합 FPS (데스크톱) | ≥ 45fps | 병렬 추론 포함 |
| NFR-001-16 | MediaPipe + Depth 결합 FPS (모바일) | ≥ 25fps | 병렬 추론 포함 |
| NFR-001-17 | SDK 번들 크기 (@e-ver/core, gzip) | < 200KB | Vite tree-shaking 후 |
| NFR-001-18 | ONNX 모델 캐시 크기 | < 150MB | IndexedDB + Service Worker |

**번들 분할 전략** (TECH-01):

| 라우트/청크 | 포함 모듈 | 크기 목표 (gzip) | 로드 시점 |
|------------|----------|-----------------|----------|
| 카탈로그 (진입점) | Next.js, TanStack Query, Tailwind, UI 셸 | < 500KB | 즉시 |
| 피팅 페이지 | Three.js, R3F, GLTFLoader, AR 코어 | < 1.5MB | lazy (시착 진입 시) |
| MediaPipe SDK | WASM + pose_landmarker_lite.task | ~10MB | lazy + IndexedDB 캐시 |
| Depth (P2) | ONNX Runtime + DAv2 모델 | ~25MB | lazy + IndexedDB 캐시 |
| 관리 대시보드 | 통계, 에셋 관리 | < 300KB | lazy |

---

### NFR-002: 호환성

| ID | 요구사항 | 목표 | 비고 |
|----|---------|------|------|
| NFR-002-01 | 데스크톱 브라우저 | Chrome, Edge, Firefox, Safari 최신 2버전 | WebGL 2.0 필수 |
| NFR-002-02 | 모바일 OS | Android 10+, iOS 15+ | 카메라 API 지원 필수 |
| NFR-002-03 | 반응형 레이아웃 | 모바일 (360px~) ~ 데스크톱 (1920px) | Tailwind 브레이크포인트 |
| NFR-002-04 | 카메라 해상도 | 최소 640x480, 권장 1280x720 | getUserMedia constraints |
| NFR-002-05 | 점진적 강등 | Lite(Pose+P0) → Lite(Depth/P1 비활성) → Catalog-only | 기능 감지 + 성능 지표 기반 자동 전환 |
| NFR-002-06 | 오프라인 지원 | Service Worker 캐싱 (P3, 스코프 아웃) | 에셋 프리로드 후 오프라인 시착 (FR-010과 동일 스코프) |
| NFR-002-07 | Thermal Throttling | 4단계 (정상→경고→절전→비상) | FPS 히스토리 기반 레벨 전이. Level 2: Depth 비활성+렌더 75%, Level 3: 3D 비활성→카탈로그 전환 |
| NFR-002-08 | 카메라 해상도↔품질 등급 | ≥1280×720: standard, <640×480: 측정 불가 | QualityGate.checkResolution() 에서 grade cap 적용 |

---

### NFR-003: 보안

| ID | 요구사항 | 목표 | 구현 방법 |
|----|---------|------|----------|
| NFR-003-01 | 인증 | JWT 기반 무상태 인증 | Access Token + Refresh Token |
| NFR-003-02 | 전송 암호화 | HTTPS 필수 | TLS 1.3 |
| NFR-003-03 | CORS 정책 | 허용된 오리진만 API 접근 | FastAPI CORSMiddleware |
| NFR-003-04 | XSS 방어 | 사용자 입력 이스케이핑 | Next.js(React) 자동 이스케이핑 + CSP 헤더 |
| NFR-003-05 | CSRF 방어 | Refresh Token 쿠키 사용 시 적용 | SameSite+CSRF 토큰(또는 Origin 검증) |
| NFR-003-06 | 카메라 권한 | 명시적 사용자 동의 필수 | Permissions API, UI 안내 |
| NFR-003-07 | 카메라 데이터 프라이버시 | 카메라 피드 서버 전송 금지 | 클라이언트 사이드 처리만 허용 |
| NFR-003-08 | API Rate Limiting | 분당 60회 제한 | FastAPI 미들웨어 |
| NFR-003-09 | 파일 업로드 검증 (에셋) | 확장자/MIME/크기 검증 | GLB만 허용, 50MB 제한 |
| NFR-003-10 | SQL 인젝션 방어 | 매개변수화 쿼리 | SQLAlchemy ORM 사용 |
| NFR-003-11 | 이미지 업로드 검증 (상품 사진) | 확장자/MIME/크기 검증 | JPEG/PNG/WEBP 허용, 최대 10MB/장 |
| NFR-003-12 | 이미지 악성코드 스캔 | 업로드된 이미지의 악성코드 검사 | 서버 사이드 스캔 후 저장 |

---

### NFR-004: 접근성

| ID | 요구사항 | 목표 | 비고 |
|----|---------|------|------|
| NFR-004-01 | 키보드 네비게이션 | 카탈로그 탐색, 사이즈 선택 | Tab/Enter/Arrow 키 |
| NFR-004-02 | 스크린 리더 지원 | 의류 정보 읽기 | aria-label, role 속성 |
| NFR-004-03 | 색상 대비 | WCAG 2.1 AA 기준 | 대비율 4.5:1 이상 |
| NFR-004-04 | 카메라 미사용 모드 | 트래킹 없이 3D 모델 마네킹 뷰 | 카메라 거부 시 폴백 |

---

### NFR-005: 확장성 및 유지보수

| ID | 요구사항 | 목표 | 비고 |
|----|---------|------|------|
| NFR-005-01 | 동시 접속 | 100명 이상 | 서버 사이드 렌더링 없음 (클라이언트 처리) |
| NFR-005-02 | 의류 카탈로그 규모 | 10,000개 이상 | DB 인덱싱 + 페이지네이션 |
| NFR-005-03 | 에셋 스토리지 | 100GB 이상 | 오브젝트 스토리지 또는 CDN |
| NFR-005-04 | 테스트 커버리지 | BE 90%+, FE 통합 테스트 | pytest + Vitest + Playwright |
| NFR-005-05 | CI/CD | PR 자동 테스트 + 빌드 | Jenkins |
| NFR-005-06 | 모니터링 | API 레이턴시, 에러율 알림 | Prometheus + Grafana |

---

### NFR-006: 개인정보 및 데이터 보관

| ID | 요구사항 | 목표 | 비고 |
|----|---------|------|------|
| NFR-006-01 | 카메라 데이터 | 카메라 영상 서버 전송 금지 | 모든 추론은 클라이언트 내에서 수행 |
| NFR-006-02 | 신체 치수/핏 평가 저장 | 사용자 명시적 동의(옵트인) 기반 | 미동의 시 서버 저장 금지(로컬 처리/표시만) |
| NFR-006-03 | 스크린샷 저장 | 기본 비활성화 + 저장 시 비공개 저장소 사용 | 단기 서명 URL 또는 인증 필요 다운로드 |
| NFR-006-04 | 보관 기간/삭제 | 보관 기간 정의 + 사용자 삭제 요청 처리 | 탈퇴/삭제 요청 시 관련 데이터 삭제 또는 익명화 |
| NFR-006-05 | 로그/모니터링 PII | 민감정보 마스킹 | 신체치수/토큰/키 등 로그 금지 또는 마스킹 |

---

### NFR-007: 운영/관측(Observability)

| ID | 요구사항 | 목표 | 비고 |
|----|---------|------|------|
| NFR-007-01 | 서버 관측 | 로그/메트릭/트레이싱 표준화 | 요청 단위 trace_id로 추적 가능 |
| NFR-007-02 | 클라이언트 품질 관측(RUM) | FPS/추론지연/로딩실패율 수집 | 개인정보 제외(집계/익명화) |
| NFR-007-03 | 백업/복구 | RPO/RTO 목표 정의 | DB 백업 자동화 + 복구 리허설 |

---

## 6. 유스케이스

### 6.1 유스케이스 다이어그램

```
┌─────────────────────────────────────────────────────┐
│                    WebAR 가상 시착 서비스              │
│                                                     │
│  ┌──────────┐                    ┌──────────────┐   │
│  │ 가상시착  │◄──── 일반 사용자 ──▶│ 카탈로그 탐색│   │
│  └──────────┘         │          └──────────────┘   │
│                       │                             │
│  ┌──────────┐         │          ┌──────────────┐   │
│  │ 사이즈   │◄────────┤          │ 즐겨찾기     │   │
│  │ 선택     │         │          │ 관리         │   │
│  └──────────┘         ▼          └──────────────┘   │
│                  ┌──────────┐                       │
│                  │ 세션기록  │                       │
│                  │ 조회     │                       │
│                  └──────────┘                       │
│                                                     │
│  ┌──────────┐                    ┌──────────────┐   │
│  │ 상품등록  │◄──── 업체 ────────▶│ 이미지업로드 │   │
│  │ /치수입력 │         │          └──────────────┘   │
│  └──────────┘         │                             │
│                       │          ┌──────────────┐   │
│                       └─────────▶│ 3D에셋 관리  │   │
│                                  └──────────────┘   │
│                                                     │
│  ┌──────────┐                    ┌──────────────┐   │
│  │ 카탈로그  │◄──── 관리자 ──────▶│ 에셋 관리   │   │
│  │ CRUD     │         │          └──────────────┘   │
│  └──────────┘         │                             │
│                       │          ┌──────────────┐   │
│  ┌──────────┐         └─────────▶│ 통계/모니터링│   │
│  │ 사용자   │                    └──────────────┘   │
│  │ 관리     │                                       │
│  └──────────┘                                       │
└─────────────────────────────────────────────────────┘
```

### 6.2 주요 사용자 시나리오

#### 시나리오 1: 의류 카탈로그 조회 → 가상 시착

```
1. 사용자가 의류 카탈로그를 탐색한다
2. 원하는 의류를 선택한다
3. 카메라 권한을 허용한다 (최초 1회)
4. 시착 화면에서 웹캠 피드 위에 3D 의류가 오버레이된다
5. 사용자 움직임에 따라 의류가 실시간으로 추종한다
6. 사이즈/색상을 변경하며 비교한다 (per-size 독립 GLB 로드)
7. 사이즈 매칭 결과(추천 사이즈, accuracy_grade)를 확인한다 (Size Matching Algorithm 기반)
8. 즐겨찾기에 추가하거나 쇼핑몰 상세 페이지로 이동한다
```

#### 시나리오 2: 업체 상품 등록 → 3D 에셋 생성

```
1. 업체 담당자가 관리 대시보드에 로그인한다
2. 상품 기본 정보(이름, 카테고리, 소재, 핏)를 입력한다
3. 상품 이미지를 업로드한다 (정면 필수 / 후면 선택, 디테일 선택)
4. 사이즈별 실측 치수를 입력한다
5. 3D 모델 자동 생성을 요청한다 (T-Pose 정규화 → TRELLIS.2 Image-to-3D → 후처리)
6. 생성 상태(`pending → processing → ready/failed`)를 모니터링한다
7. 완료된 3D 에셋을 미리보기로 확인한다
8. 상품을 게시한다
```

#### 시나리오 3: AR 피팅 세션 (기술 흐름)

```
1. 사용자가 의류를 선택한다 → 피팅 세션 생성
2. GLB 모델 다운로드 ← CDN/Nginx (Draco + KTX2 압축)
3. 카메라 스트림 시작 → MediaPipe Pose (WASM)
4. 포즈 랜드마크 → 본 매핑 → 의류 메쉬 스키닝 + 렌더링 (30fps+)
5. 신체 치수 측정 → 핏 평가 → UI 오버레이 갱신 (1초 간격)
6. 세션 종료 → 소요 시간 기록
```

#### 시나리오 3-1: 서비스 흐름 기준 핵심 파이프라인

> **검토 기준**: 서비스 흐름은 아래 4단계로 본다. `PoseMapper`는 신체 측정 단계가 아니라, 측정/프리셋 선택 이후의 렌더링 단계에 속한다.

```text
1. 사용자 신체 측정
   - MediaPipe Pose + PersonTracker + QualityGate
   - BodyMeasurement 산출 (랜드마크 + 정면 실루엣)
   - P2 확장: 측면 depth/전용 툴 기반 깊이 보강

2. preset 선택 + body morph
   - 측정치 기반 유사 preset 할당
   - BodyShapeProfile / morph coefficient로 세부 body 조정

3. 의류 적용 + 포즈 반영
   - GarmentAdjustment로 size/fit/ease allowance 반영
   - PoseMapper로 포즈→본 회전 변환
   - Three.js에서 body/garment를 실시간 영상 위에 합성

4. 핏 평가 + 세션 저장
   - 추천 사이즈 + confidence + accuracy_grade 표시 (적합도%/핏 타입은 P3 연기)
   - fitting session 및 측정 결과 저장
```

> **설계 메모**:
> - 1단계의 목표는 `정확한 신체 데이터 산출`
> - 2단계의 목표는 `가장 가까운 기준 body 선택 + 연속 보정`
> - 3단계의 목표는 `실시간 영상에서 실제 착용처럼 보이는 시각적 사실성`
> - 4단계의 목표는 `사용자 피드백 제공 + 세션 기록`

#### 시나리오 3-2: 3D 의류가 실제 영상에 입혀지는 방식

```text
카메라 영상 = 배경 레이어
body preset + body morph = 숨겨진 기준 바디 레이어
garment mesh = body 스켈레톤에 바인딩된 의류 레이어
PoseMapper = 사용자 포즈를 바디/의류 본 회전에 반영
Three.js = 최종 3D 의류를 카메라 배경 위에 합성
```

> **핵심 메커니즘**:
> 1. 카메라 영상은 실사 배경으로 유지된다.
> 2. 사용자의 측정 결과로 가장 가까운 body preset을 고르고 body morph를 적용한다.
> 3. 의류 GLB는 이 기준 바디와 같은 스켈레톤에 바인딩된다.
> 4. PoseMapper가 사용자 포즈를 매 프레임 본 회전으로 변환한다.
> 5. Three.js가 실사 배경 위에 body/garment 결과를 오버레이한다.

> **Level 2에서 기대하는 사실성**:
> - 정면/3-쿼터 시점의 상의 중심 캐주얼 룩에서는, **고사양 데스크톱 기준 거의 실사급에 근접한 라이브 피팅**을 목표로 한다.
> - 사실성의 핵심은 `정확한 body scale`, `자연스러운 pose 추종`, `body-first fitting`, `의류 여유량 조정`, `Normal Map 기반 주름 표현`이다.
> - 모바일은 동일 품질을 보장하기보다 `설득력 있는 실시간 피팅 + 품질 저감 폴백`을 목표로 한다.

> **Level 2에서 아직 보장하지 않는 것**:
> - 디지털 트윈 수준의 정밀 body 재현
> - 런타임 cloth physics 기반 드레이프
> - 카메라 조명과 1:1로 일치하는 그림자/광택
> - 손/소품/머리카락과 의류 간 완전한 self-occlusion

> **성능 기대치**:
> - 데스크톱: 50~60fps 목표
> - 모바일 고성능: 30~40fps 목표
> - 모바일 중간: 25~35fps 목표
> - 저사양은 품질 저감/Depth 비활성화 폴백을 허용

> **중요한 해석**:
> 본 서비스는 "실제 영상 위에서 설득력 있게 입혀 보이는 3D fitting"을 목표로 하며,
> "실제 사람의 완전한 3D 복제 + 모든 환경에서 구분 불가한 물리 시뮬레이션"을 MVP 품질 기준으로 두지 않는다.
> 대신 **고사양 데스크톱의 제한된 카테고리(상의 중심 캐주얼 룩)에서 거의 실사급에 근접한 라이브 피팅**을 우선 달성하고, 이후 Level 3에서 범위를 넓힌다.

#### 시나리오 3-3: high-realism 운영 범위 (확정안)

| 구분 | 공식 목표 범위 |
|------|----------------|
| 우선 디바이스 | 고사양 데스크톱/노트북 (데스크톱급 GPU 또는 Apple M-series급 포함) |
| 공식 시점 | 정면 ~ 3-쿼터 (`약 0~35도`) |
| 공식 동작 | 정지, 팔 벌림, 팔 올림, 가벼운 torso twist, 한 발 전진, 경량 squat |
| 공식 거리 | `1.5~2.5m` (권장 `1.8~2.2m`) |
| 공식 조명 | 실내 정면광/약한 측면광, 강한 역광 제외 |
| 공식 인원 | 단일 사용자 |
| Stage A 공식 의류 | 반팔 티셔츠, 맨투맨/후드, 캐주얼 셔츠 |
| Stage B 공식 의류 | 캐주얼 상의 + 스트레이트/조거/와이드 팬츠 |

| 품질 약속 | 범위 |
|-----------|------|
| `거의 실사급에 근접한 라이브 피팅` | 고사양 데스크톱 + 공식 시점/동작 + Stage A/Stage B 공식 의류 범위 |
| `설득력 있는 실시간 피팅` | 모바일 고성능/중간, 또는 공식 범위를 일부 벗어난 일반 환경 |
| `graceful fallback` | 저사양 모바일, 역광, 복잡 배경, 부분 실패 상황 |

| 초기 비보장 범위 | 이유 |
|----------------|------|
| 긴 코트/재킷 레이어링 | cloth deformation/occlusion 난도 높음 |
| 원피스/스커트 | 하체/치맛단 드레이프 난도 높음 |
| 강한 광택/반투명/얇은 소재 | shading/material matching 난도 높음 |
| 완전 측면/후면 뷰 | body/garment 정합과 실루엣 오차 확대 |
| 점프/달리기/깊은 스쿼트/앉기 | runtime physics/occlusion 부재 |
| 손/가방/머리카락에 의한 심한 가림 | 완전한 occlusion 비지원 |

> **운영 원칙**:
> - `거의 실사급` 표현은 공식 목표 범위 안에서만 사용한다.
> - 공식 범위를 벗어나면 품질 표현은 `설득력 있는 실시간 피팅`으로 낮춘다.
> - Level 3는 비보장 범위를 순차적으로 줄이는 단계로 정의한다.

#### Level 2 → Level 3 품질 강화 우선순위 (확정안)

> Depth/Occlusion/Lighting은 P0으로 승격되었다. 기본 depth compositing, 세그멘테이션 기반 occlusion, 고정 조명은 MVP(P0)에 포함한다.

| 우선순위 | 항목 | P0 범위 | Level 3 확장 |
|---------|------|---------|-------------|
| 1 | `occlusion / compositing` | **P0**: 세그멘테이션 마스크 기반 기본 depth compositing (팔/몸체 앞뒤 정렬) | 고급 self-occlusion (손/소품/머리카락 가림) |
| 2 | `lighting / contact shadow` | **P0**: 고정 AmbientLight + DirectionalLight | LightEstimator 기반 방향 추정 + contact shadow |
| 3 | `body refinement` | P0: 비전 측정 기반 body scale | depth-derived body parameter, 측면/전용 툴 기반 보정으로 torso/hip silhouette 정확도 강화 |
| 4 | `garment deformation refinement` | P0+P0.5: LBS+Spring + NormalMap | 고급 VAT/garment-specific deformation |

> **우선순위 해석**:
> - Level 2(P0)에서 기본 depth compositing + occlusion + 고정 조명으로 합성 품질 기반을 확보한다.
> - Level 3에서는 고급 `self-occlusion`, `방향 조명 매칭`, `실루엣 정합(body refinement)`, `의류 세부 거동(garment deformation)`을 순차 강화한다.

---

## 7. 시스템 아키텍처 개요

### 7.1 전체 시스템 구성

```
┌─────────────────────────────────────────────────────────────────────┐
│                        브라우저 (Next.js + R3F)                        │
│                                                                     │
│  ── 렌더링 경로 (30-60Hz rAF) ──────────────────────────────────── │
│  ┌──────────┐    ┌───────────┐    ┌───────────┐    ┌─────────────┐ │
│  │ 웹캠     │───▶│ MediaPipe │───▶│ PoseMapper│───▶│ Three.js    │ │
│  │ (Camera  │    │ Pose      │    │ 포즈→본   │    │ MHR 본 리깅│ │
│  │  API)    │    │ Landmarker│    │ 매핑      │    │ + 렌더링    │ │
│  └────┬─────┘    └─────┬─────┘    └───────────┘    └──────┬──────┘ │
│       │                │                                   │        │
│  ── 측정 경로 (1Hz) ──│──────────────────────────────────  │        │
│       │                ▼                                   │        │
│       │          ┌────────────────┐                        │        │
│       │          │ PersonTracker  │ 실루엣 추출 + arm clip │        │
│       │          │ QualityGate    │ 해상도/visibility 검증 │        │
│       │          └───────┬────────┘                        │        │
│       │                  ▼                                  │        │
│       │    ┌──────────────────────┐                        │        │
│       └───▶│ Body Measurer        │ 3-Path 측정 (11 치수) │        │
│       │    │ + Depth (P2, 저주기) │                        │        │
│       │    └────────┬─────────────┘                        │        │
│       │             ▼                                       │        │
│  ┌──────────────────────────────────────────────────────┐  │        │
│  │              Fit Evaluation Engine                    │  │        │
│  │  사이즈 매칭 + confidence/accuracy_grade 산출 → UI 오버레이│◀─┘       │
│  └──────────────────────────────────────────────────────┘           │
│                                                                     │
│  ┌──────────────────────────────────────────────────────┐          │
│  │              Cloth Simulation Layer                   │          │
│  │  P0: SkinnedMesh+LBS+Spring + P0.5: NormalMap + P2: VAT │       │
│  └──────────────────────────────────────────────────────┘          │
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

### 7.2 기술 스택 요약

| 영역 | 기술 | 라이선스 |
|------|------|---------|
| 3D 렌더링 | Three.js + react-three-fiber (R3F) | MIT |
| 아바타 | MHR 126본 스켈레톤 (rigged_avatar.glb) + GLTFLoader 직접 로딩 | MIT (자체 구현) |
| Body Tracking | MediaPipe Pose Landmarker (MVP: Lite, P1: Lite+Heavy 캡처 전환) | Apache 2.0 |
| 포즈→본 매핑 | PoseMapper (직접 구현, Tier B 쿼터니언 솔버) | 자체 |
| 물리 엔진 | ~~Rapier.js~~ → P3 후속, MVP 미포함 | Apache 2.0 |
| Cloth Simulation | SkinnedMesh 본 바인딩 (P0) + 런타임 물리 LBS+Spring (P0) + Normal Map Animation (P0.5) + VAT (P2) | - |
| Depth Sensing (P2) | Depth Anything V2 Metric Depth + ONNX Runtime Web | Apache 2.0 |
| 프론트엔드 | Next.js 15 + TypeScript + Zustand + TanStack Query + Tailwind CSS | MIT |
| 백엔드 | Python 3.11+ / FastAPI / SQLAlchemy 2.0 + Alembic | MIT |
| 데이터베이스 | PostgreSQL 16 + Redis 7 | PostgreSQL License / BSD-3 |
| 에셋 전처리 | FLUX.2 Klein 9B T-Pose 정규화 + Qwen2.5-VL-3B VLM | 확인 필요 / Apache 2.0 |
| 에셋 생성 (Post-Launch/internal) | TRELLIS.2 4B Image-to-3D (Google Colab + Gradio 또는 전용 GPU gateway) | MIT |
| 텍스처 생성 | TRELLIS.2 direct PBR / 폴백: xatlas UV + ambientCG/FashionCLIP 또는 StableMaterials + 로고 프로젝션 | MIT / 확인 필요 |
| 자동 리깅 | Proxy Body + Blender DATA_TRANSFER / KD-Tree 웨이트 전사 | - (자체 구현) |
| 에셋 포맷 | glTF/GLB + Draco 압축 + KTX2 텍스처 | Apache 2.0 |
| 인증 | JWT (PyJWT + passlib) | MIT |
| 테스트 | Vitest + Playwright (FE) / pytest + pytest-bdd (BE) | MIT |
| 패키지 관리 | pnpm (FE) / uv (BE) | - |
| 모니터링 | Prometheus + Grafana | Apache 2.0 |
| 인프라 | Docker Compose / Nginx | - |
| UI 컴포넌트 | Shadcn/ui (계획) | MIT |

### 7.3 v1 → v2 기술 매핑

| v1 (매장 미러) | v2 (WebAR) | 전환 근거 |
|---------------|-----------|----------|
| RTMPose + TensorRT | MediaPipe Pose Landmarker | 브라우저 네이티브, GPU 불필요 |
| CUDA-GL interop | WebGL/WebGPU | 브라우저 표준 그래픽 API |
| Warp XPBD (NVIDIA) | SkinnedMesh + LBS+Spring(P0) + NormalMap(P0.5) + VAT(P2) | 본 바인딩 + LBS+Spring MVP, 고급 물리는 후속 |
| OpenGL + moderngl | Three.js + R3F | Next.js(React) 통합, 선언적 씬 그래프 |
| PySide6 + QML | Next.js + Tailwind | 웹 UI, 모바일 반응형 |
| CUDA 스트림 파이프라이닝 | requestAnimationFrame 루프 | 브라우저 이벤트 루프 기반 |
| systemd 서비스 | Nginx 정적 서빙 | 서버 배포 1회, CDN 가능 |

### 7.4 배포 모델

| 환경 | 프론트엔드 | 백엔드 | DB |
|------|-----------|--------|-----|
| 개발 | Vite dev server (5173) | uvicorn --reload (8000) | Docker PostgreSQL |
| 스테이징 | Nginx 정적 서빙 | Docker FastAPI | Docker PostgreSQL |
| 프로덕션 | Nginx + CDN | Docker FastAPI (gunicorn) | Docker PostgreSQL (볼륨 마운트) |

### 7.5 Nginx 라우팅

```
/                → Next.js 프론트엔드
/api/v1/*        → FastAPI 백엔드 (리버스 프록시)
/assets/*        → 에셋 정적 서빙 (GLB, 이미지)
/admin/*         → 관리 대시보드 SPA
```

---

## 8. 핵심 기술 전략

### 8.1 AR 바디 트래킹 파이프라인

#### 파이프라인 구성 (병렬 2경로)

> 렌더링 경로(30-60Hz rAF)와 측정 경로(1Hz)가 병렬 동작한다.
> PersonTracker(실루엣 추출)와 QualityGate(품질 검증)는 측정 경로에 위치한다.

```
웹캠 (Camera API)
  │
  ├═══════════════════════════════════════════════════════════╗
  │  ◀── 렌더링 경로 (30-60Hz rAF) ──▶                       ║
  ▼                                                          ║
MediaPipe Pose Landmarker (MVP: Lite)                        ║
  │  33 키포인트 + 3D 좌표 + 월드 좌표                         ║
  │  + segmentationMask (실루엣용)                            ║
  ▼                                                          ║
1-Euro Filter 적응형 스무딩                                   ║
  │  속도 적응형 지터 제거                                     ║
  ▼                                                          ║
PoseMapper 포즈→본 매핑                                       ║
  │  MHR 126본 쿼터니언 회전값                                  ║
  ▼                                                          ║
Three.js MHR 아바타 본 업데이트 + 의류 리깅                     ║
  ▼                                                          ║
R3F 렌더 (카메라 배경 + 3D 오버레이 + 핏 UI)                   ║
                                                             ║
  ◀── 측정 경로 (1Hz, 별도 타이머) ──▶                        ║
  ┌──────────────────────────────────────────────────────┐   ║
  │ PersonTracker: segmentationMask → 실루엣 너비 추출     │   ║
  │ QualityGate: 해상도·visibility·마스크 커버리지 검증     │   ║
  └────────────────────────┬─────────────────────────────┘   ║
                           ▼                                  ║
  Body Measurer (신체 치수 계산)                               ║
    │  3-Path 측정 → 11개 신체 치수 (cm)                      ║
    │  Path1: 실루엣+depth (premium ±1cm, P2)                ║
    │  Path2: 실루엣+BMI (standard ±2cm, MVP)                ║
    │  Path3: 키포인트 (estimate ±5cm, MVP)                  ║
    ▼                                                        ║
  Fit Evaluation Engine                                      ║
    │  신체 치수 vs 의류 실측 치수 → 사이즈 매칭               ║
    │  추천 사이즈 + confidence + accuracy_grade 산출          ║
    └─────────────→ Zustand store ──→ 렌더링 경로에 반영 ═══╝
  ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄
  [P2] Depth Anything V2 (1-5Hz, 저주기)
    │  ONNX Runtime Web → depth map
    └──→ Body Measurer에 depth 입력 (P2 활성화 시)
```

#### MediaPipe Pose Landmarker 모델 선택

| 모델 | 키포인트 | 정확도 | 속도 (모바일) | 용도 | 단계 |
|------|---------|--------|-------------|------|------|
| **Lite** | 33 | 보통 | 50-60fps | **MVP 기본 (데스크톱+모바일)** | MVP ✅ |
| Full | 33 | 높음 | 40-50fps | 벤치마크/대체 후보 | 후보 |
| Heavy | 33 | 최고 | 30-40fps | 정밀 측정 캡처 전용 (고사양) | P1 |

- **MVP**: Lite 단일 모델로 하드코딩 (런타임 전환 미구현)
- **P1 운영 전략**: 상시 추적은 Lite 유지, 측정 캡처 2~3초 구간에서만 Heavy를 선택적으로 사용
- Full 모델은 운영 기본 경로가 아니라 성능 벤치마크/대체 후보로 유지
- 폴백 조건: FPS < 25 지속 3초 → Depth 비활성화 → 렌더 해상도 축소 (모델 다운그레이드가 아닌 품질 저감)

#### 33개 키포인트 정의

```
인덱스  키포인트명           영역
──────  ──────────────────  ──────
  0     코                   얼굴
  1-6   왼/오른쪽 눈         얼굴
  7-8   왼/오른쪽 귀         얼굴
  9-10  입 왼/오른쪽         얼굴
 11-12  왼/오른쪽 어깨       상반신
 13-14  왼/오른쪽 팔꿈치     상반신
 15-16  왼/오른쪽 손목       상반신
 17-22  왼/오른쪽 손가락     상반신
 23-24  왼/오른쪽 힙         하반신
 25-26  왼/오른쪽 무릎       하반신
 27-28  왼/오른쪽 발목       하반신
 29-30  왼/오른쪽 뒤꿈치     하반신
 31-32  왼/오른쪽 발끝       하반신
```

#### 1-Euro Filter 적응형 스무딩

고정 alpha EMA 대비 장점: 입력 신호의 속도(dx/dt)에 따라 컷오프 주파수를 적응적으로 조절하여, **저속 → 강한 스무딩(지터 제거)**, **고속 → 약한 스무딩(지연 최소화)**를 동시에 달성한다.

- **논문**: Casiez, Roussel, Vogel. "1€ Filter" (CHI 2012)
- 33개 키포인트 × 3축(x, y, z) = 99개 필터 인스턴스
- 권장 파라미터: minCutoff=1.0, beta=0.5, dCutoff=1.0

#### 오클루전 처리 전략

- visibility ≥ 0.5: 현재 값 사용 (정상)
- visibility 0.3~0.5: 이전 값과 블렌딩 (부분 오클루전)
- visibility < 0.3: 이전 값 유지 (완전 오클루전)

#### 프레임 버짓 분배

**렌더링 경로 (매 rAF 프레임, 30-60Hz)**:

| 단계 | 타겟 시간 | 비고 |
|------|----------|------|
| 카메라 프레임 캡처 | < 1ms | drawImage로 canvas에 복사 |
| MediaPipe 추론 | < 12ms | GPU delegate 사용 시 |
| 스무딩 필터 | < 0.5ms | 1-Euro Filter |
| PoseMapper 매핑 | < 0.5ms | MHR 126본 쿼터니언 연산 (포즈 드라이브 본 중심) |
| 본 업데이트 + 렌더 | < 3ms | Three.js 씬 그래프 갱신 |
| **렌더링 경로 합계** | **< 17ms** | **데스크톱 60fps 기준** |

**측정 경로 (1Hz, 별도 타이머)**:

| 단계 | 타겟 시간 | 비고 |
|------|----------|------|
| PersonTracker 실루엣 | < 0.5ms | segmentationMask 기반 |
| QualityGate 검증 | < 0.1ms | 해상도 + visibility 체크 |
| 신체 측정 계산 | < 1ms | 3-Path 측정 (11 치수) |
| 핏 평가 계산 | < 0.5ms | 치수 비교 + 핏 분류 |
| **측정 경로 합계** | **< 2.1ms** | **1Hz → 프레임 영향 미미** |

**Depth 경로 (P2, 1-5Hz, 별도 스케줄)**:

| 단계 | 타겟 시간 | 비고 |
|------|----------|------|
| Depth 추론 | < 40ms (WebGPU) / < 100ms (WebGL) | rAF와 분리, idle 타임 활용 |

> **디바이스별 FPS 목표**: 데스크톱 50-60fps / 모바일 고성능 30-40fps / 모바일 중간 25-35fps

---

### 8.2 PoseMapper 포즈→본 매핑 (Kalidokit 대체)

PoseMapper는 MediaPipe Pose Landmarker v2의 33개 키포인트를 MHR 126본 회전값(쿼터니언)으로 직접 변환하는 자체 구현 모듈이다.

> **Kalidokit 폐기 경위**: Kalidokit은 구버전 `@mediapipe/pose` (v1 API) 기준 설계로, 본 프로젝트의 `@mediapipe/tasks-vision` (v2 API)와 호환 불가. PoC 결과 Tier A(어댑터) 탈락, **Tier B(직접 쿼터니언 솔버) 채택**.

#### MHR 126본 포즈 드라이브 매핑

> **MHR 126본 스켈레톤**(rigged_avatar.glb) 중 포즈 드라이브 대상 13본 + P1 확장 3본(UpperChest, LeftHand, RightHand) + P2 확장 2본(LeftFoot, RightFoot) = 총 18본.
> 아래는 MVP 구현 완료 13본 (나머지 본은 LBS에 의해 자동 추종).

| 본 이름 | 입력 키포인트 | 출력 | 설명 |
|---------|-------------|------|------|
| hips | 23, 24 | position, quaternion | 루트 본 |
| spine | 11, 12, 23, 24 | quaternion | 몸통 전후/좌우 기울기 |
| chest | 11, 12 | quaternion | 가슴 회전 |
| neck | 0, 11, 12 | quaternion | 목 회전 |
| head | 0, 1~10 | quaternion | 머리 회전 |
| leftUpperArm | 11, 13 | quaternion | 왼쪽 상완 |
| leftLowerArm | 13, 15 | quaternion | 왼쪽 전완 |
| rightUpperArm | 12, 14 | quaternion | 오른쪽 상완 |
| rightLowerArm | 14, 16 | quaternion | 오른쪽 전완 |
| leftUpperLeg | 23, 25 | quaternion | 왼쪽 허벅지 |
| leftLowerLeg | 25, 27 | quaternion | 왼쪽 종아리 |
| rightUpperLeg | 24, 26 | quaternion | 오른쪽 허벅지 |
| rightLowerLeg | 26, 28 | quaternion | 오른쪽 종아리 |

- 본별 1-Euro 필터 적용 (속도 적응형 스무딩)
- 파일: `frontend/src/ar/PoseMapper.ts`

---

### 8.3 MHR 아바타 및 바디 프리셋

#### MHR 126본 스켈레톤 채택 근거

- **MHR(Meta Human Rig) 126본 직접 사용** — SAM3DBody GLB 네이밍, twist 본 44개 + face 본 14개 전체 유지
- @pixiv/three-vrm 미사용 — GLTFLoader로 rigged_avatar.glb 직접 로딩
- rigged_avatar.glb: 35.6MB, 19,455 vertices, 126 joints, 1 skin
- visible=false로 GPU 비용 0, 126본 갱신 < 0.1ms/frame
- IndexedDB 캐시로 재방문 시 즉시 사용
- 의류 리깅: Weight Transfer(POLYINTERP_NEAREST) from rigged_avatar.glb
- Two-Phase Hybrid: Phase 1 즉시 비전 측정 → 사이즈 매칭(S~3XL), Phase 2(선택) SAM3DBody 전신 사진 → 개인화 체형 보강. 정적 바디 프리셋 12종은 SAM3DBody shape_params로 대체한다.

#### 바디 프리셋 구성 (대표 anchor 12종 — SAM3DBody 전환 과도기)

> **원칙**: 12개는 `gender x size` 전체 격자가 아니라, Level 2를 빠르게 시작하기 위한 **taxonomy 기반 대표 anchor preset**이다. 장기적으로 SAM3DBody shape_params 기반 연속 파라미터로 대체된다.

| preset_id | base_gender | size_band | upper_body_silhouette | torso_or_pelvis_profile | 용도 |
|-----------|-------------|-----------|------------------------|--------------------------|------|
| `male_xs_narrow_balanced` | male | XS | narrow | balanced | 소형 남성 기준형 |
| `male_s_narrow_tapered` | male | S | narrow | tapered | 슬림 상체형 |
| `male_m_balanced_balanced` | male | M | balanced | balanced | 남성 기본 기준형 |
| `male_m_broad_balanced` | male | M | broad | balanced | 어깨 넓은 M형 |
| `male_l_broad_full` | male | L | broad | full | 상체/몸통 볼륨형 |
| `male_2xl_balanced_full` | male | 2XL | balanced | full | 대형 몸통형 |
| `female_xs_narrow_balanced` | female | XS | narrow | balanced | 소형 여성 기준형 |
| `female_s_narrow_tapered` | female | S | narrow | tapered | 슬림 상체형 |
| `female_m_balanced_balanced` | female | M | balanced | balanced | 여성 기본 기준형 |
| `female_m_broad_balanced` | female | M | broad | balanced | 어깨 넓은 M형 |
| `female_l_broad_full` | female | L | broad | full | 상체/몸통 볼륨형 |
| `female_2xl_balanced_full` | female | 2XL | balanced | full | 대형 몸통형 |

**핵심 해석**: 동일 `base_gender + size_band` 안에서도 silhouette/profile이 다른 복수 preset이 존재할 수 있으며, 최종 선택 키는 `preset_id`다.

---

### 8.4 핏 평가 엔진 (Fit Evaluation Engine)

#### 핏 타입 정의

| 코드 | 한국어 | 기준 (의류 치수 - 신체 치수) |
|------|--------|---------------------------|
| `slim` | 슬림핏 | 여유량 < 3cm |
| `regular` | 레귤러핏(적정핏) | 여유량 3~8cm |
| `oversize` | 오버핏 | 여유량 > 8cm |

#### 측정 항목 (11개)

- `shoulder_width_cm`: 어깨너비
- `chest_circumference_cm`: 가슴둘레
- `waist_circumference_cm`: 허리둘레
- `hip_circumference_cm`: 힙둘레
- `height_cm`: 키
- `arm_length_left_cm`: 좌측 팔길이
- `arm_length_right_cm`: 우측 팔길이
- `inseam_left_cm`: 좌측 인심
- `inseam_right_cm`: 우측 인심
- `torso_length_cm`: 몸통길이
- `neck_to_hip_cm`: 목-엉덩이 길이

#### 신체 치수 입력 방식 (3-Path + user_input)

| 방식 | 우선순위 | accuracy_grade | 설명 |
|------|---------|---------------|------|
| user_input | P0 (MVP) | standard (구조화 입력 경로) | 키(필수), 몸무게/체형 힌트(선택) 기반 structured input. Launch 추천 continuity 기본 경로 |
| keypoint | P0 (MVP) | estimate (±5cm) | MediaPipe 키포인트 비율 + 고정 depth ratio (Path 3) |
| silhouette_bmi | P0 (MVP) | standard (±2cm) | 세그멘테이션 실루엣 + BMI 연속 보간 depth ratio (Path 2). 추천 핵심 필드 자동 보강 경로이며, Launch에서는 structured user_input baseline과 병행 운영 |
| silhouette_depth | P2 | premium (±1cm) | 실루엣 + Depth Anything V2 → Ramanujan II 타원 둘레 (Path 1) |

> Launch 운영 기준: 추천은 `structured user_input baseline`으로 끊기지 않게 유지하고, 자동 측정은 위 표의 순서대로 정확도를 보강한다.

#### 바디 가상화 로드맵 (Level 2 → Level 3)

- **Level 2 (1차 목표)**: 11개 신체 치수 + 바디 프리셋 + coarse body parameters로 3D 피팅의 시각적 설득력을 확보한다.
- **Level 2 fitting 원칙**: 의류 메시만 단독 변형하지 않고, `body preset 선택 -> body mesh coarse morph -> garment adjustment` 순서로 처리한다.
- **Level 2 파라미터 후보**: `shoulder_slope`, `torso_profile`, `pelvis_profile`, `posture_class`
- **Level 3 (후속 확장)**: depth 기반 전후 두께(`chest_depth`, `waist_depth`, `hip_depth`)와 단면 형상 파라미터를 추가해 개인화된 3D 바디 보정을 강화하고, garment deformation도 함께 고도화하여 신체 사실성과 의류 사실성을 동시에 높인다.
- **확장 전략**: Level 2의 B안(신체는 큰 실루엣, 의류는 여유량/길이감 중심)을 먼저 안정화한 뒤, Level 3에서 C안(신체/의류 동시 고도화)으로 확장한다.
- **taxonomy 원칙**: body preset taxonomy는 Level 2와 초기 Level 3에서 초기 바디 선택을 위한 근사 구조로 사용한다. **Level 2 taxonomy는 기본적으로 `base_gender(2: female/male)` x 최소 3축(`size_band`, `upper_body_silhouette`, `torso_or_pelvis_profile`) 조합으로 구성**하고, posture와 extreme 체형은 residual morph로 우선 처리한다. 향후 실측 기반의 상세 body morph가 가능해지면 taxonomy의 역할은 초기화값 제공으로 축소하고, 최종 바디 형상은 연속적인 body parameter와 morph coefficient가 직접 결정한다.
- **preset rollout 원칙**: 초기 제작은 전체 조합 완성이 아니라 대표 preset 우선 전략으로 진행한다. `female/male` 각각에서 대표 `size_band`와 대표 silhouette/profile 조합을 먼저 제작하고, 나머지 조합은 residual morph와 후속 preset 확장으로 보완한다.
- **설계 원칙**: 측정치 계층(11개 치수)과 바디 파라미터 계층(coarse/depth-derived)을 분리해, 추천 시스템과 3D 피팅 파이프라인이 같은 입력을 공유하되 독립적으로 확장되도록 한다.
- **협업 원칙**: 바디 추정 안정화와 의류 적용 개발은 순차가 아니라 병렬로 진행한다. `BodyMeasurement`, `BodyShapeProfile`, `preset_id`, `GarmentScaler` 입력 계약을 먼저 고정하고, 초기에는 mock 데이터와 대표 preset으로 의류 적용 파이프라인을 개발한다.

#### 역할 분담 원칙 (임베디드 비전 / 백엔드 / 데이터)

| 영역 | 1차 책임 | 핵심 산출물 | 비고 |
|------|---------|-----------|------|
| 카메라 입력, Pose, Person Lock, QualityGate | 임베디드 비전 | `BodyMeasurement`, `BodyShapeProfile`, `accuracy_grade`, `confidence_score` | 측정 성공률/지연/FPS 책임 |
| 측정 결과 계약, 세션 저장, 사용자 신체 프로필 저장, preset/garment 메타데이터 API | 백엔드 | REST API, preset 조회 API, fitting session 저장, 사용자 신체 프로필 저장, asset 메타데이터 | AR 시각화 알고리즘 자체보다 인터페이스/오케스트레이션 책임 |
| preset taxonomy, body morph 규칙, garment adjustment 규칙, extreme preset 설계 | 데이터 | preset 정의표, morph coefficient 테이블, fit/ease allowance 룰셋 | taxonomy는 과도기 구조이며 장기적으로는 morph coefficient 중심으로 축소 가능 |
| body mesh coarse morph, garment adjustment 런타임 적용 | 백엔드+데이터 협업 | `preset_id -> body morph params -> garment adjustment params` | 프론트 런타임 적용 기준 계약 우선 고정 |

> **업무 경계**: 임베디드 비전은 "카메라 입력 → 신체 데이터 산출"까지를 1차 책임으로 하고, 백엔드/데이터는 "신체 데이터 → body preset/body morph/garment adjustment → 시각화 규칙"을 1차 책임으로 한다. 단, 인터페이스 정의(`BodyMeasurement`, `BodyShapeProfile`, `preset_id`, `BodyMorphResult`, `GarmentAdjustmentInput`)는 공동으로 고정한다.

#### 인터페이스 고정안 (Level 2 기준)

```typescript
interface BodyMeasurement {
  shoulder_width_cm: number;
  chest_circumference_cm: number;
  waist_circumference_cm: number;
  hip_circumference_cm: number;
  height_cm: number;
  arm_length_left_cm: number;
  arm_length_right_cm: number;
  inseam_left_cm: number;
  inseam_right_cm: number;
  torso_length_cm: number;
  neck_to_hip_cm: number;
  accuracy_grade: 'premium' | 'standard' | 'estimate';
  confidence_score: number;
}

interface BodyShapeProfile {
  shoulder_slope: 'flat' | 'normal' | 'steep';
  torso_profile: 'shallow' | 'balanced' | 'deep';
  pelvis_profile: 'flat' | 'balanced' | 'prominent';
  posture_class: 'neutral' | 'rounded_shoulder' | 'sway_back';
}

interface PresetSelectorOutput {
  preset_id: string;
  preset_score: number;
  size_band: 'XS' | 'S' | 'M' | 'L' | 'XL' | '2XL' | 'FREE';
}

// note: preset_id는 Level 2/초기 Level 3의 초기 바디 선택용 키이며,
// 장기적으로는 continuous body parameter space의 초기화값 역할로 축소된다.
// Level 2 최소 taxonomy 구조: base_gender(2) x size_band x upper_body_silhouette x torso_or_pelvis_profile
// 초기 제작 전략: female/male 각각 대표 preset부터 우선 제작 후 점진 확장

interface BodyMorphResult {
  torso_scale: number;
  chest_scale: number;
  waist_scale: number;
  hip_scale: number;
  shoulder_adjust: number;
  posture_adjust: 'neutral' | 'rounded_shoulder' | 'sway_back';
}

interface GarmentAdjustmentInput {
  garment_id: string;
  size: 'XS' | 'S' | 'M' | 'L' | 'XL' | '2XL' | 'FREE';
  // fit_type 폐기 — per-size 독립 GLB(S~3XL)로 대체, Size Matching Algorithm이 최적 사이즈 결정
  preset_id: string;
  morph: BodyMorphResult;
}
```

| 계약 | 1차 생산자 | 1차 소비자 | 용도 |
|------|-----------|-----------|------|
| `BodyMeasurement` | 임베디드 비전 | 데이터, 백엔드 | 측정 원천 데이터 |
| `BodyShapeProfile` | 임베디드 비전 | 데이터 | body preset/body morph 입력 |
| `PresetSelectorOutput` | 데이터 | 백엔드, 렌더링 파이프라인 | 기준 바디 선택 |
| `BodyMorphResult` | 데이터 | 백엔드, 렌더링 파이프라인 | 신체 메시 coarse morph |
| `GarmentAdjustmentInput` | 백엔드+데이터 | 렌더링 파이프라인 | 의류 미세 조정 입력 |

#### 초기 대표 preset 세트 제안 (논의 초안)

> **목표**: 전체 조합 완성이 아니라, Level 2를 빠르게 시작할 수 있는 대표 body anchor를 우선 제작한다.
> **권장 초기 수량**: `female 6 + male 6 = 총 12개`
> **preset_id 규칙**: `{base_gender}_{size_band}_{upper_body_silhouette}_{torso_or_pelvis_profile}`

| preset_id | base_gender | size_band | upper_body_silhouette | torso_or_pelvis_profile | 용도 |
|-----------|-------------|-----------|------------------------|--------------------------|------|
| `female_s_narrow_tapered` | female | S | narrow | tapered | 슬림 상체 기본형 |
| `female_m_balanced_balanced` | female | M | balanced | balanced | 여성 기본 기준형 |
| `female_l_broad_full` | female | L | broad | full | 상체/몸통 볼륨형 |
| `female_m_broad_balanced` | female | M | broad | balanced | 어깨 넓은 균형형 |
| `female_m_balanced_full` | female | M | balanced | full | 복부/골반 볼륨형 |
| `female_l_balanced_balanced` | female | L | balanced | balanced | 중대형 기준형 |
| `male_s_narrow_tapered` | male | S | narrow | tapered | 슬림 남성 기본형 |
| `male_m_balanced_balanced` | male | M | balanced | balanced | 남성 기본 기준형 |
| `male_l_broad_full` | male | L | broad | full | 상체 볼륨형 |
| `male_m_broad_tapered` | male | M | broad | tapered | V-shape 기준형 |
| `male_l_balanced_full` | male | L | balanced | full | 복부 볼륨형 |
| `male_m_balanced_tapered` | male | M | balanced | tapered | 균형형-슬림 토르소 |

> **선정 원칙**:
> - 각 성별에서 `M balanced balanced`를 기준 anchor로 둔다.
> - `S narrow tapered`, `L broad/full`로 양 끝단 실루엣을 먼저 커버한다.
> - 나머지 3개는 서비스에서 자주 등장할 중간형(V-shape, broad upper, full torso/hip)을 보강한다.
> - `posture_class`, extreme 체형, 세부 pelvis 차이는 초기 preset 증가보다 residual morph에서 우선 흡수한다.

| 대표 preset 유형 | 포함 이유 | 예시 |
|------------------|----------|------|
| 기준 anchor | 각 성별의 중앙 기준 body. 다른 preset/morph의 비교 기준점 | `female_m_balanced_balanced`, `male_m_balanced_balanced` |
| 소형 슬림형 | 작은 체격 + taper 체형 커버 | `female_s_narrow_tapered`, `male_s_narrow_tapered` |
| 대형 볼륨형 | large body + broad/full 볼륨 extreme anchor | `female_l_broad_full`, `male_l_broad_full` |
| 상체 확장형 | broad shoulder/V-shape 계열 상의 핏 보정 | `female_m_broad_balanced`, `male_m_broad_tapered` |
| torso/full형 | 복부/골반/몸통 볼륨 차이 보강 | `female_m_balanced_full`, `male_l_balanced_full` |
| 대형 표준/중간형 | large standard 또는 중간 메움 anchor | `female_l_balanced_balanced`, `male_m_balanced_tapered` |

> **요약 기준**:
> - 각 성별 6개는 `기준형 1 + 소형/대형 extreme 2 + 상체형/몸통형 차이 2 + 중간 메움 1` 구조로 구성한다.
> - 목적은 전체 체형 완성이 아니라, Level 2에서 residual morph가 안정적으로 붙을 수 있는 대표 body anchor를 먼저 확보하는 것이다.
> - **서비스 원칙**: 의류 범위가 아직 고정되지 않았으므로 초기 preset 구성은 여성/남성 비율을 대칭으로 유지하고, 특정 상품군에 치우치지 않는 범용형 구조를 우선한다.
> - **테스트 원칙**: 내부 검증은 남성 캐주얼 의류를 우선 사용하되, 여성도 스커트/원피스보다 캐주얼 룩 기준으로 먼저 검증한다. 단, preset 설계 자체는 장기 서비스 범위를 고려해 범용성을 유지한다.
> - **검증 단계 원칙**: 1차는 상의 단독 피팅(A안)으로 시작하고, body morph/preset/garment adjustment가 안정화되면 2차에서 상의+하의 동시 피팅(B안)으로 확장한다.

> **확장 순서**:
> 1. `XL`, `XS` 밴드 추가
> 2. `prominent pelvis` 전용 preset 보강
> 3. extreme preset group(`athletic_v`, `curvy_a`, `plus_round`) 추가
> 4. 후속 단계에서 preset 의존도를 낮추고 continuous morph coefficient 비중 확대

#### Stage A 검증 범위: 상의 단독 피팅

> **목표**: body morph / preset / garment adjustment / PoseMapper의 핵심 정합 문제를 상의 단독에서 먼저 검증한다.
> **검증 순서**: `A안(상의 단독)` 안정화 후 `B안(상의+하의 동시)`로 확장한다.

| 우선순위 | 카테고리 | 이유 | 검증 포인트 |
|---------|----------|------|------------|
| P0 | 남성 반팔 티셔츠 | 가장 단순한 상의 기준형, body scale 오차 확인에 적합 | 어깨선, 가슴 여유량, 밑단 위치 |
| P0 | 남성 맨투맨/후드 | 캐주얼 검증 중심축, torso volume/소매 여유량 검증 | 소매 길이, torso fullness, 주름 반응 |
| P0 | 남성 캐주얼 셔츠 | collar/전면 플래킷/어깨 정합 검증 | 목둘레, 버튼 라인, 어깨 seam |
| P1 | 여성 캐주얼 티셔츠 | 여성 base body anchor 검증 | chest/waist 실루엣, 밑단 위치 |
| P1 | 여성 맨투맨/캐주얼 셔츠 | broad/full torso형 검증 보완 | 소매/어깨/상체 볼륨 반영 |

> **운영 원칙**:
> - 내부 테스트는 남성 캐주얼 상의를 우선한다.
> - 여성 검증도 캐주얼 상의부터 진행한다.
> - 재킷/아우터, 하의, 원피스/스커트는 Stage A 통과 후 순차 확장한다.

#### Stage A 실패 판정 기준

| 항목 | 실패 조건 (권장) | 의미 |
|------|------------------|------|
| 어깨선 정합 | 어깨 seam이 실제 어깨 기준선에서 눈에 띄게 이탈 | preset/body morph 오차 |
| 목/카라 정합 | 목둘레가 뜨거나 목을 과도하게 침범 | neck/chest scale 또는 rig 문제 |
| torso 실루엣 | 가슴/허리 여유량이 fit_type 의도와 다르게 보임 | garment adjustment 실패 |
| 소매 길이/회전 | 소매 끝단이 손목 기준에서 지속적으로 어긋남, 팔 회전 시 twist 과다 | arm scale 또는 PoseMapper/weight 문제 |
| 밑단 위치 | 밑단이 torso/hip 기준에서 과도하게 뜨거나 내려감 | torso_length/neck_to_hip 반영 실패 |
| 관통/클리핑 | 빠른 포즈 변경 시 body 관통이 빈번하게 보임 | collision margin/body morph 문제 |
| 시간 안정성 | 정지 자세에서도 지터 또는 fit_type 시각 변화가 눈에 띔 | smoothing/measurement stability 문제 |
| 성능 | 데스크톱 목표 FPS 미달이 지속되거나, 모바일 폴백 없이 프레임 급락 | 실시간 운영 불가 |

#### Stage A 합격 기준 (수치화 권장안)

| 항목 | 데스크톱 기준 | 모바일 기준 | 비고 |
|------|--------------|------------|------|
| 렌더링 성능 | 평균 `>= 50fps`, P95 `>= 45fps` | 평균 `>= 30fps` (고성능), `>= 25fps` (중간) | 30초 기준 테스트 클립 |
| 정지 자세 지터 | 3초 정지 자세에서 주요 기준선(어깨선/밑단) 화면 드리프트 `<= 5px @ 720p` | `<= 8px @ 720p` | 1-Euro Filter 적용 기준 |
| 어깨/목/밑단 정합 | 어깨선/카라/밑단의 지속 오차가 `2cm equivalent` 이내 | `3cm equivalent` 이내 | 시각 기준선 + 내부 리뷰 병행 |
| 소매 정합 | 손목 기준 소매 끝단 오차 `<= 3cm equivalent` | `<= 4cm equivalent` | 정지/팔 들기 동작 포함 |
| 관통/클리핑 | 눈에 띄는 관통 프레임 비율 `< 2%`, 연속 관통 `> 10프레임` 금지 | `< 5%` | 빠른 포즈 전환 구간 포함 |
| fit 안정성 | 동일 garment/preset/pose에서 10초 내 fit_type/preset 재선택 `<= 1회` | `<= 1회` | 측정 재갱신 포함 |
| 내부 사실성 평가 | P0 카테고리 평균 `>= 4.0/5`, 최저 카테고리 `>= 3.5/5` | 평균 `>= 3.5/5` | 5점 척도 내부 리뷰 |

> **A → B 전환 기준 (권장)**:
> - 남성 캐주얼 상의 3종과 여성 캐주얼 상의 2종에서 주요 실패 항목이 반복적으로 재현되지 않을 것
> - 상기 Stage A 합격 기준을 핵심 카테고리에서 만족할 것
> - 고사양 데스크톱 기준 시각적 품질이 "거의 실사급에 근접"한다는 내부 합의가 있을 것
> - 모바일 폴백 경로가 깨지지 않을 것

#### Stage A 테스트 장면 범위 (권장 기본안)

| 항목 | 기본 범위 | 목적 |
|------|----------|------|
| 우선 디바이스 | 고사양 데스크톱 1순위, 모바일 고성능 smoke test 2순위 | high-realism 기준선 확보 |
| 카메라 해상도 | 최소 1280×720 | 상의 seam/밑단/카라 관찰 가능 수준 확보 |
| 카메라 거리 | 기본 `1.5~2.5m`, 권장 중심 `1.8~2.2m` | 전신 측정 안정성 + 상의 시각 품질 균형 |
| 프레이밍 | 초기 측정 시 전신, 검증 시 상체 중심(머리~골반) 유지 가능 | 측정과 상의 시착 검증을 분리 |
| 조명 조건 | 정면 또는 측면 전면광, 강한 역광 금지 (`FR-001-15` 통과 조건) | 광량/실루엣 안정성 확보 |
| 배경 조건 | 단색 또는 저복잡 배경 권장 | 실루엣/시각 평가 편차 감소 |
| 의류 조건 | regular fit 우선, 이후 slim/oversize 비교 | baseline 정합 확보 후 난도 상승 |

| 포즈 세트 | 기준 | 확인 항목 |
|---------|------|----------|
| 정면 중립 자세 | 팔 자연 하강 | 어깨선, 목, 밑단 기준선 |
| 정면 팔 벌림 30~45도 | torso silhouette 노출 | 가슴/허리 여유량, 소매 연결부 |
| 정면 팔 올림 90도 | 관절 변형 확인 | 소매 twist, 밑단 상승, 관통 |
| 좌/우 3-쿼터 20~35도 | 측면 실루엣 일부 노출 | 어깨/가슴 정합, 옆선 자연스러움 |
| 좌/우 torso twist 15~25도 | 상체 회전 | 주름 반응, 카라/플래킷 정합 |

> **제외 조건**:
> - 강한 역광, 과도한 오클루전, 복잡한 다중 인원 환경, 과한 상체 숙임/점프 동작은 Stage A 기본 검증 범위에서 제외한다.
> - 이러한 조건은 A 통과 후 robustness test 또는 Stage B 이후 확장 검증으로 이동한다.

#### Stage B 검증 범위: 상의+하의 동시 피팅

> **목표**: 상의와 하의가 동시에 존재할 때 waist/hip 정합, 상하의 경계, 루트 본/하체 포즈 추종, 2벌 동시 렌더 성능을 검증한다.
> **전제**: Stage A 합격 기준 충족 후 진입한다.

| 우선순위 | 조합 | 이유 | 핵심 검증 포인트 |
|---------|------|------|------------------|
| P0 | 남성 티셔츠 + 스트레이트 팬츠 | 가장 기본적인 상하의 조합 | 허리선 연결, 상의 밑단/팬츠 상단 간섭 |
| P0 | 남성 맨투맨/후드 + 조거/와이드 캐주얼 팬츠 | torso fullness + 하체 볼륨 동시 확인 | 밑단 뜸, 힙/골반 실루엣, 무릎 추종 |
| P0 | 남성 셔츠 + 슬랙스/데님 | 상체 정합 + 하의 길이감 확인 | 카라/허리선/인심 정합 |
| P1 | 여성 티셔츠 + 스트레이트 팬츠 | 여성 base body + 하의 baseline | 허리/골반 연결부, 밑단 위치 |
| P1 | 여성 맨투맨/셔츠 + 와이드/캐주얼 팬츠 | broad/full torso와 lower volume 동시 확인 | 골반 실루엣, 밑단/팬츠 겹침 |

| Stage B 추가 실패 항목 | 실패 의미 |
|----------------------|----------|
| 상의 밑단과 하의 허리선이 지속 충돌/이격 | torso_length, waist/hip morph, garment margin 문제 |
| 걷기/무릎 들기 시 팬츠 관통이 빈번 | lower body rig/margin 문제 |
| 상하의 동시 렌더 시 FPS 급락 | 2벌 동시 운영 불가 |
| 골반/힙 볼륨이 preset 의도와 다르게 보임 | lower body morph 부족 |

> **Stage B 기본 포즈 세트**:
> - 정면 중립 자세
> - 제자리 한 발 전진
> - 무릎 약간 굽힘(경량 squat)
> - 좌/우 3-쿼터 20~35도
> - 팔 올림 90도 + torso twist

#### Stage B 합격 기준 (수치화 권장안)

| 항목 | 데스크톱 기준 | 모바일 기준 | 비고 |
|------|--------------|------------|------|
| 2벌 동시 렌더 성능 | 평균 `>= 45fps`, P95 `>= 40fps` | 평균 `>= 25fps` | `NFR-001-11/12` 정렬 |
| 허리선/밑단 정합 | 상의 밑단-하의 허리선의 지속 오차 `<= 3cm equivalent` | `<= 4cm equivalent` | 정면/3-쿼터 기준 |
| 하의 길이/인심 정합 | 팬츠 길이/무릎 추종 오차 `<= 4cm equivalent` | `<= 5cm equivalent` | 한 발 전진 + 경량 squat 포함 |
| 상하의 간섭/관통 | 눈에 띄는 상하의 간섭 또는 body clipping `< 3% frames` | `< 7% frames` | 연속 실패 `> 15프레임` 금지 |
| lower-body 안정성 | 10초 동작 구간에서 preset/fit_type 재선택 `<= 1회` | `<= 1회` | 걷기/회전 포함 |
| 내부 사실성 평가 | P0 조합 평균 `>= 3.8/5`, 최저 조합 `>= 3.3/5` | 평균 `>= 3.3/5` | 5점 척도 내부 리뷰 |

> **Stage B 통과 기준 (권장)**:
> - 남성 P0 조합 3종, 여성 P1 조합 2종에서 상기 기준을 만족할 것
> - 2벌 동시 렌더링 시 허리선/골반/인심 정합이 반복적으로 무너지지 않을 것
> - Stage B 통과 후 재킷/아우터, 원피스/스커트, robustness test로 확장한다.

#### 핏 평가 UI 오버레이

```
┌──────────────────────────────────────────────────────────┐
│  ┌─────────────────┐                                     │
│  │ 핏 평가 사이드바 │     [3D 시착 씬]                    │
│  │                 │                                     │
│  │ 추천: M (87%)   │                                     │
│  │ 등급: Standard  │                                     │
│  │                 │                                     │
│  │                 │                                     │
│  │ ▼ 상세 보기     │                                     │
│  │ ┌─────────────┐ │                                     │
│  │ │ 어깨 +2.8cm │ │                                     │
│  │ │ 가슴 +3.5cm │ │                                     │
│  │ │ 허리 -0.3cm │ │                                     │
│  │ │ 힙   +4.2cm │ │                                     │
│  │ └─────────────┘ │                                     │
│  └─────────────────┘                                     │
└──────────────────────────────────────────────────────────┘
```

| 요소 | 스타일 | 설명 |
|------|--------|------|
| 사이드바 배경 | 반투명 (rgba(0,0,0,0.7)) | 3D 씬 위 오버레이 |
| 추천 사이즈 뱃지 | 최적 사이즈(S~3XL) + confidence% | Size Matching Algorithm 결과 |
| confidence 표시 | Size Matching confidence% 뱃지 | 적합도% 게이지는 P3 연기, confidence 수치로 대체 |
| 등급 표시 | Premium(±1cm) / Standard(±2cm) / Estimate(±5cm) | accuracy_grade 뱃지 |
| 치수 차이 | 양수=초록(여유), 음수=빨강(타이트) | 색상으로 구분 |

---

### 8.5 의류 시뮬레이션 전략 (Cloth Simulation)

#### 우선순위 계층화

```
┌─────────────────────────────────────────────────────────────┐
│                  우선순위 기반 Cloth Simulation                │
│                                                             │
│  P0 (MVP): SkinnedMesh 본 바인딩                             │
│    → PoseMapper 본 회전으로 의류 SkinnedMesh 변형              │
│    → MHR 126본 아바타 스켈레톤에 의류 바인딩                    │
│    → 사이즈별(S~3XL) 독립 GLB 로드                            │
│                                                             │
│  P0 (핵심): 런타임 물리 (LBS + Spring 보정)                   │
│    → SkinnedMesh LBS + 소매/밑단 Spring 보정                 │
│    → 실시간 의류 변형 기본 물리                               │
│                                                             │
│  P0.5 (텍스처 디테일): Normal Map Animation                   │
│    → 관절 각도 기반 주름 노멀맵 블렌딩                         │
│    → LBS 한계(Candy-Wrapper, 주름 부재) 보완                  │
│    → GPU 비용 < 0.5ms, 정면 뷰에서 사실감 대폭 향상           │
│    → 저사양 GPU에서 P0 단독 폴백 (점진적 강등 전략)           │
│                                                             │
│  P2: VAT 프리베이크                                          │
│    → Blender cloth sim → 텍스처 인코딩                       │
│    → 사전 정의 모션에 대한 고품질 변형                         │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

#### P0 + P0.5 결합 효과

| 계층 | 역할 | 프레임 비용 |
|------|------|-----------|
| P0 (SkinnedMesh + LBS+Spring) | 거시적 동작 — 본 회전에 의한 메쉬 변형 + Spring 보정 | < 1ms |
| P0.5 (Normal Map) | 미시적 주름 — 관절 각도에 따른 표면 디테일 | < 0.5ms |
| **P0 + P0.5 합계** | **정면 시착 기준 충분한 시각 품질** | **< 1.5ms** |

#### 의류 타입별 고정 본

| 의류 타입 | 고정 본 | 자유 영역 |
|----------|---------|----------|
| 상의/top (T셔츠) | leftShoulder, rightShoulder, neck | 소매 끝단, 밑단 |
| 아우터/outer (재킷) | leftShoulder, rightShoulder, neck, chest | 소매, 라펠, 밑단 |
| 하의/bottom (바지) | hips | 바지 끝단 |
| 하의/bottom (치마) | hips | 전체 치맛단 |
| 원피스/dress | leftShoulder, rightShoulder, spine | 치맛단 |

#### 사이즈별 독립 GLB 파라미터

> FitType 3-variant(slim/regular/oversize) 기반 분류는 폐기되었다. 대신 사이즈별(S~3XL) 독립 GLB를 사용하며, 4부위 가중 사이즈 매칭 알고리즘으로 최적 사이즈를 추천한다.

| 사이즈 | 독립 GLB | 충돌 마진 | 노멀맵 강도 | 비고 |
|--------|----------|----------|-----------|------|
| S~3XL 각각 | 개별 리깅된 GLB | 사이즈별 조정 | 사이즈별 조정 | 사이즈 변경 시 해당 GLB 로드 |

> **MVP 스코프 조정**: MVP에서는 대표 사이즈(M 또는 L) GLB를 우선 제작하고, 나머지 사이즈는 순차 확장한다.

#### Normal Map Animation 관절 매핑

```
팔꿈치 (0°~150°):
  0°~30°   → 노멀맵 A (주름 없음, 펴진 소매)
  30°~90°  → 노멀맵 A→B 블렌딩 (약한 주름)
  90°~150° → 노멀맵 B→C 블렌딩 (강한 주름)

무릎 (0°~120°):
  0°~20°   → 노멀맵 A (펴진 바지)
  20°~70°  → 노멀맵 A→B 블렌딩
  70°~120° → 노멀맵 B→C 블렌딩

허리 굽힘 (0°~90°):
  0°~30°   → 노멀맵 A (펴진 상태)
  30°~60°  → 노멀맵 A→B 블렌딩
  60°~90°  → 노멀맵 B (최대 주름)
```

#### 의류 타입별 노멀맵 프리셋

| 의류 타입 | 노멀맵 수 | 변화 영역 |
|----------|----------|----------|
| T셔츠 | 3장 | 소매(팔꿈치), 앞판(허리) |
| 셔츠 | 4장 | 소매, 앞판, 등판 |
| 바지 | 3장 | 무릎, 허벅지, 엉덩이 |
| 치마 | 2장 | 전체 |
| 재킷 | 4장 | 소매, 앞판, 등판, 라펠 |

#### 기능 감지 및 품질 모드 선택

```
시작
  │
  ▼
WebGL 2.0 지원?  ──(예)──▶  GPU Tier ≥ 2?  ──(예)──▶  P0 + P0.5: SkinnedMesh+LBS+Spring + NormalMap (MVP 기본)
  │                            │
  (아니오)                     (아니오)
  │                            │
  ▼                            ▼
P0 only:                    P0 only:
SkinnedMesh만              SkinnedMesh만
(저사양 폴백)              (저사양 폴백)
```

#### 성능 목표

| 모드 | 타겟 FPS | 프레임 버짓 | GPU 메모리 |
|------|---------|-----------|-----------|
| SkinnedMesh+LBS+Spring + NormalMap (P0+P0.5) | 60fps | < 3ms | ~20MB |
| SkinnedMesh only (P0) | 60fps | < 1ms | ~10MB |
| + VAT (P2) | 60fps | ~0ms (텍스처 샘플링) | ~30MB |

---

### 8.6 에셋 파이프라인

#### 전체 워크플로우

```
내부/후속 에셋 생성 파이프라인 (Launch 공식 사용자 경로 아님)
    │ Launch 카탈로그는 이 파이프라인으로 미리 생성한 결과 또는 사전 제작 GLB를 사용
    │ 개인 사용자 의류 업로드 기반 `generate-3d`는 Post-Launch 실험 범위
    ↓
업체 상품 등록 (관리 대시보드)
    │ 상품 사진 업로드 (정면 필수 / 후면 선택, 디테일 선택)
    │ 사이즈별 실측 치수 입력
    │ 사이즈별 독립 GLB 정의 (S~3XL)
    ↓
T-Pose 정규화 (FLUX.2 Klein 9B + Qwen2.5-VL, Google Colab + Gradio)
    │ VLM 자동 분석 (캡셔닝 + 방향 감지 + 로고 감지)
    │ In-context conditioned generation으로 T-Pose 변환
    │ 출력: 정면/후면 T-Pose 이미지 (1536×1024 PNG, 흰색 배경)
    ↓
Image-to-3D 생성 (TRELLIS.2 4B, Google Colab + Gradio)
    │ 입력: 정면 T-Pose 이미지 1장(주 shape 입력) + 후면 이미지 참조
    │ 출력: GLB with PBR (Albedo + Normal + Roughness + Metallic)
    │ [폴백] Hunyuan3D-2mini-Turbo — OBJ 형상만 출력 (품질 열위)
    ↓
후처리 자동화 (Blender 헤드리스 + Python)
    │ Blender DECIMATE 데시메이션 (20k face 중간 산출물 → 최종 10k 이하)
    │ xatlas UV 언랩 + 폴백 PBR 텍스처 생성 + 로고 프로젝션
    │ Proxy Body + DATA_TRANSFER 자동 리깅 (MHR 126본 기준)
    │ 사이즈 검증: 메쉬 치수 vs 입력 치수 ±2cm 이내
    │ 사이즈별 독립 GLB 생성: S~3XL 각 사이즈 개별 리깅
    ↓
gltf-transform (자동화)
    │ Draco 압축 + KTX2 텍스처 + 최적화
    ↓
최종 GLB → CDN 서빙 → 브라우저 로드
```

> **상세 문서 참조**: 에셋 파이프라인 전체 설계 → `docs/ASSET_PIPELINE.md`, AI 에셋 생성 상세 설계 → `docs/AI_VTON_PROTOTYPE.md`

#### Step 0: 업체 상품 등록

**상품 이미지 업로드:**

| 구분 | 이미지 타입 | 설명 |
|------|-----------|------|
| 필수 | 정면(front) | 1장 이상. 사람 착용샷 불가, 단일 의류 사진만 허용 |
| 선택 | 후면(back) | 1장 선택. 미제공 시 T-Pose 변환에서 정면 기반으로 자동 생성 |
| 선택 | 디테일(detail) | 로고, 버튼, 지퍼, 프린트, 스티치 등 특징 부위 |

> 상의는 소매를 좌우로 최대한 펼친 **T-pose 유사 실루엣**으로 촬영하는 것을 권장한다.

**사이즈별 실측 치수 입력:**

| 카테고리 | 필수 치수 항목 |
|---------|---------------|
| 상의 (top) | 어깨너비, 가슴단면, 총장, 소매길이 |
| 하의 (bottom) | 허리단면, 힙단면, 총장, 인심, 밑위 |
| 원피스 (dress) | 어깨너비, 가슴단면, 허리단면, 총장 |
| 아우터 (outer) | 어깨너비, 가슴단면, 총장, 소매길이 |
| 액세서리 (accessory) | 해당 치수만 |

#### Step 0.5: T-Pose 정규화

| 항목 | 설명 |
|------|------|
| 목적 | 다양한 촬영 조건의 의류 사진 → 표준 T-Pose 이미지 정규화 → Image-to-3D 생성 |
| T-Pose 정규화 모델 | FLUX.2 Klein 9B + Qwen2.5-VL-3B-Instruct (캡셔닝 + 방향 감지 + 로고 감지) |
| T-Pose 입력 | 단일 의류 사진 정면 + 후면. 상의는 소매를 최대한 펼친 T-pose 유사 배치 권장 |
| T-Pose 출력 | 정규화 이미지 2장 (1536×1024 PNG, 흰색 배경) |
| 3D 생성 방식 | Image-to-3D + 풀 PBR (TRELLIS.2 셀프호스트) |
| 3D 출력 포맷 | GLB (Albedo + Normal + Roughness + Metallic PBR 맵 포함) |
| GPU 요구 | T-Pose: VRAM 35GB+ / TRELLIS.2: VRAM 24GB+ |
| 소요 시간 | T-Pose: 이미지 1장당 약 10~15초 / TRELLIS.2: 3초(512³) ~ 60초(1536³) |
| 상태 추적 | `pending` → `processing` → `ready` / `failed` |
| 서빙 구조 | T-Pose / TRELLIS.2 각각 Google Colab Gradio endpoint로 제공 |
| 라이선스 | TRELLIS.2: MIT (상업 이용 가능) |

> 상세: `docs/ASSET_PIPELINE.md` Step 0.5, `docs/AI_VTON_PROTOTYPE.md` §2

#### Step 1: Image-to-3D + PBR 생성 (TRELLIS.2)

| 항목 | 설명 |
|------|------|
| 기본 모델 | TRELLIS.2 4B (`microsoft/TRELLIS.2-4B`) |
| 폴백 모델 | Hunyuan3D-2mini-Turbo (`tencent/Hunyuan3D-2mini`, 품질 열위) — TRELLIS.2 장애 시 대안 |
| 입력 | cutout/RGBA 단일 이미지 1장. MVP에서는 **정면 T-Pose 이미지**를 주 shape 입력으로 사용하고, 후면 이미지는 후처리/QA 참조로 유지 |
| 출력 포맷 | GLB with PBR (Albedo + Normal + Roughness + Metallic) / OBJ 메쉬 형상만 (Hunyuan3D 폴백 시) |
| GPU 요구 | 24GB+ VRAM (TRELLIS.2) / ~5GB (Hunyuan3D 폴백) |
| 처리 방식 | Post-Launch/internal 실험 경로에서 async job 또는 운영자 트리거 파이프라인으로 처리 |

#### Step 2: 후처리 자동화 (Blender 헤드리스 + Python)

1. **리토폴로지**: QuadriFlow (목표 삼각형: 모바일 3,000~8,000 / 데스크톱 8,000~15,000)
2. **UV 언랩 + 텍스처 베이킹**: 고폴리 → 저폴리 노멀맵 베이킹. 기본 경로: TRELLIS.2가 직접 출력한 PBR 텍스처 유지. 폴백 경로: xatlas UV 자동 생성 + ambientCG/FashionCLIP 또는 StableMaterials 기반 PBR 맵 생성 + 정면 이미지 로고 프로젝션
3. **자동 리깅**: Robust Weight Transfer (SIGGRAPH Asia 2023)
   - MHR 126본 아바타(rigged_avatar.glb) → 의류 본 웨이트 자동 전사
   - 2단계: 고신뢰 전사 → 라플라시안 인페인팅
   - 폴백: Blender Auto Weights → UniRig
4. **관절 노멀맵 베이킹**: 팔꿈치·무릎·허리 관절별 주름 노멀맵 2-4장 사전 베이킹 (P0.5 Normal Map Animation용)
5. **사이즈 검증**: 메쉬 바운딩 박스 치수 vs 입력 치수 ±2cm 이내
6. **사이즈별 독립 GLB 생성**: 사이즈별(S~3XL) 개별 리깅. MVP에서는 대표 사이즈(M 또는 L)부터 제작 후 순차 확장

#### Step 3: 에셋 최적화

- Draco 메쉬 압축 (크기 80~90% 감소)
- KTX2 텍스처 압축 (GPU 네이티브 디코딩, 메모리 75% 절약)
- 미사용 데이터 정리, 메쉬 결합

#### 에셋 규격

| 대상 | 삼각형 수 | 텍스처 해상도 | 파일 크기 목표 |
|------|-----------|---------------|----------------|
| 상의/아우터 (모바일) | 3,000~8,000 | 1024x1024 | < 2MB |
| 상의/아우터 (데스크톱) | 6,000~10,000 | 2048x2048 | < 5MB |
| 하의/원피스 (모바일) | 3,000~8,000 | 1024x1024 | < 2MB |
| 하의/원피스 (데스크톱) | 6,000~10,000 | 2048x2048 | < 5MB |
| 바디 아바타 (.glb, rigged_avatar) | 19,455 vertices, 126 joints | — | ~35.6MB (IndexedDB 캐시) |
| 액세서리 | 1,000~3,000 | 512x512 | < 1MB |

#### 텍스처 채널 (glTF 2.0 PBR)

| 채널 | 접미사 | 설명 | 포맷 |
|------|--------|------|------|
| Base Color | `_basecolor` | PBR 기본 색상 (알파 = 투명도) | sRGB |
| Normal | `_normal` | 표면 주름/디테일 (탄젠트 스페이스) | Linear |
| ORM | `_orm` | R=Occlusion, G=Roughness, B=Metallic (팩킹) | Linear |

#### 상품 이미지 촬영 가이드

| 항목 | 권장 사항 |
|------|----------|
| 촬영 대상 | 사람 없이 단일 의류만 촬영 |
| 필수 컷 | 정면 1장 + 후면 1장 |
| 선택 컷 | detail (로고, 버튼, 지퍼, 프린트, 스티치 등) |
| 팔/소매 배치 | 상의는 소매를 좌우로 최대한 펼쳐 T-pose 유사 실루엣 확보 |
| 해상도 | 1024×1024 이상 |
| 배경 | 단색 (흰색/회색 권장) |
| 조명 | 균일한 조명, 강한 그림자 피하기 |
| 구도 | 상품이 화면의 70% 이상 차지 |
| 파일 형식 | JPEG / PNG |
| 파일 크기 | 최대 10MB/장 |

#### 에셋 디렉토리 구조

```
assets/
├── raw/                        # TRELLIS.2 원본 출력 (raw mesh / GLB export 산출물) — Git 미추적
├── blender/                    # Blender 프로젝트/템플릿/스크립트
├── optimized/                  # 최종 런타임 에셋 (압축 GLB — Git 추적)
│   ├── garments/               # 의류 GLB ({garment_id}/{variant_id}.glb)
│   ├── body-presets/           # 바디 아바타 GLB (rigged_avatar.glb)
│   ├── textures/               # 공유 텍스처 (KTX2)
│   └── vat/                    # VAT 베이킹 데이터
└── scripts/                    # 변환/검증 자동화 스크립트
```

### 8.6b T-Pose 정규화 파이프라인

> **상세 문서**: `docs/AI_VTON_PROTOTYPE.md`

에셋 파이프라인 Step 0.5는 의류 사진을 표준 T-Pose 이미지로 정규화해 TRELLIS.2 입력 품질을 안정화하는 단계로 설계한다.

| 항목 | 내용 |
|------|------|
| 용도 | 의류 사진 → T-Pose 정규화 (TRELLIS.2 입력 품질 표준화) |
| 핵심 모델 | FLUX.2 Klein 9B + Qwen2.5-VL-3B-Instruct |
| 처리 구조 | Post-Launch/internal GPU pipeline 기준. Launch 공식 사용자 경로에는 포함하지 않음 |

---

### 8.7 Depth 기반 신체 측정 (P2)

> **스코프 조정**: MVP에서는 P2로 하향하고, 추천은 `structured user_input baseline`으로 유지한다. 자동 측정은 `silhouette_bmi -> keypoint` 순으로 폴백한다.

#### Depth Anything V2 모델 스펙

| 항목 | 값 |
|------|-----|
| 모델 | Depth Anything V2 Metric Depth (Small) |
| 입력 해상도 | 384×384 FP16 |
| 출력 | depth map (float32, 미터 단위) |
| 모델 크기 (ONNX FP16) | ~25MB |
| 추론 시간 (데스크톱 WebGPU) | < 40ms |
| 추론 시간 (데스크톱 WebGL) | < 100ms |
| 추론 시간 (모바일) | < 200ms |
| 유효 거리 범위 | 0.5 ~ 4.0m |

> **SRS NFR-002 기준 보수적 수치 적용**. 낙관적 수치(15ms/25ms)는 이상적 조건 벤치마크이며, 실운영에서는 GPU 경합·열관리로 상기 수치가 현실적이다.

#### 운영 정책

- Depth는 **기본 비활성화 또는 저주기(1~5Hz)** 로만 실행
- Pose 30Hz/Render 60Hz와 시간적으로 분리
- 초기화 실패/메모리 압박/저사양/열화 감지 시 자동 비활성화 + 폴백
- UI에는 "정확도" 대신 **신뢰도(표시용) + 품질 상태(좋음/보통/나쁨)** 노출

#### 신체 치수 측정 방법 (Depth 사용 시)

1. 카메라-사용자 절대 거리 추출 (핵심 키포인트 depth 샘플링 + 중앙값)
2. 핀홀 카메라 모델 역투영으로 픽셀 거리 → 실세계 거리 변환
3. 세그멘테이션 실루엣 + depth 기반 11개 신체 치수 산출 (Path 1·premium)
4. 둘레 치수는 Ramanujan II 타원 둘레를 사용한다: `C ≈ π(a+b)(1 + 3h/(10+√(4-3h)))`, `h=((a-b)/(a+b))^2`

#### Focal Length 획득 순서

1. ~~`MediaStreamTrack.getCapabilities()`~~ — **브라우저 미지원** (2026-03 기준, `focalLength`를 반환하는 브라우저 없음)
2. **기본값 폴백** (스마트폰 전면: ~3.5mm, 노트북: ~3.6mm) → **MVP 기본 경로**
3. 화각(FOV) 역산: `f = (imageWidth / 2) / tan(FOV / 2)`
4. 사용자 캘리브레이션 (A4 용지 등 기준 물체, 선택적)
5. MVP 전략: **기본값 폴백(옵션 2) + 사용자 키 입력 시 스케일 보정**

---

## 9. 데이터 모델 개요

### 9.1 핵심 엔티티

| 엔티티 | 설명 |
|--------|------|
| users | 사용자 (role: user/vendor/manager/admin) |
| brands | 업체/브랜드 |
| garments | 의류 기본 정보 (카테고리, 에셋 상태) |
| garment_images | 상품 이미지 (다각도: front/back/side 등) |
| garment_sizes | 의류 사이즈별 실측 치수 (어깨, 가슴, 허리, 힙 등) |
| garment_variants | 의류 변형 (색상, 사이즈별 독립 GLB, garment_sizes 참조) |
| body_presets | 바디 프리셋 (taxonomy 기반 representative anchor, SAM3DBody shape_params로 전환 예정) |
| fitting_sessions | 피팅 세션 로그 |
| body_measurements | 신체 측정 결과 (11개 치수, 측정 방식, accuracy_grade) |
| fit_evaluations | 핏 평가 결과 (~~핏 타입, 적합도~~ 추천 사이즈, confidence, accuracy_grade, 항목별 차이). **[설계 변경]** 핏 타입/적합도% P3 연기 |
| favorites | 의류 즐겨찾기 (users ↔ garments N:M) |
| sdk_configs | SDK 설정 (API 키, 도메인 제한) |
| refresh_tokens | Refresh Token 관리 (회전/폐기) |

### 9.2 엔티티 관계 요약

```
brands ──< garments ──< garment_images
               │
               ├──< garment_sizes ──< garment_variants
               │                          └──< fit_evaluations
               │
users ──< favorites >── garments

users ──< fitting_sessions >── garment_variants
               │
               ├── body_presets (참조)
               │
               └──< body_measurements ──< fit_evaluations

users ──< refresh_tokens
brands ──< sdk_configs ──< fitting_sessions (선택)
```

---

## 10. 인터페이스 요구사항

### 10.1 외부 인터페이스

| 인터페이스 | 프로토콜 | 설명 |
|-----------|---------|------|
| 쇼핑몰 연동 | REST (HTTPS) | 의류 카탈로그 동기화(선택), 상품 상세 딥링크 (SDK 임베드는 Post-MVP) |
| CDN | HTTPS | glTF/GLB 에셋 서빙 |
| 카메라 | WebRTC getUserMedia | 브라우저 카메라 접근 |

### 10.2 내부 인터페이스

| 인터페이스 | 프로토콜 | 설명 |
|-----------|---------|------|
| FE → BE | REST (HTTPS) | 카탈로그, 사용자, 세션 CRUD |
| BE → DB | TCP | PostgreSQL 연결 (SQLAlchemy) |
| BE → Redis | TCP | 캐시 조회/저장, Pub/Sub |

### 10.3 에셋 생성 상태 알림

- **MVP**: 별도 polling/SSE 없이 동일 요청의 로딩 UI로 처리
- **확장**: 장기적으로 job queue 도입 시 polling 또는 SSE 재도입 가능

### 10.4 에러 핸들링 및 복구 전략 (Graceful Degradation)

| 상황 | 트리거 | 복구 전략 | 사용자 메시지 |
|------|--------|----------|-------------|
| 카메라 권한 거부 | getUserMedia reject | 마네킹 뷰 폴백 + 권한 안내 | "카메라 접근 권한이 필요합니다" |
| 카메라 해상도 부족 | < 640×480 | 수동 입력 모드 전환 | "카메라 해상도가 낮아 수동 입력으로 전환합니다" |
| MediaPipe 모델 로드 실패 | WASM/모델 fetch 실패 | CDN 재시도 (최대 3회) → 카탈로그 only | "AI 모델 로딩 중 오류가 발생했습니다" |
| 포즈 감지 실패 (사람 없음) | visibility < 0.3, 3초 | 마지막 유효 포즈 유지 → 초기 포즈 | "전신이 카메라에 보이도록 해주세요" |
| FPS 급락 | Thermal Level 1-3 진입 | Depth 비활성 → 렌더 축소 → 카탈로그 전환 | "성능 최적화 중..." |
| WebGL 컨텍스트 손실 | GPU 리소스 해제 | 씬 재초기화 | "화면을 다시 로딩합니다" |
| Depth 추론 실패 | ONNX 세션 오류 | Depth 비활성화 + standard/estimate 폴백 | (무음 — 등급만 변경) |
| 네트워크 오프라인 | navigator.onLine=false | 캐시된 에셋으로 계속, 저장은 로컬 큐잉 | "오프라인 상태입니다" |

### 10.5 초기 로딩 시퀀스 (OPT-01)

```
1. HTML + 최소 CSS/JS (카탈로그 셸)     ← FCP < 1초
2. 카탈로그 데이터 fetch                  ← LCP < 2초
3. [사용자가 "시착하기" 클릭]
4. 카메라 권한 요청 + getUserMedia
5. MediaPipe WASM + Lite 모델 로드       ← ~10MB, IndexedDB 캐시
6. Three.js + R3F 씬 초기화
7. MHR 아바타(rigged_avatar.glb) 로드     ← ~35.6MB (IndexedDB 캐시 후 0)
8. 의류 GLB 로드 (선택된 아이템)          ← 1-2MB
9. [피팅 화면 인터랙티브]                 ← TTI < 5초 (2회차 캐시 히트 시 < 3초)
```

> **프로그레스 UX**: 각 단계별 진행률을 Skeleton UI + 프로그레스 바로 표시.
> SDK 번들은 피팅 진입 시 lazy import (카탈로그 진입에 불필요).

---

## 11. 브라우저 호환성

### 11.1 호환성 매트릭스

| 브라우저 | Cloth 모드 | Depth 모델 | 예상 FPS | 비고 |
|---------|-----------|-----------|---------|------|
| **데스크톱 Chrome 120+** | SkinnedMesh + NormalMap | Depth (WebGPU, 저주기) | 55-60fps | 최적 경험 |
| **데스크톱 Edge 120+** | SkinnedMesh + NormalMap | Depth (WebGPU, 저주기) | 55-60fps | Chromium 기반 |
| **데스크톱 Firefox 최신** | SkinnedMesh + NormalMap | Depth (WebGL, 저주기) | 40-55fps | ONNX WebGL fallback |
| **데스크톱 Safari 17.4+** | SkinnedMesh + NormalMap | Depth (WebGL, 저주기) | 40-55fps | WebGL 2.0 기반 |
| **Android Chrome 120+** | SkinnedMesh + NormalMap | Depth (저주기) 또는 비활성화 | 25-40fps | 모바일 GPU 제한 |
| **Android Chrome (저사양)** | SkinnedMesh only | Depth 비활성화 | 30-60fps | NormalMap+Depth 생략 |
| **iOS Safari 17+** | SkinnedMesh + NormalMap | Depth 비활성화(기본) | 25-40fps | WebKit 메모리/열 제약 |
| **iOS Safari 16 이하** | SkinnedMesh only | Depth 비활성화 | 25-30fps | MediaPipe 성능 제한 |

### 11.2 성능 벤치마크 타겟

| 디바이스 분류 | 예시 | 트래킹 모델 | 타겟 FPS | 비고 |
|-------------|------|-----------|---------|------|
| 데스크톱 고사양 | RTX 3060+ | Lite (MVP) / Heavy (P1) | 50-60fps | Depth 저주기 병행 가능 |
| 데스크톱 저사양 | Intel UHD | Lite | 40-50fps | Depth WebGL 폴백 |
| 모바일 고사양 | Galaxy S24, iPhone 15 | Lite | 30-40fps | Depth 비활성화 권장 |
| 모바일 중사양 | Galaxy A54, iPhone 13 | Lite | 25-35fps | P0+P0.5만 |
| 모바일 저사양 | 3년+ 구형 | Lite + 해상도 축소 | 15-25fps | P0 only 폴백 |

### 11.3 점진적 강등 전략

```
기능 감지 순서:
1단계: WebGL 2.0 + GPU 성능 확인
2단계: GPU 성능 충분 + ONNX Runtime 지원 → Full (SkinnedMesh + NormalMap + Depth 선택)
3단계: 중간 성능 → SkinnedMesh + NormalMap (Depth 비활성화)
4단계: 최소 모드 → SkinnedMesh only (NormalMap + Depth 모두 생략)
```

---

## 12. 제약 조건

### 12.1 기술적 제약

| 제약 | 설명 | 영향 |
|------|------|------|
| 브라우저 카메라 API | HTTPS에서만 사용 가능 | 로컬 개발 시 localhost 또는 자체 서명 인증서 필요 |
| MediaPipe WASM | 초기 로드 시 모델 다운로드 필요 (~10MB) | Service Worker 캐싱으로 완화 |
| WebGPU 지원 | Chrome/Edge만 안정 지원 (2026.02 기준) | 폴백 전략 필수 |
| iOS Safari | WebGPU 제한적, 성능/메모리 제약 | Depth 비활성화 + P0 중심 폴백 + UI 가이드 |
| 정면 영상 한계 | 단안 카메라로 전후 깊이 측정 불가 | 둘레 치수(가슴/허리/힙)는 타원 근사 추정치 |
| MediaPipe v2 API | Kalidokit(v1 API) 비호환으로 폐기 | PoseMapper(Tier B 직접 솔버)로 대체 완료 |

### 12.2 비즈니스 제약

| 제약 | 설명 |
|------|------|
| 개발 기간 | 2026.02.19 ~ 2026.04.03 (약 6주) |
| 팀 규모 | 6명 |
| 라이선스 | 런타임 의존성은 MIT/Apache 2.0/BSD 계열 우선. 상용 도구는 약관 검토 후 사용 |
| 카메라 프라이버시 | 카메라 영상 서버 전송 금지 (클라이언트 사이드 처리) |
| GPU 서버 | TRELLIS.2 3D 생성은 Colab A100 또는 VRAM 24GB+급 GPU가 필요하다. Launch 공식 경로는 아니며, Post-Launch/internal 파이프라인에서만 사용한다 |

---

## 13. 우선순위 정의

### 13.1 우선순위 레이블

| 우선순위 | 레이블 | 설명 |
|---------|--------|------|
| P0 | 필수 | MVP에 반드시 포함 (시착 핵심 기능) |
| P1 | 중요 | 제품 완성도에 필요 (관리 기능) |
| P2 | 선택 | 시간 허용 시 구현 (Depth 신체 측정, 소셜 로그인 등) |
| P3 | 스코프 아웃 | MVP 이후 후속 작업 (SDK 모듈화, 오프라인 지원 등) |

### 13.2 기능별 우선순위 요약

| 기능 | 우선순위 |
|------|---------|
| FR-001 실시간 바디 트래킹 | **P0** |
| FR-002 가상 시착 | **P0** |
| FR-003 의류 카탈로그 | **P0** |
| FR-009 실시간 핏 평가 | **P3** (FitEvaluation 폐기 → Size Matching Algorithm으로 대체) |
| FR-004 상품 등록 및 에셋 관리 | P1 |
| FR-005 사용자 관리 | P1 |
| FR-006 관리 대시보드 | P1 |
| FR-007 핏 기반 사이즈 추천 | P1 |
| FR-008 Depth 기반 신체 측정 | P2 |
| FR-010 SDK 및 오프라인 지원 | P3 (스코프 아웃) |

### 13.3 Cloth Simulation 우선순위

| 우선순위 | 방식 | MVP 포함 |
|---------|------|---------|
| P0 | SkinnedMesh 본 바인딩 | **필수** |
| P0 | 런타임 물리 (LBS + Spring 보정) | **필수** |
| P0.5 | Normal Map Animation | **필수** |
| P2 | VAT 프리베이크 | 선택 |

---

## 14. 용어 정의

| 용어 | 정의 |
|------|------|
| WebAR | 웹 브라우저 기반 증강현실. 별도 앱 설치 없이 카메라를 통해 가상 객체를 현실에 오버레이 |
| glTF | GL Transmission Format. 3D 씬/모델 전송을 위한 표준 포맷 |
| GLB | glTF의 바이너리 버전. 모든 데이터를 단일 파일로 패킹 |
| Draco | Google의 3D 메쉬 압축 라이브러리 |
| KTX2 | Khronos Texture Container 2. GPU 압축 텍스처 컨테이너 |
| XPBD | Extended Position-Based Dynamics. 실시간 물리 시뮬레이션 알고리즘 |
| VAT | Vertex Animation Texture. 버텍스 애니메이션을 텍스처로 인코딩하는 기법 |
| SDF | Signed Distance Field. 충돌 감지에 사용되는 거리 필드 |
| 1-Euro Filter | 입력 신호의 속도에 따라 컷오프 주파수를 적응적으로 조절하는 저역통과 필터. 저속 시 강한 스무딩(지터 제거), 고속 시 약한 스무딩(지연 최소화). Casiez et al., CHI 2012 |
| SkinnedMesh | 본 리깅이 적용된 3D 메쉬. 본 변환에 따라 변형 |
| VRM | pixiv에서 유지보수하는 3D 아바타 표준 포맷 (glTF 확장). **본 프로젝트에서는 VRM 미사용, MHR 126본 스켈레톤(rigged_avatar.glb)으로 대체** |
| PoseMapper | MediaPipe Pose Landmarker v2 키포인트 → MHR 126본 쿼터니언 직접 변환 모듈 (Kalidokit 대체, Tier B 솔버) |
| Depth Anything V2 | 단안 카메라 영상으로부터 depth map을 추정하는 모델. Metric Depth는 절대 스케일(미터)을 목표로 함 |
| Fit Type (핏 타입) | ~~폐기~~ — 기존 slim/regular/oversize 3-variant 분류는 폐기. 대신 4부위 가중 사이즈 매칭 알고리즘(S~3XL)으로 대체. 사이즈별 독립 GLB 사용 |
| 적합도 (Suitability) | ~~폐기~~ — P3 연기. P0에서는 Size Matching Algorithm의 confidence(%)로 대체 |
| accuracy_grade | 신체 측정 정확도 등급. premium(±1cm, 실루엣+depth), standard(±2cm, 실루엣 또는 구조화된 user_input), estimate(±5cm, 키포인트) |
| PBR | Physically Based Rendering. 물리 기반 렌더링 (Albedo + Normal + Roughness + Metallic) |
| TRELLIS.2 4B | Microsoft의 Image-to-3D 생성 모델 (MIT 라이선스). 풀 PBR GLB 직접 출력을 기본 경로로 사용하며, Google Colab Gradio endpoint로 서빙한다 |
| Hunyuan3D-2mini-Turbo | Tencent의 Image-to-3D 생성 모델 (폴백용). Shape-only OBJ 출력, 품질 열위 |
| Proxy Body 리깅 | 웨이터타이트 캡슐/실린더 프록시 바디 생성 → bone heat 성공 → DATA_TRANSFER modifier로 의류 메쉬에 웨이트 전사하는 자동 리깅 기법 |
| StableMaterials | 폴백 메쉬 경로에서 사용하는 PBR 맵 생성 모델. Tier 1 ambientCG/FashionCLIP 경로가 부족할 때 보완용으로 사용 |
| LBS | Linear Blend Skinning. 본 가중치 기반 메쉬 변형. Candy-Wrapper 효과 등 고유 한계 존재 |
| R3F | react-three-fiber. React 컴포넌트 모델과 Three.js의 선언적 통합 라이브러리 |

---

> **문서 끝**

# 기획 문서 검토 검증 가이드 (Verification Guide)

> **목적**: 비전 개발자 검토(55개) + 시니어 아키텍트 고도화 검토(23개) = 총 78개 이슈를 10개 기획 문서에 적용한 뒤, 서비스 흐름 순서대로 1회 읽으며 적용 결과를 검증한다.
>
> **검토 이력**: 비전 검토 2026-03-10 · 고도화 검토 2026-03-11 · 이슈 적용 2026-03-11
> **원본 검토 보고서**: git history (`5ef36d7` 이전 커밋) 참조
> **총 이슈**: 78개 (CRITICAL 8, MEDIUM 40, LOW 25, OK 17) — 12개 반복 패턴 + 독립 이슈
>
> **상태 범례**: `[x]` 검증 완료 · `[ ]` 미검증 · `[!]` 불일치 발견

---

## 1. 문서 흐름도

```
SRS (요구사항 원천)
 ├──▶ BPD (사업 요약 — 비기술 대상)
 │
 └──▶ FPD (기획 통합) ──▶ TSA (기술 스택 상세)
            │                  │
            │                  ├──▶ WA (시스템 아키텍처)
            │                  │
            │                  └──▶ ABT (비전 핵심 설계)
            │                         ├──▶ AP (에셋 파이프라인)
            │                         └──▶ CS (의류 시뮬레이션)
            │
            └──▶ API ◀──▶ ERD (DB 스키마)
```

| # | 문서 | 역할 |
|---|------|------|
| 1 | **SRS** | 기능·비기능 요구사항 원천, accuracy_grade·파이프라인·QualityGate 최상위 정의 |
| 2 | **BPD** | 비기술 이해관계자용 서비스 개요, 성능·기술 주장 |
| 3 | **FPD** | 기획 통합, 파이프라인 도식·프레임 버짓·VRM 프리셋·로딩 시퀀스 |
| 4 | **TSA** | 기술 스택 선정, 모델 선택, Depth Tier, 번들 분할, 버전 매트릭스 |
| 5 | **WA** | 시스템 아키텍처, 캐싱 전략, baseline 마이그레이션 상태 |
| 6 | **ABT** | 핵심 비전 설계, 본 매핑, 측정 알고리즘, Person Continuity |
| 7 | **AP** | 3D 에셋 생성·리깅·최적화, 촬영 가이드, 바디 프리셋 |
| 8 | **CS** | 의류 시뮬레이션 P0(SkinnedMesh)~P3(Runtime Physics) 계층 |
| 9 | **API** | REST API 명세, 요청/응답 스키마, 에셋 상태 전이 |
| 10 | **ERD** | DB 스키마 v3, 테이블 관계, ORM 구현 상태 |

**읽기 순서**: SRS → BPD → FPD → TSA → WA → ABT → AP → CS → API → ERD

---

## 2. 이슈 요약 — 반복 패턴 (P-01 ~ P-12)

| 패턴 | 심각도 | 이슈 IDs | 영향 문서 |
|------|--------|---------|----------|
| P-01 본 매핑/neck 불일치 | CRITICAL | ABT-08, TSA-06, AP-05, CS-06 | ABT, TSA, AP, CS |
| P-02 Premium+Depth 미통합 | CRITICAL | CC-02, SRS-02, SRS-08/09, ABT-01/07, TSA-03, API-01, WA-06 | 6문서 |
| P-03 PersonTracker 도식 누락 | MEDIUM | FPD-02, FPD-05, TSA-08, WA-01 | FPD, TSA, WA |
| P-04 Heavy→Lite 표기 | MEDIUM | SRS-04, FPD-04, TSA-02, ABT-13 | SRS, FPD, TSA, ABT |
| P-05 성능 수치 낙관적 | MEDIUM | SRS-10, FPD-03/06, TSA-01, ABT-04, BPD-01/03 | 5문서 |
| P-06 Person Continuity 미구현 | MEDIUM | SRS-03/05, TSA-05, ABT-02/10 | SRS, TSA, ABT |
| P-07 측정 항목 좌우/누락 | MEDIUM | CC-03, TSA-11, FPD-10, API-05, ERD-05 | 5문서 |
| P-08 LightEstimator 미구현 | MEDIUM | SRS-07, TSA-07, ABT-03, WA-05 | 4문서 |
| P-09 Rapier.js MVP 불필요 | LOW | TSA-04, BPD-02, CS-07/08 | TSA, BPD, CS |
| P-10 Normal Map 미연동 | LOW | FPD-11, CS-02, AP-06 | FPD, CS, AP |
| P-11 focal length 기술 오류 | LOW | FPD-07, ABT-12 | FPD, ABT |
| P-12 Material Anything 불일치 | LOW | AP-01, API-03 | AP, API |

**독립 이슈**: CC-01(C), CC-04(M), ERD-04(C), SRS-06(M), FPD-08/09(M), ABT-09/11(M/L), WA-04(M), API-02(M) 등
**고도화 이슈**: PIPE-01~05, TECH-01~05, OPT-01~05, LINK-01~03 — 해당 문서 섹션에 통합 기술

---

## 3. REQUIREMENTS_SPECIFICATION.md

**흐름 역할**: 기능·비기능 요구사항 원천 문서. accuracy_grade, 파이프라인 6단계, QualityGate 임계값의 최상위 정의.
**적용 이슈**: 12개 + CC (CRITICAL 2, MEDIUM 5, LOW 5)
**상위 의존**: 없음 (원천) | **하위 소비**: BPD, FPD, TSA, ABT, API

### 수정 요약

| 카테고리 | 이슈 ID | 수정 내용 |
|----------|---------|----------|
| accuracy_grade | CC-01, SRS-01 | ±2/±4/±6 → ±1/±2/±5 (코드 기준 통일) |
| 파이프라인 | SRS-02 | 6단계 중 미구현(2,4,6) "P2" 구분, (3) ellipse, (5) BMI 보간 |
| 모델/Continuity | SRS-03~05 | MVP Lite 명시, 4-Tier "현 구현: Tier 0 부분" |
| 둘레/보정 | CC-04, SRS-06 | ellipse(Ramanujan II), 의류 두께 → P2 연구 과제 |
| Depth/품질 | SRS-07~10 | depth 비활성화 유지, QualityGate 완화, 역광 MVP 절대값/P1 ratio |
| 이슈 없음 | SRS-11, SRS-12 | 주름 폴백·고정 조명 OK |
| 고도화 | PIPE-02, OPT-04, LINK-01 | 에러 복구 확장, thermal 레벨, 해상도↔grade |

### 검증 체크리스트

- [ ] VER-01: FR-001-09 accuracy_grade 수치 ±1/±2/±5 — 교차참조: `contracts.py:440-442`
- [ ] VER-02: 파이프라인 6단계 현재(1,3,5 부분)/P2(2,4,6) 구분 — 교차참조: `BodyMeasurer.ts`, `PersonTracker.ts`
- [ ] VER-03: Lite 모델 MVP 명시, 2-tier P1 — 교차참조: `BodyTracker.ts:9-10`
- [ ] VER-04: "ellipse (Ramanujan II)" 표기 + 의류 두께 보정 P2 — 교차참조: `BodyMeasurer.ts:128-137`
- [ ] VER-05: QualityGate standard 조건 `depthAvailable || silhouetteAvailable` — 교차참조: `QualityGate.ts:45-49`
- [ ] VER-06: 역광 감지 MVP 절대값/P1 ratio — 교차참조: `contracts.py` luma_min/max
- [ ] VER-07: NFR-002-05 Graceful Degradation 트리거 조건 테이블 (PIPE-02)
- [ ] VER-08: thermal 레벨(L0~L3) + 대응 전략 (OPT-04)

### 잔여 Gap

- **Premium grade**: depth 통합(P2) 전까지 코드 경로 없음 — CC-02
- **측면 촬영**: 단계(2)(6) 측면 실루엣 의존 → P2

---

## 4. BUSINESS_PLANNING_DOCUMENT.md

**흐름 역할**: 비기술 이해관계자 대상 서비스 기획서. 기술 수치 주장의 정확성이 핵심.
**적용 이슈**: 4개 + TECH-05, LINK-03 (MEDIUM 2, LOW 2, OK 1)
**상위 의존**: SRS | **하위 소비**: 없음 (최종 소비 문서)

### 수정 요약

| 카테고리 | 이슈 ID | 수정 내용 |
|----------|---------|----------|
| 성능 수치 | BPD-01~03 | 20ms→기기별 범위, Rapier "(P3)", 45fps→30~40fps |
| 기술 서술 | TECH-05 | 과장 표현 제거, 미구현 기능 현재 상태 반영 |
| 비회원/회원 | LINK-03 | 기능 제한 매트릭스 추가 |
| 비전 설명 | BPD-04 | 이슈 없음 (OK) |

### 검증 체크리스트

- [ ] VER-09: Section 7.1 처리 시간 "기기별 범위" 표기 — 교차참조: TSA 프레임 버짓
- [ ] VER-10: Section 8.3 Rapier.js "(P3 예정)" — 교차참조: TSA-04
- [ ] VER-11: Section 10.1 vs 10.4 모바일 fps 정합 (30~40fps)
- [ ] VER-12: 기술 서술 6개 항목 과장 제거 확인 (TECH-05 테이블 기준)
- [ ] VER-13: 비회원/회원 기능 매트릭스 존재 — 교차참조: SRS FR-005-05

---

## 5. FINAL_PLANNING_DOCUMENT.md

**흐름 역할**: 기획 통합 문서. 파이프라인 도식, 프레임 버짓, VRM 프리셋, 로딩 시퀀스가 핵심.
**적용 이슈**: 15개 + 고도화 8개 (CRITICAL 2, MEDIUM 7, LOW 6)
**상위 의존**: SRS | **하위 소비**: TSA, WA, ABT, AP, CS, API, ERD

### 수정 요약

| 카테고리 | 이슈 ID | 수정 내용 |
|----------|---------|----------|
| 파이프라인 | FPD-02/03 | PersonTracker + 병렬 경로 재작성, 프레임 버짓 분리 |
| 도식/모델 | FPD-04/05 | Lite 반영, Section 7.1 PersonTracker·QualityGate 추가 |
| Depth/조명 | FPD-06~08 | SRS 기준 통일, focal length 폴백, P0 고정/P2 방향 |
| PoseMapper | FPD-09/10 | lowerLeg 추가, 프리셋에 torso/neck_to_hip 추가 |
| 에셋/스코프 | FPD-11~14 | Normal Map 언급, P1 폴백 허용, ERD v3, 촬영 가이드 |
| 이슈 없음 | FPD-01, FPD-15 | accuracy_grade OK, 키포인트 OK |
| 고도화 | PIPE-01~03, OPT-01, LINK-02/03 | User Journey, 에러 복구, 로딩 시퀀스, 비회원 매트릭스 |

### 검증 체크리스트

- [ ] VER-14: Section 8.1 파이프라인 병렬 경로 (PoseMapper 30-60Hz ∥ BodyMeasurer 1Hz)
- [ ] VER-15: 프레임 버짓 실시간/측정 분리 — 교차참조: `ABT` Section 5
- [ ] VER-16: 모델 선택표 Lite 행 존재 — 교차참조: `BodyTracker.ts:9-10`
- [ ] VER-17: Section 7.1 도식에 PersonTracker 포함 — 교차참조: WA Section 3-3
- [ ] VER-18: Depth 수치 SRS 기준 (< 40/100/200ms) — 교차참조: SRS NFR-001-13/14
- [ ] VER-19: focal length "기본값 폴백" — 교차참조: `contracts.py:421` FALLBACK_FOCAL_PX
- [ ] VER-20: User Journey 상태 전이 다이어그램 존재 (PIPE-01)
- [ ] VER-21: 에러 복구 플로우 테이블 존재 (PIPE-02)
- [ ] VER-22: 초기 로딩 시퀀스 Phase 1~4 + 프로그레스 UX (OPT-01)
- [ ] VER-23: 비회원/회원 기능 매트릭스 (LINK-03) — 교차참조: BPD 동일 매트릭스

### 잔여 Gap

- **통합 시퀀스**: 측정→저장→추천 엔드투엔드 — PIPE-03, P1
- **프리셋→스케일링**: PresetSelector + GarmentScaler 미구현 — LINK-02, P1

---

## 6. TECH_STACK_AND_ARCHITECTURE.md

**흐름 역할**: 기술 스택 선정 근거, 모델 선택 전략, Depth Tier, 번들 분할, 버전 매트릭스.
**적용 이슈**: 13개 + TECH 4개 (MEDIUM 10, LOW 7)
**상위 의존**: SRS, FPD | **하위 소비**: WA, ABT, AP, CS

### 수정 요약

| 카테고리 | 이슈 ID | 수정 내용 |
|----------|---------|----------|
| Depth 수치 | TSA-01 | SRS 기준(< 40/100/200ms)으로 보수적 수정 |
| 제목/모델 | TSA-02 | "Heavy" → "Lite (MVP)", FPS 테이블 Lite 행 추가 |
| Depth Tier | TSA-03 | Tier 0-1만 MVP, Tier 2-3 "WebGPU 성숙 후" 조건 |
| Rapier.js | TSA-04 | "P3 이후, MVP 번들 미포함" 명시 |
| Person Continuity | TSA-05 | Stage 1-2 "P0이나 미구현" 현실 반영 |
| 본 매핑 | TSA-06 | UpperChest → Neck 수정 |
| LightEstimator | TSA-07 | "미구현, P1 이후" 현실 반영, Tier 0 고정값 우선 |
| 아키텍처 도식 | TSA-08 | PersonTracker 추가 + 병렬 경로 + SDK Layer "(계획)" |
| Shadcn/ui | TSA-09 | "(계획)" 표기 |
| python-jose | TSA-10 | "PyJWT 채택 완료" 업데이트 |
| 측정 항목 | TSA-11 | 11개 항목 vs 구현 매칭, 좌우 분리/누락 상태 표시 |
| 위험 표 | TSA-12 | Risk #8 "부분 완료", Risk #3 설명 수정 |
| 브라우저 호환 | TSA-13 | NormalMap "현재: 미구현, 목표: P1" 표기 |
| 고도화 | TECH-01/02/03/04 | 번들 분할 전략, WebGPU 로드맵, Rapier 제거 결정, 버전 매트릭스 |

### 검증 체크리스트

- [ ] VER-24: Section 2.2 제목 "Lite (MVP)" — 교차참조: `BodyTracker.ts:9-10`
- [ ] VER-25: Depth 수치 SRS 기준 (< 40/100/200ms) — 교차참조: SRS NFR-001-13/14
- [ ] VER-26: Depth Tier 0-1 MVP + Tier 2-3 조건 명시 — 교차참조: ABT Section 2b
- [ ] VER-27: Section 2.5 Rapier.js "P3, MVP 번들 미포함" — 교차참조: `package.json`
- [ ] VER-28: Person Continuity Stage 1-2 미구현 상태 — 교차참조: `PersonTracker.ts`
- [ ] VER-29: Section 2.3 본 목록 "Neck" (UpperChest 아님) — 교차참조: `PoseMapper.ts` BONE_MAP
- [ ] VER-30: LightEstimator "미구현, Tier 0 고정값 우선" — 교차참조: `LightEstimator.ts:15-21`
- [ ] VER-31: Section 3.1/3.2 도식 병렬 경로 — 교차참조: FPD Section 8.1
- [ ] VER-32: 번들 분할 전략 (카탈로그 < 500KB, 피팅 ~1.5MB) — TECH-01
- [ ] VER-33: 버전 매트릭스 테이블 (Three.js 0.172, Vite 6, Zustand 5) — TECH-04

### 잔여 Gap

- **WebGPU 전환**: P3 이후 — TECH-02 · **Rapier.js 코드 제거**: 결정 필요 — TECH-03

---

## 7. WEBAR_ARCHITECTURE.md

**흐름 역할**: 시스템 아키텍처 전체 뷰, baseline 마이그레이션 상태, 캐싱 전략.
**적용 이슈**: 6개 + 고도화 5개 (MEDIUM 3, LOW 3, OK 2)
**상위 의존**: TSA | **하위 소비**: 구현 코드 전체

### 수정 요약

| 카테고리 | 이슈 ID | 수정 내용 |
|----------|---------|----------|
| 파이프라인 | WA-01 | Section 2 도식에 PersonTracker 추가 (Section 3-3과 정합) |
| 버전 | WA-04 | Section 3-1 버전 동기화 (Vite 6, Zustand 5, Three.js 0.172) |
| 마이그레이션 | WA-05 | 포팅 상태 표시 (5/7 완료, IoU·Luma 미포팅) |
| DepthSensor | WA-06 | SDK 모듈 DepthSensor.ts "(계획)" 표기 |
| 이슈 없음 | WA-02, WA-03 | COOP/COEP OK, 교차검증 OK |
| 고도화 | PIPE-02/05, OPT-01/02/03, TECH-04 | 에러 복구, 캐싱 전략, 로딩 시퀀스, GPU 경합, 메모리 관리, 버전 매트릭스 |

### 검증 체크리스트

- [ ] VER-34: Section 2 도식에 PersonTracker 박스 존재 — 교차참조: Section 3-3 동일 문서
- [ ] VER-35: Section 3-1 버전 Vite 6, Zustand 5 — 교차참조: `package.json`
- [ ] VER-36: Section 10.1 마이그레이션 7항목 포팅 상태(✅/❌) 표시
- [ ] VER-37: Section 9-1 DepthSensor.ts "(계획)" — 교차참조: `frontend/src/ar/` 파일 목록
- [ ] VER-38: 캐싱 전략 추가 (Cache-Control, 모델 캐시, CDN) — PIPE-05
- [ ] VER-39: 메모리 관리 가이드라인 (dispose 패턴) — OPT-03

### 잔여 Gap

- **GPU 경합 관리**: MediaPipe+Three.js+ONNX 동시 사용 구체화 — OPT-02, P1

---

## 8. AR_BODY_TRACKING.md

**흐름 역할**: 핵심 비전 설계 문서. 본 매핑, 측정 알고리즘, Person Continuity, LightEstimator 전체 정의.
**적용 이슈**: 13개 (CRITICAL 2, MEDIUM 7, LOW 4)
**상위 의존**: SRS, TSA | **하위 소비**: AP, CS, API

### 수정 요약

| 카테고리 | 이슈 ID | 수정 내용 |
|----------|---------|----------|
| grade 판정 | ABT-01 | measureBody() Path1 "P2 구현 예정" 표기, MeasureInput depth optional 계획 |
| Person Continuity | ABT-02 | 3-Stage ↔ SRS 4-Tier 용어 통일 |
| LightEstimator | ABT-03 | Tier 0 "구현 완료" → "미구현" 수정, Tier 2-3 비현실성 주석 |
| 프레임 버짓 | ABT-04 | "데스크톱 50-60fps / 모바일 25-35fps" + skip-frame 전략 |
| 이슈 없음 | ABT-05 | 좌표계 변환 OK |
| 프리셋 선택 | ABT-06 | 구현 파일 `ar/PresetSelector.ts` 지정 |
| DepthScheduler | ABT-07 | "미구현, P2" + timestamp stale 정책 추가 |
| 본 매핑 | ABT-08 | Section 3.2-3.3 구현 13본 + 계획 5본 구분, Section 7.2 boneMap 동기화 |
| PoseRigResult | ABT-09 | Euler → Quaternion `{ x, y, z, w }` 수정 |
| PersonTracker | ABT-10 | 역할 분리: PersonTracker(실루엣) + PersonLock(IoU, 미구현 P1) |
| Ramanujan | ABT-11 | 수식 라벨 I→II 수정 + 정확한 Ramanujan II 수식 |
| focal length | ABT-12 | getCapabilities() → "브라우저 미지원, 기본값 폴백" |
| 초기화 코드 | ABT-13 | Heavy → "현재 MVP: Lite" 주석 추가 |
| 고도화 | OPT-02/04, LINK-01/02 | GPU 경합 관리, thermal 관리, 해상도↔grade, 프리셋→스케일링 |

### 검증 체크리스트

- [ ] VER-40: Section 4.3 determineGrade() Path1 "P2" 표기 — 교차참조: `BodyMeasurer.ts:336-342`
- [ ] VER-41: Person Continuity Stage/Tier 용어 SRS와 통일 — 교차참조: SRS FR-001-12
- [ ] VER-42: Section 2d Tier 0 "구현 완료" 삭제 확인 — 교차참조: `LightEstimator.ts`
- [ ] VER-43: Section 5.1 프레임 버짓 "모바일 25-35fps" — 교차참조: TSA 프레임 버짓
- [ ] VER-44: Section 4.2.1 프리셋 선택 구현 파일 `ar/PresetSelector.ts` 지정
- [ ] VER-45: Section 2b DepthScheduler "미구현, P2" + stale 정책
- [ ] VER-46: Section 3.2-3.3 본 13개(구현) + 5개(계획) 구분 — 교차참조: `kalidokit/index.ts` PoseSolveResult
- [ ] VER-47: Section 3.5 PoseRigResult `{ x, y, z, w }` Quaternion — 교차참조: `PoseMapper.ts:108`
- [ ] VER-48: Section 2c PersonTracker vs PersonLock 역할 분리 — 교차참조: `PersonTracker.ts` 메서드 목록
- [ ] VER-49: Section 4.3 Ramanujan II 수식 `π(a+b)(1 + 3h/(10+√(4−3h)))` — 교차참조: `BodyMeasurer.ts` ellipsePerimeter()
- [ ] VER-50: Section 4.3 focal length "기본값 폴백" — 교차참조: FPD-07 동일 수정
- [ ] VER-51: Section 2.4/5.4 초기화 코드 "MVP: Lite" 주석

### 잔여 Gap

- **PersonLock (IoU)**: 미포팅 — P1 · **DepthSensor/Scheduler**: 미구현 — P2 · **LightEstimator Tier 1+**: 미구현 — P1

---

## 9. ASSET_PIPELINE.md

**흐름 역할**: 3D 에셋 생성·리깅·최적화 파이프라인. 촬영 가이드, 바디 프리셋, 디렉토리 구조.
**적용 이슈**: 7개 (MEDIUM 2, LOW 2, OK 3)
**상위 의존**: ABT, FPD | **하위 소비**: CS, API

### 수정 요약

| 카테고리 | 이슈 ID | 수정 내용 |
|----------|---------|----------|
| Material Anything | AP-01 | API와 통일: "[선택] PBR 보정" |
| 이슈 없음 | AP-02, AP-03 | 촬영 가이드 OK, 5-Pose 검증 OK |
| 라이센스 | AP-04 | 폴백 트리(RWT/UniRig/CLO3D) 라이센스 명시 |
| 본 매핑 neck | AP-05 | 본 매핑 테이블에 `neck` 행 추가 |
| wrinkle-maps | AP-06 | 디렉토리 구조에 `wrinkle-maps/` 경로 추가 |
| taxonomy 정합 | AP-07 | 바디 프리셋을 representative anchor 12종 + taxonomy schema로 정렬 |
| 고도화 | PIPE-04, OPT-05 | 에셋 생성 실패 복구 전략, 네트워크 적응 에셋 |

### 검증 체크리스트

- [ ] VER-52: Section 1 Material Anything "[선택]" — 교차참조: API Section 7 동일 표기
- [ ] VER-53: Section 2-2b 본 매핑 테이블 `neck` 행 존재 — 교차참조: `PoseMapper.ts` BONE_MAP
- [ ] VER-54: Section 9 디렉토리 구조 `wrinkle-maps/` 경로 — 교차참조: CS Section 5.3
- [ ] VER-55: Section 2-3 폴백 트리 라이센스 표기 (RWT: GPL-3.0, UniRig: MIT 등)
- [ ] VER-56: 각 Step 실패 복구 전략 존재 (PIPE-04) — 교차참조: API asset_status 전이

### 잔여 Gap

- **Material Anything**: 실측 후 결정 — P1 · **네트워크 적응 에셋**: 멀티 해상도 — OPT-05, P2

---

## 10. CLOTH_SIMULATION.md

**흐름 역할**: 의류 시뮬레이션 P0(SkinnedMesh)~P3(Runtime Physics) 계층 정의.
**적용 이슈**: 9개 (MEDIUM 2, LOW 5, OK 2)
**상위 의존**: ABT, AP | **하위 소비**: 없음 (말단)

### 수정 요약

| 카테고리 | 이슈 ID | 수정 내용 |
|----------|---------|----------|
| 이슈 없음 | CS-01 | P0 SkinnedMesh 설계 OK |
| Normal Map | CS-02 | ASSET_PIPELINE 연동 경로 명시 (베이킹 → GLB 확장) |
| VAT | CS-03 | "LOD0 기준 ~4096 버텍스" 명시 |
| glTF 확장 | CS-04 | P1 진입 시 `AUTOFIT_wrinkle_maps` 파서 구현 계획 |
| 이슈 없음 | CS-05 | fit_type 분류 문서 간 일관 OK |
| 본 매핑 neck | CS-06 | Section 2.2b 테이블에 `neck` 행 추가 (고정 핀과 정합) |
| 관통 문제 | CS-07 | "MVP 미해결, P3 Rapier.js 보완 예정" 명시 |
| 메모리 | CS-08 | Rapier.js WASM "(P3 예정, MVP 미포함)" 표기 |
| bind() 코드 | CS-09 | 초기 바인딩(bind) vs 재바인딩(skeleton=) 용도별 분리 |
| 고도화 | OPT-03 | 메모리 누수 방지 dispose 패턴 |

### 검증 체크리스트

- [ ] VER-57: Section 2.2b 본 매핑 `neck` 행 + Section 2.4 고정 핀 정합 — 교차참조: AP 본 테이블
- [ ] VER-58: Section 2.5 관통 "MVP 미해결" 명시 — 교차참조: Rapier P3 스코프
- [ ] VER-59: Section 7.3 메모리 Rapier.js "(P3, MVP 미포함)" — 교차참조: TSA-04
- [ ] VER-60: Section 2.2 bind() 코드 초기/재바인딩 분리
- [ ] VER-61: Section 5 Normal Map → ASSET_PIPELINE Step 2 베이킹 연동 참조
- [ ] VER-62: 메모리 관리 dispose 체크리스트 (geometry, material, texture) — OPT-03

### 잔여 Gap

- **P0 관통**: 포즈 변경 제한으로 완화, P3 해결 — CS-07 · **wrinkle-maps**: Blender 자동화 미작성 — P1

---

## 11. API_SPECIFICATION.md

**흐름 역할**: REST API 명세. 요청/응답 스키마, 에셋 상태 전이, 핏 평가 정책.
**적용 이슈**: 7개 (MEDIUM 3, LOW 3, OK 1)
**상위 의존**: FPD, ERD | **하위 소비**: 백엔드 구현

### 수정 요약

| 카테고리 | 이슈 ID | 수정 내용 |
|----------|---------|----------|
| premium 조합 | API-01 | `silhouette_depth` method "P2 이후 지원" 표기 |
| evaluate-fit | API-02 | 이중 계산 정책: 방안 3(교차 검증 테스트) 권장 명시 |
| Material Anything | API-03 | generate-3d 설명 "[선택] PBR 보정" 통일 |
| arm_length | API-04 | body-presets `arm_length` 단일 필드 (좌우 대칭 전제) |
| 좌우 분리 | API-05 | body_measurements left/right 현 구현(평균) 상태 반영 |
| Launch 범위 조정 | API-06 | `generate-3d`를 Post-Launch/internal로 내리고 공개 `asset_status`는 4개(`pending/processing/ready/failed`)로 통일 |
| variant 응답 | API-07 | size 필드 플래트닝 현행 유지 (기능적 문제 아님, 향후 개선 검토) |
| 고도화 | PIPE-04 | 에셋 상태 전이에 재시도/폴백 흐름 추가 |

### 검증 체크리스트

- [ ] VER-63: `silhouette_depth` method "P2" 표기 — 교차참조: `BodyMeasurer.ts` grade 판정
- [ ] VER-64: evaluate-fit 이중 계산 정책 명시 — 교차참조: `CrossValidation.test.ts`
- [ ] VER-65: generate-3d Material Anything "[선택]" — 교차참조: AP Section 1
- [ ] VER-66: body-presets `arm_length` 단일 필드 — 교차참조: ERD body_presets
- [ ] VER-67: body_measurements 좌우 필드 구현 상태 주석 — 교차참조: `BodyMeasurer.ts` MeasurementResult
- [ ] VER-68: `generate-3d`가 Post-Launch/internal로 격리되고 공개 상태값이 4개로 통일됨 — PIPE-04

### 잔여 Gap

- **silhouette_depth**: depth 통합 후 validation 활성화 — P2 · **evaluate-fit 동일성**: 교차 검증 추가 — P1

---

## 12. ERD.md

**흐름 역할**: DB 스키마 v3 정의, 테이블 관계, ORM 구현 상태 추적.
**적용 이슈**: 5개 (CRITICAL 1, LOW 1, OK 3)
**상위 의존**: API | **하위 소비**: 백엔드 ORM

### 수정 요약

| 카테고리 | 이슈 ID | 수정 내용 |
|----------|---------|----------|
| 이슈 없음 | ERD-01 | body_measurements 11개 항목 + API 정합 OK |
| 이슈 없음 | ERD-02 | user_body_profiles 이중 허리(너비+둘레) 설계 OK |
| 이슈 없음 | ERD-03 | fit_evaluations garment_size_id 참조 OK |
| ORM 괴리 | ERD-04 | "현재 ORM 구현 상태" 섹션 추가 — PK int→UUID 전환을 Launch 전 필수 선행 작업으로 명시 |
| preset taxonomy | ERD-05 | body_presets를 taxonomy 기반 representative anchor 12종으로 재설계 |

### 검증 체크리스트

- [ ] VER-69: "현재 ORM 구현 상태" 섹션 존재 — 교차참조: `backend/app/models/`
- [ ] VER-70: body_measurements 측정 항목 11개 매칭 — 교차참조: `BodyMeasurer.ts` MeasurementResult
- [ ] VER-71: enum 일치 (accuracy_grade: premium/standard/estimate, measurement_method: 4종) — 교차참조: `contracts.py`
- [ ] VER-72: leg_length 컬럼 결정 기재 (추가 or inseam 대체)
- [ ] VER-73: body_presets가 `preset_id` + taxonomy UNIQUE를 사용 — 교차참조: AP Section 6

### 잔여 Gap

- **ORM 마이그레이션**: Alembic 생성 (users→brands→garments 순) — P1 · **PK UUID 전환**: 조기 전환 권장 — ERD-04

---

## 13. 교차 문서 일관성 체크

아래 11개 테마가 영향 문서 간 동일하게 기술되었는지 검증한다.

### 파이프라인 도식
- [ ] CHK-01: FPD Section 8.1, TSA Section 3.2, WA Section 2 모두 병렬 경로 + PersonTracker 포함
- [ ] CHK-02: 3개 도식의 단계명/순서가 동일 (MediaPipe → 1-Euro → PoseMapper ∥ PersonTracker → BodyMeasurer)

### 본 매핑
- [ ] CHK-03: ABT, TSA, AP, CS 본 매핑 테이블이 모두 13본 + neck 포함
- [ ] CHK-04: 계획 5본(Spine1, Hand×2, Foot×2) 별도 구분 표시

### 성능 수치
- [ ] CHK-05: Depth 수치 — SRS, FPD, TSA 3문서 모두 < 40/100/200ms (SRS 기준)
- [ ] CHK-06: 프레임 버짓 — FPD, TSA, ABT, BPD 모두 "데스크톱 50-60fps / 모바일 25-35fps"

### accuracy_grade
- [ ] CHK-07: SRS, FPD, ABT, TSA, API, ERD 6문서 모두 premium ±1cm / standard ±2cm / estimate ±5cm

### 모델 선택
- [ ] CHK-08: SRS, FPD, TSA, ABT 4문서 모두 "MVP: Lite, P1: 2-tier 검토"

### Person Continuity
- [ ] CHK-09: SRS(4-Tier), TSA(3-Stage), ABT(3-Stage) 용어 정합 + "현 구현: 실루엣 추출만" 상태 일치

### 측정 항목
- [ ] CHK-10: TSA, FPD, API, ERD 측정 항목 목록(11개) 동일 + 좌우 분리/구현 상태 일치

### Rapier.js 스코프
- [ ] CHK-11: TSA, BPD, CS 모두 "P3, MVP 미포함"

### Normal Map 에셋
- [ ] CHK-12: FPD, CS, AP 모두 wrinkle-maps 생성 경로 + 디렉토리 참조 일치

### Material Anything
- [ ] CHK-13: AP, API 모두 "[선택]" 통일

### 고도화 이슈 반영
- [ ] CHK-14: PIPE-01(User Journey) → FPD, BPD 양쪽 존재
- [ ] CHK-15: PIPE-02(에러 복구) → SRS NFR-002-05, FPD, WA 3곳 정합
- [ ] CHK-16: OPT-01(로딩 시퀀스) → FPD, WA 양쪽 존재
- [ ] CHK-17: TECH-04(버전 매트릭스) → TSA, WA 양쪽 버전 동일

---

## 14. 잔여 제한사항 & 향후 작업

| 우선순위 | 항목 | 관련 이슈 | 설명 |
|----------|------|----------|------|
| **P1** | PersonLock (IoU) | TSA-05, ABT-02/10 | `selectLockedRoiCandidate` 포팅, numPoses>1 |
| **P1** | LightEstimator Tier 0-1 | TSA-07, ABT-03 | 고정값 반환 → 역광+방향성 감지 |
| **P1** | ORM 마이그레이션 | ERD-04 | int→UUID PK, 13개 테이블 추가 |
| **P1** | evaluate-fit 교차 검증 | API-02 | Python↔TS suitability_pct 동일성 보장 |
| **P2** | Premium grade (Depth) | CC-02, ABT-01 | Depth Anything V2 → BodyMeasurer 통합 |
| **P2** | 측면 촬영 | SRS-02 | 파이프라인 단계(2)(4)(6) 활성화 |
| **P2** | 좌우 분리 | CC-03, API-05 | armLength/inseam left/right 분리 반환 |
| **P3** | Rapier.js | TSA-04, CS-07 | Runtime Physics 의류-바디 관통 방지 |
| **P3** | WebGPU 전환 | TECH-02 | Three.js + ONNX WebGPU backend |

---

## 15. 부록 — 이슈 ID 빠른 참조

> 심각도: **C**=CRITICAL, **M**=MEDIUM, **L**=LOW, **OK**=이슈없음. 상태: ✅=적용완료, 📋=문서 반영(코드 미변경).

| ID | 문서 | 심각도 | 요약 | 상태 |
|----|------|--------|------|------|
| CC-01 | SRS 외 | C | accuracy_grade ±2/4/6→±1/2/5 | ✅ |
| CC-02 | 6문서 | C | premium grade 코드 경로 없음 (depth P2) | 📋 |
| CC-03 | 5문서 | M | 측정 항목 좌우 분리/neck_to_hip 누락 | 📋 |
| CC-04 | SRS | M | superellipse→ellipse (Ramanujan II) | ✅ |
| SRS-01 | SRS | C | accuracy_grade 수치 (→CC-01) | ✅ |
| SRS-02 | SRS | C | 파이프라인 6단계 중 3단계 미구현 → P2 구분 | ✅ |
| SRS-03 | SRS | M | ReID 4-Tier 현 구현 Tier 0 부분 | ✅ |
| SRS-04 | SRS | M | 2-Tier 모델 → MVP Lite 명시 | ✅ |
| SRS-05 | SRS | M | IoU Lock 미포팅 상태 반영 | ✅ |
| SRS-06 | SRS | M | 의류 두께 보정 → P2 연구 과제 | ✅ |
| SRS-07 | SRS | L | 역광 감지 MVP 절대값/P1 ratio | ✅ |
| SRS-08 | SRS | L | Depth 비활성화 graceful degradation | ✅ |
| SRS-09 | SRS | L | QualityGate standard 조건 완화 | ✅ |
| SRS-10 | SRS | M | Depth 수치 SRS 기준 유지 확인 | ✅ |
| SRS-11 | SRS | OK | 주름 폴백 설계 | — |
| SRS-12 | SRS | OK | 고정 조명 P0 설계 | — |
| FPD-01 | FPD | OK | accuracy_grade 수치 일치 | — |
| FPD-02 | FPD | C | 파이프라인 도식 PersonTracker + 병렬 | ✅ |
| FPD-03 | FPD | C | 프레임 버짓 실시간/측정 분리 | ✅ |
| FPD-04 | FPD | M | 모델 선택표 Lite 반영 | ✅ |
| FPD-05 | FPD | M | 시스템 도식 PersonTracker 추가 | ✅ |
| FPD-06 | FPD | M | Depth 수치 SRS 기준 통일 | ✅ |
| FPD-07 | FPD | M | focal length 기본값 폴백 | ✅ |
| FPD-08 | FPD | M | 조명 P0=고정/P2=방향추정 | ✅ |
| FPD-09 | FPD | M | PoseMapper lowerLeg 추가 | ✅ |
| FPD-10 | FPD | L | 프리셋 테이블 torso/neck_to_hip 추가 | ✅ |
| FPD-11 | FPD | L | Normal Map 베이킹 단계 언급 | ✅ |
| FPD-12 | FPD | L | P1 "MVP 권장, P0 폴백 허용" | ✅ |
| FPD-13 | FPD | L | ERD v3 기준 관계도 업데이트 | ✅ |
| FPD-14 | FPD | L | 촬영 가이드 ASSET_PIPELINE 확인 | ✅ |
| FPD-15 | FPD | OK | 키포인트/오클루전 설계 | — |
| TSA-01 | TSA | M | Depth 수치 SRS 기준 보수적 수정 | ✅ |
| TSA-02 | TSA | M | 제목 Heavy→Lite (MVP) | ✅ |
| TSA-03 | TSA | M | Depth Tier 0-1 MVP, 2-3 조건부 | ✅ |
| TSA-04 | TSA | M | Rapier.js P3, MVP 미포함 | ✅ |
| TSA-05 | TSA | M | Person Continuity 미구현 반영 | ✅ |
| TSA-06 | TSA | M | UpperChest→Neck | ✅ |
| TSA-07 | TSA | M | LightEstimator 미구현 반영 | ✅ |
| TSA-08 | TSA | M | 도식 PersonTracker + 병렬 + SDK "(계획)" | ✅ |
| TSA-09 | TSA | L | Shadcn/ui "(계획)" | ✅ |
| TSA-10 | TSA | L | python-jose → PyJWT 완료 | ✅ |
| TSA-11 | TSA | M | 측정 11개 항목 구현 매칭 | ✅ |
| TSA-12 | TSA | L | 위험 표 상태 업데이트 | ✅ |
| TSA-13 | TSA | L | NormalMap "미구현, P1" | ✅ |
| BPD-01 | BPD | M | 20ms→기기별 범위 | ✅ |
| BPD-02 | BPD | L | Rapier.js "(P3 예정)" | ✅ |
| BPD-03 | BPD | L | 모바일 45fps→30~40fps | ✅ |
| BPD-04 | BPD | OK | 비전 설명 전반 | — |
| ABT-01 | ABT | C | measureBody() Path1 P2 표기 | ✅ |
| ABT-02 | ABT | M | Person Continuity 용어 통일 | ✅ |
| ABT-03 | ABT | M | LightEstimator Tier 0 "미구현" | ✅ |
| ABT-04 | ABT | M | 프레임 버짓 모바일 25-35fps | ✅ |
| ABT-05 | ABT | OK | 좌표계 변환 | — |
| ABT-06 | ABT | L | 프리셋 선택 파일 지정 | ✅ |
| ABT-07 | ABT | M | DepthScheduler P2 + stale 정책 | ✅ |
| ABT-08 | ABT | C | 본 매핑 13+5 구분 | ✅ |
| ABT-09 | ABT | M | PoseRigResult Quaternion | ✅ |
| ABT-10 | ABT | M | PersonTracker/PersonLock 분리 | ✅ |
| ABT-11 | ABT | L | Ramanujan I→II 수식 | ✅ |
| ABT-12 | ABT | L | focal length 수정 | ✅ |
| ABT-13 | ABT | L | 초기화 코드 Lite 주석 | ✅ |
| AP-01 | AP | M | Material Anything "[선택]" | ✅ |
| AP-02 | AP | OK | 촬영 가이드 | — |
| AP-03 | AP | OK | 5-Pose 검증 | — |
| AP-04 | AP | L | 폴백 라이센스 명시 | ✅ |
| AP-05 | AP | M | 본 매핑 neck 추가 | ✅ |
| AP-06 | AP | L | wrinkle-maps 경로 | ✅ |
| AP-07 | AP | OK | 바디 프리셋 정합 | — |
| CS-01 | CS | OK | P0 SkinnedMesh | — |
| CS-02 | CS | M | Normal Map 파이프라인 연동 | ✅ |
| CS-03 | CS | L | VAT ~4096 버텍스 명시 | ✅ |
| CS-04 | CS | L | glTF 확장 파서 P1 계획 | ✅ |
| CS-05 | CS | OK | fit_type 분류 일관 | — |
| CS-06 | CS | M | 본 매핑 neck + 고정 핀 정합 | ✅ |
| CS-07 | CS | L | 관통 MVP 미해결 명시 | ✅ |
| CS-08 | CS | L | Rapier WASM P3 표기 | ✅ |
| CS-09 | CS | L | bind() 용도별 분리 | ✅ |
| WA-01 | WA | M | Section 2 PersonTracker 추가 | ✅ |
| WA-02 | WA | OK | COOP/COEP | — |
| WA-03 | WA | OK | 교차검증 | — |
| WA-04 | WA | M | 버전 동기화 (Vite 6, Zustand 5) | ✅ |
| WA-05 | WA | L | 마이그레이션 포팅 상태 (5/7) | ✅ |
| WA-06 | WA | L | DepthSensor.ts "(계획)" | ✅ |
| API-01 | API | M | silhouette_depth P2 표기 | ✅ |
| API-02 | API | M | evaluate-fit 이중 계산 정책 | ✅ |
| API-03 | API | L | Material Anything "[선택]" | ✅ |
| API-04 | API | L | body-presets arm_length 단일 | ✅ |
| API-05 | API | M | 좌우 분리 구현 상태 반영 | ✅ |
| API-06 | API | M | asset_status 공개 4상태 | ✅ |
| API-07 | API | L | variant size 플래트닝 유지 | 📋 |
| ERD-01 | ERD | OK | body_measurements 정합 | — |
| ERD-02 | ERD | OK | 이중 허리 설계 | — |
| ERD-03 | ERD | OK | fit_evaluations 참조 | — |
| ERD-04 | ERD | C | ORM 괴리 상태 섹션 추가 | ✅ |
| ERD-05 | ERD | L | leg_length 결정 기재 | ✅ |
| PIPE-01 | FPD,BPD | C | User Journey 상태 전이 다이어그램 | ✅ |
| PIPE-02 | SRS,FPD,WA | C | 에러 복구 플로우 (Graceful Degradation) | ✅ |
| PIPE-03 | FPD,API | M | 측정→저장→추천 데이터 플로우 | 📋 |
| PIPE-04 | AP,API | M | 에셋 생성 실패 복구 | ✅ |
| PIPE-05 | FPD,WA,TSA | M | 에셋 캐싱 전략 | ✅ |
| TECH-01 | TSA,FPD | M | 번들 분할 전략 | ✅ |
| TECH-02 | TSA | M | WebGPU 전환 로드맵 | ✅ |
| TECH-03 | TSA,BPD | L | Rapier.js 제거 결정 | 📋 |
| TECH-04 | TSA,WA | L | 버전 호환성 매트릭스 | ✅ |
| TECH-05 | BPD | M | BPD 기술 서술 부정확 수정 | ✅ |
| OPT-01 | FPD,WA | C | 초기 로딩 시퀀스 + 프로그레스 UX | ✅ |
| OPT-02 | ABT,WA | M | GPU 자원 경합 관리 | 📋 |
| OPT-03 | WA,CS | M | 메모리 누수 방지 (dispose) | ✅ |
| OPT-04 | ABT,FPD,SRS | M | 모바일 열관리 (thermal) | ✅ |
| OPT-05 | FPD,AP | L | 네트워크 적응형 에셋 로딩 | 📋 |
| LINK-01 | ABT,SRS | M | 카메라 해상도 ↔ grade 연계 | ✅ |
| LINK-02 | FPD,ABT | M | 프리셋 → 의류 스케일링 연결 | 📋 |
| LINK-03 | FPD,BPD | L | 비회원/회원 기능 매트릭스 | ✅ |

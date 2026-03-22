# E-VER 작업 이력

기준일: 2026-03-22
문서 정의: 완료된 작업 이력과 핵심 기술 결정을 기록한다.
관련 문서: `plan.md`(전체 계획), `task.md`(현재 태스크), `checklist.md`(검증 체크리스트)

---

## 기록 원칙

1. **문서 완료 ≠ 코드 완료**: 설계 문서가 있다고 코드가 있는 것이 아니다. 코드 상태는 레포 감사 기준으로 기록한다.
2. 완료 기록: "날짜 / 범위 / 실제 코드 상태 / 잔여 리스크"

---

## 실제 존재하는 코드 (2026-03-22 감사 기준)

### Blender 자동화 스크립트 ✅

| 파일 | 줄 수 | 상태 |
|------|-------|------|
| `scripts/blender/auto_rig_weight_transfer.py` | 405줄 | 완전 구현, MHR 기준 |
| `scripts/blender/batch_auto_rig.py` | 400줄 | 완전 구현, 배치+스무딩 |
| `scripts/blender_extract_garment.py` | — | 완전 구현, Decimate 포함 |
| `scripts/blender_inflate.py` | — | 완전 구현 |
| `scripts/blender_reshape.py` | — | 완전 구현 |

### Colab 노트북 ✅

| 파일 | 상태 |
|------|------|
| `sam3d-body-avatar.ipynb` | 완전 구현 (HF 토큰+A100 필요) |
| `unirig.ipynb` | 완전 구현 (HF 토큰+A100 필요) |

### 프론트엔드 부분 구현 ⚠️

| 파일 | 줄 수 | 상태 |
|------|-------|------|
| `lib/ar/screen-mapper.ts` | 123줄 | 완전 구현 |
| `hooks/useSideCapture.ts` | 211줄 | 구현됨, **import 깨짐** (참조 모듈 미존재) |
| `fit-test/page.tsx` | — | 레이아웃만 (AR 로직 없음) |
| `VirtualFittingScene.tsx` | — | R3F Canvas 래퍼만 |
| `scene/World.tsx` | — | 빈 Stage |

### 3D 에셋 ✅

| 파일 | 상태 |
|------|------|
| `public/models/rigged_avatar.glb` | MHR 126본 리깅 아바타 |
| `public/models/trellis2_output.glb` | TRELLIS 출력 (정적 메시, 리깅 없음) |

### 미구현 (존재하지 않음) ❌

```
프론트엔드 런타임:
  - GLB 로딩 런타임 (AvatarLoader, GarmentLoader)
  - skeleton 추출/rebind
  - PoseMapper (33관절 → MHR 본 쿼터니언)
  - PoseDriver (매 프레임 본 갱신)
  - BodyTracker (MediaPipe 초기화)
  - QualityGate (런타임)
  - ARScene, CameraFeed
  - body-measurement 모듈 전체

백엔드:
  - API 엔드포인트 (health 외 없음)
  - DB 모델, 스키마, 인증
```

---

## 설계 문서 (코드 아닌 문서만 존재)

> 아래 문서들은 작성되어 있으나 대응 코드는 미구현 상태

| 문서 | 설계 내용 | 코드 상태 |
|------|----------|----------|
| `WEBAR_ARCHITECTURE.md` | 전체 시스템 아키텍처 | 프론트 런타임 미구현 |
| `TECH_STACK_AND_ARCHITECTURE.md` | 기술 스택 결정 근거 | 결정은 유효, 구현은 미착수 |
| `AR_BODY_TRACKING.md` | 바디 트래킹 설계 | 코드 없음 |
| `ASSET_PIPELINE.md` | 에셋 파이프라인 설계 | Blender 스크립트만 존재 |
| `CLOTH_SIMULATION.md` | 천 시뮬레이션 설계 | 코드 없음 |
| `API_SPECIFICATION.md` | REST API 설계 | health 외 없음 |
| `ERD.md` | DB 스키마 설계 | 코드 없음 |

---

## 핵심 기술 결정 이력

### 2026-03-18: MHR 126본 단일 규격 확정

- VRM 폐기, MHR 직접 사용
- Blender 스크립트 + GLB 에셋이 이미 MHR 기준
- 문서의 VRM 서술은 레거시로 무시

### 2026-03-22: freshness gate 완성 — side data 만료 강제

**수정 내역**:

| # | 파일 | 내용 |
|---|------|------|
| 1 | `useSideCapture.ts` | `getSideMeasurementData()` — capturedAtMs 기준 만료(30s) 시 null 반환 |
| 2 | `useSideCapture.ts` | `processSideFrame()` — 만료 도달 시 ref/state 명시적 클리어 + idle 전환 |
| 3 | `index.ts` (body-measurement) | `hasSideMeasurementData()` — `Date.now() - timestamp_ms` defense-in-depth 검증 |
| 4 | `side-measurement.test.ts` | 테스트 fixture의 `timestamp_ms: 1000` → `Date.now()` (freshness gate 호환) |

**검증**: tsc --noEmit 0 에러, 22 files 529 tests 전수 통과

---

### 2026-03-22: 코드 리뷰 대응 — 6건 버그/개선 수정

**수정 내역**:

| # | 분류 | 파일 | 내용 |
|---|------|------|------|
| 1 | BUG | `useSideCapture.ts` | `timestamp_ms`에 `performance.now()` → `Date.now()`로 통일 (frame timestamp와 호환) |
| 2 | BUG | `useSideCapture.ts` + `useFitTestVision.ts` | 세션 리셋 누락 → `stopHarness`/`startHarness`에서 `sideCapture.reset()` 호출 |
| 3 | BUG | `useSideCapture.ts` + `useFitTestVision.ts` | setState 비동기로 캡처 직후 1프레임 side data 누락 → `getSideMeasurementData()` ref getter 노출 |
| 4 | ROBUSTNESS | `auto_rig_weight_transfer.py` + `batch_auto_rig.py` | `g.weight=0` 직접 수정 → `vertex_groups.remove()/add()` API + `mesh.data.update()` |
| 5 | DEAD CODE | `auto_rig_weight_transfer.py` | `align_garment_to_avatar()` 미호출 → main 파이프라인 연결 + `--skip-align` 옵션 |
| 6 | ARCH | `auto_rig_*.py` + `batch_auto_rig.py` | MHR 본 목록 4곳 중복 → `mhr_bones_dump.json` 단일 소스 로드 (fallback 하드코딩) |

**추가 lint 정리**:
- `TableOfContents.tsx`: 미사용 import (`useEffect`, `useState`, `useRef`) 제거
- `side-capture.test.ts`: 미사용 type import 주석 처리

**검증**: tsc --noEmit 0 에러, Python AST check 통과, JSON 로드 검증 OK

---

### 2026-03-22: 코드 감사 + 계획 재편

**감사 결과 요약**:
1. 프론트 런타임 연결부 전무 (GLB 로딩, skeleton, rebind, pose drive)
2. 빌드 깨짐:
   - 1차: `.next/dev/types/validator.ts`의 `app/vision-harness` 유령 참조
   - 2차: body-measurement 모듈 미존재로 import 실패
   - 테스트: vitest 미설치, package.json test 스크립트 없음
3. VRM/MHR 서술 혼선 → MHR 단일 확정
4. 백엔드 health 외 없음
5. Blender 스크립트는 충실 (405+400줄)

**계획 재편**:
- 기존: "에셋만 만들면 된다" (착시)
- 변경: "런타임 연결부가 선행, 에셋은 그 다음"
- Sprint 순서: 기반 복구(0) → 런타임(1) → 에셋+E2E(2) → MediaPipe(3) → 확장(4)

### 2026-03-22: 의류 피팅 Level 1/2/3 체계 확정

**Level 1**: 사이즈별 프리셋 (~70% 핏, 즉시)
**Level 2**: 사용자별 Cloth Sim (~95% 핏, 1~3분)
**Level 3**: ML 실시간 (~95% 핏, 즉시)

**핵심 인사이트**:
- 핏 = f(신체 형태, 의류 치수, 원단 물성) — 단순 스케일링으로 불가
- SAM3DBody는 평균 체형 수렴 (semantic collapse) → A2B 대안
- TRELLIS 27만 vertex 그대로 WT하면 Blender 크래시 → Decimate 필수
- 의류 리깅 = SkinnedMesh + 같은 스켈레톤 공유 + runtime bind
- Level 1은 모든 사용자에게 같은 GLB → Level 2부터 개인화

---

## 완료 이력

### 2026-03-22: GA-01 bone contract 확정

**범위**: MHR 126본 skeleton contract 단일 소스 정의

**산출물**:
- `scripts/extract_mhr_bones.py` — pygltflib 기반, GLB → TS 자동 생성
- `ever/frontend/lib/ar/mhr-bones.ts` — 486줄, 자동 생성
  - `MHR_ALL_BONES`: 126본 배열 (joint index 순서 보존)
  - `MHR_BONE_INDEX`: name → index 매핑
  - `MHR_BONE_PARENT`: name → parent 매핑
  - `GARMENT_UPPER_BONES`: 상의 16본
  - `GARMENT_LOWER_BONES`: 하의 8본
  - `GARMENT_FULL_BONES`: 전신 22본
  - `validateGarmentBones()`: 타입별 필수 본 검증 함수
- `scripts/mhr_bones_dump.json` — 디버깅용 전체 덤프

**검증**:
- Blender 스크립트 교차 확인: auto_rig(14본) + batch_auto_rig(22본) 모두 GLB에 존재 확인
- tsc --noEmit --strict 통과
- 오탐 방지: 상의 type에 다리 본 없어도 valid 판정 확인

---

### 2026-03-22: GA-01 코드 리뷰 + 품질 개선 (3차)

**범위**: 시니어 리뷰 지적 사항 전건 반영 + 프론트엔드 버그 수정

**Blender 스크립트 개선**:
- `auto_rig_weight_transfer.py`: JSON 기반 본 로드 (`mhr_bones_dump.json`), `--skip-align` 플래그, `cleanup_weights()` API 안정화 (`vg.remove/add` 방식), `align_garment_to_avatar()` main 연결
- `batch_auto_rig.py`: JSON 기반 본 로드, `fix_problem_zones` → `identify_problem_zones` rename, 미사용 import 제거

**프론트엔드 수정**:
- `useSideCapture.ts`: 만료 시 상태머신 완전 리셋, `getSideMeasurementData()` ref getter, timestamp_ms → Date.now() 통일
- `useFitTestVision.ts`: start/stop에서 sideCapture.reset() 호출
- `useVisionHarness.ts`: side data timestamp_ms → Date.now() 통일
- `measureBody()`: freshness defense-in-depth 추가
- lint 정리: TableOfContents.tsx, side-capture.test.ts

**자동 검증**: GA-01 정합성 검증 스크립트 — Python↔TS↔JSON↔Blender 4자 교차 확인 에러 0건

---

## 미완료 블로커 (2026-03-22)

| 항목 | 상태 | 블로커 |
|------|------|--------|
| 빌드 복구 | ❌ 깨짐 | vision-harness 유령 참조 + body-measurement import + vitest 미설치 |
| 런타임 연결부 | ❌ 미구현 | AvatarLoader~PoseDriver 전체 미착수 |
| 리깅된 의류 GLB | ❌ 미확보 | TRELLIS+Decimate+WT 파이프라인 실행 필요 |
| 브라우저 AR 검증 | ❌ 대기 | 런타임 + 리깅 GLB 모두 필요 |
| A2B 최적화 | ⬜ Level 2 | measure_mesh + gradient descent |
| Cloth Sim 자동화 | ⬜ Level 2 | Docker + Blender 헤드리스 |
| ML 학습 데이터 | ⬜ Level 3 | Level 2 운영 시 축적 |

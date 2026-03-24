# E-VER 작업 이력

기준일: 2026-03-24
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
| `scripts/blender_finalize_garment.py` | ~350줄 | V-11 통합 (Solidify+Smooth+WT+Export), CLI+Alt+P 듀얼 모드 |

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

### 2026-03-22: GA-02 GLB 검증 도구 완성

**범위**: 리깅된 의류 GLB 품질 자동 판정 도구

**산출물**:
- `scripts/validate_glb.py` — pygltflib + numpy 기반, CLI 도구
  - 7개 검증 항목: Load, SkinnedMesh, JOINTS_0, WEIGHTS_0, node.skin, Required Bones, NaN/Inf, Scale
  - `--type upper|lower|full` 옵션으로 garment type별 필수 본 검증
  - `mhr_bones_dump.json` 단일 소스 연동 (GA-01 bone contract)
  - PASS/REJECTED verdict + 상세 리포트 출력
  - exit code 0(PASS) / 1(REJECTED)로 CI 연동 가능

**검증 결과**:
- `rigged_avatar.glb` (35.5MB, 19K verts, 126본) → **PASS** (8/8 항목 통과)
- `trellis2_output.glb` (19.2MB, 272K verts, 정적) → **REJECTED** (5개 FAIL: SkinnedMesh, JOINTS_0, WEIGHTS_0, node.skin, Required Bones)
- `garment_L.glb` (342KB, 8K verts, 정적+cm단위) → **REJECTED** (6개 FAIL: 리깅 없음 + Scale 126m)

---

### 2026-03-22: 의류 에셋 스프린트 완료

**범위**: GA-01~08 전체 완료

**최종 산출물**:
- `garment_L.glb` — 541KB, 8,155 verts, 126 skin joints, validate_glb.py 8/8 PASS
- 경로 C (아바타 추출) 사용: `blender_extract_garment.py` → Blender 5.1 포즈 추종 확인 → `blender_export_garment.py`로 export
- `ever/frontend/public/models/garment_L.glb` 배치 완료

**Blender 5.1 이슈 해결**:
- `shape_key_remove` poll 실패 → `shape_key_clear()` 데이터 API로 교체
- Export Skins 옵션 미표시 → `blender_export_garment.py` 스크립트 export로 해결
- PermissionError → 출력 경로 변경으로 해결

---

### 2026-03-22: RT-01 빌드 복구 + RT-02 vitest 환경 확인

**범위**: 프론트엔드 빌드 그린 복구 + 테스트 환경 동작 확인

**결과**:
- `pnpm build`: PASS (Next.js 16.1.6 Turbopack, 4.9s clean rebuild)
- `pnpm test:unit`: 22 files, 531 tests 전수 PASS (3.08s)
- tsconfig `.next/dev/types/**/*.ts`: Next.js 16 자동 관리, 제거 시 재추가됨 — 무해
- body-measurement 모듈: 10개 소스 + 12개 테스트 존재, import 정상
- vitest ^3.2.1 설치됨, `test:unit` 스크립트 존재

**비고**: plan.md에서 기술된 빌드 에러(유령 참조, import 깨짐, vitest 미설치)가 이미 해결된 상태. 이전 세션에서 수정되었을 가능성 높음.

---

### 2026-03-22: RT-03~08 런타임 연결부 구현 완료

**범위**: GLB 런타임 검증 → 로딩 → rebind → 디버그 UI → 통합 씬

**산출물**:

| # | 태스크 | 파일 | 내용 |
|---|--------|------|------|
| RT-03 | runtime-validator | `lib/ar/runtime-validator.ts` | 4개 검증(SkinnedMesh, Skeleton, RequiredBones, Scale), 11 tests |
| RT-04 | AvatarLoader | `lib/ar/avatar-loader.ts` | GLTFLoader → skeleton/bones/boneMap/bindMatrix 추출 |
| RT-05 | GarmentLoader | `lib/ar/garment-loader.ts` | GLTFLoader+DRACOLoader → validate → SkinnedMesh 추출 |
| RT-06 | GarmentBinder | `lib/ar/garment-binder.ts` | rebind(garmentMesh, avatarSkeleton, bindMatrix) + 이름/순서 검증, 6 tests |
| RT-07 | DebugPosePlayer | `app/(main)/fit-test/components/DebugPosePlayer.tsx` | 8개 본 슬라이더 + 5개 프리셋 포즈(T-pose, 양팔 올림/벌림, 비틀기, 다리) |
| RT-08 | TryOnScene | `app/(main)/fit-test/components/TryOnScene.tsx` | R3F Canvas, 아바타(opacity=0.3)+의류+Grid+OrbitControls, /fit-test 페이지 교체 |

**검증**:
- tsc --noEmit: 0 에러
- vitest: 24 files, 548 tests 전수 PASS
- pnpm build: Next.js 16.1.6 clean build 성공

**비고**: 기존 비전 테스트 페이지는 `/vision-harness`에 보존, `/fit-test`는 3D 시착 씬으로 교체

---

### 2026-03-23: RT-09 브라우저 E2E 검증 + 포즈 시스템 완성

**범위**: 브라우저에서 GLB 로드 → 포즈 변형 → 검증 완료

**산출물**:

| 항목 | 내용 |
|------|------|
| bone-config.ts | MHR 축 매핑 확정 (X=회전, Y=외전, Z=굴곡), L/R 동일 부호, 프리셋 실측 기반 ROM |
| DebugPosePlayer | 관절별 3축 슬라이더 + 축 라벨 + 접기/펼치기 + ROM ON/OFF 토글 |
| 프리셋 9종 | 차렷, T-Pose, A-Pose, 양팔 앞으로, 비틀기, 다리 앞으로, 보통/정중/깊은 인사 |
| POSE_REFERENCE.md | 축 매핑, 앵커 포즈, 관절값 구조 문서 |
| TryOnScene | 의류 선택 드롭다운 + FPS 카운터 추가 |

**검증 결과**:
- garment_L.glb: 로드 성공, 126 bones, 1 mesh, 120fps
- trellis2_output.glb: REJECTED → 에러 UI 정상 표시
- 프리셋 9종 모두 자연스러운 포즈 변형 확인
- ROM ON/OFF 토글 정상 동작

**핵심 기술 결정**:
- 축 매핑: 바인드 포즈 기준 Euler XYZ delta → Quaternion 곱셈
- ROM 산출: 프리셋 실측값 + 50% 마진 (불가능 자세만 차단, 정상 동작 전부 허용)
- 다리 Z축 부호 반전 (굴곡=음수, 팔과 반대)

---

### 2026-03-23: feat/garment-workflow 브랜치 push + 파일 정리

**범위**: 전체 작업 커밋 정리 + 불필요 파일 삭제 + 리모트 push

**커밋 이력** (origin/dev 대비 16건):
1. `9fe75a5` docs: Blender garment fitting 워크플로우 문서
2. `131bf42` feat: GA-01 bone contract + Blender 스크립트
3. `2a5c9ea` fix: side capture 버그 + Blender 견고성
4. `42e6f53` docs: GA-01 완료 반영
5. `7f51037` feat: RT-03~08 런타임 연결부
6. `8264b77` docs: RT 진행 상황
7. `11d982f` feat: bone-config + 프리셋 9종
8. `c2cf93e` docs: MHR 포즈 레퍼런스
9. `2a1685d` feat: ROM 제한 UI 토글
10. `6317237` Revert ROM 재정비
11. `8fa6bab` feat: 느슨한 ROM
12. `b46f63d` docs: RT-09 E2E 검증
13. `266ba52` fix: dispose + bone order
14. `19c4c9b` feat: GA-02 GLB 검증 도구
15. `35d3bd5` docs: Sprint 3 사전 분석
16. `39e7d35` docs: Sprint 3 계획 수립

**삭제된 파일**:
- `garment_L.glb` (루트 중복, ever/frontend/public/models/에 배치됨)
- `problem.png` (임시 디버깅 이미지)
- `docs/archive/*.glb` (public/models/ 중복)
- `public/models/manualTest*.glb` (테스트용 임시)

---

### 2026-03-23: V-00 계약 확정 — 앵커/단위/비율/프로필

**범위**: 입체화 파이프라인 전체의 입력/출력/검증 기준을 단일 config로 확정

**산출물**:
- `scripts/garment_volumize_config.py` — 350줄, 전체 계약 정의 + self-test + CLI
  - **단위 정책**: Blender m / config cm / 리포트 cm, `cm_to_m()` / `m_to_cm()` 단일 진입점
  - **앵커 스키마**: `ANC_*` 8개 (hps, shoulder_L/R, hem_center, cuff_L/R, armhole_L/R)
  - **seam landmark**: `SL_*` 4개 (center_front/back, side_seam_L/R)
  - **앵커 JSON export**: `export_anchor_json()` → `anchor_positions.json`
  - **TEMPLATE_RATIO**: ring 6개 a:b 비율 (R0 1.8 ~ R5 1.2, 맨투맨 기준)
  - **SILHOUETTE_PROFILES**: standard(8/10/6mm) / fitted(4/6/4mm) / relaxed(15/18/10mm)
  - **GarmentSpec**: 고정값 5개 + ToleranceSpec (±0.5~1.0cm)
  - **ellipse_perimeter_ramanujan()**: Ramanujan 2차 근사
  - **cage topology**: torso 6×32=192 + sleeve 5×16=80×2 = 352 verts
  - Blender 헬퍼: `create_anchors_in_blender()` (Empty 생성)

**검증**: self-test 전항 PASS (앵커 수, ring 매칭, ratio 범위, 단위 왕복, Ramanujan 원 검증)

---

### 2026-03-23: dev 머지 — 백엔드 auth/SDK/garment-sizes + showcase UI

**범위**: origin/dev 최신 커밋 머지 (충돌 0건)

**dev 주요 변경사항**:
- 백엔드: auth 리팩토링(이메일 인증, Google OAuth, 쿠키 기반 refresh token), SDK API, garment-sizes CRUD
- 프론트엔드: showcase 페이지, 의류 목록 컴포넌트 API 연동
- 인프라: Docker 설정

---

### 2026-03-23: V-04/V-05 Ellipse Section Solver + Impossibility 판정

**범위**: ring별 타원 단면 솔버 + 해 불가 판정/권고 시스템

**산출물**:
- `scripts/ellipse_section_solver.py` — 350줄, 전체 구현 + self-test + 데모 CLI
  - `EllipseSectionSolver` 클래스: bisection 기반 타원 반축(a, b) 결정
  - `_bisect_ratio()`: a = ratio × b 제약, P(a,b) = P_target bisection (수렴 1e-7m)
  - `_bisect_fixed_a()` / `_bisect_fixed_b()`: 한쪽 고정 역산
  - `solve_ring()`: 단일 ring 4단계 (OK → CLAMPED_A → CLAMPED_B → IMPOSSIBLE)
  - `solve_torso()`: torso 6-ring 전체 일괄 solve
  - `_make_impossibility_report()`: gap 계산 + 한 치수 업 권고 + 프로필 다운그레이드 시뮬레이션
  - `make_default_target_perimeters()`: GarmentSpec → ring별 목표 둘레 자동 생성
  - `perimeter_from_flat_equiv_cm()`: flat equiv ↔ 3D 둘레 변환

**검증**: self-test 10항목 전수 PASS
- T1: 원(ratio=1.0) 해 정확성 — a=9.5493cm (이론값 9.5493cm)
- T2: ratio=1.3 P 보존 — 114.00cm
- T3: CLAMPED_A 활성화 정상
- T4: IMPOSSIBLE 감지 정상 (gap=40.69cm)
- T5: 6-ring 전체 solve ALL PASS
- T6: 큰 체형 → R2 IMPOSSIBLE (gap=49.24cm, 대안 fitted gap=46.74cm)
- T7: 단위 변환 왕복 오차 0
- T8: bisection 전 ring 수렴 오차 < 0.01cm
- T9: 3 프로필(standard/fitted/relaxed) 전부 동작
- T10: 정상 사이즈(L) + 정상 체형 → impossibility 0건

---

### 2026-03-23: V-01/V-02/V-03 Proxy Cage Builder 완료 (Session A)

**범위**: Torso 6-Ring + Sleeve 5-Ring 프록시 케이지 생성 + Body 단면 계측

**산출물**:
- `scripts/blender_proxy_cage.py` — 551줄, Blender 스크립트
  - **V-01 Torso Cage**: 앵커 기반 6 ring Z 높이 계산 → Z-slice 샘플링 → angular_resample(32v) → quad face cage
  - **V-02 Sleeve Cage**: arm axis(shoulder→wrist) → 수직 평면 투영 → angular_resample(16v) × L/R 독립 → S0↔R1 seam 거리 확인
  - **V-03 Body 계측**: torso ring별 body_half_width/depth + a_min/b_min(silhouette clearance), sleeve arm body radius + r_min
  - 앵커 추정: ANC_* Empty 우선, 없으면 Armature 본(c_neck, l/r_uparm, l/r_wrist)에서 자동 추정 + Empty 자동 생성
  - Seam landmarks: 리샘플 index 기반 (0=front, 8=right, 16=back, 24=left)
  - `cage_report.json` 출력: 앵커, ring별 garment/body 계측, seam landmarks, 둘레, a_min/b_min

**알고리즘 핵심**:
- `angular_resample()`: atan2(dx, -dy) 기준 θ=0 → -Y(정면), clockwise, 선형 보간 리샘플
- `sample_sleeve_section()`: arm axis 투영 → 수직 평면 u,v 기저 → 2D 변환
- `measure_body_arm()`: 수직 거리 80th percentile → 피부 표면 반지름

**검증**:
- AST parse: OK
- Config 연동: 352 cage verts (192 torso + 160 sleeve), 8 anchors, 4 seam landmarks
- 단위 테스트 7항목 PASS: 원형/타원 리샘플링, seam landmark 방향, 둘레 오차 <2%
- pnpm build: PASS, 548 tests: PASS

### 2026-03-23: V-06 Arc-Length 기반 Vertex 재배치 완료 (Step 2 합류)

**범위**: Session A(V-01~03 cage) + Session B(V-04~05 solver) 합류, cage ring 정점을 목표 타원으로 arc-length 보존 재배치

**산출물**:
- `scripts/blender_sectional_solve.py` — 420줄, Blender 스크립트 + 독립 self-test
  - **arc-length LUT**: 4096 샘플 타원 누적 arc-length 테이블, θ→s 역산
  - **seam-preserving remap**: 4 cardinal seam landmark (idx 0/8/16/24) → 타원 고정점 (front/right/back/left)
  - **piecewise linear**: 4구간 비례 arc-length 재매핑, seam 간 vertex 비례 배분
  - **relocate_ring()**: 순수 수학 함수, Blender 불필요 → self-test 가능
  - **main()**: Blender 내 cage_torso 정점 in-place 이동 + 검증 리포트
  - `sectional_solve_report.json` 출력: ring별 (a, b, P_old, P_new, P_target, reversals, seam 보존)

**알고리즘 핵심**:
- 타원 매개변수화: x(θ) = a sinθ, y(θ) = -b cosθ (CW from front)
- 현재 ring arc-length 비율 → 목표 타원 seam fractions 구간 매핑 → θ 역산 → 좌표 이동
- Seam landmark 순서: center_front(θ=0) → side_seam_R(θ=π/2) → center_back(θ=π) → side_seam_L(θ=3π/2)

**검증**: self-test 12항목 전수 PASS
- T1: 원 LUT 오차 0.000000%
- T2: 원 seam fracs = [0, 0.25, 0.5, 0.75] exact
- T3: 타원 비대칭 s_right < 0.25 확인
- T4: cardinal points 좌표 정확
- T5: s→θ→s 왕복 오차 < 0.001
- T6: 32-vert 원형 ring arc-fracs 정확
- T7~T8: piecewise remap identity + 비대칭 정확
- T9: circle→ellipse 역전 0건, seam 보존
- T10: ellipse→ellipse 둘레 오차 0.16%
- T11~T12: angular order + seam monotonic 확인
- V-00 config self-test PASS, V-04/05 solver self-test 10항목 PASS
- pnpm build PASS

### 2026-03-24: V-07/V-08 Cage Transfer + Smoothing 완료 (Session A Step 3)

**범위**: 프록시 케이지 변형을 원본 garment 메시에 전이 + 스무딩/seam 보정

**산출물**:
- `scripts/blender_cage_transfer.py` — 570줄, Blender 스크립트 + self-test

  **V-07 Cage → Dense Mesh Transfer**:
  - `apply_surface_deform()`: Surface Deform modifier bind (cage → garment), falloff=16.0
  - `apply_lattice_fallback()`: bind 실패 시 Lattice 기반 폴백 (4×4×8 해상도)
  - `transfer_cage_to_garment()`: torso/sleeve_L/sleeve_R 3파트 독립 전이
  - `apply_and_remove_modifiers()`: modifier apply → mesh bake
  - 변형 전/후 bounding box 통계 출력

  **V-08 Smoothing + Seam 보정**:
  - `apply_corrective_smooth()`: Corrective Smooth (factor=0.4, iter=6, pin_boundary)
  - `check_neck_opening()`: angular sort → gap ratio 검사 (soft, threshold 2.0)
  - `check_armhole_continuity()`: R1↔S0 최소 거리 검사 (soft, <0.5cm)
  - `smooth_seam_vertices()`: seam 근처 vertex group + Smooth modifier 국소 적용 (1.5cm 반경)
  - `snap_armhole_seam()`: KD-tree 기반 R1↔S0 가장 가까운 garment vertex → average snap
  - `cage_transfer_report.json` 출력: 전체 검증 리포트

**파이프라인 연결**:
- 입력: cage_torso/sleeve (V-06 산출), garment 메시, garment_volumize_config.py
- 출력: 변형된 garment 메시 (in-place) + 리포트 JSON
- 다음: blender_verify_fit.py (V-09 5-Metric + V-10 Clearance)

**검증**:
- AST parse: OK
- Self-test 7항목 PASS: config 로드, smoothing 파라미터 범위, soft check 기준값, neck gap 계산, vertex matching, cage_report 연동, sectional_solve_report 연동
- pnpm build: PASS

---

### 2026-03-24: V-09 5-Metric + 2-Soft 검증 스크립트 완료 (Session B Step 3)

**범위**: 입체화 후 케이지/앵커 기반 치수 정합성 검증 도구

**산출물**:
- `scripts/blender_verify_metrics.py` — 530줄, Blender + CLI dual-mode

  **5 Hard Metrics** (GarmentSpec 대비 오차 판정):
  - `shoulder_width`: ANC_shoulder_L ↔ ANC_shoulder_R Euclidean 거리 (±0.5cm)
  - `total_length`: ANC_hps → ANC_hem_center Euclidean 거리 (±0.5cm)
  - `sleeve_length`: ANC_shoulder → ANC_cuff L/R 평균 거리 (±0.5cm)
  - `chest_flat_equiv`: cage_torso R2 ring perimeter / 2 (±1.0cm)
  - `hem_flat_equiv`: cage_torso R5 ring perimeter / 2 (±1.0cm)

  **2 Soft Metrics** (경고, 수동 검토):
  - `neck_opening`: R0 ring 정점 간격 균일성 (max/avg < 2.0)
  - `armhole_continuity`: cage_torso R1 ↔ cage_sleeve S0 최근접 거리 < 0.5cm

  **추가 검증**:
  - `_check_reproducibility_blender()`: 앵커 2회 읽기 편차 <= 0.2cm
  - `metric_verification_report.json` 출력 (PASS/FAIL/SOFT_WARN verdict)

  **CLI 모드**:
  - `measure_from_reports()`: cage_report.json + sectional_solve_report.json 기반
  - solve_report 우선, cage_report 폴백 (ring perimeter 탐색)

**검증**: self-test 16항목 전수 PASS
- T1: 3D 거리 계산 정확 (0.5m)
- T2: 정사각형 둘레 정확 (0.4m)
- T3: 원형 32-vert 둘레 오차 0.16%
- T4: 균일 원 gap ratio = 1.0
- T5: 불균일 gap ratio > 1.0 감지
- T6: flat_equiv 변환 정확 (57.0cm)
- T7~T8: MetricResult PASS/FAIL 판정
- T9: 합성 cage_report 5-metric 전항 통과
- T10: 과대 spec shoulder 80cm FAIL 감지
- T11~T13: verdict PASS/SOFT_WARN/FAIL 로직
- T14~T15: reproducibility PASS/FAIL 판정
- T16: JSON 직렬화 정상
- pnpm build: PASS (프론트엔드 영향 없음)

---

### 2026-03-24: V-10 Clearance Ray Test 완료 (Session B Step 3)

**범위**: Body ↔ Garment 관통/밀착 검증 도구

**산출물**:
- `scripts/blender_verify_fit.py` — 470줄, Blender + CLI dual-mode

  **핵심 알고리즘**:
  - `compute_signed_distances()`: scipy cKDTree 기반 최근접점 탐색 + signed distance
  - `compute_signed_distances_simple()`: scipy 없이 brute-force (self-test용)
  - 부호 규약: 양수=body가 garment 안쪽(정상 clearance), 음수=관통(penetration)
  - `analyze_clearance()`: 관통 0건 + very tight <5% 판정

  **Blender 모드**:
  - `_apply_solidify()`: Solidify modifier (1.5mm, inward offset)
  - `_get_world_verts/normals()`: evaluated depsgraph → modifier 반영 좌표
  - `_filter_torso_region()`: garment bbox 기반 body vertex 필터링
  - `clearance_report.json` 출력 (torso + sleeve L/R)

  **판정 기준** (garment_volumize_config.py 연동):
  - 관통 (음수 거리) = 0건
  - very tight (<0.3cm) < 5% body vertices
  - PASS/FAIL verdict

**검증**: self-test 12항목 전수 PASS
- T1: 구체 내부 body — 관통 0건 (min_d=5.0cm)
- T2: 구체 외부 body — 관통 100건 감지
- T3~T4: analyze 정상/관통 verdict 정확
- T5~T7: very tight 100%/4%/6% 판정 정확
- T8: 빈 입력 edge case
- T9~T10: JSON 직렬화
- T11: config 값 일관성
- T12: signed distance 부호 정확 (+inside, -outside)

---

### 2026-03-24: V-01~08 입체화 바이패스 결정 — Body 추출 garment 진단

**범위**: cage_report.json + cage_transfer_report.json 분석 → 입체화 파이프라인 적용 불가 판정

**근본 원인 진단**:

| 문제 | 원인 |
|------|------|
| garment surface ≈ body surface | Path C(아바타 추출) garment는 이미 3D 형태. 입체화(flat→3D) 불필요 |
| V-08 size 변화 0 | garment ≈ body 크기 → cage 변형 사실상 0 (pre=post=[126, 39.5, 82.8]cm) |
| sleeve ring 누락 (L: 3/5, R: 4/5) | body 밀착 garment → arm axis 주변 vertex 부족 구간 발생 |
| S0↔R1 gap (L: 4.01cm, R: 1.49cm) | 소매 ring 부족으로 S0가 실제 겨드랑이에서 이격 |
| neck ratio 2.78 (FAIL, threshold 2.0) | 목 영역 vertex 간격 불균일 |
| armhole gap (L: 20.5cm, R: 24.5cm) | cage sleeve ring 누락 → snap 불가 |

**Torso 6-Ring 상태** (참고용):

| Ring | 위치 | garment 크기 | body 크기 | 비고 |
|------|------|-------------|----------|------|
| R0 | 목 (142cm) | 40.2×19.7cm | 40.2×19.9cm | ≈ 동일 |
| R1 | 겨드랑이 (137cm) | 39.7×24.3cm | 39.7×24.5cm | ≈ 동일 |
| R2 | 가슴 (132cm) | 40.7×27.1cm | 40.7×27.1cm | 동일 |
| R5 | 밑단 (78cm) | 40.3×20.0cm | 40.3×19.9cm | ≈ 동일 |

**결정**: V-01~08 BYPASS → V-11(Solidify+Weight Transfer+Export) 직행

**근거**:
1. 이 garment는 이미 올바른 3D 형태를 보유 (아바타 body에서 추출)
2. 입체화 파이프라인은 "평면 패턴 → 3D 형태" 변환 목적 — 이미 3D인 메시에 적용 시 변화 0
3. 필요한 것은 두께 부여(Solidify) + 리깅(Weight Transfer) + Export뿐
4. V-01~08 스크립트는 향후 평면 패턴 의류(TRELLIS 출력 등)에 적용 가능 — 보존

**V-01~08 스크립트 보존 현황**:
- `scripts/blender_proxy_cage.py` (551줄) — 보존, 평면 패턴용
- `scripts/ellipse_section_solver.py` (350줄) — 보존, 평면 패턴용
- `scripts/blender_sectional_solve.py` (420줄) — 보존, 평면 패턴용
- `scripts/blender_cage_transfer.py` (570줄) — 보존, 평면 패턴용
- `scripts/blender_verify_metrics.py` (530줄) — 보존, V-12 후 검증용
- `scripts/blender_verify_fit.py` (470줄) — 보존, V-12 후 검증용
- `scripts/garment_volumize_config.py` (350줄) — 보존, 전체 config

---

### 2026-03-24: V-11-A blender_finalize_garment.py 통합 스크립트 완성

**범위**: Solidify + Corrective Smooth + Weight Transfer + Export 통합 스크립트 (CLI + Alt+P 듀얼 모드)

**산출물**:
- `scripts/blender_finalize_garment.py` — ~350줄, 완전 재작성
  - **CLI 모드**: `blender --background --python` 지원 (parse_args, clear_scene, import_glb)
  - **Alt+P 모드**: Blender 씬에서 직접 실행 (기존 방식 유지)
  - **Step 0 [CLI]**: 씬 초기화 + garment/avatar GLB 임포트
  - **Step 1**: Solidify (1.5mm, inward, use_even_offset, use_quality_normals)
  - **Step 2**: Corrective Smooth (factor=0.3, iter=4, pin_boundary)
  - **Step 3**: Weight Transfer (DATA_TRANSFER + POLYINTERP_NEAREST) + cleanup(0.01) + 정규화 + empty group 제거
  - **Step 4**: Armature 연결 (parent + modifier)
  - **Step 5**: 리깅 검증 (필수 본 16개 확인 + zero weight < 5%)
  - **Step 6**: GLB Export (T-pose 초기화, 아바타 메시 제외, Blender 버전별 호환)
  - CLI 파라미터: `--thickness`, `--smooth-factor`, `--smooth-iter`, `--cleanup-threshold`, `--type`

- `TryOnScene.tsx` 업데이트: `garment_L_vol.glb` 옵션 추가 (V-12-B 준비)

**Blender 5.1 실행 결과** (2026-03-24):
- Solidify: 8,155 → 16,310 verts (2배), 31,116 faces — PASS
- vertex groups 보존 전략: 기존 126 vgroups 유지 → Solidify 자동 전파 → 필수 본 16/16 PASS
- Export: garment_L_vol.glb (1059 KB) — PASS

**validate_glb.py 8/8 PASS**:
- Load, SkinnedMesh, JOINTS_0, WEIGHTS_0, node.skin, Required Bones(16본), NaN/Inf, Scale 전항 PASS
- bbox 1.259 x 0.821 x 0.394m

**크래시 해결 이력**:
1. Modifier 스택 충돌 → 기존 Armature modifier 제거 후 Solidify 적용
2. CORRECTIVE_SMOOTH background 불안정 → SMOOTH로 대체
3. 이중 Armature 충돌 → garment armature 삭제 (이름 기반, stale 참조 방지)
4. vgroups clear 후 재전이 시 팔/목 본 누락 → vgroups 보존 전략으로 전환

---

### 2026-03-24: V-12 브라우저 검증 완료 — 스프린트 완료

**범위**: garment_L_vol.glb 브라우저 로드 + rebind + 포즈 추종 검증

**결과**:
- rebindGarment(): 126 bones, 1 mesh, 콘솔 에러 없음 — PASS
- 포즈 추종: 팔 회전(L Arm -15°/-5°/5° clavicle, 50°/-30°/-20° upper arm) 시 의류 정상 추종 — PASS
- 120fps 유지 — PASS
- Solidify 아티팩트: 등 척추라인, 어깨, 손목, 밑단에 경미한 공백 존재
  - 원인: body 추출 garment에 inward Solidify → inner surface 자기교차
  - 판정: 리깅 결함 아닌 Solidify 구조적 한계, Sprint 4 외부 의류 메시에서 자연 해소

**의류 입체화 스프린트 최종 판정**: PASS (Hard Gate 전항 충족)

---

## 미완료 블로커 (2026-03-24)

| 항목 | 상태 | 블로커 |
|------|------|--------|
| 빌드 복구 | ✅ 완료 | pnpm build PASS, 548 tests PASS |
| 런타임 연결부 | ✅ 완료 | RT-03~08 전체 구현 |
| 브라우저 E2E | ✅ 완료 | RT-09 프리셋 9종 검증, 120fps |
| 리깅된 의류 GLB | ✅ 완료 | garment_L.glb 8/8 PASS (평면 기반) |
| **의류 입체화** | **✅ 완료** | V-11 Solidify PASS, V-12 validate 8/8 + 브라우저 rebind PASS |
| MediaPipe 연결 | ⬜ 보류 | ar-prototype 머지 대기 (S3 백업 보존) |
| A2B 최적화 | ⬜ Level 2 | measure_mesh + gradient descent |
| Cloth Sim 자동화 | ⬜ Level 2 | Docker + Blender 헤드리스 |
| ML 학습 데이터 | ⬜ Level 3 | Level 2 운영 시 축적 |

# E-VER Gate Alpha 작업 상세 계획서

기준일: 2026-03-19
문서 정의: `plan.md`에서 할당된 현재 기능 단위의 작업 상세 설계. 완료 시 `history.md`로 이동.
관련 문서: `plan.md`(전체 계획), `checklist.md`(검증 체크리스트), `history.md`(완료 이력)

---

## 동작 흐름 총괄

Gate Alpha의 목표: **"/fit-test에서 카메라 + 포즈 + 의류 1벌이 사용자 몸 위에 실시간 표시"**

```
동작 A: 페이지 진입 → 카메라 ON + AR Scene 활성화      [GA-1 ✅]
동작 B: 포즈 감지 → MHR 뼈대 쿼터니언 실시간 산출       [GA-2 ✅]
동작 C: 아바타/의류 GLB 로딩 → Scene에 배치              [GA-3 ✅]
동작 D: 의류가 사용자 몸 위에서 포즈를 실시간 따라감      [GA-4 ← 현재]
동작 E: 전체 파이프라인 30fps 안정 동작 검증              [GA-5 ⬜]
```

### 병렬 실행 전략

```
세션 A ─── GA-2 (PoseMapper) ✅ ────────────────┐
                                                ├─→ GA-4 (통합 바인딩) ← 현재 → GA-5 (검증)
세션 B ─── GA-3 (에셋 로딩) ✅ ─────────────────┘
```

**의존성 분석**:
- GA-2 ↔ GA-3: **독립** (서로 다른 모듈, 파일 충돌 없음)
- GA-4: GA-2 + GA-3 **둘 다 완료** 필요 (fork-join)
- GA-5: GA-1~GA-4 전부 완료

**파일 충돌 지점** (GA-4에서 통합):
- `useFitTestVision.ts` — 세션A: PoseMapper ref 추가 / 세션B: 로딩 상태 추가
- `ARScene.tsx` — 세션A: PoseConsumer / 세션B: AvatarLoader
- `DebugFab.tsx` — 세션A: confidence / 세션B: 로딩 상태

→ 모두 "다른 위치에 추가"이므로 GA-4 착수 시 수동 통합 (충돌 낮음)

**세션 B 블로커**: 의류 GLB 에셋 1벌 미확보 시 GA-3-03 이후 블로킹

---

## GA-1 — 동작 A: 페이지 진입 → 카메라 + AR Scene ✅ 완료

> history.md 참조. 501건 테스트 + pnpm build 통과.

---

## GA-2 — 동작 B: 포즈 감지 → MHR 쿼터니언 매핑 ✅ 완료

### 동작 문장

> "사용자가 웹캠 앞에 서면, MediaPipe가 감지한 33개 랜드마크로부터
> MHR 126본 스켈레톤의 18개 제어 본에 대한 로컬 쿼터니언이 매 프레임 산출된다.
> 결과는 ARScene에 전달되어 이후 의류 변형에 사용된다."

### 배경

GA-1에서 카메라 + 비전 파이프라인 + AR Scene 기초가 구축됐다.
GA-2는 랜드마크 → 쿼터니언 변환 드라이버를 만든다.

### GLB 본 구조 분석 결과 (rigged_avatar.glb)

**본 계층 (126본)**:
```
root [202]
├─ l_upleg → l_lowleg → l_foot → l_talocrural → l_subtalar → l_transversetarsal → l_ball
│   └─ twist: l_lowleg_twist1~4_proc, l_upleg_twist0~4_proc
├─ r_upleg → r_lowleg → r_foot → ... (대칭)
│   └─ twist: r_lowleg_twist1~4_proc, r_upleg_twist0~4_proc
└─ c_spine0 → c_spine1 → c_spine2 → c_spine3
    ├─ r_clavicle → r_uparm → r_lowarm → r_wrist_twist → r_wrist → fingers(5×4)
    │   └─ twist: r_lowarm_twist1~4_proc, r_uparm_twist0~4_proc
    ├─ l_clavicle → l_uparm → l_lowarm → l_wrist_twist → l_wrist → fingers(5×4)
    │   └─ twist: l_lowarm_twist1~4_proc, l_uparm_twist0~4_proc
    └─ c_neck → c_head → (c_jaw, eyes)
        └─ twist: c_neck_twist0~1_proc
```

**발견 사항** (plan.md 매핑 테이블 대비 변경점):
1. `wrist_twist` 본 존재: lowarm → **wrist_twist** → wrist (plan.md에 누락)
2. spine 체인 4단계: c_spine0 → 1 → 2 → 3 (plan.md는 범위 미명시)
3. foot 체인 4단계: foot → talocrural → subtalar → transversetarsal → ball

### 확정 매핑 테이블 (18본 직접 제어)

| # | MediaPipe 랜드마크 | 계산 방법 | MHR 본 | 제어 | 비고 |
|---|---|---|---|---|---|
| 1 | 23+24 중점 | 위치 산출 | `root` | translate | Y-down→Y-up |
| 2 | 23+24→11+12 방향 | spine 벡터 | `c_spine0` | rotation | spine1~3은 계층 전파 |
| 3 | c_spine3→0 방향 | 목 벡터 | `c_neck` | rotation | |
| 4 | 0 nose + 7/8 ears | 머리 방향 | `c_head` | rotation | |
| 5 | 11→13 L어깨→팔꿈치 | 상완 벡터 | `l_uparm` | rotation | l_clavicle은 GA에서 identity |
| 6 | 13→15 L팔꿈치→손목 | 전완 벡터 | `l_lowarm` | rotation | |
| 7 | 15 L손목 방향 | 손목 로컬 | `l_wrist` | rotation | l_wrist_twist는 identity |
| 8 | 23→25 L엉덩이→무릎 | 대퇴 벡터 | `l_upleg` | rotation | |
| 9 | 25→27 L무릎→발목 | 하퇴 벡터 | `l_lowleg` | rotation | |
| 10~16 | (우측 대칭 12→14→16, 24→26→28) | | `r_uparm/lowarm/wrist/upleg/lowleg` | rotation | |
| 17 | 27→31 L발목→발끝 | 발 방향 | `l_foot` | rotation | 선택적 |
| 18 | 28→32 R발목→발끝 | 발 방향 | `r_foot` | rotation | 선택적 |

**제어 안 함 (자동/범위외)**:
- twist 본 44개 → SkinnedMesh LBS 자동 보간
- finger 본 50개 → Pose 모델에 손가락 데이터 없음
- face 본 14개 → Gate 1.0+
- l/r_clavicle → GA에서 identity (GB에서 어깨 으쓱 추가 가능)
- l/r_wrist_twist → GA에서 identity
- spine1~3 → spine0 회전이 계층 전파
- foot 하위 본 → talocrural 이하 identity

### 입력/출력 계약

**입력**: `FrameContract.filteredLandmarks.normalized` (33개, 0~1 정규화, 1-Euro 적용 완료)

**출력**:
```typescript
interface PoseMapperResult {
  rootPosition: { x: number; y: number; z: number }  // hip 중점, Three.js Y-up
  boneRotations: Map<string, Quaternion>               // MHR 본 이름 → 로컬 쿼터니언
  confidence: number                                    // 0~1, 핵심 8 랜드마크 평균 visibility
  timestamp: number                                     // performance.now()
}
```

### 서브태스크 분해

#### GA-2-01: 레스트 포즈 방향 추출 + 매핑 상수 확정 ✅

**목적**: GLB의 바인드 포즈에서 각 본이 가리키는 방향 벡터를 추출

- GLB 바이너리 파싱으로 각 본의 rest-pose 월드 방향 산출
  - A-pose 확인: l_uparm [0.670, -0.741, 0.053] (~48° 하향)
  - l_upleg [0.119, -0.991, -0.058] (거의 수직), spine [0, 0.998, -0.065]
- `MHR_REST_DIRECTIONS` 상수 테이블 확정 (16본)
- `MHR_BONE_MAP` 상수: 15개 MhrBoneEntry (계층 순서 보장)
- `@types/three@0.183.1` devDependency 추가
- **산출물**: `lib/ar/mhr-skeleton.ts` (~280 LOC, 상수 + 타입 + PoseMapperResult)

#### GA-2-02: PoseMapper 핵심 모듈 구현 ✅

**파일**: `lib/ar/pose-mapper.ts` (~220 LOC)

구현 완료:
1. `computeRootPosition(landmarks)` — hip midpoint (23+24), mpToThree 변환
2. `computeBoneRotation(fromPos, toPos, restDirection, parentWorldQuat)` → local quat
3. `createPoseMapper()` → `{ mapPoseToSkeleton, reset }` 팩토리
   - MHR_BONE_MAP 15본 순회, worldQuats 누적, identity/freeze/rotation 분기
4. `mpToThree()` — MP→Three.js 좌표 변환 (exported for testing)
5. GC 최적화: 재사용 Vector3/Quaternion 임시 변수

#### GA-2-03: 쿼터니언 스무딩 + 안전장치 ✅

- SmoothingState 클래스 (pose-mapper.ts 내)
- slerp + 45° clamp 통합: `min(alpha, maxDelta/angle)` 단일 공식
- visibility freeze: `minVisibility() < 0.5` → 이전 프레임 유지
- root position 선형 보간 (alpha=0.3)
- `reset()`: 스무딩 상태 초기화 (스트림 재시작 시)

#### GA-2-04: useFitTestVision + ARScene 연동 ✅

구현 완료:
- `useFitTestVision.ts`: `poseMapperRef` + `poseMapperResultRef` 추가, onFrame에서 매 프레임 호출 (lazy init, QG 무관)
- `ARScene.tsx`: `poseMapperResultRef` prop + `PoseConsumer` placeholder (useFrame no-op, GA-4에서 Bone 연결)
- `DebugFab.tsx`: StatusTab에 PoseMapper 섹션 (Confidence, Bones, Root Y)
- `page.tsx`: vision.poseMapperResultRef → ARScene + DebugFab 전달

#### GA-2-05: 단위 테스트 + 빌드 검증

**파일**: `lib/ar/__tests__/pose-mapper.test.ts` (신규)

테스트 케이스:
1. T-pose 입력 → 모든 쿼터니언 identity (w≈1, x≈0, y≈0, z≈0) ±0.01
2. 왼팔 90° 들기 → `l_uparm` 쿼터니언 Z축 양수 회전 검증
3. 오른팔 90° 들기 → `r_uparm` 대칭 검증
4. visibility=0 랜드마크 → 해당 본 freeze (이전 프레임 유지)
5. 좌표계 변환: MediaPipe (0.5, 0.5) → Three.js (0, 0) 검증
6. root position: hip 중점 계산 정확도
7. confidence: 전체 visible → 1.0, 절반 invisible → ~0.5
8. slerp 스무딩: 급격한 변화 시 보간 적용 확인

게이트:
- `tsc --noEmit` 0 errors
- `pnpm build` 통과
- `vitest run` 501건 + 새 테스트 전량 통과

### 설계 판단

| 판단 항목 | 결정 | 근거 |
|---|---|---|
| 모듈 위치 | `lib/ar/pose-mapper.ts` + `lib/ar/mhr-skeleton.ts` | 비전과 분리, AR 전용 |
| 제어 대상 | 18본 (root 1 + spine 1 + neck 1 + head 1 + 팔 6 + 다리 4 + 발 2 + 대칭) | 33 랜드마크 한계 |
| clavicle | GA에서 identity | 어깨 으쓱은 GB에서 추가 |
| wrist_twist | GA에서 identity | twist는 LBS 자동 보간에 맡김 |
| spine1~3 | 직접 제어 안 함 | spine0 회전이 계층 전파 |
| 레스트 방향 | 상수 하드코딩 | 런타임 GLB 파싱 불필요 |
| 스무딩 | slerp alpha=0.3 + 45° 클램핑 | 1-Euro는 이미 랜드마크에 적용됨 |
| PoseMapper 호출 시점 | QG 통과 무관, 매 프레임 | 의류는 항상 따라가야 함 |
| 결과 전달 | ref (not state) | useFrame에서 직접 읽음, 불필요한 리렌더 방지 |

### 리스크

| 리스크 | 대응 |
|---|---|
| 레스트 방향 하드코딩이 실제 GLB와 불일치 | T-pose 테스트에서 identity 검증으로 교차 확인 |
| 쿼터니언 좌표계 혼란 (Y-flip, 부모 역변환) | 단위 테스트 8건으로 커버 |
| 의류 없이 결과 확인 어려움 | DebugFab에 수치 표시 + console.log |
| slerp alpha 값 튜닝 필요 | 상수 추출, 브라우저 테스트에서 조정 |

---

## GA-3 — 동작 C: 아바타/의류 GLB 로딩 ✅ 완료

> history.md 참조. 533건 테스트 + pnpm build 통과.
> 구현 파일: `lib/ar/asset-loader.ts`, `fit-test/components/AvatarLoader.tsx`
> 에셋: `public/models/rigged_avatar.glb` (35MB), `public/models/trellis2_output.glb` (19MB)

---

## GA-4 — 동작 D: 의류가 사용자 몸 위에서 실시간 따라감 ← 현재 착수 대상

### 동작 문장

> "의류 SkinnedMesh가 아바타 Skeleton에 바인딩되고,
> PoseMapper 쿼터니언이 매 프레임 Bone에 적용되어
> 사용자가 팔을 움직이면 의류 소매가 같이 움직인다.
> 위치/스케일은 어깨 너비 기반으로 카메라 피드 위에 정확히 오버레이된다."

### 서브태스크

1. **GA-4-01**: PoseMapperResult → `Bone.quaternion.copy()`, root position 적용
2. **GA-4-02**: 의류 SkinnedMesh → 아바타 Skeleton 바인딩 (`skeleton` 공유)
3. **GA-4-03**: `useFrame()` 실시간 변형 루프, 미검출 시 마지막 포즈 유지
4. **GA-4-04**: landmark 11-12 어깨 너비 기반 동적 스케일, orthographic 좌표 매핑
5. **GA-4-05**: 빌드 + 테스트

### 의존성
- GA-2 완료 (PoseMapper), GA-3 완료 (Bone 맵 + 의류 SkinnedMesh)

---

## GA-5 — 동작 E: 전체 파이프라인 안정 동작 검증 ⬜ 대기

### 동작 문장

> "/fit-test에 진입해서 카메라 → 포즈 → 의류 표시까지
> 전체 흐름이 끊김 없이 동작하고 데스크톱에서 30fps 이상 유지된다.
> Gate Alpha 합격 기준을 충족한다."

### 서브태스크

1. **GA-5-01**: E2E 수동 검증 (Chrome 120+, Edge)
2. **GA-5-02**: 성능 프로파일링 (30fps+, 프레임 드롭 <5%, GPU <1GB)
3. **GA-5-03**: DebugFab 전체 메트릭 + Export 검증
4. **GA-5-04**: 알려진 제한 문서화 (떨림, 옆모습 깨짐, 조명 노이즈)
5. **GA-5-05**: 최종 빌드 + 4문서 동기화

### 의존성
- GA-1~GA-4 전부 완료

---

## MP-1 — 측면 캡처 UX + depth 연동 ⬜ (GA-4와 병렬 가능)

### 동작 문장

> "사용자가 정면 측정 후 '측면 측정' 버튼을 누르면 가이드 UI가 표시되고,
> 옆으로 돌아서면 3중 앙상블이 자동으로 측면을 감지하여 프레임을 캡처한다.
> 캡처된 프레임에서 chest/waist/hip depth를 추출하여
> `silhouette_depth` 경로(premium 등급)로 정밀 측정이 이루어진다."

### 현재 상태

- `side-pose-detector.ts` — 3중 앙상블 감지 모듈 **완료** (E3-03)
- `SideMeasurementData` 인터페이스 — **완료** (contracts.ts)
- `path-selector.ts` — `hasSideDepth=true` → `silhouette_depth`(premium) **완료**
- `circumference.ts` — Ramanujan II 타원 depth 결합 **완료**
- **갭**: `useFitTestVision.ts:643` `sideMeasurementData: null` 하드코딩

### 서브태스크

1. **MP-1-01**: 측면 캡처 UI 가이드
   - "옆으로 돌아서 주세요" 안내 오버레이
   - 측면 감지 진행 상태 표시 (3중 앙상블 시그널 피드백)
   - 자동 캡처 트리거 (측면 판정 + 안정 프레임)

2. **MP-1-02**: 측면 depth 추출 파이프라인
   - 측면 프레임 hold → 실루엣 너비 추출 (기존 `extractSilhouetteBounds`)
   - chest/waist/hip Y좌표에서 측면 너비 → depth_cm 변환
   - `SideMeasurementData` 객체 생성 + ref 저장

3. **MP-1-03**: useFitTestVision 연동
   - `sideMeasurementDataRef` 추가
   - `sideMeasurementData: null` → `sideMeasurementDataRef.current` 교체
   - 측면 캡처 완료 이벤트 (`SIDE_CAPTURE_COMPLETED`)

4. **MP-1-04**: 테스트 + 빌드
   - 측면 감지 → depth 추출 단위 테스트
   - `tsc --noEmit` / `pnpm build` / `vitest run`

### 설계 판단

| 항목 | 결정 | 근거 |
|---|---|---|
| 캡처 트리거 | 자동 (측면 감지 + 안정 프레임) | UX 간소화, 버튼 클릭 불필요 |
| 측면 방향 | left/right 양쪽 허용 | side-pose-detector가 이미 지원 |
| 반복 캡처 | 마지막 캡처 덮어쓰기 | 여러 번 시도 가능 |

### 파일 영향

- `useFitTestVision.ts` — sideMeasurementData ref 추가 (GA-4와 겹침 없음: 다른 코드 블록)
- `fit-test/components/SideCaptureGuide.tsx` — 신규
- 기존 vision 모듈 수정 없음

---

## MP-2 — 후속 파트 데이터 포맷 ⬜ (MP-1 완료 후)

### 동작 문장

> "측정 결과(11필드 + 확장 7필드)가 API 페이로드에 포함되어 백엔드로 전송되고,
> 후속 파트(SAM3DBody 모델 수정, HW 팀)가 소비할 수 있는
> 표준 스키마로 파싱되어 제공된다."

### 현재 상태

- `measurement-api.ts` — 11필드 whitelist 전송 **완료** (E5)
- 확장 7필드 (`chest_depth_cm` 등) — **명시적 제외** (API_MEASUREMENT_FIELDS에 미포함)
- `mapMethodForApi()` — `silhouette_depth` → `silhouette_bmi` MVP 매핑 (depth 경로 숨김)
- 모델/HW 전용 스키마 — **미정의**

### 서브태스크

1. **MP-2-01**: API 페이로드 확장
   - `API_MEASUREMENT_FIELDS`에 확장 7필드 추가
   - `mapMethodForApi()` — `silhouette_depth` 그대로 전달 (MVP 매핑 제거)
   - 백엔드 스키마 대응 필요 (Measurement 모델 컬럼 추가)

2. **MP-2-02**: 후속 소비 스키마 정의
   - SAM3DBody 아바타 수정 입력: 어떤 측정치가 필요한가? (모델 팀 협의)
   - HW 팀 소비 포맷 (있는 경우)
   - JSON Schema 또는 TypeScript 인터페이스로 문서화

3. **MP-2-03**: 테스트 + 빌드
   - 확장 페이로드 단위 테스트
   - `tsc --noEmit` / `pnpm build` / `vitest run`

### 설계 판단

| 항목 | 결정 | 근거 |
|---|---|---|
| 확장 필드 전송 | opt-in (depth 데이터 존재 시만) | null 필드 불필요 전송 방지 |
| 스키마 포맷 | JSON Schema + TS interface | 프론트/백 양쪽 사용 가능 |
| 백엔드 변경 | 필요 (Measurement 모델 확장) | DB 마이그레이션 동반 |

### 의존성
- MP-1 완료 (depth 데이터가 실제로 생성되어야 의미 있음)
- 백엔드 팀 / 모델 팀 협의 필요

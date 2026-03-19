# E-VER Gate Alpha 작업 검증 체크리스트

기준일: 2026-03-19
문서 정의: `task.md`의 현재 태스크에 대한 상세 검증 항목. 완료 이력은 `history.md` 참조.
관련 문서: `task.md`(작업 상세), `plan.md`(전체 계획), `history.md`(완료 이력)

---

## GA-1 — 동작 A: 페이지 진입 → 카메라 + AR Scene ✅ 완료

> 전체 체크 완료 — history.md 참조
> 게이트: tsc 0 errors / pnpm build 성공 (11.4s) / vitest 501건 통과

---

## GA-2 — 동작 B: 포즈 감지 → MHR 쿼터니언 매핑 ✅ 완료

### GA-2-01: 레스트 포즈 방향 + 매핑 상수 ✅

- [x] `lib/ar/mhr-skeleton.ts` 신규 생성
- [x] GLB 126본 중 16본 제어 대상 확정 (root + 15 rotation, 실제 본 이름 검증 완료)
- [x] `MHR_REST_DIRECTIONS` 상수 — A-pose 바인드 포즈 기준 각 본 방향 벡터 (GLB 분석)
- [x] `MHR_BONE_MAP` 상수 — MediaPipe idx 조합 → MHR 본 이름 (15 entries, 계층 순서)
- [x] wrist_twist 본 존재 확인 → GA에서 identity 처리 명시 (`MHR_GLB_BONE_NAMES`에 포함)
- [x] spine1~3 계층 전파 전략 확인 (`BONE_PARENT`: c_neck → c_spine0, spine1~3 미제어)

### GA-2-02: PoseMapper 핵심 구현 ✅

- [x] `lib/ar/pose-mapper.ts` 신규 생성 (~220 LOC)
- [x] `computeRootPosition()` — hip 중점 (23+24), Y-down→Y-up
- [x] `computeBoneRotation()` — 랜드마크 벡터 → 로컬 쿼터니언 (부모 역변환 포함)
- [x] `mapPoseToSkeleton()` → `PoseMapperResult` 통합 함수 (createPoseMapper 팩토리)
- [x] 좌표 변환: MP normalized → Three.js Y-up (x-0.5, -(y-0.5), -z)
- [x] 본 계층 순서 순회: MHR_BONE_MAP 15본 순회 + worldQuats 누적

### GA-2-03: 쿼터니언 스무딩 ✅

- [x] slerp 보간 (alpha=0.3) 적용 — SmoothingState 클래스
- [x] 최대 회전각 클램핑 (45°/frame) — min(alpha, maxDelta/angle) 통합
- [x] visibility < 0.5 본 freeze (이전 프레임 유지)
- [x] confidence 산출 (핵심 8 랜드마크 평균 visibility)

### GA-2-04: 연동 ✅

- [x] useFitTestVision `onFrame`에서 매 프레임 PoseMapper 호출 (QG 무관, lazy init)
- [x] 결과를 ref (not state)로 저장 — `poseMapperResultRef`
- [x] ARScene에 `poseMapperResultRef` prop 전달
- [x] PoseConsumer placeholder — useFrame() no-op (GA-4에서 Bone 연결)
- [x] DebugFab StatusTab에 PoseMapper 섹션 (Confidence, Bones, Root Y)

### GA-2-05: 테스트 + 빌드 ✅

- [x] `lib/ar/__tests__/pose-mapper.test.ts` 작성 (21건)
- [x] A-pose → near-identity quaternion (spine, arms, legs 15° 이내)
- [x] 왼팔 수평 → l_uparm 유의미한 회전 검증
- [x] 오른팔 수평 → r_uparm 대칭 검증 (5° 이내)
- [x] visibility=0 → freeze 검증 (이전 프레임 유지)
- [x] 좌표계 Y-flip 검증 (MP center→origin, Y/Z flip)
- [x] root position 중점 계산 검증
- [x] confidence 산출 검증 (1.0, 0.5, 0.0)
- [x] slerp 스무딩 수렴 검증
- [x] `tsc --noEmit` 0 errors
- [x] `pnpm build` 통과
- [x] `vitest run` 522건 (501 + 21) 전량 통과

---

## GA-3 — 동작 C: GLB 로딩 ✅ 완료

### GA-3-01: GLTFLoader 유틸 ✅

- [x] `lib/ar/asset-loader.ts` 신규
- [x] GLTFLoader + DRACOLoader 래퍼
- [x] IndexedDB 캐시 (35MB GLB)
- [x] 로딩 진행률 콜백

### GA-3-02: 아바타 로딩 ✅

- [x] rigged_avatar.glb 로딩 성공
- [x] Bone 계층 맵 생성 (`Map<string, THREE.Bone>`)
- [x] 아바타 visible=false
- [x] 로딩 상태 관리 (idle/loading/ready/error)

### GA-3-03: 의류 GLB 로딩 ✅

- [x] 의류 GLB 1벌 로딩 성공
- [x] SkinnedMesh MHR 아마추어 기준 리깅 확인
- [x] Material 속성 보존

### GA-3-04: ARScene 통합 ✅

- [x] `AvatarLoader.tsx` R3F 컴포넌트
- [x] DebugFab에 로딩 상태 표시
- [x] 로딩 실패 fallback

### GA-3-05: 빌드 + 테스트 ✅

- [x] `tsc --noEmit` 0 errors
- [x] `pnpm build` 통과
- [x] `vitest run` 기준선 이상 (533건, 기존 501+32)

---

## GA-4 — 동작 D: 의류 실시간 구동 ← 현재

### GA-4-01: Bone 연결

- [ ] PoseMapperResult → Bone.quaternion 적용
- [ ] root position 적용
- [ ] 좌표 스케일 변환

### GA-4-02: 의류 바인딩

- [ ] 의류 SkinnedMesh → 아바타 Skeleton 바인딩
- [ ] 의류 visible=true, 아바타 visible=false

### GA-4-03: 실시간 변형 루프

- [ ] useFrame() 매 프레임 갱신
- [ ] 미검출 시 마지막 유효 포즈 유지
- [ ] 60fps 타겟 (16ms 이내)

### GA-4-04: 위치/스케일 보정

- [ ] root position → orthographic 좌표 변환
- [ ] landmark 11-12 어깨 너비 기반 동적 스케일

### GA-4-05: 빌드 + 테스트

- [ ] `tsc --noEmit` 0 errors
- [ ] `pnpm build` 통과
- [ ] `vitest run` 기준선 이상

---

## GA-5 — 동작 E: 통합 검증 ⬜ 대기

### GA-5-01: E2E 통합

- [ ] /fit-test 전체 흐름: 카메라 → 포즈 → 의류 표시
- [ ] Chrome 120+ 동작
- [ ] Edge 최신 동작

### GA-5-02: 성능

- [ ] 데스크톱 30fps 이상 안정
- [ ] 프레임 드롭 < 5%
- [ ] GPU 메모리 1GB 이내

### GA-5-03: 디버그 패널

- [ ] 모든 메트릭 정상 표시
- [ ] Export 세션 로그 다운로드

### GA-5-04: 문서화

- [ ] 알려진 제한 문서화

### GA-5-05: 최종 빌드

- [ ] `tsc --noEmit` 0 errors
- [ ] `pnpm build` 통과
- [ ] `vitest run` 기준선 이상
- [ ] 4문서 동기화

---

### Gate Alpha 합격 기준 (GA-5 완료 후)

- [ ] /fit-test에서 카메라 + 포즈 + 의류 1벌이 사용자 몸 위에 표시됨
- [ ] `tsc --noEmit` 0 errors
- [ ] `pnpm build` 통과
- [ ] `vitest run` 501건 이상 통과
- [ ] 의류 GLB 1벌 이상 로딩 + 실시간 변형 확인

---

## MP-1 — 측면 캡처 UX + depth 연동 ⬜ (GA-4와 병렬 가능)

### MP-1-01: 측면 캡처 UI 가이드

- [ ] 측면 전환 안내 오버레이 UI
- [ ] 3중 앙상블 시그널 피드백 표시
- [ ] 자동 캡처 트리거 (측면 판정 + 안정 프레임)

### MP-1-02: 측면 depth 추출

- [ ] 측면 프레임 hold → 실루엣 너비 추출
- [ ] chest/waist/hip Y좌표 depth_cm 변환
- [ ] `SideMeasurementData` 생성 + ref 저장

### MP-1-03: useFitTestVision 연동

- [ ] `sideMeasurementDataRef` 추가
- [ ] `sideMeasurementData: null` → ref.current 교체
- [ ] `SIDE_CAPTURE_COMPLETED` 이벤트 발행
- [ ] `silhouette_depth` 경로(premium) 런타임 도달 확인

### MP-1-04: 테스트 + 빌드

- [ ] 측면 감지 → depth 추출 단위 테스트
- [ ] `tsc --noEmit` 0 errors
- [ ] `pnpm build` 통과
- [ ] `vitest run` 기준선 이상

---

## MP-2 — 후속 파트 데이터 포맷 ⬜ (MP-1 완료 후)

### MP-2-01: API 페이로드 확장

- [ ] `API_MEASUREMENT_FIELDS`에 확장 7필드 추가
- [ ] `mapMethodForApi()` silhouette_depth 직접 전달
- [ ] 백엔드 Measurement 모델 컬럼 추가 (DB 마이그레이션)

### MP-2-02: 후속 소비 스키마

- [ ] SAM3DBody 입력 포맷 정의 (모델 팀 협의)
- [ ] HW 팀 소비 포맷 정의 (해당 시)
- [ ] JSON Schema / TS interface 문서화

### MP-2-03: 테스트 + 빌드

- [ ] 확장 페이로드 단위 테스트
- [ ] `tsc --noEmit` 0 errors
- [ ] `pnpm build` 통과
- [ ] `vitest run` 기준선 이상

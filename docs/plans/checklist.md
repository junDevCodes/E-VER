# 의류 에셋 파이프라인 검증 체크리스트

기준일: 2026-03-22
문서 정의: 현재 스프린트(의류 에셋) 및 이후 단계 검증 항목 관리
관련 문서: `plan.md`(전체 계획), `task.md`(현재 태스크), `history.md`(완료 이력)

---

## 현재 스프린트: 의류 에셋 파이프라인

### GA-01: bone contract ✅ (3차 리뷰 PASS)

- [x] `scripts/extract_mhr_bones.py` 작성
- [x] `rigged_avatar.glb` → `lib/ar/mhr-bones.ts` 자동 생성 확인
- [x] garment type별 required bones 분리 (UPPER 16본 / LOWER 8본 / FULL 22본)
- [x] Blender 스크립트 본 이름과 교차 확인 (auto_rig + batch_auto_rig 모두 PASS)
- [x] 상의 GLB에 다리 본 없어도 valid 판정 (오탐 방지)
- [x] TS 주석 동적 카운트 (하드코딩 15/19 → len() 동적)
- [x] JSON 단일 소스 (`mhr_bones_dump.json`) — Blender 스크립트 동기화
- [x] Python↔TS↔JSON↔Blender 4자 정합성 검증 에러 0건

### GA-02: GLB 검증 도구 ✅

- [x] `scripts/validate_glb.py` 작성
- [x] SkinnedMesh 검증 동작
- [x] JOINTS_0 / WEIGHTS_0 검증 동작
- [x] node.skin 연결 검증 동작
- [x] 정적 GLB(trellis2_output.glb) → REJECTED 정상 반환

### GA-03~08: 의류 메시 확보 ~ 최종 검증 ✅

- [x] 경로 C (아바타 추출) 선택, `blender_extract_garment.py` 실행
- [x] 8,155 verts (5K~8K 범위)
- [x] Shape Key 제거 (`shape_key_clear()`)
- [x] Blender 5.1에서 포즈 추종 확인 (l_uparm 회전 → 소매 따라감)
- [x] `blender_export_garment.py`로 SkinnedMesh export
- [x] `validate_glb.py` → **8/8 PASS** (541KB)
- [x] `ever/frontend/public/models/garment_L.glb` 배치 완료

---

## 스프린트 완료 게이트 ✅ (2026-03-22 완료)

- [x] bone contract 확정 (mhr-bones.ts 존재)
- [x] validate_glb.py 동작 (PASS/REJECTED 판정)
- [x] 리깅된 의류 GLB 1벌 (SkinnedMesh, 126본 skin joints, 상의 16본 PASS)
- [x] Blender 포즈 추종 확인
- [x] validate_glb.py PASS (8/8)
- [x] public/models/ 배치 (garment_L.glb, 541KB)

---

## 현재 스프린트: 빌드 복구 + 런타임 연결부

### RT-01: 빌드 복구 ✅

- [x] tsconfig.json `.next/dev/types/**/*.ts` — Next.js 16 자동 관리, 제거 불필요
- [x] `.next/` 캐시 삭제 후 클린 빌드 통과
- [x] 깨진 import 해소 — body-measurement 모듈 존재, import 정상
- [x] 테스트 파일 정리 — 531 tests 전수 통과
- [x] `pnpm build` 통과 (Next.js 16.1.6 Turbopack, 4.9s)

### RT-02: vitest 환경 구축 ✅

- [x] vitest devDependency 설치 (vitest ^3.2.1)
- [x] `vitest.config.ts` 존재
- [x] `pnpm test:unit` 동작 (22 files, 531 tests PASS)

### RT-03: 런타임 asset validator ✅

- [x] `lib/ar/runtime-validator.ts` 작성 (4개 검증: SkinnedMesh, Skeleton, RequiredBones, Scale)
- [x] SkinnedMesh 존재 확인
- [x] 필수 본 존재 확인 (mhr-bones.ts 연동)
- [x] 스케일 범위 검증 (0.01m ~ 10m)
- [x] 11 unit tests PASS

### RT-04: AvatarLoader ✅

- [x] `lib/ar/avatar-loader.ts` 작성
- [x] GLTFLoader로 rigged_avatar.glb 로드
- [x] skeleton/bones/bindMatrix 추출
- [x] boneMap (name→Bone) 구축
- [x] disposeAvatar() 리소스 해제

### RT-05: GarmentLoader ✅

- [x] `lib/ar/garment-loader.ts` 작성
- [x] GLTFLoader + DRACOLoader로 garment GLB 로드
- [x] runtime-validator 연동 (실패 시 throw)
- [x] disposeGarment() 리소스 해제

### RT-06: rebindGarment ✅

- [x] `lib/ar/garment-binder.ts` 작성
- [x] `garmentMesh.bind(avatar.skeleton, avatar.bindMatrix)` 동작
- [x] 본 이름 매칭 검증 (garment ⊂ avatar)
- [x] 본 수/순서 불일치 경고
- [x] 6 unit tests PASS

### RT-07: DebugPosePlayer ✅

- [x] `components/DebugPosePlayer.tsx` 작성
- [x] 슬라이더로 본 회전 (c_spine2, l_uparm, r_uparm, l_lowarm, r_lowarm, l_upleg, r_upleg)
- [x] 프리셋 포즈 버튼 (T-pose, 양팔 올림, 양팔 벌림, 비틀기, 다리 앞으로)
- [x] Reset 버튼

### RT-08: TryOnScene + 검증 페이지 ✅

- [x] `components/TryOnScene.tsx` 작성
- [x] R3F Canvas: 아바타(반투명 0.3) + 의류 + OrbitControls + Grid
- [x] `/fit-test` 페이지 교체 (기존 비전 페이지는 `/vision-harness`에 보존)

### RT-09: 브라우저 E2E 검증 ✅

- [x] garment_L.glb 로드 성공 (126 bones, 1 mesh, FPS 120)
- [x] trellis2_output.glb → validator REJECTED → 에러 UI 표시 (드롭다운 전환)
- [x] 디버그 포즈 검증 (프리셋 9종 + 관절별 3축 슬라이더):
  - [x] 차렷 → 팔 밀착 직립 정상
  - [x] T-Pose → 양팔 수평 정상 (uparm Y=45)
  - [x] A-Pose → 약간 벌린 자연 포즈 정상
  - [x] 양팔 앞으로 → 전방 수평 정상
  - [x] 비틀기 → 상체 회전 정상
  - [x] 다리 앞으로 → 왼다리 킥 + 무릎 굽힘 정상
  - [x] 보통/정중/깊은 인사 → 허리 45°/60°/90° 숙임 정상
- [x] 120fps 유지
- [x] 축 매핑 확정: X=내외회전, Y=위아래, Z=앞뒤 (L/R 동일 부호)
- [x] bone-config.ts: 축 라벨 + ROM 범위 (프리셋 실측+50% 마진, UI 토글 ON/OFF)

---

## 스프린트 완료 게이트 ✅ (2026-03-23 완료)

- [x] `pnpm build` 통과 (Next.js 16.1.6 Turbopack)
- [x] `pnpm test` 동작 (24 files, 548 tests PASS)
- [x] 브라우저에서 garment_L.glb 로드 → rebind 성공
- [x] 디버그 포즈 9종 프리셋 검증 통과
- [x] 정적 GLB 로드 시 에러 처리 동작 (trellis2_output.glb REJECTED)

---

## 현재 스프린트: MediaPipe 실시간 포즈 (Sprint 3)

### S3-00: dev pull + 부족분 추출

- [ ] `git pull origin dev` 완료
- [ ] 포즈 파일 7개 존재 여부 확인 (dev에 포함됐는지)
- [ ] 없는 파일만 `git show origin/feat/ar-prototype:...`으로 추출
- [ ] 7파일 → `ever/frontend/lib/ar/pose/` 배치
- [ ] 가져오지 않을 파일 확인 (usePoseTracker, smoothing, landmarkerFactory, segmentation)

### S3-01: import 경로 전면 재작성

- [ ] `@/types/pose` → `@/lib/ar/pose/types` 변환
- [ ] `@/lib/pose/*` → `@/lib/ar/pose/*` 변환
- [ ] LANDMARK 상수 중복 해소 (현재 것 유지, re-export)
- [ ] `pnpm build` 통과

### S3-02: pose-lite-session ↔ solverz 연동

- [ ] pose-lite-session 유지, usePoseTracker 미사용 결정 반영
- [ ] FrameContract → landmarkPoseSolver 어댑터 작성
- [ ] `resetToBindPose()` 유틸 추가 (모드 전환 시 Euler/Quaternion 리셋)

### S3-03: facingDetector 신규 작성

- [ ] `lib/ar/pose/facing-detector.ts` 작성
- [ ] 복합 판정 3신호: 어깨 순서 + 코 visibility + 귀 대칭
- [ ] **옆모습 = 정면 분류** (보수적 freeze)
- [ ] **비대칭 히스테리시스**: 후면 5프레임 → freeze, 정면 8프레임 → unfreeze
- [ ] 단위 테스트 작성

### S3-04: usePoseApplication freeze 통합

- [ ] facing 판정 → isFrontFacing 분기
- [ ] 후면 시 frozenPose 유지
- [ ] freeze ↔ unfreeze slerp 전환

### S3-05: CameraFeed 컴포넌트

- [ ] 카메라 공유 전략: useFitTestVision과 같은 video ref 공유
- [ ] HTML video 위 R3F Canvas 투명 오버레이
- [ ] 미러링 (CSS scaleX(-1))
- [ ] 카메라 권한 실패 폴백

### S3-06: PoseDriver

- [ ] `useFrame`에서 매 프레임 landmarks → bone rotation 적용
- [ ] facingDetector 연동
- [ ] 모드 전환 시 `resetToBindPose()` 호출
- [ ] **좌표계 디버그** (landmarkToVec3 ↔ bone-config 축 호환 확인)

### S3-07: TryOnScene 모드 분기

- [ ] `mode: 'debug' | 'live'` 상태 추가
- [ ] debug → DebugPosePlayer (기존 변경 없음)
- [ ] live → CameraFeed + PoseDriver (신규)
- [ ] 전환 시 `resetToBindPose()` 호출
- [ ] **기존 프리셋 9종 보존** (회귀 방지)

### S3-08: E2E 브라우저 검증

- [ ] 카메라 활성화 정상
- [ ] 포즈 추적 시작
- [ ] 의류 로드 + rebind
- [ ] 팔 올림 → 소매 따라감
- [ ] 팔 벌림 → 겨드랑이 정상
- [ ] 몸통 비틀기 → 의류 따라감
- [ ] **뒤돌기 → freeze (팔 반전 없음)**
- [ ] **정면 복귀 → slerp 복원**
- [ ] **옆모습 → freeze 안 걸림**
- [ ] 30fps 이상
- [ ] 디버그 ↔ 라이브 전환 정상 (crash 없음)
- [ ] **회귀: 프리셋 9종 동작 확인**

---

## Sprint 3 완료 게이트

- [ ] `pnpm build` 통과
- [ ] ar-prototype 솔버 + 적용 로직 통합 완료
- [ ] facing 감지 동작 (뒤돌기 freeze, 복귀 unfreeze, 옆모습 정면 분류)
- [ ] 카메라 → 포즈 → 의류 실시간 변형
- [ ] 30fps 유지
- [ ] 디버그 모드 회귀 통과 (프리셋 9종)
- [ ] E2E 12개 항목 통과

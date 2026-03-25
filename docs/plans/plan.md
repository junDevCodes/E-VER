# E-VER 의류 피팅 파이프라인 구현 계획서

기준일: 2026-03-22
문서 정의: 의류 3D 에셋 생성 → 체형별 피팅 → 실시간 AR 렌더링 전체 파이프라인 계획
관련 문서: `task.md`(현재 태스크), `checklist.md`(검증 체크리스트), `history.md`(완료 이력)

---

## 1. 비전과 전략

### 1.1 제품 정의

E-VER = SDK (독립 웹앱 아님), 외부 쇼핑몰에 임베드하는 가상 시착 솔루션.

### 1.2 우선순위 원칙

```
1순위: 실측 핏   — 신체 치수와 의류 실측 치수의 차이가 정확히 보여야 한다
2순위: 실시간성   — 브라우저 30fps 이상
3순위: 의류 디테일 — 텍스처, 주름, 재질감
```

### 1.3 레벨 정의

| Level | 목표 | 핏 정확도 | 대기 | 시기 |
|-------|------|----------|------|------|
| **L1** | 사이즈별 프리셋 교체 | ~70% | 즉시 | Sprint 0~4 (~5주) |
| **L2** | 사용자별 Cloth Sim | ~95% | 1~3분 | Sprint 5~7 (~6주) |
| **L3** | ML 실시간 예측 | ~95% | 즉시 | Sprint 8+ (~4주) |

---

## 2. 현재 코드 상태 (실제 감사 기준)

> **중요**: history.md의 완료 기록과 실제 레포 상태에 괴리가 있다.
> 아래는 2026-03-22 기준 **실제 코드 존재 여부**이다.

### 2.1 존재하며 동작하는 것 ✅

| 항목 | 파일 | 상태 |
|------|------|------|
| Blender Weight Transfer | `scripts/blender/auto_rig_weight_transfer.py` (405줄) | 완전 구현 |
| Blender 배치 리깅 | `scripts/blender/batch_auto_rig.py` (400줄) | 완전 구현 |
| 메시 추출+Decimate | `scripts/blender_extract_garment.py` | 완전 구현 |
| 메시 팽창 | `scripts/blender_inflate.py` | 완전 구현 |
| 단면 리셰이핑 | `scripts/blender_reshape.py` | 완전 구현 |
| SAM3DBody 노트북 | `sam3d-body-avatar.ipynb` | 완전 구현 (토큰 필요) |
| UniRig 노트북 | `unirig.ipynb` | 완전 구현 (토큰 필요) |
| Screen Mapper | `ever/frontend/lib/ar/screen-mapper.ts` (123줄) | 완전 구현 (Sprint 3에서는 trackedModelTransform 우선 사용) |
| TrackedModelTransform | `ever/frontend/lib/ar/garment/trackedModelTransform.ts` (461줄) | 완전 구현, 홈페이지 검증 완료 |
| usePoseApplication | `ever/frontend/components/ar/scene/garment/usePoseApplication.ts` (480줄) | 완전 구현, applyLandmarkPoseToGarment 포함 |
| boneMapping | `ever/frontend/lib/ar/pose/boneMapping.ts` (206줄) | 완전 구현, MHR↔표준 별칭 매핑 포함 |
| usePoseTracker | `ever/frontend/hooks/ar/usePoseTracker.ts` (610줄) | 완전 구현, MediaPipe + 스무딩 + person lock |
| 측면 캡처 훅 | `ever/frontend/app/(main)/fit-test/hooks/useSideCapture.ts` (211줄) | 구현됨, **import 깨짐** |
| 3D 모델 파일 | `ever/frontend/public/models/rigged_avatar.glb`, `trellis2_output.glb` | 존재 |

### 2.2 존재하지만 껍데기인 것 ⚠️

| 항목 | 파일 | 실제 내용 |
|------|------|----------|
| fit-test 페이지 | `app/(main)/fit-test/page.tsx` | ✅ TryOnScene 교체 완료 (R3F + 아바타 + 의류 + 디버그 포즈) |
| VirtualFittingScene | `components/home/VirtualFittingScene.tsx` | R3F Canvas 래퍼만 |
| World | `scene/World.tsx` | OrbitControls + 빈 Stage |
| 백엔드 | `ever/backend/app/main.py` | 9줄, `/health`만 |

### 2.3 존재하지 않는 것 (미구현) ❌

| 항목 | 기대 위치 | 상태 |
|------|----------|------|
| ~~GLB 로딩 런타임~~ | `lib/ar/` | ✅ RT-03~05 구현 완료 |
| ~~Avatar skeleton 추출~~ | `lib/ar/avatar-loader.ts` | ✅ RT-04 구현 완료 |
| ~~Garment skeleton rebind~~ | `lib/ar/garment-binder.ts` | ✅ RT-06 구현 완료 |
| **PoseDriver (포즈 적용)** | `fit-test/components/PoseDriver.tsx` | **미구현** — Sprint 3 대상, applyLandmarkPoseToGarment() thin 래퍼 |
| **facingDetector** | `lib/ar/pose/facing-detector.ts` | **미구현** — Sprint 3 대상 |
| **백엔드 API 엔드포인트** | `ever/backend/app/api/` | **미구현** |

### 2.4 빌드 상태 ✅

```
빌드 복구 완료 (RT-01/RT-02):
  - pnpm build: PASS (Next.js 16.1.6 Turbopack)
  - tsc --noEmit: 0 에러
  - pnpm test:unit: 24 files, 548 tests PASS (vitest ^3.2.1)
```

### 2.5 스켈레톤 규격 혼선

```
문서: VRM과 MHR 혼용 서술
Blender 스크립트: MHR 126본 기준
GLB 에셋: MHR 기준
→ MHR 단일 규격으로 확정, VRM 서술은 레거시로 무시
```

---

## 3. 핵심 기술 결정 사항

### 3.1 스켈레톤 규격: MHR 126본 단일

- VRM 관련 서술은 모두 레거시 (무시)
- Blender 스크립트, GLB 에셋, 런타임 코드 모두 MHR 기준으로 통일
- 상의 필요 본: 14~19본 (root, c_spine0~3, c_neck, l/r_clavicle, l/r_uparm, l/r_lowarm, l/r_wrist)

### 3.2 의류 리깅 원리

옷 = SkinnedMesh, 아바타와 같은 스켈레톤을 공유.
런타임에서 `clothingMesh.bind(avatar.skeleton, avatar.bindMatrix)` 로 연결.

### 3.3 TRELLIS 출력 처리

- 27만 vertex → Decimate(5~8K) 후 리깅 (안 하면 Blender 크래시)

### 3.4 SAM3DBody 한계

- 사진 → shape_params 추출 시 평균 체형 수렴 (semantic collapse)
- Level 2에서 A2B (비전 실측 → shape_params 역산)로 대체

### 3.5 핏 정의

- 핏 = f(신체 형태, 의류 치수, 원단 물성)
- Level 1: 사이즈 차이만 표현 (체형별 개인화 없음)
- Level 2: Cloth Sim으로 체형별 핏 표현
- Level 3: ML로 실시간 체형별 핏

---

## 4. Level 1 — 사이즈별 프리셋 교체

### 4.1 실행 순서 (현실 기반 재편)

```
현재 스프린트: 의류 에셋 ─── bone contract + validator + 리깅된 GLB 1벌 생성
다음 스프린트: 빌드 복구 + 런타임 ─── 빌드 그린 + AvatarLoader + GarmentLoader + rebind
이후: MediaPipe 연결 ─── 실시간 포즈 추적 → 의류 변형
이후: 확장 ─── 사이즈 매칭 + 의류 교체 UI + 5벌
```

**의류 에셋 스프린트 완료** (2026-03-22):
- GA-01 bone contract: ✅ (extract_mhr_bones.py → mhr-bones.ts, 16/8/22본, 3차 리뷰 PASS)
- GA-02 validate_glb.py: ✅ (8항목 자동 검증, rigged_avatar PASS / trellis REJECTED)
- GA-03~08: ✅ (경로 C, Blender 5.1, garment_L.glb 541KB 8/8 PASS)
- `ever/frontend/public/models/garment_L.glb` 배치 완료

**빌드+런타임 스프린트 완료** (2026-03-23): RT-01~09 전항 PASS, 프리셋 9종 120fps, bone-config 축 매핑 확정

**의류 입체화 스프린트 완료** (2026-03-24): V-11 Solidify PASS (16,310 verts), V-12 validate 8/8 PASS + 브라우저 rebind PASS. V-01~08 BYPASS (body 추출 garment).

**V2 의류 Cloth Draping 스프린트** (2026-03-25~, feat/garment-draping):
Trellis 정적 메쉬를 Cloth Simulation으로 아바타에 드레이핑 → 리깅된 의류 GLB 생성.
이전 cage/리셰이핑/바디추출 시도 실패 → 물리 시뮬 방식 전환.
상세: `task-draping.md`, `checklist-draping.md`.

**병렬 진행**: Sprint 3 잔여 (S3-05 freeze + S3-06 E2E, feat/fit-test-ar).

---

### Sprint 0: 기반 복구 (1주)

**목표**: 빌드 그린 + 스켈레톤 계약 확정 + 에셋 검증기 작성

**사전 준비**:
- Python 스크립트 의존성은 `pygltflib` 1개를 사용한다.
- Sprint 0 착수 전 `python -m pip install pygltflib`로 설치한다.

| ID | 작업 | 설명 | 산출물 |
|----|------|------|--------|
| S0-01 | 빌드 복구 ✅ | `pnpm build` PASS (Next.js 16.1.6 Turbopack). `.next/dev/types`는 Next.js 16 자동 관리. import 정상. | `pnpm build` 통과 |
| S0-02 | bone contract 확정 ✅ | `scripts/extract_mhr_bones.py`(pygltflib)로 `rigged_avatar.glb`에서 본 목록 추출 → `lib/ar/mhr-bones.ts` 자동 생성, garment type별 required bones 분리 (UPPER 16본/LOWER 8본/FULL 22본). **완료: 3차 리뷰 PASS, JSON 단일 소스 동기화** | `scripts/extract_mhr_bones.py` → `lib/ar/mhr-bones.ts` |
| S0-03 | 런타임 asset validator ✅ | 브라우저 로드 시 검증: SkinnedMesh 존재, garment type별 필수 본 존재, 스케일. 11 tests PASS | `lib/ar/runtime-validator.ts` |
| S0-04 | 오프라인 GLB validator ✅ | Python 스크립트로 GLB 검증 (pygltflib): JOINTS_0, WEIGHTS_0, node.skin, NaN/Inf. 실행: `python scripts/validate_glb.py <path>` | `scripts/validate_glb.py` |
| S0-05 | vitest 환경 구축 ✅ | vitest ^3.2.1 설치됨, `test:unit` 스크립트, 22 files 531 tests PASS | `pnpm test:unit` 동작 |

**완료 기준**: `pnpm build` 통과, `pnpm test` 동작 (vitest 환경 신규 구축)

---

### Sprint 1: 런타임 연결부 구현 (1주)

**목표**: 정적 GLB를 브라우저에 로드하고 디버그 포즈로 뼈 회전이 옷에 전달되는지 검증

| ID | 작업 | 설명 | 산출물 |
|----|------|------|--------|
| S1-01 | AvatarLoader ✅ | GLTFLoader → SkinnedMesh 추출 → skeleton/bones/bindMatrix 노출 | `lib/ar/avatar-loader.ts` |
| S1-02 | GarmentLoader ✅ | GLTFLoader+DRACOLoader → SkinnedMesh 추출 → 검증(S0-03) | `lib/ar/garment-loader.ts` |
| S1-03 | rebindGarment ✅ | `garmentMesh.bind(avatar.skeleton, avatar.bindMatrix)` + 본 이름 매칭 검증 | `lib/ar/garment-binder.ts` |
| S1-04 | DebugPosePlayer ✅ | 슬라이더/버튼으로 개별 본 회전 수동 조작 (MediaPipe 없이) | `components/DebugPosePlayer.tsx` |
| S1-05 | TryOnScene ✅ | R3F Canvas: 아바타(투명) + 의류 + 디버그 포즈 + OrbitControls | `components/TryOnScene.tsx` |
| S1-06 | 검증 페이지 ✅ | `/fit-test` 페이지를 TryOnScene + DebugPosePlayer로 교체 | `page.tsx` 수정 |

**검증 (음성/양성 분리)**:

음성 검증 (Sprint 1에서 가능):
- `trellis2_output.glb`(정적, 리깅 없음) 로드 → validator가 REJECTED 반환 → 에러 UI 표시 → **정상**
- `rigged_avatar.glb` 로드 → skeleton 추출 → 디버그 포즈로 본 30° 회전 → 아바타 메시 변형 확인

양성 검증 (Sprint 2에서만 가능):
- 리깅된 의류 GLB → rebind → 디버그 포즈로 5포즈 검증 → **Sprint 1에서는 불가**

**Sprint 1 완료 기준**:
- 연결부 코드(AvatarLoader, GarmentLoader, rebindGarment, DebugPosePlayer) 완성
- 아바타 GLB 로드 → skeleton 추출 → 디버그 포즈로 변형 확인 (아바타 자체)
- 정적 GLB 로드 시 validator 오류 처리 동작
- **"의류가 실제로 rebind되어 움직인다"는 Sprint 2에서 검증**

---

### Sprint 2: 에셋 생성 + 브라우저 E2E (1주)

**목표**: Blender로 리깅된 의류 1벌 생성 → Sprint 1의 연결부에 물려서 E2E 검증

| ID | 작업 | 설명 | 산출물 |
|----|------|------|--------|
| S2-01 | 의류 메시 준비 | TRELLIS 또는 수동 모델링 → 맨투맨 1벌 정적 GLB | `raw_garment.glb` |
| S2-02 | Decimate | 27만→8K vertex | `decimated_garment.glb` |
| S2-03 | 아바타 위 배치 | 앵커 매칭 또는 수동 정렬 | 정렬된 메시 |
| S2-04 | Weight Transfer | `auto_rig_weight_transfer.py` → 14~19본 | 리깅된 메시 |
| S2-05 | Draco+KTX2 압축 | gltf-transform | `garment_M.glb` (~2MB) |
| S2-06 | 브라우저 E2E | S1의 연결부 + 리깅된 GLB → 디버그 포즈로 5포즈 검증 | 스크린샷 증적 |

**5포즈 검증**:
1. T-pose 기본
2. 양팔 올림 → 소매 따라감
3. 양팔 벌림 → 겨드랑이 정상
4. 몸통 비틀기 → 옷 따라감
5. 한 발 앞으로 → 밑단 정상

**No-Go**: 5포즈 중 1개라도 옷이 찢어지거나 관통 → Weight Transfer 보정 후 재시도

---

### Sprint 3: MediaPipe 포즈 드라이버 연결 (1주) ← ★ 현재

**목표**: 실시간 AR 포즈 → 의류 변형 + facing 감지 + screen-space 추종

**전제**: dev 머지 완료 (ar-virtual-fitting 코드 합류). 홈페이지 AR 모듈은 fit-test용 프로토타입 — 라이브러리 모듈 직접 사용, 홈 UI는 이관 후 제거 예정.

**핵심 기술 결정** (리뷰 반영 2026-03-24):
- D1: PoseDriver → `applyLandmarkPoseToGarment()` 직접 호출 (usePoseApplication.ts, 자체 로직 없음)
- D2: 미러링 CSS scaleX(-1)만, 솔버 내부 반전 유지 (이중 미러 금지)
- D3: usePoseTracker 그대로 사용 + S3-02c에서 fps 조기 측정 (< 25fps → Lite 전환)
- bone 매핑: boneMapping.ts에 MHR↔표준 별칭 구현 완료 (normalizeBoneName)

**Phase 1 — 웹캠 + 포즈 연결**:
| ID | 작업 | 설명 | 산출물 |
|----|------|------|--------|
| S3-01 | CameraFeed 배경 | useWebcam + WebcamBackground 재활용 + CSS 미러링 | 웹캠 배경 표시 |
| S3-02a | PoseDriver 스텁 | identity rotation만 + store 호환 확인 | landmark 수신 로그 |
| S3-02b | 본 회전 매핑 | applyLandmarkPoseToGarment() 호출 (자체 로직 없음) | 실시간 포즈 변형 |
| S3-02c | 성능 베이스라인 | fps 측정, < 25fps → Lite 전환 판단 | 성능 리포트 |
| S3-02d | trackedModelTransform 통합 | 의류 위치/스케일 추종 (fitProfile + yaw 보정 + 스무딩) | 의류 몸 따라감 |
| S3-03 | 모드 토글 | debug/live 전환 + resetPoseState + 리소스 해제 | 수정된 TryOnScene |

**Phase 2 — Facing 감지**:
| ID | 작업 | 설명 | 산출물 |
|----|------|------|--------|
| S3-04 | facingDetector | 3신호(어깨+코+귀) + **귀 vis 하한 0.2** + 히스테리시스 | `facing-detector.ts` + 8케이스 테스트 |
| S3-05 | freeze 통합 | PoseDriver에 facing→freeze/unfreeze + slerp 보간 | 수정된 PoseDriver |

**Phase 3 — 검증**:
| ID | 작업 | 산출물 |
|----|------|--------|
| S3-06 | E2E 검증 18항목 | 영상/스크린샷 증적 |

**완료 기준**:
- 카메라 앞에서 팔 올리면 의류 소매가 따라 올라감
- 의류가 사용자 몸 위치/스케일에 맞춰 추종
- **뒤돌기 시 freeze (완전 후방 포함), 복귀 시 unfreeze** (facing 감지)
- 미러링 정상 (거울 효과, 이중 미러 없음)
- 30fps 유지
- 상세: `task.md` 참조
- ※ 홈페이지 AR 코드 정리는 별도 스프린트에서 처리

**현황 (2026-03-24)**: Phase 1 코드 DONE, S3-04 DONE, **S3-05 미완료**, E2E 브라우저 검증 미착수

---

### Sprint 4: 사이즈 매칭 + 의류 확장 (1주)

**목표**: 측정값 기반 사이즈 선택 + 의류 교체 + 5벌 확보

| ID | 작업 | 설명 | 산출물 |
|----|------|------|--------|
| S4-01 | 사이즈 매칭 | 측정값 → 의류 치수 비교 → 최적 사이즈 | `lib/ar/size-matcher.ts` |
| S4-02 | 의류 교체 UI | 옷 선택 → 해제 → 로드 → rebind | UI 컴포넌트 |
| S4-03 | S/M/L/XL 배치 생성 | `batch_auto_rig.py` + 스케일 기준 | 사이즈별 GLB |
| S4-04 | 의류 5벌 생성 | 맨투맨, 후드티, 반팔티, 셔츠, 재킷 | 20개 GLB |
| S4-05 | E2E 검증 | 5벌 × 4사이즈 로드 + 포즈 + 교체 | 검증 리포트 |
| S4-06 | 성능 프로파일링 | 로드 시간, 메모리, fps | 성능 리포트 |

**Level 1 완료 게이트** → 이후 Level 2 진입

---

## 5. Level 2 — 사용자별 Cloth Simulation

### 5.1 목표

- A2B: 비전 실측 → shape_params 역산 → 개인 체형 아바타
- 의류 × 체형 × 원단 → Blender Cloth Sim → 개인화 GLB
- 첫 시착 1~3분, 이후 캐시

### 5.2 서비스 타임라인

```
[상품 등록 — 오프라인]
  사진 → TRELLIS → Decimate → 정적 메시만 Storage 저장

[사용자 첫 시착 — 1~3분 대기]
  서버: A2B 아바타 생성 → Cloth Sim → 개인화 GLB → 캐시
  브라우저: "맞춤 핏 생성 중..." → 완료 후 GLB 교체

[이후 시착 — 즉시]
  캐시 HIT → GLB 즉시 로드
```

### 5.3 작업 항목

#### Sprint 5: A2B 아바타 (2주)

| ID | 작업 | 산출물 |
|----|------|--------|
| L2-01 | SAM3DBody 체형 다양성 실험 | 실험 리포트 |
| L2-02 | MHR 메시 치수 측정 함수 | `measure_mesh.py` |
| L2-03 | A2B 최적화 루프 | `a2b_optimizer.py` |
| L2-04 | A2B 정확도 검증 (오차 ±1cm) | 검증 리포트 |
| L2-05 | 아바타 생성 API | FastAPI 엔드포인트 |

#### Sprint 6: Cloth Sim 자동화 (2주)

| ID | 작업 | 산출물 |
|----|------|--------|
| L2-06 | 원단 프리셋 5종 | `fabric_presets.json` |
| L2-07 | Cloth Sim 스크립트 | `cloth_simulate.py` |
| L2-08 | 아바타 Decimate (시뮬용) | 저폴리 충돌 메시 |
| L2-09 | 의류 자동 배치 + 드레이핑 | 배치 스크립트 |
| L2-10 | Docker 환경 (Blender CPU) | `Dockerfile.blender` |
| L2-11 | 품질 검증 (5원단 × 3체형) | 스크린샷 |

#### Sprint 7: 데이터 스키마 + 서버 통합 (2주)

| ID | 작업 | 산출물 |
|----|------|--------|
| L2-12 | DB 스키마 설계 | 에셋 메타(garment_id, size, fabric_type), 시뮬 결과 참조(user_hash, glb_url), 캐시 키 구조 |
| L2-13 | 에셋 메타 저장 API | POST /garments → DB 저장 + S3 presigned URL |
| L2-14 | 시뮬 워커 | Background Task → Blender Sim → GLB → S3 |
| L2-15 | 시뮬 API + WebSocket 알림 | POST /fitting/simulate → 워커 → 완료 알림 |
| L2-16 | 캐싱 전략 | 키: measurements_hash + garment_id, TTL 30일, Redis + S3 |
| L2-17 | 프론트 UX (로딩 → 교체) | UI 컴포넌트 |
| L2-18 | 사전 시뮬 배치 | 배치 스크립트 |

### 5.4 데이터 축적

모든 시뮬 결과를 Level 3 학습 데이터로 저장:
- 입력: body(15) + garment(10) + fabric(5) = 30개 숫자
- 출력: vertex_displacements(N × 3)

---

## 6. Level 3 — ML 실시간 예측

### 6.1 목표

- Level 2 데이터 + 합성 데이터로 신경망 학습
- 브라우저 ONNX 추론 (~50ms) → 대기 없는 핏 예측

### 6.2 작업 항목

#### Sprint 8+: ML 파이프라인 (4주)

| ID | 작업 | 산출물 |
|----|------|--------|
| L3-01 | 합성 데이터 125K건 생성 | 시뮬 결과 DB |
| L3-02 | 모델 학습 (TailorNet 참조 MLP) | 학습된 모델 |
| L3-03 | ONNX 변환 (~5~10MB) | `fit_predictor.onnx` |
| L3-04 | 브라우저 통합 (ONNX Runtime Web) | `fit-predictor.ts` |
| L3-05 | A/B 테스트 (L2 vs L3) | 비교 리포트 |

---

## 7. 전체 실행 순서

```
✅ 완료 스프린트 ── 의류 에셋 파이프라인
  bone contract + validate_glb.py + 리깅된 GLB 1벌 생성
  → garment_L.glb 8/8 PASS ✅

✅ 완료 스프린트 ── 빌드 복구 + 런타임 연결부 + E2E 검증
  RT-01~09 전체 완료, 프리셋 9종 검증, 120fps, ROM 토글
  bone-config 축 매핑 확정 (X=회전, Y=외전, Z=굴곡)

✅ 완료 스프린트 ── 의류 입체화 (V-11~12)
  V-01~08 BYPASS, V-11 Solidify PASS (16,310 verts)
  V-12 validate 8/8 PASS + 브라우저 rebind 120fps PASS

⏳ 진행 중 ── MediaPipe 실시간 포즈 + Facing 감지
  Phase 1 코드 완료 (S3-01~03): CameraFeed+PoseDriver+trackedModelTransform+모드토글
  Phase 2 일부 완료: S3-04 facingDetector DONE, S3-05 freeze 통합 NOT DONE
  Phase 3 미착수: S3-06 E2E 18항목 브라우저 검증 PENDING
  기존 테스트 실패 2건 (Sprint 3 범위 외, 정리 필요)

이후 (1주) ── 확장
  사이즈 매칭 + 교체 UI + 5벌
  → Level 1 완료 게이트

Level 2 (6주) ── A2B 아바타 + Cloth Sim + 서버 통합
Level 3 (4주) ── ML 학습 + 브라우저 추론
```

---

## 8. 레벨 간 전환 게이트

### 빌드 복구 + 런타임 스프린트 완료 ✅ (2026-03-23)

- [x] `pnpm build` 통과 (548 tests PASS)
- [x] bone contract 확정 (mhr-bones.ts)
- [x] validate_glb.py 동작 (PASS/REJECTED)
- [x] 리깅된 의류 GLB 1벌 (garment_L.glb 8/8 PASS)
- [x] 브라우저 E2E 검증 (프리셋 9종, 120fps)
- [x] 축 매핑 + ROM 제한 (bone-config.ts)

### Level 1 완료 (Sprint 4 후) → Level 2 진입

- [ ] 의류 5벌 × 4사이즈 = 20개 GLB 로드 정상
- [ ] skeleton rebind + 실시간 포즈 추적 동작
- [ ] 30fps 성능
- [ ] 사이즈 매칭 동작

### Level 2 완료 → Level 3 진입

- [ ] A2B 오차 ±1cm 이내
- [ ] 체형별 핏 차이 시각 확인
- [ ] 시뮬 데이터 10,000건+ 축적

### Level 3 완료

- [ ] per-vertex error < 5mm
- [ ] 브라우저 추론 < 100ms
- [ ] Level 2 대비 핏 품질 동등 이상

---

## 9. 리스크 매트릭스

| 리스크 | 영향 | 대응 |
|--------|------|------|
| **빌드 복구 지연** | 전체 일정 밀림 | S0 최우선, 깨진 import 스텁/제거 |
| **bind pose/축/스케일 불일치** | rebind 즉시 깨짐 | Sprint 1에서 디버그 포즈로 선행 검증 |
| **TRELLIS 소매 분리 실패** | 리깅 불가 | T-Pose 정규화 또는 수동 메시 |
| **VRM/MHR 혼선** | 본 매핑 불일치 | S0에서 MHR 단일 확정 |
| **백엔드 없이 동작해야 함** | API 의존 불가 | public/models 정적 파일 + 로컬 manifest |

---

## 10. 참고 파일

| 파일 | 용도 | 상태 |
|------|------|------|
| `scripts/blender/auto_rig_weight_transfer.py` | Weight Transfer 자동화 | ✅ 405줄 |
| `scripts/blender/batch_auto_rig.py` | 배치 리깅 | ✅ 400줄 |
| `scripts/blender_extract_garment.py` | 메시 추출+Decimate | ✅ |
| `sam3d-body-avatar.ipynb` | 아바타 생성 | ✅ (토큰 필요) |
| `unirig.ipynb` | 자동 리깅 | ✅ (토큰 필요) |
| `ever/frontend/public/models/rigged_avatar.glb` | MHR 아바타 | ✅ 존재 |
| `ever/frontend/public/models/trellis2_output.glb` | TRELLIS 의류 (정적) | ✅ 존재 (리깅 없음) |
| `ever/frontend/lib/ar/screen-mapper.ts` | 화면 좌표 매핑 | ✅ 123줄 |

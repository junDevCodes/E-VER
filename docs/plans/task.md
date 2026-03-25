# V2 Sprint: Trellis 의류 Cloth Draping 파이프라인

기준일: 2026-03-25
브랜치: feat/garment-draping
관련 문서: `plan.md`, `checklist.md`, `history.md`

---

## 목표

**Trellis가 생성한 정적 맨투맨 메쉬를 Blender Cloth Simulation으로 아바타에 드레이핑하여, 런타임에서 동작하는 리깅된 의류 GLB를 생성한다.**

---

## 배경

### 이전 V 스프린트 결과

- V-01~08 (cage 기반 입체화): Surface Deform bind 실패 → BYPASS
- V-11 (body 추출 + Solidify): garment_L_vol.glb 생성 → 기능적 동작 ✅
- V-12 (브라우저 검증): rebind 120fps PASS ✅
- **문제**: garment_L_vol.glb는 바디 셸일 뿐, 옷 실루엣/여유감/디자인이 없음

### 이번 세션에서 시도한 것들 (전부 실패)

| 시도 | 실패 원인 |
|------|-----------|
| Shrinkwrap | 앞뒤 연결부 찢어짐 |
| 레이캐스트 inflation | Trellis 토폴로지 파괴 |
| 단면 리셰이핑 (납작→타원) | 형태는 나왔으나 구멍/왜곡 |
| 바디 추출 셸 | 옷처럼 안 보임 |

### 근본 원인

Trellis 메쉬는 이미지→3D 복원물로, 의류 토폴로지가 아니다.
**메쉬를 직접 변형하는 모든 시도는 토폴로지 파괴로 실패한다.**

### 해결 방향

메쉬를 직접 변형하지 않고, **Cloth Simulation으로 물리적 드레이핑**한다.
이전 Cloth Sim 실패는 전처리 부재(272K 정점, 관통 시작, pin 없음)가 원인이었으므로,
전처리를 체계적으로 수행한 후 시뮬한다.

---

## 기술 결정

### D1: Cloth Sim 전처리 순서

1. Decimate 선행 (272K → 5~8K) — 시뮬 안정성 + 성능
2. 토폴로지 정리 (non-manifold, 중복 버텍스, 노멀)
3. 바디 위에 배치 (관통 없이, Z축 +20~30cm 위)
4. Pin 설정 (어깨/칼라 고정)

### D2: Cloth 물성

| 파라미터 | 값 | 근거 |
|----------|-----|------|
| Quality Steps | 15 | 8K mesh에 적합, 기본값(5)보다 안정적 |
| Mass | 0.3 kg/m² | 맨투맨 원단 (면 기모) |
| Stiffness (Structural) | 15 | 중간 강성 (너무 낮으면 늘어짐) |
| Stiffness (Bending) | 5 | 적당한 주름 허용 |
| Damping | 5 | 진동 억제 |
| Collision Distance | 0.005m | 5mm (바디 관통 방지) |
| Self Collision | OFF | 단일 레이어 셸이므로 불필요, 성능 절약 |

### D3: Pin 전략

```
Pin 대상 (Vertex Group "pin_group"):
  - 양쪽 어깨 꼭대기 (hps 앵커 근처)
  - 칼라/목 주변 edge loop

효과: 옷걸이에 건 상태 → 중력으로 자연 드레이핑
Pin weight = 1.0 (완전 고정)
```

### D4: 시뮬 실패 시 폴백

| 상황 | 판단 기준 | 대응 |
|------|-----------|------|
| 시뮬 폭발 | 프레임 10 내 bounding box 10배 초과 | Decimate 비율 더 낮춤, Quality Steps 올림 |
| 관통 발생 | 시뮬 후 바디와 교차하는 면 존재 | Collision Distance 올림 (5mm → 8mm) |
| 과도한 늘어짐 | 밑단이 무릎 아래로 처짐 | Stiffness(Structural) 올림 (15 → 25) |
| 떨어짐 | 옷이 바디에서 이탈 | Pin 영역 확장, Mass 줄임 |

---

## 작업 단계

### Phase 0: 입력물 준비

#### D-00: 입력물 확인 + 작업 환경

- `trellis2_output.glb` 원본 상태 확인 (272K verts, open mesh)
- `rigged_avatar.glb` 아바타 상태 확인 (19K verts, 126 bones)
- Blender 버전 확인 (5.x 호환성)
- 기존 스크립트 자산 확인 (`validate_glb.py`, `auto_rig_weight_transfer.py`)

---

### Phase 1: Trellis 메쉬 전처리

#### D-01: Decimate

**목표**: 272K → 5~8K 정점으로 축소

**방법**:
1. Decimate modifier (Collapse)
2. ratio 계산: target / current = 8000 / 272000 ≈ 0.03
3. UV 보존: Decimate > Use Face Area (텍스처 UV 최대 보존)
4. Apply

**검증**:
- 정점 수 5K~8K 범위
- 실루엣이 맨투맨으로 인식 가능
- UV 좌표 존재 확인

#### D-02: 토폴로지 정리

**목표**: Cloth Sim이 안정적으로 동작할 수 있는 메쉬

**방법**:
1. Merge by Distance (threshold 0.0001m)
2. Select Non-Manifold → 구멍 채우기 (Fill, F키) 또는 Grid Fill
3. Recalculate Normals (Shift+N)
4. Loose 버텍스/엣지 삭제
5. **(필수)** 목/밑단/소매 구멍을 임시 Fill → 시뮬 후 재오픈
   - V1 교훈: open mesh(경계 엣지 38.7%)에서 Cloth Sim 시 경계 떨림/뒤틀림 발생
   - 임시 Fill 후 경계 엣지 = 0 상태로 시뮬, D-07 확정 후 재오픈

**검증**:
- 임시 Fill 후 경계 엣지 = 0 (완전 닫힌 메쉬)
- 뒤집힌 노멀 0개
- Loose 요소 0개

#### D-03: 바디 위 배치 + 스케일 정렬

**목표**: 의류가 바디를 관통하지 않는 시작 위치

**방법**:
1. 아바타 어깨 높이 측정 (Z ≈ 1.40m)
2. 의류를 어깨 높이 + 25cm (Z ≈ 1.65m) 에 배치
3. 의류 스케일을 아바타 어깨 폭에 대략 맞춤
4. Apply All Transforms (Ctrl+A)
5. 정면/측면에서 관통 없음 확인

**검증**:
- 의류와 바디 메쉬 사이 최소 거리 > 0 (관통 없음)
- 의류가 바디 위에 "떠 있는" 상태

#### D-04: Pin Vertex Group 설정

**목표**: 시뮬 중 어깨/칼라 고정

**방법**:
1. 좌표 기반 자동 선택: Z > (어깨높이 - 5cm) 범위의 버텍스
2. 경계 엣지 버텍스 제외 (임시 Fill된 구멍 가장자리에 Pin 걸면 팽팽히 당겨짐)
3. Vertex Group "pin_group" 생성 → Assign (weight 1.0)
4. 선택 영역: 전체 버텍스의 3~5% (너무 많으면 드레이핑 안 됨)

**검증**:
- pin_group에 50~200개 버텍스 할당
- 어깨 양쪽 대칭 확인
- 경계 엣지 버텍스가 pin_group에 포함되지 않음

---

### Phase 2: Cloth Simulation

#### D-05: Cloth + Collision 설정

**목표**: 시뮬 실행 준비

**방법**:
1. 아바타 body_mesh에 Collision modifier 추가
   - Thickness Outer: 0.005m (5mm)
   - Damping: 0.5
2. 의류 메쉬에 Cloth modifier 추가
   - D2 물성표 적용
   - Pin Group: "pin_group"
   - Gravity: -9.81 m/s² (기본값)
3. 시뮬 프레임 설정
   - Start: 1
   - End: 80 (약 3초, 안정화 충분)
   - Cache: 메모리

#### D-06: 시뮬 실행 + 안정화

**목표**: 의류가 바디 위에 자연스럽게 드레이핑

**방법**:
1. Timeline에서 Play 또는 `bpy.ops.ptcache.bake(bake=True)`
2. 안정화 정량 판정:
   - bbox 변화율 < 1%/frame (연속 5프레임)
   - 관통 vertex = 0 (blender_verify_fit.py 재사용 또는 signed distance 검사)
3. 최종 프레임에서 형태 확인:
   - 어깨 폭이 원본 대비 ±20% 이내
   - 전체 높이 40~80cm 범위
   - 소매가 팔을 감싸고 있는가 (시각 확인)
   - 밑단이 자연스러운 높이인가 (시각 확인)

**실패 시 D4 폴백 참조**

**실행 방식**: Blender GUI에서 Alt+P 우선. --background 모드는 Cloth Sim 안정화 확인 후 전환.
(V-11 교훈: headless에서 CORRECTIVE_SMOOTH 크래시 발생)

#### D-07: 시뮬 결과 확정

**목표**: 드레이핑 형태를 정적 메쉬로 확정

**방법**:
1. 최적 프레임으로 이동 (안정화 완료 시점)
2. Cloth modifier Apply
3. 형태가 확정된 정적 메쉬 획득
4. (선택) Smooth Vertices 1~2회 (미세 울퉁불퉁 정리)
5. (선택) 시뮬 전 임시 Fill한 구멍 재오픈

---

### Phase 3: 리깅 + Export

#### D-08: Data Transfer (가중치 전사)

**목표**: 아바타 가중치를 의류에 전사

**방법**:
1. 의류 메쉬 선택 → Data Transfer modifier 추가
2. Source: body_mesh (아바타)
3. Vertex Data > Vertex Groups 활성화
4. Mapping: Nearest Face Interpolated
5. Generate Data Layers → Apply
6. 또는 기존 `auto_rig_weight_transfer.py` 활용 (검증됨, validate_result() 포함)
7. cleanup threshold = **0.001** (0.01 아님 — V-11에서 0.01 시 팔 본 5개 누락 경험)

**검증**:
- `auto_rig_weight_transfer.py`의 `validate_result()` 재사용
- 필수 본 16개 즉시 확인: root, c_spine0~3, c_neck, l/r_clavicle, l/r_uparm, l/r_lowarm, l/r_wrist
- 미가중 버텍스 0개
- 누락 본 발견 시 threshold 더 낮춤 (0.001 → 0.0001) 또는 수동 보정

#### D-09: Armature 연결 + Weight 보정

**목표**: MHR 스켈레톤에 연결하고 가중치 품질 확보

**방법**:
1. 의류 선택 → Shift+아바타 Armature → Ctrl+P → Armature Deform (Keep existing)
2. 가중치 정리:
   - threshold 0.01 미만 제거
   - 정규화 (합 = 1.0)
3. 수동 보정 우선순위:
   - 겨드랑이 (clavicle/uparm 경계)
   - 목 (c_neck/c_spine3 경계)
   - 소매 끝 (lowarm/wrist 경계)
   - 밑단 (spine0 고정, 하체 번짐 방지)

#### D-10: 5포즈 QA

**목표**: 기본 포즈에서 관통/찢어짐 없음 확인

**포즈**:
1. T-pose — 어깨선, 겨드랑이
2. A-pose — 어깨 seam, 가슴 볼륨
3. 팔꿈치 90° — 소매 접힘/뒤집힘
4. 팔 올림 90° — 겨드랑이 찢어짐, 밑단 상승
5. 상체 twist 20° — 목/어깨/밑단 안정성

**합격**: 심한 관통/찢어짐 없음 (경미한 클리핑은 허용)
**불합격 시**: D-09 Weight 보정 반복

#### D-11: GLB Export + 검증

**목표**: 런타임 호환 GLB 생성

**방법**:
1. Armature + 의류 메쉬만 선택
2. Export glTF:
   - Format: .glb
   - Selected Objects: ON
   - Apply Modifiers: ON
   - Export Skins: ON
   - Include All Bone Influences: ON
   - Animations: OFF
3. `validate_glb.py --type upper` 실행
4. `ever/frontend/public/models/` 에 배치

**검증**:
- validate_glb.py 8/8 PASS
- SkinnedMesh 존재
- JOINTS_0 + WEIGHTS_0 존재
- 필수 본 전부 존재
- 파일 크기 < 2MB

---

### Phase 4: 런타임 Spring 물리 연결

> fabric_physics.py(백엔드, feat/backend-fabric-physics)의 21종 프리셋 +
> clothSimulation.ts(프론트엔드, 이미 존재)를 연결하여
> 뼈 구동(LBS) 위에 2차 모션(소매 흔들림, 밑단 출렁임)을 추가한다.

#### D-12: fabric_physics 프리셋 → ClothParams 매핑

**목표**: 백엔드 원단 프리셋을 프론트엔드 시뮬 파라미터로 변환

**기존 코드**:
- `fabric_physics.py` — 21종 FabricPhysicsParams (density, stiffness, damping, compliance)
- `types/physics.ts` — ClothParams (gravity, damping, stiffness, bendStiffness, iterations, timestep)
- `DEFAULT_CLOTH_PARAMS` — 기본값 하드코딩 상태

**방법**:
1. `lib/ar/physics/fabricMapping.ts` 작성 (~30줄)
2. FabricPhysicsResponse → ClothParams 변환 함수:
   ```
   stiffness     = fabric.stretch_stiffness     (0~1 → 0~1, 직접 대입)
   bendStiffness = fabric.bend_stiffness        (0~1 → 0~1, 직접 대입)
   damping       = 0.95 + fabric.damping * 0.049 (0.95~0.999 범위로 매핑)
   ```
3. 원단 종류별 ClothParams 프리셋 상수 내장 (API 미연결 시 오프라인 동작)
   - `cotton_jersey` (맨투맨), `fleece` (후드티), `denim_light` (청바지) 등

**검증**:
- cotton_jersey stiffness(0.55) < denim_light(0.85) 순서 보존
- silk damping(0.15) < wool_coat(0.85) 순서 보존

#### D-13: ClothSimulation 자유 영역 지정

**목표**: LBS로 움직이는 "고정 영역"과 스프링으로 흔들리는 "자유 영역" 분리

**기존 코드**:
- `clothLifecycle.ts` — `collectPinnedIndices()` 이미 구현 (상위 14% + Shoulder/Spine/Chest 본 기반)
- `clothSimulation.ts` — `initFromGeometry(geometry, pinnedIndices)` 이미 구현

**방법**:
1. 의류 로드 후 `collectPinnedIndices(garmentMesh)` 호출
2. `ClothSimulation.initFromGeometry(garmentGeometry, pinnedSet)` 호출
3. 고정: 어깨/등/가슴 영역 → LBS만 적용 (안정)
4. 자유: 소매 끝/밑단/옆선 → LBS + Spring 물리 (흔들림)

**검증**:
- pinned vertex 비율 10~20% 범위
- 소매 끝/밑단 vertex가 free 상태

#### D-14: PoseDriver에 Spring 시뮬 통합

**목표**: 매 프레임 LBS 적용 후 Spring 시뮬을 실행

**기존 코드**:
- `clothSimulation.ts` — `step(dt)` 메서드 (Verlet 적분 + 제약 + 충돌)
- `bodyColliders.ts` — `createCapsulesFromSkeleton()` (본에서 캡슐 충돌체 생성)
- `meshProxy.ts` — `createProxyMesh()` (저해상도 프록시로 성능 최적화)

**방법**:
1. TryOnScene 의류 로드 시:
   - `createCapsulesFromSkeleton(avatarSkeleton)` → 바디 충돌체
   - `ClothSimulation` 인스턴스 생성 (D-12의 ClothParams 적용)
   - `initFromGeometry()` (D-13의 pinnedIndices 적용)
2. PoseDriver useFrame 루프에 추가:
   ```
   // 기존: LBS 적용 (applyLandmarkPoseToGarment)
   // 추가: Spring 시뮬
   clothSim.updateColliders(capsules);  // 바디 충돌체 갱신
   clothSim.step(delta);               // Verlet 적분
   clothSim.writeToGeometry();         // 결과를 메쉬에 반영
   ```
3. 성능: meshProxy로 저해상도 프록시 사용 (8K → ~2K 프록시)

**검증**:
- 팔 올리면 소매 끝이 중력으로 살짝 처짐
- 몸 비틀면 밑단이 출렁이고 안정화됨
- 30fps 유지

#### D-15: 원단별 시각 차이 확인

**목표**: cotton_jersey와 다른 원단 프리셋으로 시각적 차이가 나는지 확인

**방법**:
1. cotton_jersey(맨투맨) 프리셋으로 기본 동작 확인
2. silk 프리셋으로 교체 → 더 부드럽게 흔들리는지 확인
3. denim_light 프리셋으로 교체 → 더 뻣뻣한지 확인

**합격**: 원단별 흔들림 차이가 시각적으로 구분 가능

---

### Phase 5: 통합 검증

#### D-16: 브라우저 E2E 검증

**목표**: 전체 파이프라인 동작 확인

**항목**:
1. garment_L_drape.glb 로드 성공
2. 프리셋 9종 포즈 추종 (LBS)
3. 소매/밑단 2차 모션 동작 (Spring)
4. 관통 없음 (캡슐 충돌)
5. 30fps 이상
6. Trellis 패턴/텍스처 유지
7. 원단 프리셋 교체 시 흔들림 차이

---

## 실행 순서

```
Phase A — Blender 오프라인 (형태 잡기, 2~3시간)

  Phase 0 — 입력물 준비 (10분)
    D-00: 환경/에셋 확인

  Phase 1 — 전처리 (30분)
    D-01: Decimate (272K → 8K)
    D-02: 토폴로지 정리 + 구멍 임시 Fill
    D-03: 바디 위 배치
    D-04: Pin 설정 (좌표 기반 + 경계 제외)

  Phase 2 — Cloth Simulation (30분~1시간)
    D-05: Cloth + Collision 설정 (fabric_physics 프리셋 적용)
    D-06: 시뮬 실행 + 안정화
    D-07: 결과 확정 + 구멍 재오픈

  Phase 3 — 리깅 + Export (1시간)
    D-08: Data Transfer (threshold 0.001)
    D-09: Armature 연결 + Weight 보정
    D-10: 5포즈 QA (실패 시 D-09 반복)
    D-11: GLB Export + validate

Phase B — 런타임 연결 (Spring 물리, 2~3시간)

  Phase 4 — Spring 물리 연결 (2시간)
    D-12: fabricMapping.ts (프리셋 → ClothParams)
    D-13: 자유 영역 지정 (collectPinnedIndices 활용)
    D-14: PoseDriver + ClothSimulation 통합
    D-15: 원단별 시각 차이 확인

  Phase 5 — 통합 검증 (30분)
    D-16: 브라우저 E2E 7항목
```

---

## 완료 기준

1. Trellis 디자인 기반 드레이핑된 의류 GLB 1벌 생성
2. validate_glb.py 8/8 PASS
3. 5포즈 QA 통과 (심한 관통/찢어짐 없음)
4. 브라우저 rebind + 포즈 추종 (LBS) + 30fps
5. 소매/밑단 2차 모션 동작 (Spring 물리)
6. 원단 프리셋 교체 시 흔들림 차이 시각 확인
7. Trellis 원본의 시각적 특성(줄무늬 패턴 등) 유지

## No-Go 조건

1. Decimate 후 메쉬가 맨투맨으로 인식 불가 → Decimate 비율 조정
2. Cloth Sim 3회 시도 후에도 폭발 → 방법 B(직접 모델링)로 전환
3. 5포즈 QA 3회 반복 후에도 불합격 → Weight 전사 방식 변경
4. 런타임 30fps 미달 → Spring 시뮬 비활성화 또는 프록시 해상도 조정
5. Spring 연결 후 시각적 차이 없음 → 파라미터 범위 조정

---

## 산출물

| 파일 | 설명 |
|------|------|
| `scripts/blender_drape_garment.py` | 전처리 + Cloth Sim + 확정 자동화 |
| `ever/frontend/public/models/garment_L_drape.glb` | 드레이핑된 리깅 의류 |
| `ever/frontend/lib/ar/physics/fabricMapping.ts` | 프리셋 → ClothParams 매핑 |

---

## 참조

| 파일 | 용도 |
|------|------|
| `ever/frontend/public/models/trellis2_output.glb` | 입력 메쉬 (272K verts) |
| `ever/frontend/public/models/rigged_avatar.glb` | 아바타 (19K verts, 126 bones) |
| `scripts/validate_glb.py` | GLB 검증 |
| `scripts/blender/auto_rig_weight_transfer.py` | Weight Transfer 참조 |
| `ever/backend/app/services/fabric_physics.py` | 21종 원단 프리셋 (feat/backend-fabric-physics) |
| `ever/frontend/lib/ar/physics/clothSimulation.ts` | Verlet + XPBD 시뮬 엔진 (435줄) |
| `ever/frontend/lib/ar/physics/clothLifecycle.ts` | 초기화 + Pin 수집 (197줄) |
| `ever/frontend/lib/ar/physics/bodyColliders.ts` | 캡슐 충돌체 생성 (177줄) |
| `ever/frontend/lib/ar/physics/meshProxy.ts` | 저해상도 프록시 (301줄) |
| `ever/frontend/types/physics.ts` | Particle, ClothParams 타입 정의 |

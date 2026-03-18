# E-VER SDK 기획 검토 아카이브 (2026-03-18)

> 본 문서는 E-VER SDK 기획 재정의 과정에서 논의된 모든 기술 검토, 결정, 폐기 사항을 기록한다.
> plan.md/task.md는 실행 계획만 담고, 본 문서는 **왜 그런 결정이 나왔는지**의 맥락을 보존한다.

---

## 1. 서비스 재정의: E-VER = SDK

### 기존 기획 대비 변경 9건

| # | 항목 | 기존 | 변경 | 이유 |
|---|---|---|---|---|
| 1 | E-VER 성격 | 독립 웹앱 | SDK (외부 쇼핑몰 임베드) | 비즈니스 모델 재정의 |
| 2 | FitEvaluation | P0 | P3 (구현 안 함) | SDK에서 불필요 |
| 3 | 런타임 물리 | P3 | P0 | 시착 몰입감 핵심 |
| 4 | SDK 모듈화 | P3 | P0 | 임베드 필수 |
| 5 | Depth/Occlusion/Lighting | P2 | P0 | AR 품질 기본 요소 |
| 6 | 렌더링 | 아바타 화면 표시 | AR 오버레이 전용 (아바타 비표시) | 카메라 피드 위 의류만 표시 |
| 7 | 카탈로그 | 포함 | 삭제 | SDK이므로 쇼핑몰이 소유 |
| 8 | 회원 시스템 | 포함 | 삭제 | SDK이므로 쇼핑몰이 소유 |
| 9 | 대시보드 | 포함 | 삭제 | SDK이므로 쇼핑몰이 소유 |

---

## 2. D1 리깅 모델 확정: SAM3DBody MHR 126본

### 검토 과정

`docs/archive/rigged_avatar.glb`와 `docs/archive/trellis2_output.glb`를 바이너리 파싱하여 실물 사양 확인.

### rigged_avatar.glb (SAM3DBody 출력)

| 항목 | 값 |
|---|---|
| 파일 크기 | 35.6MB |
| Generator | Blender 4.2.57 |
| 정점 | 19,455 |
| 관절 | 126 |
| 스킨 | 1 (body_world) |
| JOINTS_0 + WEIGHTS_0 | 있음 (리깅 완전체) |
| 머티리얼 | 0개 |
| 애니메이션 | 0개 |
| 모프 타겟 | **0개** |
| 상태 | T-Pose |

### trellis2_output.glb (TRELLIS.2 출력)

| 항목 | 값 |
|---|---|
| 파일 크기 | 19.2MB |
| Generator | trimesh |
| 정점 | 272,080 |
| 스킨 | **0** (리깅 없음) |
| 용도 | 순수 지오메트리 메쉬 — 시착 직접 사용 불가, 별도 리깅 필수 |

### MHR 126본 구성

- **의류 구동용 핵심 ~20본**: root, c_spine0~3, c_neck, c_head, l/r_clavicle, l/r_uparm, l/r_lowarm, l/r_wrist, l/r_upleg, l/r_lowleg, l/r_foot
- **twist/correction 본 44개**: 팔/몸통 회전 시 의류 자연스러운 변형에 필수
- **finger 본 30개**: 향후 확장
- **face 본 14개**: 향후 확장

### 확정 결정

| 결정 | 내용 | 근거 |
|---|---|---|
| MHR 126본 전체 유지 | twist/face 포함 전부 보존 | twist 없으면 팔 회전 시 의류 변형 부자연스러움 |
| 최적화 안 함 | 35MB 그대로, 메쉬 데시메이션 안 함 | visible=false(GPU 0), 126본 갱신 < 0.1ms/frame, IndexedDB 캐시 |
| @pixiv/three-vrm 불필요 | VRM 변환 없이 MHR 직접 사용 | VRM 13본 한계, MHR이 이미 완전한 리깅 |
| VRM body_presets 12종 폐기 | 정적 프리셋 대신 SAM3DBody 개인화 | 12개 이산 체형으로는 연속 체형 커버 불가 |

### 폐기된 대안

- **VRM 변환**: MHR → VRM 변환 시 126본 → 13본으로 축소되어 의류 변형 품질 저하
- **twist 본 제거**: 제거 시 팔 회전에서 의류가 비정상적으로 꼬임
- **메쉬 데시메이션**: avatar visible=false이므로 GPU 비용 0, 최적화 불필요

---

## 3. P0 기술 스택 확정

### 기능별 기술 선정

| Feature | 기술 | 추가 의존성 | 선정 근거 |
|---|---|---|---|
| AR Overlay | VideoTexture 배경 + 투명 Scene | 없음 (Three.js 내장) | 카메라 피드 위 3D 렌더링의 가장 단순한 방법 |
| Depth | onnxruntime-web (WebGPU→WASM 폴백) + Depth Anything V2 Small | onnxruntime-web ^1.20 | WASM ~8.9초 로딩, 3~5fps 비동기 추론 |
| Occlusion P0 | MediaPipe segmentationMask | 없음 | 이미 비전 파이프라인에서 사용 중 |
| Occlusion P1 | + Depth map 합성 | (위와 동일) | 후드/레이어드 등 복잡 가림 대응 |
| Lighting | 4분할 luma gradient 자체 구현 | 없음 (luma-utils 확장) | WebXR Light Estimation 미사용 |
| Cloth P0 | SkinnedMesh LBS + Normal Map Animation | 없음 | P0 LBS + P1 Normal Map 조합이 MVP 최소 품질 |
| Cloth P1 | + Spring 보정 (소매/밑단) | 자체 구현 | 포즈 속도 기반 관성 표현 |
| Skeleton | SAM3DBody MHR 126본 직접 사용 | 없음 | D1 확정 |
| Asset Loading | GLTFLoader + DRACOLoader (drei 내장) | 없음 | 이미 프로젝트에 포함 |

### WebXR Light Estimation 미사용 이유

- WebXR AR 세션(immersive-ar)이 필수 → 카메라를 WebXR이 독점
- 현재 파이프라인은 getUserMedia() + MediaPipe로 카메라 사용 중 → 공존 불가
- Chrome Android만 지원, 데스크톱/iOS 미지원
- 대안: 4분할 luma gradient로 자체 구현 (기존 luma-utils.ts 확장)

### 추가 설치 패키지

**onnxruntime-web ^1.20** — 유일한 신규 의존성.
- HandLandmarker: @mediapipe/tasks-vision에 이미 포함 (F5용)
- Three.js 0.183.2, R3F 9.5.0, drei 10.7.7: 이미 설치됨
- GLTFLoader, DRACOLoader: drei 내장

---

## 4. PoseMapper 매핑 (MediaPipe → MHR)

### 매핑 테이블

| MediaPipe 랜드마크 | MHR 본 | 용도 |
|---|---|---|
| 23+24 중점 (양 힙) | root | 전체 위치 기준 |
| 11+12 중점 (양 어깨) | c_spine0~3 | 상체 기울기 |
| 11 L shoulder | l_clavicle / l_uparm | 왼팔 상단 |
| 13 L elbow | l_lowarm | 왼팔 하단 |
| 15 L wrist | l_wrist | 왼손목 |
| 23 L hip | l_upleg | 왼다리 상단 |
| 25 L knee | l_lowleg | 왼다리 하단 |
| 0 nose → head 방향 | c_head | 머리 방향 |
| (우측 대칭) | r_* | 오른쪽 동일 |

### 기존 VRM 매핑과의 차이

| VRM Humanoid 본 | MHR 본 | 비고 |
|---|---|---|
| hips | root | 이름만 다름 |
| spine | c_spine0 | MHR은 spine 4분할 |
| chest | c_spine2 | |
| neck | c_neck | |
| upperArm_L | l_uparm | |
| lowerArm_L | l_lowarm | |
| hand_L | l_wrist | MHR은 wrist 이후 finger 분기 |
| upperLeg_L | l_upleg | |
| lowerLeg_L | l_lowleg | |
| foot_L | l_foot | |

---

## 5. 렌더링 파이프라인 아키텍처

```
getUserMedia (카메라 피드)
  │
  ├─→ MediaPipe Pose (landmarks + segmentationMask)
  │     ├─→ QualityGate (5-check)
  │     ├─→ BodyMeasurement (18+α 필드)
  │     └─→ PoseMapper (MediaPipe → MHR 126본 quaternion)
  │
  ├─→ [GB-1] Depth Anything V2 (ONNX, Web Worker, 3~5fps)
  │
  └─→ Three.js / R3F Scene
        ├─ Layer 0: VideoTexture 배경 quad (카메라 피드)
        ├─ Layer 1: SkinnedMesh 의류 (MHR skeleton, 사이즈 매칭된 GLB)
        ├─ Layer 2: Occlusion mask (segmentationMask → alpha)
        ├─ [GB-3] Lighting: 4분할 luma → DirectionalLight
        ├─ [GB-4] Normal Map Animation (포즈 기반 의류 주름)
        ├─ [G1-2] Canvas 2D 중간층 (skin inpainting)
        └─ Output: 합성 프레임
```

---

## 6. 신체 아바타 구체화 검토

### 검토된 경로 4가지

#### 경로 A: SAM3DBody 단독 (서버 의존)

- 전신 사진 → SAM3DBody → 개인화 GLB (8~15초, A100)
- 장점: 최고 정확도 (~5mm), 3D 체표면 형상
- 단점: GPU 서버 필수, 사진 업로드 UX, 의류 영향 (두꺼운 옷 → 체형 과대 추정)
- 일반화 리스크: 45-dim PCA → 극단 체형이 평균으로 수렴

#### 경로 B: 비전 파이프라인 본 스케일링 (폐기)

- 비전 측정값 → MHR 스켈레톤 본 position/scale 조정
- **폐기 사유**:
  - skinning weight가 원본 비율 기준 → 관절 부근 메쉬 찢어짐
  - inverseBindMatrix 불일치 → 전체 위치 오프셋
  - twist 본 44개가 원본 비율에 튜닝 → 스케일 시 오작동
  - 비균일 스케일이 LBS Candy-Wrapper 약점 증폭
- **핵심 교훈**: 의류 메쉬는 특정 기준 체형에 맞춰 모델링된 고정 지오메트리. 본 스케일로 체형을 바꾸면 의류 메쉬가 깨진다.

#### 경로 C: 프리셋 12체형 선택 (폐기)

- 12개 정적 VRM 프리셋 중 가장 가까운 선택
- 폐기 사유: 12개 이산 체형으로 연속 체형 커버 불가, VRM → MHR 전환으로 재작업 필요

#### 경로 D: Two-Phase 하이브리드 (채택)

Phase 1 (즉시):
- 카메라 → 비전 파이프라인 (이미 구현, 501건 테스트)
- 18+α 측정 필드 → 사이즈 매칭 → 해당 사이즈 의류 GLB 로드
- MHR 스켈레톤에 bind(), 포즈 회전만 구동
- 사용자 즉시 피팅 결과 확인

Phase 2 (10~30초 후, 선택적):
- 백그라운드에서 SAM3DBody API 호출 (최적 프레임 자동 선택)
- 교차 검증: 비전 측정값 vs SAM3DBody 부위별 비교
  - 편차 < 5%: SAM3DBody 채택 (3D 깊이 정보 활용)
  - 편차 5~15%: 해당 부위만 비전 값으로 교체
  - 편차 > 15%: Phase 1 유지 (일반화 과다 판단)
- 사이즈 재판정 → 필요 시 새 GLB 교체 (smooth transition 0.5초)
- IndexedDB 캐시 → 재방문 시 즉시 Phase 2

서버 불가용 시:
- Phase 1 그대로 유지 — SAM3DBody는 enhancement, not requirement

### SAM3DBody 상세 분석

#### 모델 정보

| 항목 | 값 |
|---|---|
| 모델 | facebook/sam-3d-body-dinov3 (Meta HMR 기반) |
| 본체 | MHR (Momentum Human Rig) — SMPL과 다른 독자 파라메트릭 모델 |
| shape_params | 45차원 |
| 학습 데이터 | ~8백만 장 (옷 입은 사진, 다양한 포즈/의류) |
| 추론 시간 | 8~15초 (A100), 총 30~50초 (Blender 포함) |
| VRAM | 16GB 최소, 24GB 권장 |
| 벤치마크 | 3DPW 54.8mm MPJPE |
| 체형 정확도 | ~5mm |

#### MHR vs SMPL 비교

| | SMPL | MHR |
|---|---|---|
| 스켈레톤-표면 관계 | 얽혀 있음 (coupled) | **분리됨 (decoupled)** |
| 본 수 | 24본 / 55본 (SMPL-X) | 126본 |
| shape_params | 10차원 (β) | 45차원 |
| 리타겟 | 체형 변경 시 스키닝 재계산 필요 | 스켈레톤 교체만으로 가능 |
| 의류 호환 | 별도 변환 필요 | 동일 아마추어로 직접 바인딩 |

#### SAM3DBody가 하는 것 (수정 후 역할)

본 스케일링 입력이 **아니라**:
1. **정확한 관절 위치** → 의류 어깨선/허리선 정렬 기준
2. **체표면 3D 형상** → 가슴 두께, 허리 깊이 등 → 사이즈 매칭 정확도 향상
3. **체형 분류** → 같은 L이라도 핏 타입 구분
4. **shape_params 캐시** → 재방문 시 재생성 없이 즉시 사용

#### SAM3DBody 의류 영향

| 의류 상태 | 체형 추정 정확도 | 대응 |
|---|---|---|
| 타이트한 옷 | 좋음 (~5mm) | 최적 입력 |
| 일반 캐주얼 | 보통 | 교차 검증으로 보정 |
| 헐렁한/두꺼운 옷 | 나쁨 (수cm 과대) | 비전 측정값 우선 (vision_override) |
| 패딩/코트 | 매우 나쁨 | Phase 1 유지 |

#### SAM3DBody 일반화 리스크

45-dim PCA 공간은 평균 체형으로 수렴하는 경향:
- 어깨 매우 넓은 역삼각 → 어깨 좁아지고 허리 넓어짐
- 팔이 유난히 긴 사람 → 평균 팔 비율로 회귀
- 하체 비만 → 전체적으로 약간 큰 체형으로 평활화

대응: 부위별 교차 검증으로 일반화된 부위만 비전 값으로 교체.

### SAM3DBody 데이터 흐름

```
입력: 전신 사진 1장 (정면, 서 있는 자세, 좋은 조명)
  │
  ▼
[Phase 1] SAM 3D Body 추론 (8~15초, A100)
  estimator.process_one_image(img)
  출력: shape_params(45차원), pred_vertices, body_pose_params, pred_keypoints_3d
  │
  ▼
[Phase 2] MHR T-Pose 생성 (TorchScript)
  mhr_model(shape_params, zero_pose, zero_expression)
  → 개인화된 T-Pose 정점 생성
  │
  ▼
[Phase 3] LOD FBX 매칭 + 정점 오버라이드
  T-Pose 정점 수 ↔ LOD FBX(lod0~lod6) 프로빙
  일치 LOD 선택 / 불일치 → 비개인화 폴백(기본 FBX 형상 유지)
  │
  ▼
[Phase 4] Blender 4.2 헤드리스 GLB 익스포트
  FBX 임포트(아마추어 + 스키닝 웨이트 보존) → 정점 오버라이드 → GLB
  │
  ▼
[Phase 5] 스키닝 검증 (pygltflib)
  skins/joints/weights 유효성 검증 / 실패 → avatar_unverified.glb
  │
  ▼
출력: rigged_avatar.glb (50~200KB, MHR 스켈레톤 + 스키닝)
```

폴백 전략:
| 상황 | 처리 |
|---|---|
| 인물 미검출 | 에러: "No person detected" |
| MHR NaN/Inf 출력 | 에러: "Try a different photo" |
| FBX 정점 수 불일치 | 비개인화 기본 FBX로 리깅 GLB |
| Blender 스키닝 검증 실패 | avatar_unverified.glb |
| Blender 완전 실패 | trimesh 기반 비리깅 GLB |

---

## 7. 의류 에셋 사이즈별 구체화

### 문제 인식

의류 사이즈 간 실측 증가량이 **비균일** — 선형 스케일링으로 재현 불가.

### 실측 사이즈 차트 (맨투맨 예시)

| 사이즈 | 총장 (cm) | 어깨너비 (cm) | 가슴단면 (cm) | 소매길이 (cm) |
|--------|----------|-------------|-------------|-------------|
| S | 69 | 46.5 | 52 | 61 |
| M | 71 | 48.5 | 54.5 | 63 |
| L | 72.5 | 50 | 57 | 64 |
| XL | 74 | 51.5 | 59.5 | 65 |
| 2XL | 75.5 | 53 | 62 | 66 |
| 3XL | 75.5 | 54.5 | 64.5 | 66 |

### 사이즈 간 증가량 분석

| 구간 | 총장 | 어깨너비 | 가슴단면 | 소매길이 |
|------|------|---------|---------|---------|
| S→M | +2 | +2 | +2.5 | +2 |
| M→L | +1.5 | +1.5 | +2.5 | +1 |
| L→XL | +1.5 | +1.5 | +2.5 | +1 |
| XL→2XL | +1.5 | +1.5 | +2.5 | +1 |
| 2XL→3XL | **0** | +1.5 | +2.5 | **0** |

관찰:
- 가슴단면만 균일 (+2.5cm/사이즈)
- 총장: S→M +2, 이후 +1.5, **3XL=2XL (75.5cm 동일)**
- 소매길이: S→M +2, 이후 +1, **3XL=2XL (66cm 동일)**
- 어깨너비: S→M +2, 이후 +1.5 (비교적 균일)

### 결론: 사이즈별 독립 GLB 필수

의류 1벌당 최대 6종(S~3XL) GLB가 필요:
```
sweatshirt_A/
  ├── sweatshirt_A_S.glb
  ├── sweatshirt_A_M.glb
  ├── sweatshirt_A_L.glb
  ├── sweatshirt_A_XL.glb
  ├── sweatshirt_A_2XL.glb
  └── sweatshirt_A_3XL.glb
```

### 의류 에셋 생성 파이프라인

```
[Step 1] TRELLIS.2
  의류 T-Pose 이미지 → 기준 3D 메쉬 (M 사이즈)

[Step 2] Blender 자동화
  기준 메쉬(M) + 사이즈 차트 입력
  │
  ├─ 부위별 Vertex Group 분리 (어깨/가슴/밑단/소매)
  ├─ 부위별 비균일 변형 (Lattice Modifier 또는 ShapeKey)
  │   가슴단면 +2.5 → 가슴 부위 정점만 좌우 확장
  │   총장 +1.5 → 밑단 정점만 아래로 이동
  │   소매길이 +1 → 소매단 정점만 팔 방향 연장
  │   어깨너비 +1.5 → 어깨선 정점만 좌우 이동
  ├─ MHR 아마추어 기준 리깅 (본 가중치 전이)
  └─ 사이즈별 GLB 익스포트 + 스키닝 검증

[Step 3] DB 등록
  garment_sizes 테이블:
    garment_id, size_label, total_length_cm, shoulder_width_cm,
    chest_width_cm, sleeve_length_cm, model_url
```

### 핏 타입 처리 (기존 설계 대비 변경)

| 항목 | 기존 (CLOTH_SIMULATION.md) | 변경 |
|---|---|---|
| 핏 대응 | slim/regular/oversize 3종 메쉬 | 사이즈별(S~3XL) 독립 GLB |
| 본 스케일링 | boneInfluenceRadius로 밀착/헐렁 근사 | **본 스케일 안 함**, 사이즈 매칭으로 대체 |
| MVP 스코프 | regular만, slim/oversize는 본 스케일링 | 사이즈 차트 기반 매칭 |

boneInfluenceRadius는 같은 사이즈 내에서 의류 특성(슬림핏 vs 오버핏) 표현용으로 유지.

---

## 8. 기존 설계 대비 전체 변경 사항

### 스켈레톤/아바타

| 항목 | 기존 (CLOTH_SIMULATION.md) | 변경 |
|---|---|---|
| 스켈레톤 | VRM Humanoid 13본 | MHR 126본 |
| 아바타 소스 | 정적 프리셋 12종 VRM | SAM3DBody 개인화 + 비전 하이브리드 |
| 체형 매칭 | 수동 입력 → 프리셋 선택 | 비전 실시간 측정 + SAM3D 보강 |
| 본 이름 | hips, spine, chest, upperArm_L ... | root, c_spine0~3, l_uparm ... |
| VRM 라이브러리 | @pixiv/three-vrm | 불필요 |
| 본 조작 | rotation + scale | **rotation만** |

### 의류

| 항목 | 기존 | 변경 |
|---|---|---|
| 사이즈 대응 | FitType 3종 (본 스케일링 근사) | 사이즈별(S~3XL) 독립 GLB |
| 리깅 기준 | VRM 아마추어 | MHR 아마추어 (rigged_avatar.glb) |
| 에셋 생성 | 수동 | TRELLIS.2 → Blender 자동화 |
| 메타데이터 | FitType 라벨 | garment_sizes 테이블 (부위별 실측 cm) |

### 런타임

| 항목 | 기존 | 변경 |
|---|---|---|
| 사이즈 선택 | FitType 3종 | DB 실측 기반 S~3XL 부위별 매칭 |
| 본 스케일링 | 체형 근사용 사용 | **사용 안 함** (rotation만) |
| 서버 의존 | 없음 | 선택적 (SAM3DBody) |
| 캐시 | 없음 | IndexedDB (아바타 shape_params + 의류 GLB) |
| UX | 로딩 후 표시 | Phase 1 즉시 + Phase 2 업그레이드 |

---

## 9. F1~F6 기능 요청 상세

### F1: T-pose 캡처

- 목적: 기준 체형을 저장하여 반복 피팅 시 재측정 생략
- 기술: MediaPipe T-pose 감지 + IndexedDB 저장
- 게이트: G1-1
- 아키텍처 영향: 기준 체형 캐시 레이어

### F2: 피부 인페인팅

- 목적: 긴팔 의류 → 반팔 의류 전환 시 노출되는 팔 영역을 피부색으로 채움
- 기술: Canvas 2D 중간층, 피부색 추출 + gaussian blur
- 게이트: G1-2
- **아키텍처 영향**: 컴포지팅 파이프라인에 Canvas 2D 레이어 삽입 (가장 큰 아키텍처 변경)

### F3: 부위 세그먼트

- 목적: crop top 등 짧은 의류의 가림 범위를 정확히 분리
- 기술: garment metadata (total_length_cm, sleeve_length_cm) 기반 body part 가림
- 게이트: GR-2
- 아키텍처 영향: garment_sizes 테이블 의존 (이미 필요)

### F4: 상반신 피팅

- 목적: 하반신이 카메라에 안 보여도 상반신 의류 피팅 가능
- 기술: QualityGate에 `full_body` | `upper_body` 모드 분기
- 게이트: GR-1
- 아키텍처 영향: 기존 QualityGate 5-check 확장

### F5: 모션 컨트롤

- 목적: 손 제스처로 의류 회전, 확대/축소
- 기술: HandLandmarker (이미 @mediapipe/tasks-vision에 포함) + 제스처 인식
- 게이트: G1-3
- 아키텍처 영향: 입력 레이어 추가

### F6: 플레이그라운드 UI

- 목적: /fit-test 내 사이드 패널 (의류 리스트, 모션 컨트롤 토글, 디버그)
- 기술: React 컴포넌트
- 게이트: G1-4
- 아키텍처 영향: /fit-test 레이아웃 변경

### F1~F6 상호작용 매트릭스

| | F1 | F2 | F3 | F4 | F5 | F6 |
|---|---|---|---|---|---|---|
| F1 | - | T-pose 기준으로 피부 영역 결정 | - | T-pose = full body 필수 | - | T-pose 캡처 UI |
| F2 | | - | 가림 범위가 인페인팅 영역 결정 | 상반신만일 때 인페인팅 범위 변경 | - | - |
| F3 | | | - | 상반신 모드에서 세그먼트 로직 변경 | - | - |
| F4 | | | | - | 상반신 모드에서 하반신 제스처 불가 | 모드 토글 UI |
| F5 | | | | | - | 제스처 피드백 UI |
| F6 | | | | | | - |

---

## 10. 정확도의 두 축: 어디까지 챙길 수 있는가

### 축 1: 신체 정확도

| 방법 | 정확도 | 한계 |
|---|---|---|
| 비전 실루엣 (silhouette_bmi) | ±2~5cm | 2D 실루엣, 깊이 방향 없음, 옷 영향 |
| 비전 실루엣+깊이 (silhouette_depth) | ±1~2cm | Depth Anything V2 정확도 의존 |
| 사용자 입력 (user_input) | ±5cm+ | 자기 신고 부정확 |
| SAM3DBody | ~5mm (타이트한 옷) | 의류 영향, PCA 일반화 |
| 비전 + SAM3DBody 하이브리드 | ~5mm ~ ±2cm | 교차 검증 임계값 튜닝 필요 |

### 축 2: 의류 정확도

| 방법 | 정확도 | 한계 |
|---|---|---|
| 본 스케일링 | **부정확** (폐기) | 관절 변형, skinning weight 불일치 |
| FitType 3종 | ±1~2사이즈 오차 | 3단계만으로 S~3XL 커버 불가 |
| 사이즈별 GLB | **정확** (실측 기반) | 사이즈당 GLB 필요 → 에셋 파이프라인 의존 |

### 정확도를 결정하는 진짜 병목

```
신체 측정 정확도 → 사이즈 매칭 정확도 → 의류 피팅 정확도

비전 ±2cm    + 사이즈 간격 2~2.5cm = 매칭 오차 가능
SAM3D ~5mm   + 사이즈 간격 2~2.5cm = 거의 정확한 매칭

→ 사이즈 간격(2~2.5cm)이 충분히 세밀하므로
  신체 측정이 ±1cm 이내면 올바른 사이즈 선택 가능
  비전 단독(±2cm)에서도 대부분 맞고, SAM3D 보강 시 거의 확실
```

---

## 11. 미해결 사항

| # | 항목 | 카테고리 | 우선순위 |
|---|---|---|---|
| 1 | ~~Blender 사이즈 변형 자동화~~ → **§15-9 Lattice Modifier 확정** | 의류 에셋 | **완료** |
| 11 | ~~의류 3D 에셋 생성 모델~~ → **§15 완성 파이프라인 확정** | 의류 에셋 | **완료** |
| 2 | ~~사이즈 매칭 알고리즘~~ → **§13 설계 완료**, 2~3단계 실측 필요 → §16 참조 | 런타임 | **설계 완료** |
| 3 | ~~교차 검증 임계값~~ → 1차 설계 완료 (<6cm/6~12cm/>12cm), 실측 후 재계산 → §16 참조 | 신체 | **설계 완료** |
| 4 | ~~SAM3DBody 좌표 변환~~ → height_cm 기준 스케일 확정 | 신체 | **설계 완료** |
| 5 | ~~기준 본 거리~~ → SAM3D 출력에서 동적 추출 확정 | 신체 | **설계 완료** |
| 6 | ~~MHR 아마추어 검증~~ → 검증 항목 정의 완료, 첫 의류 GLB 테스트 시 실행 | 의류 에셋 | **설계 완료** |
| 7 | ~~GLB 교체 UX~~ → Cross-fade 0.3초 확정 | UX | **설계 완료** |
| 8 | ~~3XL=2XL 예외~~ → §13-7 + 메타데이터 플래그 확정 | 의류 에셋 | **설계 완료** |
| 9 | ~~최적 프레임 선택~~ → QG PASS + confidence + 정면 정렬 확정 | 신체 | **설계 완료** |
| 10 | ~~Phase 1→2 전환~~ → Cross-fade + 토스트 확정 | UX | **설계 완료** |

---

## 13. 사이즈 매칭 알고리즘 상세 설계

> 미해결 사항 #2 상세화. 사이즈 차트 기반 역산(1단계)까지 완료, 측정 노이즈 실측(2단계) 및 사용자 피드백(3단계)은 미완.

### 13-1. 수치 근거 상태 선언

이전 논의에서 제안된 허용 오차(±1cm, ±2cm)와 가중치(0.40/0.30/0.20/0.10)는 **경험적 근거 없는 초기 추정치**였음.

수치를 확정하기 위한 3단계 캘리브레이션:
1. **1단계: 사이즈 차트 역산** — 인접 사이즈 간격에서 허용 오차 상한 도출 ← **완료**
2. **2단계: 측정 노이즈 실측** — 동일인 반복 측정으로 부위별 표준편차 산출 → 가중치 최적화
3. **3단계: 사용자 피드백** — 추천 사이즈 vs 실제 선호 사이즈 비교 → 회귀 분석 보정

### 13-2. 1단계: 사이즈 차트 역산 결과

#### 원리

인접 사이즈를 올바르게 구분하려면: **측정 오차 < 최소 간격 / 2**

#### 허용 오차 상한 도출

§7의 실측 사이즈 차트(맨투맨 S~3XL) 기반:

| 부위 | 인접 사이즈 간격 | 최소 간격 | 허용 오차 상한 (= min_gap/2) | 이전 추정 | 판정 |
|------|-----------------|----------|---------------------------|----------|------|
| 어깨너비 | +2, +1.5, +1.5, +1.5, +1.5 | 1.5cm | **±0.75cm** | ±1cm | 이전 추정 느슨 (오분류 가능) |
| 가슴단면 | +2.5 균일 | 2.5cm | **±1.25cm** | ±2cm | 이전 추정 느슨 |
| 소매길이 | +2, +1, +1, +1, 0 | 1.0cm* | **±0.5cm** | 미정의 | 매우 좁음 |
| 총장 | +2, +1.5, +1.5, +1.5, 0 | 1.5cm* | **±0.75cm** | 미정의 | 좁음 |

*소매길이/총장의 2XL→3XL 간격 = 0cm (동일값) → 이 구간은 해당 부위로 구분 불가, 어깨+가슴으로만 판별.

#### 사이즈 구분력 분석

| 부위 | 전체 범위 (S~3XL) | 사이즈 수 | 평균 구분력 (cm/사이즈) |
|------|------------------|----------|----------------------|
| 어깨너비 | 46.5 → 54.5 = 8.0cm | 5구간 | 1.6 |
| 가슴단면 | 52 → 64.5 = 12.5cm | 5구간 | 2.5 |
| 소매길이 | 61 → 66 = 5.0cm | 5구간 | 1.0 |
| 총장 | 69 → 75.5 = 6.5cm | 5구간 | 1.3 |

**가슴단면의 구분력이 가장 높다** (2.5cm/사이즈, 균일). 어깨는 그 다음(1.6cm).

#### 신체 측정 → 의류 실측 매핑 신뢰도

| 의류 부위 | 대응 신체 측정 | 매핑 방식 | 매핑 신뢰도 |
|----------|-------------|----------|-----------|
| 어깨너비 | shoulder_width_cm | 직접 대응 (1:1) | **높음** — 관절 기반 측정 |
| 가슴단면 | chest_width_cm (확장 필드) | 직접 대응 (정면 실루엣 반폭) | **중상** — 실루엣 품질 의존 |
| | chest_circumference_cm ÷ 2 | 간접 (타원 근사 후 반분) | 중 — 체형 보정 필요 |
| 소매길이 | arm_length_cm | 간접 (시작점 차이: 어깨 솔기선 vs 겨드랑이) | **낮음** — 오프셋 보정 필요, 팔 구부림 노이즈 |
| 총장 | torso_length_cm + 의류별 오프셋 | 간접 (의류 종류별 헴 위치 변동) | **낮음** — 크롭/일반/롱 별로 오프셋 다름 |

### 13-3. 수정 가중치 (1차)

측정 노이즈 실측 전이므로, **구분력 × 매핑 신뢰도** 기준 정성 배분:

| 부위 | 이전 추정 | 수정 (1차) | 근거 |
|------|----------|-----------|------|
| 어깨너비 | 0.40 | **0.35** | 구분력 중(1.6), 매핑 신뢰도 높음, 허용 오차 ±0.75 좁음 |
| 가슴단면 | 0.30 | **0.35** | 구분력 최고(2.5), 매핑 신뢰도 중상, 허용 오차 ±1.25 가장 넓음 |
| 소매길이 | 0.20 | **0.15** | 구분력 낮음(1.0), 매핑 신뢰도 낮음, 허용 오차 ±0.5 매우 좁음 |
| 총장 | 0.10 | **0.15** | 구분력 중하(1.3), 매핑 신뢰도 낮음, 보조 변수 |

2단계(노이즈 실측) 후 최적화 공식: **w_i ∝ 구분력_i / σ_i²** (σ = 측정 표준편차)

### 13-4. 사이즈 매칭 알고리즘 명세

```
입력:
  measured = { shoulder, chest, sleeve, length }  // 비전 측정값 (cm)
  garment_sizes = [S, M, L, XL, 2XL, 3XL]        // DB에서 조회
  weights = { shoulder: 0.35, chest: 0.35, sleeve: 0.15, length: 0.15 }

각 사이즈 s에 대해:
  score(s) = Σ w_i × penalty(measured_i - garment_i(s))

  penalty(diff):
    |diff| ≤ tolerance_i  → 0               // 허용 범위 내
    diff > tolerance_i    → (diff - tol)²    // 너무 큼 (의류가 작음)
    diff < -tolerance_i   → 1.5 × (|diff| - tol)²  // 너무 작음 (의류가 큼) — 비대칭

  비대칭 근거: "빡빡한 핏"이 "헐렁한 핏"보다 UX에 더 나쁨

추천 사이즈 = argmin score(s)

보조 판정:
  - 1위와 2위 score 차이 < 0.1 → "M~L 사이" 식의 between-size 안내
  - 측정 confidence < 0.7 → 가중치를 균등(0.25)으로 평활화
```

### 13-5. 의류 종류별 매핑 보정

#### 상의 (맨투맨, 티셔츠, 후드 등)

| 의류 부위 | 신체 부위 | 보정 |
|----------|----------|------|
| 어깨너비 | shoulder_width_cm | 직접 비교 + 여유분(핏 타입별) |
| 가슴단면 | chest_width_cm | 직접 비교 + 여유분 |
| 소매길이 | arm_length_cm | 시작점 오프셋 보정 필요 (TODO: 오프셋 실측) |
| 총장 | torso_length_cm | 의류 카테고리별 헴 오프셋 (TODO: 카테고리 분류) |

#### 여유분 (ease allowance)

| 핏 타입 | 어깨 | 가슴 (편측) | 출처 |
|--------|------|-----------|------|
| slim | +0.5~1cm | +1~1.5cm | 패턴 교과서 일반론 (미검증) |
| regular | +1~2cm | +2~3cm | 패턴 교과서 일반론 (미검증) |
| oversize | +2~4cm | +3.5~5cm | 패턴 교과서 일반론 (미검증) |

> ⚠ 여유분은 브랜드/소재/디자인별로 크게 다름. 현재 값은 초기 추정. 실제로는 garment_sizes 테이블에 실측값이 있으므로, 여유분을 "역산"할 필요 없이 **의류 실측 vs 신체 실측을 직접 비교**하는 것이 더 정확.

### 13-6. 하의 매칭 설계 (GAP 분석)

#### 하의 필요 부위

| 의류 부위 | 대응 신체 측정 | 현재 비전 파이프라인 | 상태 |
|----------|-------------|-----------------|------|
| 허리단면 | waist_width_cm / waist_circumference_cm | ✅ 있음 | OK |
| 힙단면 | hip_width_cm / hip_circumference_cm | ✅ 있음 | OK |
| 허벅지단면 | thigh_circumference_cm | ❌ **없음** | GAP |
| 인심(inseam) | inseam_left/right_cm | ✅ 있음 | OK |
| 밑위(rise) | rise_cm | ❌ **없음** | GAP |

#### GAP 해소 방안

| 부위 | 방안 | 복잡도 |
|------|------|--------|
| 허벅지 둘레 | 실루엣 너비 기반 추정 (hip→knee 중간점 실루엣) | 중 — 비전 파이프라인 확장 필요 |
| 밑위 | landmark 기반 추정 (hip center → crotch point) | 높 — MediaPipe에 crotch landmark 없음, 실루엣 분석 필요 |
| 대안 | SAM3DBody 3D 메쉬에서 추출 (Phase 2) | 낮 — 서버 의존 |

하의 매칭 가중치 (초기 추정, 미검증):

| 부위 | 가중치 | 근거 |
|------|--------|------|
| 허리 | 0.35 | 착용감 핵심, 측정 비교적 안정 |
| 힙 | 0.30 | 착용 가능 여부 결정 |
| 허벅지 | 0.15 | GAP — 측정 불안정 예상 |
| 인심 | 0.15 | 길이 보조 변수 |
| 밑위 | 0.05 | GAP — 측정 정확도 매우 낮을 것 |

### 13-7. 2XL/3XL 동일값 예외 처리

총장(75.5cm)과 소매길이(66cm)가 2XL = 3XL:

```
if score(2XL) ≈ score(3XL):
  # 총장/소매 기여를 제거하고 어깨+가슴만으로 재판정
  re_score with weights = { shoulder: 0.50, chest: 0.50, sleeve: 0, length: 0 }
```

### 13-8. 다음 단계

- [ ] **2단계: 측정 노이즈 실측** — 비전 파이프라인으로 동일인 10회 반복 측정 → 부위별 σ 산출
- [ ] σ 기반 가중치 최적화: w_i ∝ 구분력_i / σ_i²
- [ ] σ > 허용 오차인 부위 식별 → 해당 부위 가중치 대폭 하향 또는 매칭 제외
- [ ] 여유분 역산 불필요 확인: 의류 실측 직접 비교 방식 검증
- [ ] 하의 GAP 부위(허벅지, 밑위) 비전 파이프라인 확장 범위 결정

---

## 15. 의류 3D 에셋 생성 모델 비교 검토

> 미해결 사항 #1 관련. TRELLIS.2, SAM 3D Objects, GarmentX, BAG 4종 비교.

### 15-1. 모델 가용성

| 모델 | 개발 | 코드 | 가중치 | 데모 | 라이선스 | 판정 |
|------|------|------|--------|------|---------|------|
| TRELLIS.2 | Microsoft | ✅ GitHub | ✅ HuggingFace | ✅ | MIT | **사용 가능** |
| SAM 3D Objects | Meta | ✅ GitHub | ✅ HuggingFace | ✅ | SAM License (상용가능) | **사용 가능** |
| GarmentX | Tencent+NUS | ❌ | ❌ | ❌ | — | **사용 불가** (논문만) |
| BAG | Tencent XR+CUHK | ❌ | ❌ | ❌ | — | **사용 불가** (논문만) |

GarmentX: 단일 레이어 오픈 구조 의류 + 봉제 패턴 출력 → 이상적이나 코드 미공개 (2025.04 논문).
BAG: SMPL-X body-conditioned 의류 생성 → MHR 비호환, 코드 미공개.

### 15-2. TRELLIS.2 vs SAM 3D Objects — 의류 에셋 관점

| 기준 | TRELLIS.2 | SAM 3D Objects |
|------|-----------|----------------|
| **파라미터** | 4B | 1.8B |
| **텍스처 출력** | PBR 4채널 (base color + roughness + metallic + alpha) | Color only (PBR 분해 없음) |
| **텍스처 해상도** | 최대 4096×4096 | ~1024×1024 |
| **Normal Map** | ❌ 미생성 | ❌ 미생성 |
| **오픈 서피스** | O-Voxel로 지원 | Closed manifold 전용 |
| **리토폴로지 후 재텍스처** | ✅ Retexture 파이프라인 내장 | ❌ 없음 |
| **추론 시간** | 3~60초 (해상도별, H100) | 4~8초 (H200) |
| **VRAM** | 24GB+ | 24~32GB |
| **직물 미세 질감** | 혼재 (블러 이슈 보고 GitHub #71) | 명시적 smoothing (Meta 인정) |
| **고주파 패턴** | 미검증 | drift/왜곡 보고 |
| **GLB 품질** | 양호 | 색감 빠짐 버그 (#75, nvdiffrast 필수) |

### 15-3. 직물 질감 평가

질감 품질 4계층 분석:

| 계층 | 내용 | TRELLIS.2 | SAM 3D Objects |
|------|------|-----------|----------------|
| L1 | 색상/패턴 (솔리드, 큰 프린트) | ✅ 커버 가능 | △ 저해상도, 색감 이슈 |
| L2 | 소재 느낌 (roughness 차이) | △ PBR roughness로 부분 표현 | ✗ PBR 없음 |
| L3 | 직물 미세 질감 (직조, 편직) | ✗ 어떤 모델도 불가 | ✗ smoothing |
| L4 | 표면 디테일 (주름, 스티칭) | ✗ normal map 없음 | ✗ normal map 없음 |

L3~L4 보강 방안:
- Blender 고폴리 → 저폴리 normal map 베이크
- FabricDiffusion (SIGGRAPH Asia 2024, CMU, 코드 공개) — 의류 사진 1장 → diffuse + normal + roughness + metallic 맵 생성
- 수동 Substance Painter 작업

### 15-4. 전략 선정

| 전략 | 메쉬 | 텍스처 | 장점 | 단점 |
|------|------|--------|------|------|
| A. TRELLIS.2 올인 | TRELLIS.2 | TRELLIS.2 PBR + Retexture | 단일 파이프라인 | 직물 미세 질감 부족, closed mesh 후처리 |
| B. TRELLIS.2 + 텍스처 보강 | TRELLIS.2 | TRELLIS.2 base + FabricDiffusion | 직물 느낌 향상 | 파이프라인 복잡도 ↑ |
| C. SAM3D Obj + 텍스처 보강 | SAM3D Obj | 별도 PBR | 빠른 추론 | PBR 미출력, closed mesh, 저해상도 |
| D. 수동 모델링 | Blender/CLO | 소재 라이브러리 | 최고 품질 | 스케일 불가 |

**현재 권장**: 전략 A(TRELLIS.2 올인)로 시작, 질감 부족 시 B로 확장.
SAM 3D Objects는 의류 텍스처 관점에서 TRELLIS.2 대비 이점 없음 (PBR 미출력, 저해상도, smoothing).

### 15-5. TRELLIS.2 메쉬 문제: 두께 + 뒷면 + Closed Mesh

#### 후면 텍스처

TRELLIS.2는 단일 이미지에서도 후면 텍스처를 생성하지만, 단일 이미지 특성상 후면 디자인/텍스처 품질이 낮음.
- P0: 있는 그대로 수용 (후면은 어차피 정면 AR 시착에서 비중 낮음)
- 추후: 뒤 사진 추가 입력 or TRELLIS.2 Retexture로 개선

#### 두께 + 관통

| 상황 | 문제 | 심각도 |
|------|------|--------|
| 정면 착용 | 없음 | ✅ |
| 팔 움직임 | 얇아서 신체 비침 | 중 |
| 측면/뒤 | 관통 | 높 |

해결: `Solidify (1~2mm) + DoubleSide Material`

#### Closed Mesh 자동 대응

TRELLIS.2가 closed mesh(봉투 형태)를 출력할 가능성 있음 → 파이프라인에 분기 필수.

```
TRELLIS.2 출력
  ↓ 자동 판별: boundary_edge_count == 0 ?
  │
  ├─ Open mesh (경계 있음) → Solidify만 적용
  │
  └─ Closed mesh (경계 없음) → 후처리:
       1. 법선 방향 기준 후면 폴리곤 식별
          (카메라 정면 기준 dot(normal, camera_dir) < 0인 면)
       2. 후면 폴리곤 삭제
       3. 경계 edge 정리
       4. Solidify 적용
```

Blender 자동화:
- `bm.edges` 순회, `edge.is_boundary` 카운트 → 0이면 closed
- 후면 삭제: 각 face의 normal과 (0,0,-1) 내적 > threshold → 삭제

### 15-6. 리토폴로지 자동화

TRELLIS.2 출력(~80K dense triangle) → AR용(3K~10K) 정리.

방법 적합성:

| 방법 | 의류 적합성 | 비고 |
|------|-----------|------|
| **InstantMeshes CLI** | ✅ 좋음 | `-b` 경계 정렬, 헤드리스, quad-dominant |
| QuadriFlow (Blender) | △ 보통 | non-manifold 실패 가능 |
| Decimate (Blender) | △ LOD용 | 토폴로지 개선 안 됨 |
| **Voxel Remesh** | ❌ **사용 금지** | 얇은 면 파괴 |

권장 파이프라인:
```
CuMesh (100K) → Decimate (50K) → InstantMeshes (-f 8000 -b -c 25)
  → xatlas UV 재생성 → 텍스처 베이크 (원본 → 새 UV)
```

UV는 리토폴로지에서 깨지므로 xatlas 재생성 후 원본 텍스처 베이크 필수.

### 15-7. 텍스처 보강 전략 — **P0.5로 후순위화**

> ⚠ 우선순위 재조정: 텍스처/질감 디테일은 **P0.5**로 격하.
> P0는 실측 기반 사이즈 매칭 + 실시간 렌더링 + 물리엔진(LBS + Spring)에 집중.

**P0 (현재)**: TRELLIS.2 기본 PBR 텍스처 (base color + roughness) 그대로 사용. Normal map 없이 진행.

**P0.5 (후순위)**: 텍스처 디테일 보강
- Normal map 생성: MatFuse (CVPR 2024, 코드 공개) 또는 Blender 고폴리→저폴리 베이크
- FabricDiffusion Stage 2: 미공개 상태 (2025.03 약속 후 미이행), 공개 시 재검토
- 미세 질감 (직조, 편직): 256×256 해상도 한계, 실용성 낮음

우선순위 전체 구조:

| 레벨 | 항목 |
|------|------|
| **P0** | 사이즈 매칭 + 실시간 LBS 렌더링 + Spring 물리보정 + 기본 PBR |
| **P0.5** | 텍스처 디테일 (normal map, roughness 보강, 미세 질감) |
| **P1** | Depth + Occlusion + Lighting |

### 15-8. MHR 자동 리깅

방법 적합성:

| 방법 | 의류 적합성 | GLB 내보내기 |
|------|-----------|------------|
| Automatic Weights | ❌ 얇은 오픈 메쉬에서 실패 (heat diffusion 볼륨 필요) | ✅ |
| **Weight Transfer** | ✅ **최적** — 기존 바디 가중치를 proximity 복사 | ✅ |
| Surface Deform | ✅ 좋음 | ❌ **불가** |

**확정: Weight Transfer (Data Transfer modifier, POLYINTERP_NEAREST)**

흐름:
```
rigged_avatar.glb (MHR 126본, 스키닝 완료)
  ↓ Data Transfer (POLYINTERP_NEAREST)
clothing_mesh (바디보다 1~5mm 바깥)
  ↓ 가중치 clean + normalize
  ↓ Armature modifier (ARMATURE_NAME)
clothing_rigged.glb
```

원리: 의류 각 정점 → 바디 표면 최근접점 → barycentric 보간으로 가중치 복사.

잠재 문제:
- 느슨한 부분 (후드, 치마 밑단): max_distance 설정으로 제한
- 어깨/겨드랑이 경계: MHR twist 본 44개가 완화
- 다층 의류: MVP 범위 외 (단일 의류)

### 15-9. 사이즈 변형 (M → S~3XL)

방법 적합성:

| 방법 | 부위별 비균일 변형 | 리깅 보존 | 자동화 |
|------|-----------------|----------|--------|
| **Lattice Modifier** | ✅ 격자 제어점별 | ✅ 적용 후 유지 | ✅ |
| Vertex Group + Transform | ✅ 정점 수준 | ✅ | △ (VG 할당 어려움) |
| Shape Key | ✅ 정점 수준 | △ | ❌ 수동 |

**확정: Lattice Modifier**

흐름:
```
M 사이즈 메쉬 (리깅 완료)
  ↓ Lattice 자동 생성 (바운딩 박스 기준 6×4×4)
  ↓ 영역 자동 매핑:
      상단 1/3 → 어깨, 중단 → 가슴, 좌우 끝 → 소매, 하단 → 밑단
  ↓ 사이즈 차트 Δ값으로 제어점 이동
  ↓ modifier 적용 → GLB 익스포트
  ↓ S, L, XL, 2XL, 3XL 반복
```

장점: 메쉬 구조 불변 → 리깅 가중치 그대로 유지, Blender Python 완전 자동화.

### 15-10. 완성 파이프라인 종합

```
[입력] 의류 정면 사진 1장 + 사이즈 차트 (JSON)

Step 1: TRELLIS.2 (이미지 → GLB, ~80K faces, PBR 4채널)

Step 2: CuMesh 리메시 (80K → 100K 균일화, remesh=True)

Step 3: Blender 후처리
  3-0. Closed mesh 판별 (boundary_edge == 0?)
       → closed면: 후면 폴리곤 삭제 → open mesh로 변환
  3-1. Solidify (1~2mm 두께 부여) → 관통 방지
  3-2. Decimate (100K → 50K)
  3-3. InstantMeshes CLI (-f 8000 -b) → quad-dominant 8K
  3-4. xatlas UV 재생성
  3-5. [P0] 기본 텍스처 베이크 (원본 PBR base color + roughness → 새 UV)
  3-6. [P0.5] Normal map 보강 (MatFuse 또는 고폴리 베이크) ← 후순위
  3-7. Normals 재계산

Step 4: MHR 리깅
  4-1. rigged_avatar.glb 임포트
  4-2. Weight Transfer (POLYINTERP_NEAREST)
  4-3. Clean + Normalize
  4-4. Armature parent (ARMATURE_NAME)

Step 5: 사이즈 변형
  5-1. Lattice 생성 (6×4×4)
  5-2. 사이즈 차트 Δ 적용
  5-3. 사이즈별 GLB 익스포트 (S~3XL, 최대 6개)

Step 6: 검증
  6-1. 스키닝 유효성 (joints/weights)
  6-2. 포즈 테스트 (T-pose, A-pose, 팔 구부림)
  6-3. Draco 압축 → 최종 GLB

[출력] sweatshirt_A_S.glb ~ sweatshirt_A_3XL.glb (각 < 2MB)
```

런타임 렌더링 설정:
- `material.side = THREE.DoubleSide` (양면 렌더링)
- P0: base color + roughness만 (normal map 없음)
- P0.5: normal map 추가 시 `material.normalMap` 설정

### 15-11. 미검증 사항 (실측 필요)

- [ ] TRELLIS.2로 맨투맨 정면 사진 → 3D 생성 품질 테스트
- [ ] Solidify 후 관통 방지 실효성
- [ ] InstantMeshes `-b` 플래그의 오픈 서피스 경계 처리 품질
- [ ] Weight Transfer 후 어깨/겨드랑이 가중치 블렌딩 품질
- [ ] Lattice 변형 후 어깨-소매 경계 자연스러움
- [ ] 사이즈별 GLB 파일 크기 (Draco 압축 후 < 2MB 달성 여부)

---

## 16. 실측 기반 캘리브레이션 요구사항

> #2(사이즈 매칭 2~3단계)와 #3(교차 검증 임계값)은 설계는 완료되었으나, 아래 실측 데이터 확보 후 수치 재조정이 필수.

### 16-1. 필요한 실측 데이터

#### A. 비전 파이프라인 측정 노이즈 (σ)

| 실험 | 방법 | 산출물 |
|------|------|--------|
| **동일인 반복 측정** | 1명, 동일 환경, 10회 연속 측정 | 부위별 표준편차 σ_i |
| **다환경 측정** | 1명, 조명/거리/배경 변경, 각 5회 | 환경 변동 포함 σ_i |
| **다인원 측정** | 3~5명, 줄자 실측과 비교 | 부위별 편향(bias) + σ_i |

필요 부위 (상의 매칭용 4부위):

| 부위 | 비전 필드 | 필요 정밀도 (§13 역산) | 현재 추정 |
|------|----------|---------------------|----------|
| 어깨너비 | `shoulder_width_cm` | σ < ±0.75cm | 미측정 |
| 가슴단면 | `chest_width_cm` | σ < ±1.25cm | 미측정 |
| 팔길이 | `arm_length_left/right_cm` | σ < ±0.5cm | 미측정 |
| 몸통길이 | `torso_length_cm` | σ < ±0.75cm | 미측정 |

#### B. 소매/총장 오프셋 캘리브레이션

| 실험 | 방법 | 산출물 |
|------|------|--------|
| **소매 오프셋** | 의류 소매길이(실측) - arm_length_cm 차이 측정, 의류 5벌 | 오프셋 평균 + 분산 |
| **총장 오프셋** | 의류 총장(실측) - torso_length_cm 차이, 의류 카테고리별 | 카테고리별 오프셋 테이블 |

#### C. SAM3DBody 정확도 실측 (Phase 2용)

| 실험 | 방법 | 산출물 |
|------|------|--------|
| **SAM3D vs 줄자** | SAM3DBody 출력 → cm 변환 → 줄자 실측 비교 | 부위별 σ_sam3d |
| **SAM3D vs 비전** | 동일인에 대해 두 방법 비교 | 부위별 차이 분포 |

### 16-2. 실측 데이터로 재조정할 수치

| 수치 | 현재 (§13 1단계) | 재조정 공식 | 의존 데이터 |
|------|-----------------|-----------|-----------|
| 부위별 가중치 (w_i) | 어깨 0.35, 가슴 0.35, 소매 0.15, 총장 0.15 | w_i ∝ 구분력_i / σ_i² | A (노이즈 σ) |
| σ > 허용 오차인 부위 | 미식별 | σ_i > tolerance_i → 가중치 대폭 하향 또는 매칭 제외 | A |
| 교차 검증 임계값 | <6cm / 6~12cm / >12cm | √(σ_vision² + σ_sam3d²) 재계산 | A + C |
| 소매 오프셋 | 미정의 | 평균 오프셋 ± 분산 | B |
| 총장 오프셋 | 미정의 | 카테고리별 테이블 | B |

### 16-3. 실측 실행 시점

| 데이터 | 선행 조건 | 시점 |
|--------|----------|------|
| A (노이즈) | 비전 파이프라인 동작 (이미 완료) | **즉시 가능** |
| B (오프셋) | 의류 실물 + 비전 측정 | 의류 에셋 확보 후 |
| C (SAM3D) | SAM3DBody 서버 구축 | Phase 2 구현 시 |

> A(노이즈 실측)는 비전 파이프라인이 이미 동작하므로 **병렬 세션에서 즉시 시작 가능**.

---

## 17. 참조

> (기존 §12/§14에서 번호 이동)

| 파일 | 내용 |
|---|---|
| `docs/AI_VTON_PROTOTYPE.md` §4 | SAM3DBody 파이프라인 5단계 |
| `docs/CLOTH_SIMULATION.md` §2 | SkinnedMesh 본 바인딩 기존 설계 |
| `docs/CLOTH_SIMULATION.md` §2.6 | FIT_TYPE_CONFIGS (slim/regular/oversize) |
| `docs/dbdiagram.dbml` | generated_avatars, garment_sizes, body_presets, fitting_sessions |
| `docs/AR_BODY_TRACKING.md` | VRM 본 매핑, updateVRMBones, updateSkeletonBones |
| `docs/archive/rigged_avatar.glb` | SAM3DBody 출력물 (35.6MB, 126 joints) |
| `docs/archive/trellis2_output.glb` | TRELLIS.2 출력물 (272K vertices, 리깅 없음) |
| `docs/plans/plan.md` | E-VER SDK 구현 계획서 (Gate Alpha~1.0) |
| `ever/frontend/lib/vision/` | 비전 파이프라인 (501건 테스트) |
| `ever/frontend/lib/api/measurement-api.ts` | API payload 매퍼 (29건 테스트) |

### 외부 참조

| 출처 | 내용 |
|---|---|
| [SAM 3D Body - GitHub](https://github.com/facebookresearch/sam-3d-body) | 모델 코드 + README |
| [SAM 3D Body - Meta AI](https://ai.meta.com/research/publications/sam-3d-body-robust-full-body-human-mesh-recovery/) | 논문 + MHR 설명 |
| [facebook/sam-3d-body-dinov3 - HuggingFace](https://huggingface.co/facebook/sam-3d-body-dinov3) | 모델 체크포인트 |

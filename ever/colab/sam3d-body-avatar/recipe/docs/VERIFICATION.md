# SAM 3D Body → Rigged GLB Avatar: 검증용 로직 명세서

## 전체 파이프라인 개요

```
[사진 1장] → [SAM 3D Body 추론] → [shape_params 45-dim 추출]
                                 → [pred_vertices 카메라좌표계]

[shape_params] → [MHR TorchScript] → [T-pose 개인화 vertices]
                  (zero pose, zero expr)

[MHR FBX (lod*.fbx)]  ← 이 파일 안에 skeleton + skinning weights 존재
       ↓
[Blender headless]
  1. FBX 임포트 (Armature + Mesh + vertex_groups 로드)
  2. Mesh vertex 위치를 개인화 T-pose vertices로 교체
  3. GLB 익스포트 (export_skins=True)
       ↓
[rigged_avatar.glb]  ← skins + JOINTS_0 + WEIGHTS_0 포함
```

---

## Cell별 의도된 로직

### Cell A: GPU 체크
- `torch.cuda.get_device_properties(0).total_memory`로 VRAM 확인
- 16GB 미만이면 `RuntimeError` raise (추론 불가)
- 16-24GB면 경고, 24GB 이상이면 통과

### Cell B: HuggingFace 인증
- `facebook/sam-3d-body-dinov3`는 gated model (접근 승인 필요)
- `huggingface_hub.login()`으로 토큰 인증

### Cell C: 의존성 설치
- **건드리지 않는 것**: torch, numpy, scipy, pillow, opencv, transformers, PyOpenGL
- **설치하는 것**: SAM 3D Body deps (pytorch-lightning, einops, timm, roma 등)
- **핀 하는 것**: `networkx==3.2.1` (SAM 3D Body 하드 요구사항, Colab 기본 버전 다운그레이드 가능)
- pyrender + osmesa: 헤드리스 렌더링용 (`PYOPENGL_PLATFORM=osmesa`)

### Cell D: SAM 3D Body 레포 클론
- `git clone https://github.com/facebookresearch/sam-3d-body.git`
- `sys.path.insert(0, '/content/sam-3d-body')` 로 import 경로 추가

### Cell E: Detectron2 + MoGe 설치
- Detectron2: `@a1ce2f9` 커밋 고정, `--no-build-isolation --no-deps` (torch 재빌드 방지)
- MoGe: Microsoft FOV estimator (선택, 정확도 향상)

### Cell F: MHR 에셋 + Blender 설치
- **pymomentum-gpu 미사용**: PyPI에 Linux wheel 없음 (win_amd64만 존재). Colab은 Ubuntu → 설치 불가능
- MHR v1.0.0 `assets.zip` 다운로드 → 내용물:
  - `lod0.fbx` ~ `lod6.fbx`: 7단계 LOD FBX (skeleton + artist-defined skinning weights 포함)
  - `mhr_model.pt`: TorchScript 모델 (PyTorch만으로 실행 가능, pymomentum 불필요)
  - `corrective_blendshapes_lod*.npz`, `corrective_activation.npz`, `compact_v6_1.model`
- `apt-get install blender`: GLB 익스포트용

### Cell G: SAM 3D Body 모델 로드
- `importlib.util.spec_from_file_location()`으로 notebook/utils.py 임포트
  - 이유: Jupyter의 `notebook` 패키지와 이름 충돌 방지
- `setup_sam_3d_body()` 호출:
  - `hf_repo_id='facebook/sam-3d-body-dinov3'` (DINOv3 백본, 840M params)
  - `detector_name='vitdet'` (ViTDet 사람 검출기)
  - `fov_name='moge2'` (MoGe2 FOV 추정기)
- `estimator.faces`: 모델의 mesh face topology (MHR LOD에 따라 결정됨)
- `MODEL_NVERTS = estimator.faces.max() + 1`: face index에서 vertex 수 추론

### Cell H: 이미지 업로드 + 추론
- 업로드된 파일을 `/content/input_image.{ext}`로 복사 (한글/공백 파일명 → cv2.imread 실패 방지)
- `estimator.process_one_image(IMAGE_PATH)` 실행
- 반환값 (`outputs[0]` dict):
  - `shape_params`: `[45]` float — MHR identity coefficients (체형)
  - `body_pose_params`: `[204]` float — 관절 각도
  - `pred_vertices`: `[N, 3]` float — 카메라 좌표계 3D mesh vertices
  - `pred_keypoints_2d/3d`: 키포인트
  - `focal_length`: 추정 초점거리

### Cell I: 3D 메쉬 시각화
- `visualize_3d_mesh()`: 원본/오버레이/정면/측면 4-panel 렌더링
- `save_mesh_results()`: PLY 파일 저장 (geometry only, skinning 없음)
- **이 단계의 출력물(PLY)에는 rigging 정보가 없음** — 순수 시각 확인용

### Cell J: T-Pose 아바타 생성

**의도**: SAM이 추출한 `shape_params`를 MHR 모델에 넣어 개인화된 T-pose mesh를 생성

**Method 1 (Primary): TorchScript `mhr_model.pt`**
```python
mhr_ts = torch.jit.load('mhr_model.pt', map_location='cuda')
identity = shape_params.unsqueeze(0)    # [1, 45]
zero_pose = torch.zeros(1, 204)         # 모든 관절 각도 0 → T-pose 강제
zero_expr = torch.zeros(1, 72)          # 무표정
vertices, skeleton_state = mhr_ts(identity, zero_pose, zero_expr)
```
- `identity`에 SAM의 `shape_params`를 넣으면 해당 사람의 체형이 반영된 mesh
- `zero_pose`로 T-pose(중립 자세) 강제
- 출력 `vertices`: `[1, N, 3]` — 개인화된 T-pose vertex 좌표

**Method 2 (Fallback): estimator.model 내부 탐색**
- `estimator.model` (upstream 속성명: `self.model`) 하위에서 MHR body model 탐색
- 탐색 경로: `head_pose.mhr_model`, `head_pose.body_model`, `head_pose.mhr`, `mhr_model`, `body_model`
- 찾으면 동일하게 (identity, zero_pose, zero_expr) 입력으로 T-pose 생성

**Method 3 (Last resort): pred_vertices 직접 사용**
- MHR T-pose 생성 실패 시 SAM 추론의 `pred_vertices` 사용
- **문제점**: 카메라 좌표계 + 촬영 당시 포즈 그대로 → T-pose 아님
- 의류 피팅에는 부적합하지만, geometry는 개인화됨

### Cell K: Rigged GLB 익스포트 (**핵심 — skinning 처리**)

#### skinning 데이터의 출처

| 데이터 | 출처 | 설명 |
|--------|------|------|
| **Skeleton (127 joints)** | MHR FBX (`lod*.fbx`) | Armature 오브젝트로 임포트됨 |
| **Skinning weights** | MHR FBX (`lod*.fbx`) | Blender vertex_groups로 임포트됨 (artist-defined) |
| **Inverse bind matrices** | Blender가 자동 계산 | GLB export 시 생성 |
| **Personalized vertices** | Cell J의 TorchScript 출력 | shape_params 반영된 T-pose 좌표 |

#### Step 1: FBX Vertex Count Probing

```
Blender headless로 각 lod*.fbx를 열어서:
- vertex 수
- vertex_groups 수 (= bone별 weight 그룹)
- Armature modifier 존재 여부
를 확인
```

MHR LOD별 예상 vertex 수:
- LOD 0: ~73,639 verts (최고 품질)
- LOD 1: ~18,414 verts (권장 밸런스)
- LOD 2 ~ LOD 6: 점차 감소

Cell J의 T-pose vertices 수와 정확히 일치하는 FBX를 찾음.

#### Step 2: Blender 익스포트 스크립트 (`export_rigged_glb.py`)

**Case A: Vertex count 일치 (matched_fbx)**
1. FBX 임포트 → Blender에 Armature + Mesh 로드
2. Mesh의 vertex_groups (skinning weights) 확인
3. Armature modifier 없으면 자동 추가
4. **Mesh.vertices 좌표를 Cell J의 개인화 T-pose vertices로 덮어쓰기**
   - vertex_groups (skinning weights)는 변경하지 않음 → 유지됨
   - vertex 인덱스-bone 매핑은 동일 topology이므로 보존됨
5. `mesh.update()` (Blender 4.0+에서 normals 자동 재계산; `calc_normals()` 삭제됨)
6. GLB 익스포트:
   - `export_skins=True`: skin 구조체 (joints + inverse bind matrices) 포함
   - `export_all_influences=True`: vertex당 모든 bone influence 유지
   - `export_apply=False`: Armature modifier를 적용하지 않음 (skin으로 보존)
   - `export_animations=False`: 애니메이션 제외

**Case B: Vertex count 불일치 (best_fallback_fbx)**
1. FBX 임포트 (lod1.fbx 우선)
2. Vertex 덮어쓰기 **하지 않음** (stock MHR shape 유지)
3. 나머지 동일하게 GLB 익스포트
4. **결과**: 체형은 MHR 기본값이지만, skeleton + skinning weights는 포함됨

**Case C: FBX 없음 (static fallback)**
1. trimesh로 geometry-only GLB 내보내기
2. **skinning 없음** — 수동으로 Blender에서 리깅 필요

#### Step 3: GLB 검증

익스포트 후 `pygltflib`로 결과 파일 검증:
```python
glb = GLTF2.load('rigged_avatar.glb')
# 확인 항목:
#   glb.skins        → 1개 이상이어야 함 (skeleton 정의)
#   glb.nodes        → joint 노드들 포함
#   JOINTS_0 속성    → mesh primitive에 존재해야 함
#   WEIGHTS_0 속성   → mesh primitive에 존재해야 함 (JOINTS_0과 쌍)
```

### Cell L: 다운로드
- `rigged_avatar.glb` 우선, 없으면 `avatar_static.glb`
- 뷰어: gltf-viewer.donmccurdy.com, Blender, Unity, Unreal

---

## Skinning 경로 요약 (검증 포인트)

```
MHR FBX (lod*.fbx)
  ├── Armature (127 joints hierarchy)
  ├── Mesh (vertices + faces)
  └── Vertex Groups (bone별 skinning weights, artist-defined)
        │
        ▼  Blender import_scene.fbx()
        │
  Blender Scene
  ├── Armature Object (bones)
  ├── Mesh Object
  │   ├── mesh.vertices[i].co  ← Cell J의 개인화 좌표로 덮어쓰기
  │   ├── vertex_groups         ← 변경 안함 (FBX 원본 유지)
  │   └── Armature Modifier     ← 없으면 자동 추가
        │
        ▼  export_scene.gltf(export_skins=True)
        │
  GLB 파일
  ├── meshes[0].primitives[0]
  │   ├── POSITION   ← 개인화된 vertex 좌표
  │   ├── NORMAL     ← Blender가 재계산
  │   ├── JOINTS_0   ← vertex당 영향 bone 인덱스 (최대 4개)
  │   └── WEIGHTS_0  ← vertex당 bone 가중치
  ├── skins[0]
  │   ├── joints[]           ← joint 노드 인덱스 배열
  │   └── inverseBindMatrices ← 역바인드 행렬 (Blender 계산)
  └── nodes[]
      └── joint hierarchy    ← 부모-자식 bone 트리
```

## Safety Gates (v2 추가)

### pred_vertices_fallback 차단
- Cell J에서 `tpose_method == 'pred_vertices_fallback'`이면
- Cell K에서 `ALLOW_PERSONALIZED = False` 설정
- FBX vertex override를 시도하지 않고 **STOCK rigged export** 강제
- 이유: camera-space posed vertices를 T-pose skeleton FBX에 덮어쓰면 skinning이 망가짐

### Topology 검증 (Cell J)
- `estimator.faces.max() + 1` vs `tpose_verts.shape[0]` 비교
- 불일치 시 경고 + preview mesh 저장 스킵
- Cell K의 FBX probe가 올바른 LOD를 자체적으로 찾으므로, 여기서는 경고만

### Skinning Hard Pass/Fail (Cell K)
GLB 생성 후 pygltflib으로 5항목 검증:
```
1. glb.skins 존재 여부         → PASS/FAIL
2. JOINTS_0 속성 존재 여부      → PASS/FAIL
3. WEIGHTS_0 속성 존재 여부     → PASS/FAIL
4. node.skin 연결 여부          → PASS/FAIL
5. Overall = 4개 모두 PASS      → PASS/FAIL
```
- **Overall FAIL** → 파일을 `avatar_unverified.glb`로 리네임 (혼동 방지)
- Blender 스크립트 내부에서도 pre-export 검증:
  - Armature 없으면 `sys.exit(1)`
  - vertex_groups weights 전부 0이면 `sys.exit(4)`

## 알려진 제약사항 / 리스크

| 항목 | 상태 | 설명 |
|------|------|------|
| TorchScript LOD ↔ FBX LOD 매칭 | 리스크 | `mhr_model.pt`가 어떤 LOD로 빌드됐는지 문서화 안됨. vertex count로 매칭 시도 |
| bone 위치 업데이트 | 미구현 | vertex는 덮어쓰지만 bone head/tail 위치는 FBX 원본 유지. 체형 차이가 크면 bone-mesh 정렬 어긋날 수 있음 |
| 좌표계 정합 | 리스크 | MHR TorchScript 출력 좌표계 ↔ FBX 좌표계가 다를 수 있음 (미러링, 스케일, Y-up vs Z-up) |
| pymomentum-gpu | 불가 | `torch<2.9` 요구 vs Colab `torch 2.9.0+cu126` → resolver 충돌 |
| Blender 버전 | 리스크 | apt Blender 3.1 (Ubuntu 22.04) → glTF exporter가 `export_all_influences` 미지원 가능. TypeError 시 fallback 있음 |
| Detectron2 빌드 | 미검증 | torch 2.9.0+cu126 환경에서 `@a1ce2f9` 커밋 빌드 가능 여부 런타임 확인 필요 |

## 검증 체크리스트

- [ ] Cell J에서 `tpose_method`가 `torchscript` 또는 `estimator_internal`인지 확인
- [ ] Cell J에서 topology 검증 통과 (`actual_nverts == expected_nverts`)
- [ ] Cell K에서 `Personalized: YES` 출력 확인
- [ ] Cell K probe에서 `<< MATCH`가 표시되는 FBX가 있는지 확인
- [ ] Blender 출력에서 `Pre-check: N groups, weights_found=True` 확인
- [ ] Blender 출력에서 `Vertices overridden ... PERSONALIZED` 확인
- [ ] GLB 검증에서 5항목 모두 `PASS` 확인 (skins, JOINTS_0, WEIGHTS_0, node.skin, Overall)
- [ ] 출력 파일이 `rigged_avatar.glb`인지 확인 (`avatar_unverified.glb`이면 검증 실패)
- [ ] Blender/gltf-viewer에서 bone hierarchy 표시 + bone 회전 시 mesh 변형 확인

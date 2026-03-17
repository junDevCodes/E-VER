# Deep Research: VTON Weight Transfer Pipeline — 3대 미해결 문제

## 배경

3D 가상 피팅(VTON) 파이프라인에서 **리깅된 아바타(SAM3D body)의 bone weights를 의류 메시(TRELLIS2 clothing)로 전이**하는 작업을 진행 중이다.

### 현재 파이프라인
1. **SAM 3D Body** (`rigged_avatar.glb`): MHR 126-bone 리깅된 인체. 19,455 verts. JOINTS_0/WEIGHTS_0 포함. **semi-T pose** (팔이 45도 정도 내려간 자세).
2. **TRELLIS2 Clothing** (`trellis2_output (7).glb`): AI 생성 의류 메시. 272K verts. 리깅 없음. 팔 부분(소매)이 body와 다른 각도.
3. **Blender headless Data Transfer** (`blender_weights.py`): Blender의 `DATA_TRANSFER` modifier로 body → clothing 가중치 전이. `POLYINTERP_NEAREST` 매핑.
4. **Python GLB 파서** (`weight_transfer.py`): 순수 Python으로 GLB 파싱, KD-Tree 기반 가중치 전이, GLB 재조립.
5. **Three.js 뷰어** (`vton_viewer.html`): avatar skeleton에 clothing을 rebind해서 함께 변형.

### 두 파이프라인 (Blender vs Python)
- **Blender 경로**: `blender_weights.py` → Blender headless에서 Data Transfer modifier → `garment_weights.npz` 출력 → Python이 GLB 조립
- **Python 경로**: `weight_transfer.py` → KD-Tree proximity 기반 weight transfer → GLB 직접 출력
- 둘 다 결과는 비슷한 문제를 가짐

---

## 미해결 문제 3가지

### 문제 1: 팔 각도 불일치 (Pose Mismatch)

**증상**: 의류 소매(sleeve) 영역에 torso(척추/가슴) bone의 weight가 전이됨. 소매를 움직이면 몸통도 같이 찌그러짐.

**원인**:
- SAM3D body는 **semi-T pose** (팔이 몸에서 약 45도)
- TRELLIS2 clothing은 AI가 생성한 자세로, 소매 각도가 body 팔과 일치하지 않음
- KD-Tree/Data Transfer는 **공간적 근접성**으로 weight를 전이하므로, 소매와 가장 가까운 body vertex가 팔이 아닌 torso가 됨

**현재 시도**:
- `blender_weights.py`에서 garment sleeve 각도 감지 → avatar arm을 pose bone으로 회전시켜 매칭 시도
- 문제: `torso_hw` (body torso half-width) 기반 sleeve 감지가 부정확. 의류 형태에 따라 sleeve vs torso 경계를 잘못 잡음
- `weight_transfer.py`에서 `align_clothing()`으로 스케일/위치 정렬만 수행, 포즈 매칭 없음

**필요한 정보**:
1. **Pose-invariant weight transfer** 방법론: 포즈가 다른 두 메시 사이에 weight를 전이하는 학술/산업 기법
2. **Rest pose alignment**: 두 메시의 rest pose를 일치시키는 방법 (ICP? bone-level alignment?)
3. **Semantic part segmentation** 기반 weight transfer: 소매/torso/hood 등 영역을 먼저 분류한 후 해당 body part에서만 weight를 가져오는 방법
4. Blender에서 **shrinkwrap + pose matching** 워크플로우가 이 문제를 어떻게 해결하는지
5. 게임/VFX 산업에서 **다른 포즈의 의류에 weight를 입히는** 표준 워크플로우

---

### 문제 2: Blender Re-export Bind Pose 깨짐

**증상**: `rigged_avatar.glb`를 Blender로 import → export하면 root transform이 변경되어 Three.js에서 skeleton이 깨짐.

**원인**:
- Blender의 glTF importer가 armature를 import할 때 internal transform을 적용
- re-export 시 이 transform이 다르게 적용되어 bind matrix가 달라짐
- 특히 SAM3D의 MHR rig은 126 bones + 복잡한 계층 구조라 round-trip에서 정보 손실 발생

**현재 워크아라운드**: body는 절대로 Blender에서 re-export하지 않음. 원본 GLB 보존.

**필요한 정보**:
1. Blender glTF 2.0 importer/exporter의 **bind pose / rest pose / transform** 처리 방식
2. Blender import 시 **armature transform이 변경되는 정확한 조건** (bone roll, axis conversion, Y-up ↔ Z-up 등)
3. Blender Python API에서 **import된 armature의 원본 bind matrix를 보존**하면서 Data Transfer만 수행하는 방법
4. glTF 2.0 스펙에서 **inverseBindMatrices**와 Blender의 rest pose 관계
5. `bpy.ops.import_scene.gltf`의 `bone_heuristic` 파라미터와 transform 보존 옵션
6. Blender 3.0.1 (WSL2)의 glTF I/O 관련 알려진 버그

---

### 문제 3: Reverse Approach (Garment-to-Body Pose Matching)

**증상**: 현재는 body를 clothing 포즈에 맞추려 하지만, 반대로 clothing을 body pose에 맞추는 것이 더 자연스러울 수 있음.

**아이디어**:
1. Avatar를 garment의 포즈로 임시 변형 (pose mode)
2. 변형된 avatar에서 clothing으로 Data Transfer
3. Avatar pose를 clear → clothing이 rest pose로 따라감
4. Armature modifier apply → bake된 rest-pose 의류 vertex 확보

**현재 시도**: `blender_weights.py`에 일부 구현 (sleeve 각도 감지 → arm pose → transfer → clear pose → apply armature). 하지만 sleeve 감지가 부정확하고, pose 매칭이 단순 Y축 회전만이라 충분하지 않음.

**필요한 정보**:
1. **Garment pose estimation**: 의류 메시만 보고 팔/몸통/다리의 포즈(각도)를 추정하는 방법
2. **ICP (Iterative Closest Point)** 또는 유사 알고리즘으로 clothing silhouette → body pose를 자동 매칭하는 방법
3. 비강체 정합(Non-rigid registration) 기법: **body를 clothing surface에 fitting**하는 방법 (SMPL fitting 유사)
4. Blender에서 **Mesh Deform modifier**나 **Surface Deform**을 사용해 clothing 형태에 body를 맞추는 워크플로우
5. **Per-region pose matching**: 소매, 몸통, 후드 등 영역별로 독립적으로 pose를 맞추는 방법
6. SMPL/SMPL-X body fitting → clothing weight transfer 파이프라인 (논문/오픈소스)

---

## 추가 컨텍스트

### 좌표계
- SAM 3D Body: Y=아래(head가 -Y) → 코드에서 `Y = -Y` 플립하여 head=+Y로 변환
- TRELLIS2: X=armspan(가장 넓음), Y=height, Z=depth(가장 얇음). front=+Z → 코드에서 `Z = -Z` 플립
- Three.js: Y-up, 오른손 좌표계

### VRM 18-bone 스켈레톤
```
hips → spine → chest → upperChest → neck → head
                                   → leftUpperArm → leftLowerArm → leftHand
                                   → rightUpperArm → rightLowerArm → rightHand
hips → leftUpperLeg → leftLowerLeg → leftFoot
     → rightUpperLeg → rightLowerLeg → rightFoot
```

### 핵심 수치
- Body: 19,455 verts, 126 bones (MHR), semi-T pose
- Clothing: 272,000 verts, no rig
- Body arm angle: 약 45° (semi-T)
- Clothing sleeve angle: 불확정 (AI 생성마다 다름)

### 환경 제약
- WSL2 Ubuntu 22.04, Blender 3.0.1
- Python 3.10, numpy, scipy, trimesh
- Three.js 0.162 뷰어
- GPU: RTX 4050 Laptop 6GB (추론 아닌 geometry 처리만)

---

## 찾아야 할 것 요약

### 학술/논문
- Pose-agnostic weight transfer for garments
- Non-rigid registration for clothing-body alignment
- Semantic garment segmentation for rigging
- SMPL-based clothing weight transfer pipelines

### 오픈소스/툴
- Blender addon이나 script로 pose-matched weight transfer
- SMPL/SMPL-X fitting to arbitrary body mesh
- Garment pose estimation tools
- Automatic garment-body registration

### 산업 워크플로우
- 게임/VFX에서 다른 포즈의 의류 리깅 방법
- Marvelous Designer → game engine weight transfer 파이프라인
- Auto-rigging 서비스(Mixamo 등)의 clothing rigging 방식

### Blender 구체적
- glTF import/export bind pose 보존 방법
- Data Transfer modifier의 pose-space vs rest-space 옵션
- bone_heuristic 파라미터 동작
- Blender 3.x glTF I/O 알려진 이슈

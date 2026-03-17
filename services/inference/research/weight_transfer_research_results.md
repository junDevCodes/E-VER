# Weight Transfer 리서치 결과 통합

## 결론 먼저: 추천 전략

3개 리서치 결과가 **동일한 방향으로 수렴**:

### 최적 파이프라인 (3단계)

```
Step 1: PCA 기반 소매 각도 감지
  clothing mesh → X축 기준 좌/우 분리 → PCA → 소매 축 방향 → 각도 계산

Step 2: Body arm pose 매칭 + Robust Weight Transfer
  Blender headless에서:
  (a) body armature arm bones를 소매 각도로 회전
  (b) Apply Pose as Rest Pose (중요! 안 하면 deformation 이중 적용)
  (c) Data Transfer + Weight Inpainting (confidence 높은 vertex만 전이 → 나머지 Laplacian 보간)

Step 3: GLB 조립 (Python)
  원본 rigged_avatar.glb의 skin/IBM 바이너리 그대로 보존
  clothing weights만 NPZ에서 주입
  → body는 절대 Blender re-export 안 함
```

---

## 문제 1: 팔 각도 불일치 — 해결책

### A. Pose-Match-Then-Transfer (**실현성: 최고**)

body armature의 arm bone을 clothing 소매 각도에 맞추고, 그 상태에서 weight transfer.

**핵심**: Blender Data Transfer는 **항상 rest-pose space**에서 동작한다. posed mesh에서 전이하면 deformation이 이중 적용되어 깨짐.

**올바른 워크플로우:**
1. arm bone을 소매 각도로 pose
2. `bpy.ops.pose.armature_apply(selected=False)` → pose를 rest pose로 적용
3. Data Transfer modifier 실행 (이제 rest space에서 정렬됨)
4. weights 추출 (NPZ)

**참고 addon**: [blender-apply-pose-as-rest-pose-plus](https://github.com/Mysteryem/blender-apply-pose-as-rest-pose-plus) — shape key 있을 때 유용. 우리는 없으니 native `armature_apply()` 사용.

### B. Robust Skin Weights Transfer (**실현성: 중상**, SIGGRAPH Asia 2023)

Epic Games 논문. 2단계 알고리즘:

1. **Confident Transfer**: body 표면에 가까운 clothing vertex만 weight 복사 (거리 threshold + 법선 각도 일치)
2. **Weight Inpainting**: 나머지 vertex는 Laplacian 시스템으로 smooth 보간

**핵심 장점**: armpit, 헐렁한 소매 등 body에서 먼 영역을 자동으로 처리.

**코드:**
- [RobustSkinWeightsTransferCode](https://github.com/rin-23/RobustSkinWeightsTransferCode) — 순수 Python sample
- [robust-weight-transfer](https://github.com/sentfromspacevr/robust-weight-transfer) — Blender addon (2.9~4.1 호환)
- 의존성: scipy, igl, robust_laplacian

**Blender 3.0.1 headless 호환 여부**: addon은 UI용이지만 핵심 알고리즘은 Python. 추출해서 headless 사용 가능.

### C. Voxel Heat Diffuse Skinning (**실현성: 중하**, pose-agnostic)

Body weights 전이 대신 skeleton→clothing 직접 skinning.
- 메시를 voxel화 → bone까지 volumetric 거리 계산 → weight 할당
- **포즈 무관**: 소매 안에 arm bone이 있으면 arm weight를 받음
- [Geodesic Voxel Binding (SCA 2013)](https://dl.acm.org/doi/10.1145/2485895.2485919) — Maya 내장
- JS 프로토타입: [sketchpunklabs/autoskinning](https://github.com/sketchpunklabs/autoskinning)
- Python 포팅 필요 → 노력 대비 효과 불확실

### D. Semantic Part Segmentation (**보조 기법**)

소매/torso/hood 먼저 분류 → 해당 body part에서만 weight 전이.
- [CloSe (3DV 2024)](https://github.com/anticdimi/CloSe) — ML 기반 3D 의류 세분화 (PyTorch 필요)
- Heuristic (X좌표 기반) — 단순하지만 의류 형태 다양성에 취약
- **추천**: A 또는 B와 조합해서 사용. 단독으로는 부족.

---

## 문제 2: Blender Re-export Bind Pose 깨짐 — 해결책

### 원인 확인

- [Issue #994](https://github.com/KhronosGroup/glTF-Blender-IO/issues/994): **정확히 우리 버그**. armature transform이 root bone에 merge되어 bind pose 변경.
- Y-up ↔ Z-up 변환 시 armature에 -90도 X회전이 들어감 → re-export 시 이것이 root bone에 합쳐짐
- `bone_heuristic`은 **시각적 bone tip 배치만** 변경. IBM에 영향 없음.

### 해결: 현재 아키텍처가 정답

**body GLB를 절대 Blender에서 re-export하지 않는 것이 유일한 해결책.**

올바른 플로우:
1. Blender: body import → Data Transfer → clothing weights만 NPZ로 추출
2. Python: 원본 `rigged_avatar.glb` 바이너리에서 skin/joints/IBM 그대로 읽기
3. Python: clothing mesh + weights를 원본 skeleton에 바인딩하여 GLB 조립

### import 시 최적 옵션

```python
bpy.ops.import_scene.gltf(
    filepath=path,
    bone_heuristic='BLENDER',            # glTF 원본용 최적
    guess_original_bind_pose=True         # IBM에서 rest pose 복원 시도
)
```

### Three.js 측 보험

re-export가 불가피한 경우:
- `skeleton.calculateInverses()` 호출 (현재 bone 위치에서 IBM 재계산)
- 또는 원본 IBM 값을 `skeleton.boneInverses`에 수동 설정

---

## 문제 3: Reverse Approach — 해결책

### A. PCA 기반 소매 각도 감지 (**실현성: 최고**)

```
1. clothing vertex 중 |X| > 어깨폭 * factor 인 것 = 소매 후보
2. 좌/우 분리
3. 각 그룹에 PCA 적용 → 1st component = 소매 축 방향
4. atan2(z, x) 또는 atan2(y, x)로 각도 계산
5. body arm bone 각도와 비교 → delta 회전
```

의존성: numpy만. 단순 의류(티셔츠, 후드티, 자켓)에 잘 동작.

### B. Non-Rigid ICP via trimesh (**실현성: 중**)

```python
trimesh.registration.nricp_sumner(
    source_mesh=body_mesh,
    target_geometry=clothing_mesh,
    steps=[(0.01, 1.0, 1.0, 50)],
    distance_threshold=0.1
)
```

body를 clothing 표면으로 비강체 변형 → 변형된 body에서 weight 전이.

**주의**: stiffness 튜닝 필수. 너무 느슨하면 body가 붕괴.
**한계**: clothing이 body 일부만 덮는 경우 (자켓 = 상체만) 하반신이 끌려감.

### C. Coherent Point Drift (**실현성: 중**)

```bash
pip install pycpd  # 순수 numpy
```

body → clothing 점군 정합. smooth deformation field 생성.
ICP보다 노이즈/아웃라이어에 강하지만, 관절 articulation을 모름.

### D. SMPL Fitting (**실현성: 낮음**, overkill)

SMPL parametric body → 우리 body mesh에 fitting → pose parameter 추출 → clothing에 적용.
126 bone → 24 bone 매핑 필요. PyTorch 필수. 등록 필요 (smpl.is.tue.mpg.de).

---

## 최종 실행 계획

### Phase 1: PCA 소매 감지 + Pose Match (바로 구현 가능)

`blender_weights.py` 수정:
1. torso_hw 기반 heuristic → **PCA 기반** 소매 감지로 교체
2. 감지된 소매 각도로 body arm bone pose
3. `armature_apply()` 로 rest pose 적용
4. Data Transfer → NPZ 추출

### Phase 2: Robust Weight Inpainting (품질 개선)

[RobustSkinWeightsTransferCode](https://github.com/rin-23/RobustSkinWeightsTransferCode) 핵심 알고리즘 추출:
1. confidence-based transfer (거리 + 법선 각도)
2. Laplacian inpainting for 나머지 vertex
3. `weight_transfer.py`의 `transfer_weights()` 함수 교체

### Phase 3: 검증

- vton_viewer.html에서 bone slider 테스트
- sleeve, armpit, torso 경계 확인
- 다양한 의류 (티셔츠, 후드티, 자켓) 테스트

---

## 참고 소스

| 주제 | URL |
|------|-----|
| Robust Weight Transfer (Epic, SIGGRAPH Asia 2023) | https://github.com/rin-23/RobustSkinWeightsTransferCode |
| Robust Weight Transfer Blender Addon | https://github.com/sentfromspacevr/robust-weight-transfer |
| Blender glTF Issue #994 (bind pose 깨짐) | https://github.com/KhronosGroup/glTF-Blender-IO/issues/994 |
| Blender Apply Pose as Rest Pose Plus | https://github.com/Mysteryem/blender-apply-pose-as-rest-pose-plus |
| trimesh NRICP | https://github.com/mikedh/trimesh/blob/main/docs/content/nricp.md |
| pycpd (Coherent Point Drift) | https://github.com/siavashk/pycpd |
| CloSe (3D Clothing Segmentation) | https://github.com/anticdimi/CloSe |
| Geodesic Voxel Binding (SCA 2013) | https://dl.acm.org/doi/10.1145/2485895.2485919 |
| Voxel Heat Diffuse Skinning | https://www.mesh-online.net/voxel.html |
| SMPL-Fitting | https://github.com/DavidBoja/SMPL-Fitting |
| UniRig (SIGGRAPH 2025) | https://github.com/VAST-AI-Research/UniRig |
| Blender Data Transfer posed mesh 주의사항 | https://devtalk.blender.org/t/please-give-option-to-transfer-weights-from-a-posed-mesh-without-doubling-up-deforms/4564 |

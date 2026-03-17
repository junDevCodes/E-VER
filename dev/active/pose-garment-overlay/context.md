# Context: Weight Transfer Pipeline

## Current State (Session 33: 2026-03-17)

### 핵심 발견 — Avatar GLB 좌표계

| 항목 | 값 |
|------|-----|
| `rigged_avatar.glb` body_mesh raw verts | X=[-0.653,0.653] Y=[0,1.726] Z=[-0.139,0.256] (이미 Y-up, meters) |
| body_world node | scale=0.01, rotation=90°X (quat [0.707,0,0,0.707]) |
| world-space body verts | TINY (0.013m) — 하지만 Three.js skinning이 내부적으로 상쇄하여 원래 크기로 렌더 |
| bone world positions | root=(0,0.924,0), l_uparm=(0.176,1.419,-0.032) — body_world transform 적용된 결과 |
| 126 joints | [0]=root, [1-16]=L leg, [17-32]=R leg, [33-36]=spine, [37-72]=R arm, [73-108]=L arm, [109-125]=neck/head |

### 치명적 교훈들

1. **`person_0 (2).glb` ≠ `rigged_avatar.glb`**: 다른 GLB, 다른 노드 구조. `SAM3D_TO_VRM` 매핑은 person_0용이라 avatar에서 완전히 틀림
2. **Y-flip 불필요**: `rigged_avatar.glb`는 이미 Y-up. 이전 v3의 `bv[:,1] = -bv[:,1]`은 person_0 전용이었음
3. **body_world scale=0.01**: skinned mesh는 shader에서 bindMatrix/bindMatrixInverse가 상쇄하여 원래 크기. 하지만 static mesh를 body_world 아래 놓으면 0.01배로 축소됨
4. **clothing은 scene root에 배치**: body_world 아래 X. body와 동일한 vertex scale에서 직접 렌더
5. **`c.bind(avatarSkeleton)` 주의**: `calculateInverses()` 호출하면 avatar의 기존 boneInverses 덮어쓸 수 있음 → `bind(skeleton, explicitMatrix)` 사용

### weight_transfer.py v5 (현재)

- `rigged_avatar.glb`에서 body verts + existing JOINTS_0/WEIGHTS_0 직접 읽기
- Y-flip 없음, VRM 변환 없음
- 126-joint avatar 인덱스 그대로 사용
- align_clothing: body X width 기준 scale, head_y 기준 Y 정렬, Z-flip 없음
- BFS segmentation + region whitelist + confident copy + Laplacian inpaint
- export_glb: 126 dummy bone nodes + avatar IBM

### Static mesh 테스트 결과 (성공)

- clothing을 scene root에 static mesh로 추가 → body와 크기/위치 대략 일치
- 문제: 옷이 살짝 큼, 팔 각도 불일치 (hoodie=T-pose, body=semi-T)

### 다음 단계: arm pose matching

유저 제안 (확정된 방향):
1. 아바타 어깨 ↔ 의류 어깨 정렬
2. PCA로 소매 각도 감지
3. body arm vertex를 shoulder 기준으로 소매 각도로 회전 (Python에서, Blender 없이)
4. 회전된 body에서 clothing으로 KDTree weight transfer
5. skinning 복원: scene root + `bind(avatarSkeleton, identityMatrix)`

## Key Files

| File | Purpose |
|------|---------|
| `services/inference/weight_transfer.py` | v5: avatar-native weight transfer pipeline |
| `services/inference/blender_weights.py` | v2: Blender headless path (BFS+PCA+VNORPROJ) |
| `services/inference/test_output/render/vton_viewer.html` | Debug viewer (static mesh test) |
| `services/inference/test_output/render/rigged_avatar.glb` | 원본 아바타 (re-export 금지!) |
| `services/inference/test_output/render/rigged_clothing_vton.glb` | v5 출력 clothing |
| `services/inference/research/weight_transfer_research_results.md` | 3대 문제 리서치 통합 |
| `services/inference/check_avatar.py` | avatar GLB 디버그 스크립트 |

## Viewer 좌표계 정리

```
Avatar body: raw verts Y-up meters → skinning shader에서 body_world 상쇄 → 원래 크기 렌더
Clothing: raw verts Y-up meters → scene root (identity) → 원래 크기 렌더
Camera: (0, center_y, dist) auto-fit to avatar bbox
Bone sliders: avatar의 MHR bone names (c_spine0, l_uparm, r_uparm 등)
```

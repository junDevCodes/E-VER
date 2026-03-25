# SAM 3D Body Avatar API — 통합 보고서

> **Branch**: `prototype/sam3Dbody` → `dev` 합병용
> **Commit**: `3db988d` (2026-03-24)
> **작성 기준**: 실제 Colab 테스트 완료, 체형 + 리깅 + bone reposition 검증됨

---

## 1. 개요

사진 1장 → 체형 반영 리깅된 GLB 아바타 생성 API.

```
사진 (RGB) → SAM 3D Body (체형 추정) → MHR (T-pose 생성)
→ Blender (FBX 리깅 합성 + bone reposition) → 리깅된 GLB
```

| 항목 | 값 |
|------|-----|
| 엔드포인트 | Gradio `/generate` |
| 입력 | 전신 사진 1장 (RGB numpy array) |
| 출력 | 리깅된 GLB + 메타데이터 JSON + 상태 텍스트 |
| 처리 시간 | ~10초 (A100 기준) |
| GPU 요구 | A100 40GB+ (VRAM 16GB 최소) |
| Colab 런타임 | 2026.01 (torch 2.9.0+cu126, Python 3.12) |

---

## 2. Backend 통합 방법

### 2.1 아키텍처 (dev 브랜치 패턴 준수)

```
Client (Frontend)
  → Backend (FastAPI, ever/backend/)
    → Colab Gradio (외부 GPU 서비스)
      → 리깅된 GLB 반환
```

- **클라이언트는 Gradio URL을 직접 호출하지 않음** (URL 격리)
- Backend가 proxy 역할 (dev 패턴: `COLAB_SAM3D_URL` 환경변수)
- 기존 `trellis.py` 서비스 패턴과 동일

### 2.2 Backend 서비스 구현 (참조: `ever/backend/app/services/trellis.py`)

```python
# ever/backend/app/services/sam3d.py
import httpx
from gradio_client import Client, handle_file
from pathlib import Path
from app.core.config import settings

async def generate_avatar(image_path: Path) -> dict:
    """사진 → 리깅된 GLB 아바타 생성"""
    client = Client(settings.sam3d_api_url)  # COLAB_SAM3D_URL

    result = client.predict(
        input_image=handle_file(str(image_path)),
        api_name="/generate"
    )

    glb_path, metadata, status = result
    return {
        "glb_path": glb_path,      # 다운로드 가능한 파일 경로
        "metadata": metadata,       # dict (상세 스키마는 섹션 4)
        "status": status,           # 사람 읽기용 상태 텍스트
    }
```

### 2.3 Backend 설정 (참조: `ever/backend/app/core/config.py`)

```python
# 추가할 설정
sam3d_api_url: str = ""                # env: COLAB_SAM3D_URL
sam3d_timeout_seconds: int = 300       # Gradio 호출 타임아웃
sam3d_max_retries: int = 2             # 재시도 횟수
```

### 2.4 REST API 엔드포인트 (참조: `docs/API_SPECIFICATION.md` Section 16)

```
POST /api/v1/body-avatars/generate
Auth: JWT Bearer (user|manager|admin)
Content-Type: multipart/form-data

Request:
  photo: File (image/jpeg, image/png, max 10MB)

Response 200:
  {
    "avatar_url": "/assets/avatars/{user_id}/rigged_avatar.glb",
    "status": "ready",
    "vertices": 18439,
    "joints": 126,
    "skinning_verified": true,
    "method": "personalized",
    "file_size_kb": 1261,
    "elapsed_seconds": 10.6
  }

Error 422: { "detail": "No person detected", "code": "UNPROCESSABLE_ENTITY" }
Error 503: { "detail": "Colab session inactive", "code": "SERVICE_UNAVAILABLE" }
```

---

## 3. Gradio API 상세

### 3.1 엔드포인트 정의

```python
# api_name="/generate"
# 입력: 1개 (input_image)
# 출력: 3개 (glb_file, metadata_json, status_text)

demo.queue(max_size=1)  # 순차 처리 (동시 요청 1개)
demo.launch(share=True, show_error=True)
```

### 3.2 호출 방법 (Python)

```python
from gradio_client import Client, handle_file

client = Client("https://xxxxx.gradio.live/")

# 파일 경로로 호출
glb_file, metadata, status = client.predict(
    input_image=handle_file("photo.jpg"),
    api_name="/generate"
)

# numpy array로 호출
import cv2
img = cv2.imread("photo.jpg")
img_rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
glb_file, metadata, status = client.predict(
    input_image=img_rgb,
    api_name="/generate"
)
```

### 3.3 호출 방법 (HTTP REST)

```bash
# Gradio REST API (자동 생성)
curl -X POST https://xxxxx.gradio.live/api/predict \
  -H "Content-Type: multipart/form-data" \
  -F "data=@photo.jpg" \
  -F "fn_index=0"
```

---

## 4. 메타데이터 JSON 스키마

```json
{
  "shape_params": [float × 45],        // MHR identity 벡터 (체형 인코딩)
  "vertices": 18439,                    // MHR 출력 정점 수
  "glb_vertices": 19455,               // GLB 정점 수 (UV split으로 증가)
  "joints": 126,                        // 스켈레톤 관절 수
  "skinning_verified": true,            // GLB에 스킨 데이터 존재 여부
  "method": "personalized",            // 항상 "personalized"
  "elapsed_seconds": 10.6,             // 총 처리 시간 (초)
  "file_size_kb": 1261,                // GLB 파일 크기 (KB)
  "shape_applied": true,               // 체형 vertex override 성공
  "bones_repositioned": true,          // bone 위치 재배치 성공
  "glb_position_verified": true,       // GLB 정점 검증 통과
  "glb_bbox_diff": 0.000000,           // 바운딩박스 차이 (m)
  "glb_centroid_diff": 0.012729,       // 중심점 차이 (m)
  "matched_fbx": "lod1.fbx",           // 매칭된 FBX 파일
  "vertex_hash": "414b7c50336c",       // 정점 MD5 해시 (12자)
  "mhr_tail_l2": 1.0931                // body scale 파라미터 크기
}
```

### 필드별 용도

| 필드 | 프론트엔드 사용 | 백엔드 사용 |
|------|----------------|-------------|
| `shape_params` | X | DB 저장 (재생성용) |
| `vertices` | X | 품질 확인 |
| `joints` | 뷰어 본 표시 | 호환성 확인 |
| `skinning_verified` | X | 성공/실패 판단 |
| `elapsed_seconds` | 로딩 UI | 모니터링 |
| `file_size_kb` | 다운로드 예상 | 스토리지 관리 |
| `bones_repositioned` | X | 품질 로그 |
| `glb_position_verified` | X | 검증 통과 확인 |
| `vertex_hash` | X | 캐시/중복 방지 |

---

## 5. 출력 GLB 사양

| 항목 | 값 |
|------|-----|
| 포맷 | glTF 2.0 Binary (.glb) |
| 크기 | ~1.2 MB (LOD1 기준) |
| 정점 | ~18,439 (MHR) → ~19,455 (GLB, UV split) |
| 관절 | 126개 (MHR 스켈레톤) |
| 스키닝 | JOINTS_0 + WEIGHTS_0 (per-vertex, 4 influences) |
| 텍스처 | 없음 (geometry only) |
| 애니메이션 | 없음 (rest pose only) |
| 좌표계 | glTF Y-up, meters |
| 포즈 | T-pose (관절 각도 0) |

### GLB 구조

```
rigged_avatar.glb
├── meshes[0]
│   └── primitives[0]
│       ├── POSITION    (19455 × vec3)
│       ├── NORMAL      (19455 × vec3)
│       ├── JOINTS_0    (19455 × uvec4)
│       └── WEIGHTS_0   (19455 × vec4)
├── skins[0]
│   ├── joints: [0..125]  (126 joints)
│   └── inverseBindMatrices: accessor
└── nodes[]
    └── armature hierarchy (126 bones)
```

---

## 6. 파이프라인 수정 이력 (이번 커밋)

### Fix 1: Shape Key 제거 — 체형 소실 해결

**문제**: MHR FBX에 118개 blendshape 포함. Blender glTF exporter가 `mesh.vertices`가 아니라 Basis shape key에서 position을 읽어서, personalized vertex를 넣어도 stock(기본) 체형이 export됨.

**증상**: 40kg 여성 사진 → 100kg 남성 아바타

**수정**:
```python
# FBX import 직후 shape key 전부 제거
mesh_obj.shape_key_clear()
# export 시 morph target 경로 비활성화
export_morph=False
```

### Fix 2: 좌표공간 보정 — 스케일 + 회전 문제 해결

**문제**: FBX local space = cm (armature.scale=0.01). MHR 출력을 /100해서 meters로 넣었더니 local space에서 100배 축소됨. `matrix_world.inverted()` 사용 시 회전까지 역변환되어 아바타가 누움.

**증상**: 거인 스켈레톤 → `matrix_world.inverted()` 적용 → 누운 아바타

**수정**:
```python
# 스케일만 역변환 (회전 제외)
world_scale = mesh_obj.matrix_world.to_scale()  # (0.01, 0.01, 0.01)
scale_inv = [1.0 / s for s in world_scale]       # [100, 100, 100]
mesh.vertices[i].co[0] = coords[i*3] * scale_inv[0]  # meters × 100 = cm
```

### Fix 3: MHR 파라미터 경계 수정

**문제**: `mhr_model_params` 레이아웃이 `[0:136]=pose, [136:204]=scales`인데 `[:130]`만 0으로 설정해서 pose 6개가 남고 scales 경계가 틀림.

**수정**: `model_params[:, :130] = 0` → `model_params[:, :136] = 0`

### Fix 4: Phase 2A Bone Reposition

**문제**: mesh는 personalized인데 bone rest position은 stock FBX 그대로 → 손가락/어깨 미세 오프셋.

**수정**:
- `skeleton_state` = (1, 127, 8): `[pos(3), quat(4), scale(1)]`
- joint[0] = world origin dummy (skip), joint[i+1] → bone[i]
- Blender Edit mode에서 126개 bone head를 personalized position으로 이동
- Inverse Bind Matrices는 glTF exporter가 자동 재계산

---

## 7. 에러 처리

| 에러 상태 | 반환 메시지 | 원인 | HTTP 매핑 |
|-----------|------------|------|-----------|
| 사람 미검출 | `"No person detected."` | 사진에 전신 없음 | 422 |
| MHR 파라미터 없음 | `"SAM output missing mhr_model_params."` | SAM 출력 불완전 | 500 |
| MHR NaN/Inf | `"MHR output NaN/Inf."` | 잘못된 shape params | 500 |
| FBX 없음 | `"No FBX files found."` | MHR assets 미로드 | 500 |
| 정점 수 불일치 | `"No FBX matches {n} verts."` | LOD 매칭 실패 | 500 |
| Blender 실패 | `"Blender failed: ..."` | export script 오류 | 500 |
| 일반 예외 | `"Error: {e}\n{traceback}"` | 미처리 예외 | 500 |

**에러 시 반환 형식**: `(None, None, error_message_string)`

---

## 8. 프론트엔드 연동 가이드

### 8.1 호출 흐름

```
1. 사용자가 전신 사진 업로드
2. Frontend → POST /api/v1/body-avatars/generate (photo: File)
3. Backend → Gradio client.predict(photo, api_name="/generate")
4. Backend ← (glb_file, metadata, status)
5. Backend → GLB를 S3/NAS에 저장
6. Backend → Frontend: { avatar_url, status: "ready", ... }
7. Frontend → Three.js/model-viewer로 GLB 렌더링
```

### 8.2 Three.js 로드 예시

```javascript
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';

const loader = new GLTFLoader();
loader.load(avatarUrl, (gltf) => {
    const model = gltf.scene;
    scene.add(model);

    // 스켈레톤 확인
    model.traverse((child) => {
        if (child.isSkinnedMesh) {
            console.log('Joints:', child.skeleton.bones.length);  // 126
            console.log('Skinned:', true);
        }
    });
});
```

### 8.3 웹캠 포즈 드라이빙 (참조: `scripts/vton_demo.html`)

```javascript
// MediaPipe Pose → MHR 126-bone 매핑 → GLB 스켈레톤 애니메이션
// 매핑 테이블: scripts/skeleton_mapping.json
```

---

## 9. 배포 체크리스트

### Colab 노트북 배포

- [ ] Colab 2026.01 런타임 + A100 GPU 확인
- [ ] Cell A~G 순서대로 Run All
- [ ] Cell H 실행 → Gradio URL 생성 확인
- [ ] Cell I 테스트 → `Skins: PASS`, `GLB verify: PASS` 확인

### Backend 통합

- [ ] `COLAB_SAM3D_URL` 환경변수 설정
- [ ] `ever/backend/app/services/sam3d.py` 생성
- [ ] `ever/backend/app/api/body_avatars.py` 엔드포인트 추가
- [ ] `generated_avatars` DB 테이블 마이그레이션 (ERD v3.5)
- [ ] 타임아웃 설정 (300초 권장)
- [ ] 에러 핸들링 + 503 반환 (Colab 세션 비활성 시)

### 품질 검증

- [ ] 다양한 체형 테스트 (마른/보통/큰 체형, 남/여)
- [ ] GLB verify PASS 확인
- [ ] `bones_repositioned: true` 확인
- [ ] Three.js 뷰어에서 스켈레톤 시각 확인
- [ ] 웹캠 포즈 드라이빙 테스트

---

## 10. 알려진 제한사항

| 제한 | 영향 | 향후 계획 |
|------|------|-----------|
| 1인 전신만 지원 | 다중 인물/반신 실패 | crop 전처리 추가 |
| 텍스처 미포함 | geometry only GLB | UV + texture 파이프라인 별도 |
| T-pose 고정 | 애니메이션 없음 | 웹캠 실시간 포즈로 대체 |
| bone tail 미보정 | 손가락/어깨 방향 약간 부정확 | Phase 2B (quaternion 활용) |
| Colab 세션 의존 | 세션 만료 시 재시작 필요 | 상시 서버 배포 or 세션 관리 |
| 큐 max_size=1 | 동시 요청 불가 | 큐 확장 or 멀티 인스턴스 |

# STEP 2 - TASK 2: Blender 자동 리깅 파이프라인

## 메타정보
| 항목 | 값 |
|------|------|
| Task ID | STEP2_TASK2 |
| 선행 작업 | STEP1_TASK1 완료 |
| 병렬 그룹 | STEP 2 (TASK 1,3,4와 동시 실행 가능) |
| 작업 디렉토리 | `C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104/backend/scripts/blender` |

## 프로젝트 컨텍스트
TRELLIS.2가 생성한 의류 GLB는 리깅(본/스켈레톤)이 없는 순수 메시 상태다. Three.js에서 포즈 기반 변형(SkinnedMesh)을 하려면 본 구조 + Weight Painting이 적용된 리깅된 GLB가 필요하다.

이 Task에서 Blender Python 스크립트를 작성하여 headless로 자동 리깅을 수행하고, 리깅된 GLB를 프론트엔드에서 사용할 수 있도록 내보낸다.

추가로 Blender가 설치되지 않은 환경을 위해 Three.js 기반 간소화 리깅 fallback도 구현한다.

## 작업 목표
1. Blender Python 자동 리깅 스크립트 작성 (18-bone VRM 호환 Armature)
2. 리깅 실행 쉘 스크립트 작성
3. 리깅된 GLB 파일 생성 및 검증
4. FastAPI 리깅 서비스 래퍼 (API에서 호출 가능하도록)
5. Three.js fallback 리깅 유틸리티

## 상세 작업 지시

### 1. Blender 설치 확인

먼저 Blender가 시스템에 설치되어 있는지 확인한다:

```bash
blender --version 2>/dev/null || echo "Blender not found"
```

설치되어 있지 않다면:
- Windows: https://www.blender.org/download/ 에서 설치하거나
- `winget install BlenderFoundation.Blender` 로 설치하거나
- Portable 버전을 다운로드하여 사용

Blender 4.0+ 권장 (Python 3.11 내장, glTF 2.0 익스포터 기본 포함).

**Blender가 없는 경우**: 섹션 5의 Three.js fallback으로 대체하되, Blender 스크립트는 반드시 작성해 놓는다 (향후 사용을 위해).

### 2. Blender 자동 리깅 스크립트

`backend/scripts/blender/auto_rig.py`:

```python
"""
Blender Headless 자동 리깅 스크립트
사용법: blender --background --python auto_rig.py -- --input <input.glb> --output <output.glb>

의류 메시에 18-bone VRM 호환 Armature를 생성하고 Bone Heat 기반 자동 웨이트를 적용한다.
"""

import bpy
import bmesh
import sys
import os
import argparse
import mathutils
from mathutils import Vector, Matrix


def parse_args():
    """커맨드라인 인수 파싱 (Blender '--' 이후 인수만)"""
    argv = sys.argv
    if '--' in argv:
        argv = argv[argv.index('--') + 1:]
    else:
        argv = []

    parser = argparse.ArgumentParser(description='Auto-rig garment GLB')
    parser.add_argument('--input', required=True, help='Input GLB file path')
    parser.add_argument('--output', required=True, help='Output rigged GLB file path')
    parser.add_argument('--bone-count', type=int, default=18, help='Number of bones (default: 18)')
    return parser.parse_args(argv)


def clear_scene():
    """씬 초기화"""
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for collection in bpy.data.collections:
        bpy.data.collections.remove(collection)


def import_glb(filepath):
    """GLB 파일 임포트"""
    bpy.ops.import_scene.gltf(filepath=filepath)
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH']
    if not meshes:
        raise RuntimeError(f"No mesh found in {filepath}")
    print(f"[auto_rig] Imported {len(meshes)} mesh(es)")
    return meshes


def get_mesh_bounds(meshes):
    """모든 메시의 바운딩 박스 계산"""
    min_co = Vector((float('inf'),) * 3)
    max_co = Vector((float('-inf'),) * 3)

    for mesh_obj in meshes:
        for corner in mesh_obj.bound_box:
            world_co = mesh_obj.matrix_world @ Vector(corner)
            min_co.x = min(min_co.x, world_co.x)
            min_co.y = min(min_co.y, world_co.y)
            min_co.z = min(min_co.z, world_co.z)
            max_co.x = max(max_co.x, world_co.x)
            max_co.y = max(max_co.y, world_co.y)
            max_co.z = max(max_co.z, world_co.z)

    return min_co, max_co


def create_armature(meshes):
    """
    18-bone VRM 호환 Armature 생성.
    의류 메시의 바운딩 박스를 기준으로 본 위치를 자동 계산한다.

    본 구조:
    Hips
    ├── Spine
    │   ├── Chest
    │   │   ├── Neck
    │   │   │   └── Head
    │   │   ├── LeftShoulder
    │   │   │   └── LeftUpperArm
    │   │   │       └── LeftLowerArm
    │   │   │           └── LeftHand
    │   │   └── RightShoulder
    │   │       └── RightUpperArm
    │   │           └── RightLowerArm
    │   │               └── RightHand
    ├── LeftUpperLeg
    │   └── LeftLowerLeg
    │       └── LeftFoot
    └── RightUpperLeg
        └── RightLowerLeg
            └── RightFoot
    """
    min_co, max_co = get_mesh_bounds(meshes)
    center = (min_co + max_co) / 2
    height = max_co.z - min_co.z
    width = max_co.x - min_co.x

    bpy.ops.object.armature_add(enter_editmode=True, location=(center.x, center.y, min_co.z))
    armature_obj = bpy.context.active_object
    armature_obj.name = 'GarmentArmature'
    armature = armature_obj.data
    armature.name = 'GarmentArmature'

    # 기본 본 삭제
    bpy.ops.armature.select_all(action='SELECT')
    bpy.ops.armature.delete()

    # 비율 상수 (의류 메시 기준)
    hip_z = min_co.z + height * 0.40
    spine_z = min_co.z + height * 0.50
    chest_z = min_co.z + height * 0.65
    neck_z = min_co.z + height * 0.85
    head_z = max_co.z
    shoulder_offset_x = width * 0.25
    arm_end_x = width * 0.55
    leg_z = min_co.z

    bone_specs = {
        'Hips':           {'head': (0, 0, hip_z),           'tail': (0, 0, spine_z),         'parent': None},
        'Spine':          {'head': (0, 0, spine_z),         'tail': (0, 0, chest_z),         'parent': 'Hips'},
        'Chest':          {'head': (0, 0, chest_z),         'tail': (0, 0, neck_z),          'parent': 'Spine'},
        'Neck':           {'head': (0, 0, neck_z),          'tail': (0, 0, neck_z + height*0.07), 'parent': 'Chest'},
        'Head':           {'head': (0, 0, neck_z + height*0.07), 'tail': (0, 0, head_z),    'parent': 'Neck'},

        'LeftShoulder':   {'head': (0, 0, chest_z + (neck_z - chest_z)*0.8),
                           'tail': (shoulder_offset_x, 0, chest_z + (neck_z - chest_z)*0.8),
                           'parent': 'Chest'},
        'LeftUpperArm':   {'head': (shoulder_offset_x, 0, chest_z + (neck_z - chest_z)*0.8),
                           'tail': (arm_end_x * 0.7, 0, chest_z + (neck_z - chest_z)*0.5),
                           'parent': 'LeftShoulder'},
        'LeftLowerArm':   {'head': (arm_end_x * 0.7, 0, chest_z + (neck_z - chest_z)*0.5),
                           'tail': (arm_end_x, 0, chest_z),
                           'parent': 'LeftUpperArm'},
        'LeftHand':       {'head': (arm_end_x, 0, chest_z),
                           'tail': (arm_end_x + width*0.05, 0, chest_z - height*0.03),
                           'parent': 'LeftLowerArm'},

        'RightShoulder':  {'head': (0, 0, chest_z + (neck_z - chest_z)*0.8),
                           'tail': (-shoulder_offset_x, 0, chest_z + (neck_z - chest_z)*0.8),
                           'parent': 'Chest'},
        'RightUpperArm':  {'head': (-shoulder_offset_x, 0, chest_z + (neck_z - chest_z)*0.8),
                           'tail': (-arm_end_x * 0.7, 0, chest_z + (neck_z - chest_z)*0.5),
                           'parent': 'RightShoulder'},
        'RightLowerArm':  {'head': (-arm_end_x * 0.7, 0, chest_z + (neck_z - chest_z)*0.5),
                           'tail': (-arm_end_x, 0, chest_z),
                           'parent': 'RightUpperArm'},
        'RightHand':      {'head': (-arm_end_x, 0, chest_z),
                           'tail': (-arm_end_x - width*0.05, 0, chest_z - height*0.03),
                           'parent': 'RightLowerArm'},

        'LeftUpperLeg':   {'head': (width * 0.1, 0, hip_z),
                           'tail': (width * 0.1, 0, hip_z - height*0.22),
                           'parent': 'Hips'},
        'LeftLowerLeg':   {'head': (width * 0.1, 0, hip_z - height*0.22),
                           'tail': (width * 0.1, 0, leg_z + height*0.03),
                           'parent': 'LeftUpperLeg'},
        'LeftFoot':       {'head': (width * 0.1, 0, leg_z + height*0.03),
                           'tail': (width * 0.1, -height*0.08, leg_z),
                           'parent': 'LeftLowerLeg'},

        'RightUpperLeg':  {'head': (-width * 0.1, 0, hip_z),
                           'tail': (-width * 0.1, 0, hip_z - height*0.22),
                           'parent': 'Hips'},
        'RightLowerLeg':  {'head': (-width * 0.1, 0, hip_z - height*0.22),
                           'tail': (-width * 0.1, 0, leg_z + height*0.03),
                           'parent': 'RightUpperLeg'},
        'RightFoot':      {'head': (-width * 0.1, 0, leg_z + height*0.03),
                           'tail': (-width * 0.1, -height*0.08, leg_z),
                           'parent': 'RightLowerLeg'},
    }

    # 본 생성
    bones = {}
    for name, spec in bone_specs.items():
        bone = armature.edit_bones.new(name)
        bone.head = Vector(spec['head'])
        bone.tail = Vector(spec['tail'])
        bones[name] = bone

    # 부모-자식 관계 설정
    for name, spec in bone_specs.items():
        if spec['parent'] and spec['parent'] in bones:
            bones[name].parent = bones[spec['parent']]
            bones[name].use_connect = False

    bpy.ops.object.mode_set(mode='OBJECT')
    return armature_obj


def bind_weights(armature_obj, meshes):
    """
    Automatic Weights (Bone Heat) 기반 웨이트 바인딩.
    실패 시 Envelope Weights로 폴백한다.
    """
    bpy.ops.object.select_all(action='DESELECT')

    for mesh_obj in meshes:
        mesh_obj.select_set(True)
    armature_obj.select_set(True)
    bpy.context.view_layer.objects.active = armature_obj

    # Automatic Weights (Bone Heat) 시도
    try:
        bpy.ops.object.parent_set(type='ARMATURE_AUTO')
        print("[auto_rig] Bone Heat binding succeeded")
    except RuntimeError as e:
        print(f"[auto_rig] Bone Heat failed: {e}, trying Envelope Weights...")
        bpy.ops.object.parent_set(type='ARMATURE_ENVELOPE')
        print("[auto_rig] Envelope Weight binding applied")

    # 웨이트 정규화
    for mesh_obj in meshes:
        bpy.context.view_layer.objects.active = mesh_obj
        bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
        bpy.ops.object.vertex_group_normalize_all()
        bpy.ops.object.mode_set(mode='OBJECT')

    print("[auto_rig] Weight binding complete")


def export_glb(filepath, armature_obj):
    """리깅된 모델을 GLB로 내보내기"""
    bpy.ops.object.select_all(action='SELECT')

    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        use_selection=False,
        export_animations=False,
        export_skins=True,
        export_morph=False,
        export_apply=False,
        export_yup=True,       # Three.js 호환 (Y-up)
    )
    print(f"[auto_rig] Exported rigged GLB to {filepath}")


def verify_rig(armature_obj, meshes):
    """리깅 결과 검증"""
    bone_count = len(armature_obj.data.bones)
    print(f"[auto_rig] Verification:")
    print(f"  - Bones: {bone_count}")

    for mesh_obj in meshes:
        vg_count = len(mesh_obj.vertex_groups)
        vert_count = len(mesh_obj.data.vertices)
        # 웨이트가 할당되지 않은 정점 체크
        unweighted = 0
        for vert in mesh_obj.data.vertices:
            if len(vert.groups) == 0:
                unweighted += 1
        print(f"  - Mesh '{mesh_obj.name}': {vert_count} verts, {vg_count} groups, {unweighted} unweighted")

    if bone_count < 10:
        print("[auto_rig] WARNING: Too few bones!")


def main():
    args = parse_args()
    input_path = os.path.abspath(args.input)
    output_path = os.path.abspath(args.output)

    print(f"[auto_rig] Input: {input_path}")
    print(f"[auto_rig] Output: {output_path}")

    # 1. 씬 초기화
    clear_scene()

    # 2. GLB 임포트
    meshes = import_glb(input_path)

    # 3. Armature 생성
    armature_obj = create_armature(meshes)

    # 4. Weight 바인딩
    bind_weights(armature_obj, meshes)

    # 5. 검증
    verify_rig(armature_obj, meshes)

    # 6. 리깅된 GLB 내보내기
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    export_glb(output_path, armature_obj)

    print("[auto_rig] Done!")


if __name__ == '__main__':
    main()
```

### 3. 리깅 실행 쉘 스크립트

`backend/scripts/blender/run_rig.sh`:

```bash
#!/bin/bash
# 의류 GLB 자동 리깅 실행 스크립트
# 사용법: ./run_rig.sh [input.glb] [output.glb]

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"

INPUT="${1:-$PROJECT_ROOT/assets/glb/sample_garment.glb}"
OUTPUT="${2:-$PROJECT_ROOT/assets/rigged/sample_garment_rigged.glb}"

echo "=== AR-VTON Auto Rigging ==="
echo "Input:  $INPUT"
echo "Output: $OUTPUT"

# Blender 실행 경로 탐색
if command -v blender &> /dev/null; then
    BLENDER="blender"
elif [ -f "/c/Program Files/Blender Foundation/Blender 4.0/blender.exe" ]; then
    BLENDER="/c/Program Files/Blender Foundation/Blender 4.0/blender.exe"
elif [ -f "/c/Program Files/Blender Foundation/Blender 4.1/blender.exe" ]; then
    BLENDER="/c/Program Files/Blender Foundation/Blender 4.1/blender.exe"
elif [ -f "/c/Program Files/Blender Foundation/Blender 4.2/blender.exe" ]; then
    BLENDER="/c/Program Files/Blender Foundation/Blender 4.2/blender.exe"
else
    echo "ERROR: Blender not found. Install Blender 4.0+ and add to PATH."
    echo "Download: https://www.blender.org/download/"
    exit 1
fi

echo "Blender: $BLENDER"

# 출력 디렉토리 생성
mkdir -p "$(dirname "$OUTPUT")"

# Blender headless 실행
"$BLENDER" --background --python "$SCRIPT_DIR/auto_rig.py" -- --input "$INPUT" --output "$OUTPUT"

if [ $? -eq 0 ]; then
    echo "=== Rigging complete! ==="
    echo "Output: $OUTPUT"

    # 프론트엔드에도 복사
    FRONTEND_MODEL_DIR="$PROJECT_ROOT/frontend/public/models"
    cp "$OUTPUT" "$FRONTEND_MODEL_DIR/sample_garment_rigged.glb"
    echo "Copied to: $FRONTEND_MODEL_DIR/sample_garment_rigged.glb"
else
    echo "=== Rigging FAILED ==="
    exit 1
fi
```

### 4. FastAPI 리깅 서비스 래퍼

`backend/app/services/rigging.py`:

```python
"""
Blender 리깅 서비스 래퍼.
FastAPI에서 호출하여 비동기적으로 Blender headless 리깅을 실행한다.
"""

import asyncio
import subprocess
import os
import shutil
from pathlib import Path
from app.core.config import BASE_DIR, ASSETS_DIR, RIGGED_DIR


BLENDER_SCRIPT = BASE_DIR / "scripts" / "blender" / "auto_rig.py"


def find_blender() -> str | None:
    """시스템에서 Blender 실행 파일을 찾는다."""
    if shutil.which("blender"):
        return "blender"

    # Windows 기본 설치 경로 탐색
    for ver in ["4.2", "4.1", "4.0", "3.6"]:
        path = Path(f"C:/Program Files/Blender Foundation/Blender {ver}/blender.exe")
        if path.exists():
            return str(path)
    return None


async def rig_garment(input_path: str, output_path: str | None = None) -> dict:
    """
    Blender headless로 의류 GLB 리깅을 실행한다.

    Args:
        input_path: 원본 GLB 파일 경로
        output_path: 출력 GLB 파일 경로 (None이면 자동 생성)

    Returns:
        {"status": "success"|"error", "output_path": str, "message": str}
    """
    blender = find_blender()
    if not blender:
        return {
            "status": "error",
            "output_path": "",
            "message": "Blender not found. Install Blender 4.0+."
        }

    if not output_path:
        input_name = Path(input_path).stem
        output_path = str(RIGGED_DIR / f"{input_name}_rigged.glb")

    os.makedirs(os.path.dirname(output_path), exist_ok=True)

    cmd = [
        blender, "--background",
        "--python", str(BLENDER_SCRIPT),
        "--", "--input", input_path, "--output", output_path,
    ]

    try:
        process = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await asyncio.wait_for(process.communicate(), timeout=300)

        if process.returncode == 0:
            return {
                "status": "success",
                "output_path": output_path,
                "message": stdout.decode("utf-8", errors="replace"),
            }
        else:
            return {
                "status": "error",
                "output_path": "",
                "message": stderr.decode("utf-8", errors="replace"),
            }
    except asyncio.TimeoutError:
        return {
            "status": "error",
            "output_path": "",
            "message": "Rigging process timed out (300s limit)",
        }
    except Exception as e:
        return {
            "status": "error",
            "output_path": "",
            "message": str(e),
        }
```

### 5. Three.js Fallback 리깅 유틸리티

Blender를 사용할 수 없는 환경에서 브라우저 내에서 간소화된 리깅을 수행한다. 정점 위치 기반으로 웨이트를 할당한다.

`frontend/src/lib/rigging/simpleSkinning.ts`:

```typescript
/**
 * Three.js 기반 간소화 리깅 유틸리티.
 * Blender 리깅 불가 시 fallback으로 사용.
 * 메시 바운딩 박스 기반으로 본을 생성하고, 정점 위치 기반으로 웨이트를 할당한다.
 */
import * as THREE from 'three';

interface BoneDefinition {
  name: string;
  position: THREE.Vector3;
  parent: string | null;
}

/**
 * 의류 메시에 간소화된 스켈레톤을 생성하고 SkinnedMesh로 변환한다.
 */
export function createSimpleSkinning(mesh: THREE.Mesh): THREE.SkinnedMesh {
  const geometry = mesh.geometry.clone();
  const bbox = new THREE.Box3().setFromBufferAttribute(
    geometry.attributes.position as THREE.BufferAttribute
  );
  const size = bbox.getSize(new THREE.Vector3());
  const center = bbox.getCenter(new THREE.Vector3());
  const bottom = bbox.min.y;

  // 7개의 주요 본 정의 (간소화)
  const boneDefs: BoneDefinition[] = [
    { name: 'Hips',      position: new THREE.Vector3(0, bottom + size.y * 0.4, 0), parent: null },
    { name: 'Spine',     position: new THREE.Vector3(0, bottom + size.y * 0.5, 0), parent: 'Hips' },
    { name: 'Chest',     position: new THREE.Vector3(0, bottom + size.y * 0.65, 0), parent: 'Spine' },
    { name: 'Neck',      position: new THREE.Vector3(0, bottom + size.y * 0.85, 0), parent: 'Chest' },
    { name: 'LeftArm',   position: new THREE.Vector3(size.x * 0.3, bottom + size.y * 0.78, 0), parent: 'Chest' },
    { name: 'RightArm',  position: new THREE.Vector3(-size.x * 0.3, bottom + size.y * 0.78, 0), parent: 'Chest' },
    { name: 'Root',      position: new THREE.Vector3(0, bottom, 0), parent: null },
  ];

  // Bone 객체 생성
  const bones: THREE.Bone[] = [];
  const boneMap = new Map<string, THREE.Bone>();

  for (const def of boneDefs) {
    const bone = new THREE.Bone();
    bone.name = def.name;
    bone.position.copy(def.position);
    bones.push(bone);
    boneMap.set(def.name, bone);
  }

  // 부모-자식 관계 설정
  for (const def of boneDefs) {
    if (def.parent) {
      const parent = boneMap.get(def.parent);
      const child = boneMap.get(def.name);
      if (parent && child) {
        parent.add(child);
        // 자식 위치를 부모 로컬 좌표로 변환
        child.position.sub(parent.position);
      }
    }
  }

  // Skeleton 생성
  const skeleton = new THREE.Skeleton(bones);

  // 정점별 Skinning Weight 계산
  const posAttr = geometry.attributes.position as THREE.BufferAttribute;
  const vertexCount = posAttr.count;
  const skinIndices = new Float32Array(vertexCount * 4);
  const skinWeights = new Float32Array(vertexCount * 4);

  for (let i = 0; i < vertexCount; i++) {
    const y = posAttr.getY(i);
    const x = posAttr.getX(i);
    const normalizedY = (y - bottom) / size.y;

    // Y 좌표 기반 본 할당 (단순화)
    let boneIdx0 = 0, boneIdx1 = 1;
    let weight0 = 1, weight1 = 0;

    if (normalizedY < 0.45) {
      boneIdx0 = 0; // Hips
      boneIdx1 = 1; // Spine
      weight0 = 1 - normalizedY / 0.45;
      weight1 = normalizedY / 0.45;
    } else if (normalizedY < 0.65) {
      boneIdx0 = 1; // Spine
      boneIdx1 = 2; // Chest
      const t = (normalizedY - 0.45) / 0.2;
      weight0 = 1 - t;
      weight1 = t;
    } else if (normalizedY < 0.85) {
      boneIdx0 = 2; // Chest
      boneIdx1 = 3; // Neck
      const t = (normalizedY - 0.65) / 0.2;
      weight0 = 1 - t;
      weight1 = t;

      // 좌우 팔 영역 체크
      if (Math.abs(x) > size.x * 0.2) {
        const armBone = x > 0 ? 4 : 5; // LeftArm / RightArm
        const armInfluence = Math.min(1, (Math.abs(x) - size.x * 0.2) / (size.x * 0.3));
        weight0 *= (1 - armInfluence);
        weight1 = armInfluence;
        boneIdx1 = armBone;
      }
    } else {
      boneIdx0 = 3; // Neck
      weight0 = 1;
    }

    const idx = i * 4;
    skinIndices[idx] = boneIdx0;
    skinIndices[idx + 1] = boneIdx1;
    skinIndices[idx + 2] = 0;
    skinIndices[idx + 3] = 0;

    skinWeights[idx] = weight0;
    skinWeights[idx + 1] = weight1;
    skinWeights[idx + 2] = 0;
    skinWeights[idx + 3] = 0;
  }

  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(skinIndices), 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeights, 4));

  // SkinnedMesh 생성
  const skinnedMesh = new THREE.SkinnedMesh(geometry, mesh.material);
  skinnedMesh.add(bones[0]); // Root bone을 메시에 추가
  skinnedMesh.bind(skeleton);
  skinnedMesh.name = mesh.name + '_skinned';

  return skinnedMesh;
}
```

### 6. 리깅 실행 및 결과물 배치

Blender가 사용 가능한 경우 리깅을 실행한다:

```bash
cd C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104
chmod +x backend/scripts/blender/run_rig.sh
bash backend/scripts/blender/run_rig.sh
```

성공하면 다음 파일이 생성된다:
- `assets/rigged/sample_garment_rigged.glb`
- `frontend/public/models/sample_garment_rigged.glb`

실패하면 fallback 리깅을 사용하되, Blender 스크립트 코드는 그대로 유지한다.

## 생성/수정 파일 목록

```
backend/scripts/blender/
├── auto_rig.py                  (신규 - Blender 리깅 스크립트)
└── run_rig.sh                   (신규 - 실행 쉘 스크립트)

backend/app/services/
└── rigging.py                   (신규 - FastAPI 리깅 서비스)

frontend/src/lib/rigging/
└── simpleSkinning.ts            (신규 - Three.js fallback 리깅)

assets/rigged/
└── sample_garment_rigged.glb    (생성됨 - 리깅된 GLB)

frontend/public/models/
└── sample_garment_rigged.glb    (복사됨)
```

## 검증 체크리스트

- [ ] `backend/scripts/blender/auto_rig.py` 파일이 존재하고 문법 에러 없음
- [ ] `backend/scripts/blender/run_rig.sh` 실행 가능 (`chmod +x` 적용됨)
- [ ] `backend/app/services/rigging.py` 파일이 존재하고 import 에러 없음
- [ ] `frontend/src/lib/rigging/simpleSkinning.ts` TypeScript 컴파일 에러 없음
- [ ] (Blender 있는 경우) `run_rig.sh` 실행 시 리깅된 GLB 생성됨
- [ ] (Blender 있는 경우) 리깅된 GLB가 `frontend/public/models/`에 복사됨
- [ ] (Blender 없는 경우) fallback 경로가 명확히 문서화됨

## 주의사항
- Blender의 Bone Heat Weighting은 닫힌 메시에서 잘 작동한다. TRELLIS.2 생성 메시가 열린 면(open surface)이면 Envelope Weights 폴백이 자동 적용된다.
- GLB 내보내기 시 `export_yup=True` 설정은 Three.js의 Y-up 좌표계와 호환된다. Blender는 Z-up이므로 자동 변환된다.
- Blender 4.0 이상을 권장한다. 3.x 버전은 glTF 익스포터의 skinning 관련 버그가 있을 수 있다.
- 리깅된 GLB 파일 크기가 원본보다 약간 커질 수 있다 (bone + weight 데이터 추가).

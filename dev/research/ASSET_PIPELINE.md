# 에셋 파이프라인 설계 문서

> AutoFit v2 WebAR — 3D 의류 에셋 생성부터 런타임 배포까지

## 1. 개요

AutoFit v2의 3D 의류 에셋은 다음 파이프라인을 거쳐 최종 런타임에 배포된다.

```
Meshy AI (또는 CLO3D)  →  Blender 후처리  →  gltf-transform 최적화  →  런타임 에셋
    (AI 생성)              (리토폴로지/       (Draco + KTX2 압축)       (CDN / 정적 서빙)
                            리깅/텍스처)
```

- **입력**: 텍스트 프롬프트 또는 참조 이미지
- **출력**: Draco 압축된 GLB + KTX2 텍스처
- **목표**: 모바일 기기에서 60fps 렌더링 가능한 경량 에셋

---

## 2. 에셋 생성 워크플로우

### Step 1: AI 의류 생성 (Meshy AI)

| 항목 | 설명 |
|------|------|
| 생성 방식 | Text-to-3D 또는 Image-to-3D |
| 출력 포맷 | FBX / OBJ |
| 해상도 | 고폴리 (리토폴로지 필요) |
| 대안 | CLO3D로 직접 의류 모델링 (정밀 패턴 필요 시) |

**주의사항:**
- AI 생성 모델은 폴리곤이 불규칙하므로 반드시 리토폴로지 수행
- UV가 자동 생성되므로 Blender에서 재작업 필요
- 메쉬 방향(법선)이 뒤집힌 경우 Blender에서 `Recalculate Outside` 적용

### Step 2: Blender 후처리

Blender 3.6+ 기준으로 다음 작업을 순차 수행한다.

#### 2-1. 리토폴로지 (고폴리 → 저폴리)
- Quad Remesher 또는 Instant Meshes 활용
- 목표 삼각형 수: 모바일 3,000~8,000 / 데스크톱 8,000~15,000
- 에지 루프가 의류 솔기(seam)를 따르도록 조정

#### 2-2. UV 언랩 + 텍스처 베이킹
- 고폴리 → 저폴리로 노멀맵 베이킹
- UV 아일랜드 패딩: 최소 4px (밉맵 블리딩 방지)
- 텍스처 베이킹 대상: Base Color, Normal, ORM (팩킹)

#### 2-3. 본 리깅 (의류 변형용)
- 바디 아마처에 의류 메쉬 바인딩 (Armature Deform)
- 버텍스 가중치 페인팅으로 관절 변형 조정
- 의류 타입별 필수 본 구성:
  - 상의: spine, chest, shoulder_L/R, upper_arm_L/R
  - 하의: hips, upper_leg_L/R, lower_leg_L/R
  - 원피스: 상의 + 하의 전체

#### 2-4. 물리 시뮬레이션 설정 (VAT 베이킹용)
- Cloth 시뮬레이션으로 자연스러운 주름 생성
- VAT(Vertex Animation Texture)로 베이킹하여 런타임 재생
- 프레임 수: 30~60 프레임 (걷기/회전 동작)

#### 2-5. Blender Python 자동화 스크립트
```python
# scripts/blender_export.py
# Blender에서 --background 모드로 실행
# 사용법: blender --background --python scripts/blender_export.py -- input.fbx output.glb
```

주요 자동화 항목:
- FBX 임포트 → 스케일/축 보정
- 머티리얼을 glTF PBR로 변환
- LOD(Level of Detail) 자동 생성
- GLB 내보내기 (Draco 미적용 — 다음 단계에서 처리)

### Step 3: 에셋 최적화

#### gltf-transform: GLB 변환 + Draco 메쉬 압축
```bash
# Draco 압축 적용
npx gltf-transform draco input.glb output.glb \
  --method edgebreaker \
  --encode-speed 5 \
  --decode-speed 5 \
  --quantize-position 14 \
  --quantize-normal 10 \
  --quantize-texcoord 12

# 미사용 데이터 정리
npx gltf-transform prune output.glb output.glb

# 메쉬 결합 (드로우콜 최소화)
npx gltf-transform join output.glb output.glb
```

#### KTX2: 텍스처 압축 (GPU 디코딩)
```bash
# 텍스처를 KTX2 (ETC1S/UASTC) 포맷으로 변환
npx gltf-transform ktx2 output.glb output.glb \
  --slots "baseColorTexture,normalTexture,occlusionTexture,metallicRoughnessTexture" \
  --compression uastc \
  --quality 128
```

#### 검증
```bash
# 폴리곤 수, 텍스처 크기, 파일 크기 확인
npx gltf-transform inspect output.glb
```

검증 기준:
- 삼각형 수가 대상 범위 내인지
- 텍스처 해상도가 규격에 맞는지
- 최종 파일 크기가 목표 이내인지

---

## 3. 에셋 규격

| 대상 | 삼각형 수 | 텍스처 해상도 | 파일 크기 목표 |
|------|-----------|---------------|----------------|
| 의류 (모바일) | 3,000~8,000 | 1024x1024 | < 2MB |
| 의류 (데스크톱) | 8,000~15,000 | 2048x2048 | < 5MB |
| 바디 프리셋 | 5,000~10,000 | 1024x1024 | < 3MB |
| 액세서리 | 1,000~3,000 | 512x512 | < 1MB |

**LOD 전략 (선택사항):**

| LOD 레벨 | 삼각형 비율 | 사용 거리 |
|----------|-------------|-----------|
| LOD0 | 100% | 0~2m |
| LOD1 | 50% | 2~5m |
| LOD2 | 25% | 5m+ |

---

## 4. 텍스처 채널

모든 텍스처는 glTF 2.0 PBR(Metallic-Roughness) 워크플로우를 따른다.

| 채널 | 접미사 | 설명 | 포맷 |
|------|--------|------|------|
| Base Color | `_basecolor` | PBR 기본 색상 (알파 = 투명도) | sRGB |
| Normal | `_normal` | 표면 주름/디테일 (탄젠트 스페이스) | Linear |
| ORM | `_orm` | R=Occlusion, G=Roughness, B=Metallic (팩킹) | Linear |

**ORM 팩킹 규칙:**
- R 채널: Ambient Occlusion (0=차폐, 1=노출)
- G 채널: Roughness (0=매끈, 1=거친)
- B 채널: Metallic (0=비금속, 1=금속 — 의류는 대부분 0)

---

## 5. 네이밍 규칙

### 에셋 파일
```
{category}_{name}_{variant}.glb

카테고리:
  top     — 상의 (티셔츠, 셔츠, 자켓 등)
  bottom  — 하의 (바지, 스커트 등)
  dress   — 원피스/투피스
  acc     — 액세서리 (모자, 가방, 안경 등)

예시:
  top_tshirt_white.glb
  top_hoodie_black.glb
  bottom_jeans_blue.glb
  bottom_skirt_red.glb
  dress_summer_floral.glb
  acc_cap_navy.glb
```

### 텍스처 파일
```
{category}_{name}_{variant}_{channel}.{ext}

예시:
  top_tshirt_white_basecolor.png
  top_tshirt_white_normal.png
  top_tshirt_white_orm.png
```

---

## 6. 바디 메쉬 프리셋

사용자 체형에 맞는 바디 메쉬를 선택하여 의류를 피팅한다.

### 프리셋 목록

| 프리셋 ID | 파일명 | 성별 | 사이즈 |
|-----------|--------|------|--------|
| 1 | `body_male_S.glb` | 남성 | S |
| 2 | `body_male_M.glb` | 남성 | M |
| 3 | `body_male_L.glb` | 남성 | L |
| 4 | `body_male_XL.glb` | 남성 | XL |
| 5 | `body_female_S.glb` | 여성 | S |
| 6 | `body_female_M.glb` | 여성 | M |
| 7 | `body_female_L.glb` | 여성 | L |
| 8 | `body_female_XL.glb` | 여성 | XL |

### 바디 메쉬 사양
- 폴리곤: 5,000~10,000 삼각형
- 리깅: Mixamo 호환 아마처 (65 본)
- 블렌드 셰이프: 체형 조절용 (shoulder_width, waist, hip)
- T-포즈 기준 내보내기

---

## 7. 스크립트

### optimize.sh — gltf-transform + Draco 일괄 압축

```bash
#!/bin/bash
# 사용법: ./scripts/optimize.sh <입력 디렉토리> <출력 디렉토리>
#
# 입력 디렉토리 내 모든 .glb 파일을 Draco 압축 + KTX2 변환하여
# 출력 디렉토리에 저장한다.

INPUT_DIR="${1:?입력 디렉토리를 지정하세요}"
OUTPUT_DIR="${2:?출력 디렉토리를 지정하세요}"

mkdir -p "$OUTPUT_DIR"

for file in "$INPUT_DIR"/*.glb; do
    filename=$(basename "$file")
    echo "[최적화] $filename ..."

    # Draco 압축
    npx gltf-transform draco "$file" "$OUTPUT_DIR/$filename" \
        --method edgebreaker \
        --quantize-position 14 \
        --quantize-normal 10 \
        --quantize-texcoord 12

    # KTX2 텍스처 압축
    npx gltf-transform ktx2 "$OUTPUT_DIR/$filename" "$OUTPUT_DIR/$filename" \
        --compression uastc \
        --quality 128

    # 미사용 데이터 정리
    npx gltf-transform prune "$OUTPUT_DIR/$filename" "$OUTPUT_DIR/$filename"

    echo "[완료] $filename → $(du -h "$OUTPUT_DIR/$filename" | cut -f1)"
done

echo "=== 전체 최적화 완료 ==="
```

### validate.sh — 폴리곤/텍스처/크기 검증

```bash
#!/bin/bash
# 사용법: ./scripts/validate.sh <에셋 디렉토리>
#
# 에셋 디렉토리 내 모든 .glb 파일의 규격을 검증한다.

ASSET_DIR="${1:?에셋 디렉토리를 지정하세요}"
MAX_FILE_SIZE_MB=5
ERRORS=0

for file in "$ASSET_DIR"/*.glb; do
    filename=$(basename "$file")
    filesize=$(du -m "$file" | cut -f1)

    echo "--- 검증: $filename ---"

    # 파일 크기 확인
    if [ "$filesize" -gt "$MAX_FILE_SIZE_MB" ]; then
        echo "  [경고] 파일 크기 초과: ${filesize}MB (목표: <${MAX_FILE_SIZE_MB}MB)"
        ERRORS=$((ERRORS + 1))
    else
        echo "  [통과] 파일 크기: ${filesize}MB"
    fi

    # gltf-transform inspect로 상세 정보 출력
    npx gltf-transform inspect "$file"

    echo ""
done

if [ "$ERRORS" -gt 0 ]; then
    echo "=== 검증 실패: ${ERRORS}개 경고 발견 ==="
    exit 1
else
    echo "=== 전체 검증 통과 ==="
fi
```

---

## 8. 디렉토리 구조

```
data/
├── assets/
│   ├── raw/                    # 원본 에셋 (FBX, OBJ — Git 미추적)
│   │   ├── top_tshirt_white.fbx
│   │   └── ...
│   ├── processed/              # Blender 후처리 결과 (GLB — Git 미추적)
│   │   ├── top_tshirt_white.glb
│   │   └── ...
│   └── optimized/              # 최종 런타임 에셋 (압축 GLB — Git 추적)
│       ├── garments/
│       │   ├── top_tshirt_white.glb
│       │   └── ...
│       └── body/
│           ├── body_male_S.glb
│           └── ...
├── textures/                   # 개별 텍스처 (GLB에 임베딩되지 않은 경우)
└── presets/                    # 재질 프리셋 JSON
    ├── cotton.json
    ├── denim.json
    └── silk.json
```

# 의류 GLB 리깅 스크립트

MHR 126본 아바타(`rigged_avatar.glb`)의 스킨 가중치를 정적 의류 메시에 전이하는 3가지 방법.

## 사전 요구사항

- **Blender 4.x** (https://www.blender.org/download/)
- `rigged_avatar.glb` — `ever/frontend/public/models/` 에 위치
- 리깅할 정적 의류 GLB 파일

---

## Track A: 자동 리깅 (Weight Transfer)

가장 빠름. 품질은 의류 형태에 따라 다름.

```bash
# Blender 경로를 환경에 맞게 수정
# Windows: "C:\Program Files\Blender Foundation\Blender 4.x\blender.exe"
# Mac: /Applications/Blender.app/Contents/MacOS/Blender

blender --background --python scripts/blender/auto_rig_weight_transfer.py -- \
  --avatar ever/frontend/public/models/rigged_avatar.glb \
  --garment ever/frontend/public/models/trellis2_output.glb \
  --output ever/frontend/public/models/garment_auto.glb \
  --type upper
```

### 옵션
| 옵션 | 기본값 | 설명 |
|---|---|---|
| `--type` | `upper` | 의류 유형: `upper`(상의), `lower`(하의), `full`(전신) |
| `--cleanup-threshold` | `0.01` | 이 값 미만 가중치를 0으로 정리 |

---

## Track B: 배치 자동화 (스무딩 추가)

Track A + 가중치 스무딩 + 문제 영역 자동 보정.

```bash
# 단일 파일
blender --background --python scripts/blender/batch_auto_rig.py -- \
  --avatar ever/frontend/public/models/rigged_avatar.glb \
  --garment ever/frontend/public/models/trellis2_output.glb \
  --output-dir ever/frontend/public/models/output/ \
  --type upper

# 배치 (디렉토리 내 모든 GLB)
blender --background --python scripts/blender/batch_auto_rig.py -- \
  --avatar ever/frontend/public/models/rigged_avatar.glb \
  --input-dir path/to/static_garments/ \
  --output-dir path/to/rigged_output/ \
  --type upper
```

### 추가 옵션
| 옵션 | 기본값 | 설명 |
|---|---|---|
| `--smooth-iterations` | `3` | 가중치 스무딩 반복 횟수 |
| `--smooth-factor` | `0.5` | 스무딩 강도 (0~1) |

---

## Track C: 수동 리깅

[MANUAL_RIGGING_GUIDE.md](MANUAL_RIGGING_GUIDE.md) 참조.

---

## 결과 확인

3가지 산출물을 `/fit-test`에서 비교:

```bash
# Track A 결과 확인
cp ever/frontend/public/models/garment_auto.glb \
   ever/frontend/public/models/trellis2_output.glb

# Track B 결과 확인
cp ever/frontend/public/models/output/trellis2_output_rigged.glb \
   ever/frontend/public/models/trellis2_output.glb

# Track C 결과 확인
cp path/to/garment_manual.glb \
   ever/frontend/public/models/trellis2_output.glb

# 확인
cd ever/frontend
pnpm dev
# → http://localhost:3000/fit-test → DebugFab > Status 탭
```

### 합격 기준 (validateGarmentAsset)
- SkinnedMesh >= 1
- 필수 본 10종 존재
- Meter 스케일 (bbox height 0.1~3.0m)
- Bind pose 정상 (비정상 scale/rotation 없음)

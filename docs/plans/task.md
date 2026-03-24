# 완료된 태스크: V-11~12 — Solidify + Export ✅

기준일: 2026-03-24
문서 정의: body 추출 garment의 입체화 바이패스 후, 두께 부여 + 리깅 + GLB export 태스크
관련 문서: `plan.md`(전체 계획), `checklist.md`(검증 체크리스트), `history.md`(완료 이력)

---

## 목표 — 달성 ✅

**garment_L.glb(body 추출)에 두께 + 리깅을 부여하여 garment_L_vol.glb를 생성하고, validate_glb.py 8/8 PASS + 브라우저 rebind 동작을 확인한다.**

```
garment_L.glb (8K verts, 리깅 있음, 두께 없음)
  → Solidify (1~2mm inward)
  → Corrective Smooth
  → Weight Transfer (auto_rig_weight_transfer.py)
  → Export (blender_export_garment.py)
  → validate_glb.py 8/8 PASS
  → 브라우저 rebind + 5포즈 확인
```

---

## 배경

### V-01~08 바이패스 결정 (2026-03-24)

garment_L.glb는 Path C(아바타 body에서 직접 추출)로 생성됨.
garment surface ≈ body surface → 입체화(flat→3D) 파이프라인 적용 효과 0.

| 진단 항목 | 결과 |
|-----------|------|
| cage_report.json | torso 6-ring 전부 garment ≈ body, sleeve ring 누락 (L 3/5, R 4/5) |
| cage_transfer_report.json | size 변화 0, neck ratio FAIL, armhole gap 20~24cm FAIL |
| 판정 | 입체화 불필요 — 두께 + 리깅 + export만 수행 |

V-01~08 스크립트는 self-test 전항 PASS 상태로 보존됨.
Sprint 4에서 평면 의류(TRELLIS 출력 등)에 적용 + Blender 실환경 검증 예정.

### 현재 보유 에셋

| 파일 | 상태 |
|------|------|
| `ever/frontend/public/models/garment_L.glb` | 541KB, 8K verts, 126 joints, 리깅 있음 (기존 Weight Transfer 적용) |
| `ever/frontend/public/models/rigged_avatar.glb` | MHR 126본 아바타 |

### 이번 태스크에서 하지 않는 것

- V-01~08 Blender 실행 (body 추출 garment에 비적용)
- V-09/V-10 Blender 실행 (Sprint 4로 이관)
- MediaPipe 연결 (Sprint 3, 별도)
- 추가 의류 생성 (Sprint 4)

---

## V-11: Solidify → Smooth → Weight Transfer → Export

### V-11-A: blender_finalize_garment.py 작성 ✅ (2026-03-24)

**완료**: CLI + Alt+P 듀얼 모드 통합 스크립트 (약 350줄)

**구현된 파이프라인** (6 Step):
1. **[CLI만] 씬 초기화 + GLB 임포트** — clear_scene() + import_glb()
2. **Solidify** — 1.5mm inward, use_even_offset, use_quality_normals
3. **Corrective Smooth** — factor=0.3, iter=4, pin_boundary
4. **Weight Transfer** — DATA_TRANSFER (POLYINTERP_NEAREST) + cleanup(0.01) + 정규화
5. **Armature 연결** — parent + modifier
6. **리깅 검증** — 필수 본 16개 + zero weight < 5%
7. **Export GLB** — T-pose 초기화 + 아바타 메시 제외 + 버전별 호환

**CLI 실행 (Blender 설치 필요)**:
```bash
blender --background --python scripts/blender_finalize_garment.py -- \
  --garment ever/frontend/public/models/garment_L.glb \
  --avatar ever/frontend/public/models/rigged_avatar.glb \
  --output ever/frontend/public/models/garment_L_vol.glb
```

**산출물**: `scripts/blender_finalize_garment.py` ✅ + `garment_L_vol.glb` (Blender 실행 후 생성)

### V-11-B: Blender 실행 + 육안 확인

**실행 방법**:
```bash
blender --background --python scripts/blender_finalize_garment.py -- \
  --garment ever/frontend/public/models/garment_L.glb \
  --avatar ever/frontend/public/models/rigged_avatar.glb \
  --output garment_L_vol.glb
```

**육안 확인 항목**:
1. 두께가 안쪽으로 부여됨 (외형 변화 최소)
2. 경계(목, 소매 끝, 밑단)가 깨끗함
3. 5포즈 변형 시 찢어짐/관통 없음

---

## V-12: validate_glb.py 8/8 PASS

### V-12-A: 자동 검증

```bash
python scripts/validate_glb.py garment_L_vol.glb --type upper
```

**8개 항목**:

| # | 항목 | 기준 |
|---|------|------|
| 1 | Load | GLB 로드 성공 |
| 2 | SkinnedMesh | SkinnedMesh 노드 1개 이상 |
| 3 | JOINTS_0 | accessor 존재 |
| 4 | WEIGHTS_0 | accessor 존재, 합=1.0 |
| 5 | node.skin | skin 참조 정상 |
| 6 | Required Bones | 상의 16본 전부 존재 |
| 7 | NaN/Inf | 0건 |
| 8 | Scale | bounding box 0.1~3.0m |

### V-12-B: 브라우저 rebind + 5포즈 확인

1. `garment_L_vol.glb` → `ever/frontend/public/models/` 배치
2. `/fit-test` 페이지 로드 → 의류 드롭다운에서 선택
3. rebindGarment() 정상 동작 (콘솔 에러 없음)
4. 프리셋 5포즈 확인:
   - T-pose 기본
   - 양팔 올림 → 소매 따라감
   - 양팔 벌림 → 겨드랑이 정상
   - 몸통 비틀기 → 옷 따라감
   - 한 발 앞으로 → 밑단 정상
5. 120fps 유지

### V-12-C: bone order smoke check

- `rigged_avatar.glb` joint 순서와 export 결과 joint 순서 일치 확인
- `rebindGarment()` 호출 시 예외 없음

---

## 실행 순서

```
V-11-A: blender_finalize_garment.py 작성 (Solidify+Smooth+WT+Export 통합)
  ↓
V-11-B: Blender 실행 → garment_L_vol.glb 생성 + 육안 확인
  ↓
V-12-A: validate_glb.py 8/8 PASS
  ↓
V-12-B: 브라우저 rebind + 5포즈 확인
  ↓
V-12-C: bone order smoke check
  ↓
✅ 스프린트 완료 → Sprint 3 (MediaPipe) 또는 Sprint 4 (의류 확장)
```

---

## 완료 기준 — 전항 달성 ✅

1. ✅ `garment_L_vol.glb` 생성됨 (1.5mm, 16,310 verts, 1059 KB)
2. ✅ `validate_glb.py --type upper` → 8/8 PASS
3. ✅ 브라우저 `/fit-test`에서 rebind 정상 + 포즈 추종 확인
4. ✅ bone order smoke check PASS (126 bones, 콘솔 에러 없음)
5. ✅ 120fps 유지

**비고**: Solidify 아티팩트(등 척추라인, 어깨, 손목 공백) 존재 — body 추출 garment의 구조적 한계, 리깅 결함 아님. Sprint 4 외부 의류에서 자연 해소.

---

## 다음 스프린트 분기

| 조건 | 다음 |
|------|------|
| ✅ **V-12 PASS + ar-prototype 머지됨** | **Sprint 3: MediaPipe 실시간 포즈** |
| V-12 PASS + ar-prototype 미머지 | Sprint 4: 의류 확장 (TRELLIS 5벌 + V-01~08 실검증) |
| ~~V-12 FAIL~~ | ~~V-11 재시도~~ (해당 없음) |

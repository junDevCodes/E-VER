# 의류 입체화 검증 체크리스트

기준일: 2026-03-24
문서 정의: 의류 입체화 (Garment Volumization) 스프린트 검증 항목 관리
관련 문서: `plan.md`(전체 계획), `task.md`(현재 태스크), `history.md`(완료 이력)

---

## 이전 스프린트 (완료)

### GA-01~08: 의류 에셋 파이프라인 ✅

- [x] bone contract 확정 (mhr-bones.ts, 16/8/22본)
- [x] validate_glb.py 동작 (8항목, PASS/REJECTED)
- [x] garment_L.glb 생성 (541KB, 8K verts, 8/8 PASS)
- [x] public/models/ 배치 완료

### RT-01~09: 빌드 복구 + 런타임 + E2E ✅

- [x] pnpm build PASS (Next.js 16.1.6, 548 tests)
- [x] AvatarLoader, GarmentLoader, rebindGarment 구현
- [x] DebugPosePlayer + TryOnScene 구현
- [x] 프리셋 9종 검증 (120fps)
- [x] bone-config.ts 축 매핑 확정

---

## 현재 스프린트: 의류 입체화 (Volumization)

### 실행 구조 (수정됨 2026-03-24)

```
V-00: 계약 확정 ✅
V-01~08: 코드 완성 ✅ → Blender 실행 BYPASS (body 추출 garment 비적용)
V-09~10: 검증 스크립트 완성 ✅ (self-test PASS, Blender 검증은 Sprint 4)
V-11: Solidify + Export ✅ (garment_L_vol.glb 1059KB, 16310 verts)
V-12: validate_glb 8/8 PASS ✅ + 브라우저 rebind + 포즈 추종 PASS ✅
```

### BYPASS 근거 (V-01~08 Blender 실행 건너뛰기)

> **근본 원인**: garment_L.glb는 Path C(아바타 body 추출)로 생성됨.
> garment surface ≈ body surface → 입체화(flat→3D) 파이프라인 적용 효과 0.
>
> **cage_report.json**: torso 6-ring 전부 garment ≈ body 크기, sleeve ring 누락(L 3/5, R 4/5)
> **cage_transfer_report.json**: size 변화 0, neck ratio FAIL, armhole gap 20~24cm FAIL
>
> **보존**: V-01~08 스크립트 + self-test 전항 PASS → Sprint 4 평면 의류에 적용 예정

---

### V-00: 계약 확정 — 앵커/단위/비율/프로필 ✅

- [x] 단위 정책 확정: Blender 내부 m, config cm, 리포트 cm
- [x] 변환 진입점 단일화 (cm → m 변환 1곳에서만)
- [x] 앵커 스키마 정의 (ANC_* Named Empty 8개)
- [x] seam landmark 정의 (SL_center_front/back, SL_side_seam_L/R)
- [x] 앵커 JSON export 기능 (`anchor_positions.json`)
- [x] TEMPLATE_RATIO 정의 (ring별 a:b 목표 비율, 맨투맨 기준)
- [x] SILHOUETTE_PROFILES 정의 (standard/fitted/relaxed, mm 단위)
- [x] 고정값 5개 정의 (shoulder, total_length, sleeve, chest_flat_eq, hem_flat_eq)
- [x] `scripts/garment_volumize_config.py` 작성

### V-01~06: Cage 생성 + 타원 솔버 + 재배치 — 코드 ✅ / Blender BYPASS

- [x] `scripts/blender_proxy_cage.py` 작성 (551줄, self-test 7항목 PASS)
- [x] `scripts/ellipse_section_solver.py` 작성 (350줄, self-test 10항목 PASS)
- [x] `scripts/blender_sectional_solve.py` 작성 (420줄, self-test 12항목 PASS)
- [x] 코드 수준 검증 완료 (AST parse, config 연동, 단위 변환, 알고리즘 정합성)
- [ ] ~~Blender 실행 검증~~ → BYPASS (body 추출 garment 비적용, Sprint 4 평면 의류에서 수행)

### V-07~08: Cage Transfer + Smoothing — 코드 ✅ / Blender BYPASS

- [x] `scripts/blender_cage_transfer.py` 작성 (570줄, self-test 7항목 PASS)
- [x] 코드 수준 검증 완료
- [ ] ~~Blender 실행 + 육안 검증~~ → BYPASS (동일 사유)

### V-09~10: 검증 스크립트 — 코드 ✅ / Blender 검증 Sprint 4

- [x] `scripts/blender_verify_metrics.py` 작성 (530줄, self-test 16항목 PASS)
- [x] `scripts/blender_verify_fit.py` 작성 (470줄, self-test 12항목 PASS)
- [ ] ~~Blender 실행 검증~~ → Sprint 4에서 평면 의류 + V-11 산출물 대상 실행

### V-11: Solidify → Export ✅ (2026-03-24)

- [x] `blender_finalize_internal.py` Blender 내부 실행 스크립트 작성
- [x] Solidify modifier 적용 (1.5mm, inward) — 8,155 → 16,310 verts
- [x] Smooth 적용 (factor=0.5, repeat=3)
- [x] 기존 vertex groups 보존 (126개 → Solidify 자동 전파)
- [x] Armature 연결 (avatar body_world 126본)
- [x] 리깅 검증 PASS (필수 본 16/16, zero weight 0%)
- [x] Blender 5.1 실행 → `garment_L_vol.glb` 생성 (1059 KB)

### V-12: validate_glb.py 8/8 PASS ✅ (2026-03-24)

- [x] Load PASS (meshes=1, nodes=128)
- [x] SkinnedMesh PASS (garment_top_L)
- [x] JOINTS_0 PASS
- [x] WEIGHTS_0 PASS
- [x] node.skin PASS (skin [0])
- [x] Required Bones PASS (upper 16본 전체, skin joints 126개)
- [x] NaN/Inf PASS (16,310 vertices 정상)
- [x] Scale PASS (bbox 1.259 x 0.821 x 0.394m)
- [x] **전체 8/8 PASS**
- [x] garment_L_vol.glb 배치 → `ever/frontend/public/models/`

---

## 스프린트 완료 게이트

### Hard Gate (전항 필수)

**코드 수준 (완료)**:
- [x] proxy cage 스크립트 작성 + self-test PASS
- [x] ellipse solver 스크립트 작성 + self-test PASS
- [x] impossibility 판정 스크립트 작성 + self-test PASS
- [x] cage transfer 스크립트 작성 + self-test PASS
- [x] 5-metric 검증 스크립트 작성 + self-test PASS
- [x] clearance 검증 스크립트 작성 + self-test PASS

**V-11~12 산출물 (완료)**:
- [x] validate_glb.py 8/8 PASS (garment_L_vol.glb — 16,310 verts, 1059 KB)
- [x] bone order smoke check PASS (rebindGarment 126 bones, 1 mesh, 콘솔 에러 없음)
- [x] 브라우저 포즈 추종 확인 (120fps, 팔 회전 추종 정상, Solidify 아티팩트만 존재 — 리깅 무관)

### Robustness Gate (Sprint 4에서 검증)

> body 추출 garment에서는 의미 없음 → Sprint 4 평면 의류 대상 검증으로 이관

- [ ] anchor 측정 재현성: 동일 파일 재측정 편차 <= 0.2cm
- [ ] ring ordering 안정성: seam landmark 역전 0건
- [ ] transfer binding 성공률: 샘플 3벌 이상에서 bind 실패 0건

### Soft Gate (Sprint 4에서 검증)

- [ ] neck opening 연속성
- [ ] armhole continuity L/R < 0.5cm
- [ ] 육안 검사: 자연스러운 의류 형태

---

## Phase 6: Grading (Sprint 4)

### V-13: L → S~3XL Grading

- [ ] 사이즈표 입력 (6사이즈 × 5 metric)
- [ ] 중간 ring 보간 규칙 적용 (R3, R4)
- [ ] ring-per-ring solve 동작
- [ ] 6사이즈 GLB 생성

### V-14: 배치 검증

- [ ] 6사이즈 × 5-metric 전항 오차 이내
- [ ] 6사이즈 × clearance PASS
- [ ] 6사이즈 × validate_glb.py 8/8 PASS
- [ ] 6사이즈 × Blender 포즈 추종 확인

---

## Sprint 4 통합 검증 계획

> V-01~10 Blender 실행 검증 + Robustness/Soft Gate를 Sprint 4 평면 의류에서 일괄 수행

| 검증 항목 | 대상 | 기준 |
|-----------|------|------|
| V-01~06 cage+solve | TRELLIS/외부 의류 | cage 생성 → 타원 solve → 재배치 동작 |
| V-07~08 transfer | 〃 | Surface Deform bind 성공, seam 연속 |
| V-09 5-metric | 〃 | 5항목 오차 이내 |
| V-10 clearance | 〃 | 관통 0건, very tight < 5% |
| Robustness | 〃 | 앵커 재현 ≤ 0.2cm, 역전 0건, bind 실패 0건 |
| Soft | 〃 | neck/armhole 연속성, 육안 형태 |

---

## Sprint 3 (MediaPipe, 보류) — 백업: `docs/plans/s3-sprint-backup/`

S3-00 ~ S3-08: dev pull 후 진행. 체크리스트는 백업 참조.

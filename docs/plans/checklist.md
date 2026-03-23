# 의류 입체화 검증 체크리스트

기준일: 2026-03-23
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

### 병렬 실행 구조

```
Step 0: V-00 (단독) ✅ ────────────────────────────────────────
Step 1: Session A [V-01~03 cage]  ∥  Session B [V-04~05 solver]
Step 2: V-06 합류 (arc-length) ───────────────────────────────
Step 3: Session A [V-07~08 transfer] ∥ Session B [V-09~10 verify]
Step 4: V-11~12 (순차) ──────────────────────────────────────
```

### V-00: 계약 확정 — 앵커/단위/비율/프로필 [Step 0, 단독] ✅

- [x] 단위 정책 확정: Blender 내부 m, config cm, 리포트 cm
- [x] 변환 진입점 단일화 (cm → m 변환 1곳에서만)
- [x] 앵커 스키마 정의 (ANC_* Named Empty 8개)
- [x] seam landmark 정의 (SL_center_front/back, SL_side_seam_L/R)
- [x] 앵커 JSON export 기능 (`anchor_positions.json`)
- [x] TEMPLATE_RATIO 정의 (ring별 a:b 목표 비율, 맨투맨 기준)
- [x] SILHOUETTE_PROFILES 정의 (standard/fitted/relaxed, mm 단위)
- [x] 고정값 5개 정의 (shoulder, total_length, sleeve, chest_flat_eq, hem_flat_eq)
- [x] `scripts/garment_volumize_config.py` 작성

### V-01: Torso 6-Ring + Canonical Cage [Step 1, Session A]

- [ ] ring 6개 Z 높이 탐색 (R0~R5)
- [ ] garment vertex 추출 (ring별 측정용)
- [ ] seam landmark 탐색 (center_front/back, side_seam_L/R)
- [ ] canonical cage 생성: ring당 32 vertex 고정 topology
- [ ] 4사분면 vertex 정렬 (front/right/back/left × 8)
- [ ] ring 간 quad face 연결
- [ ] body 단면에 대한 vertex 매핑 기록

### V-02: Sleeve 5-Ring + Canonical Cage [Step 1, Session A]

- [ ] arm axis 추출 (bind pose 기준 local axis)
- [ ] ring 5개 위치 결정 (S0~S4, arm axis 거리 비율)
- [ ] sleeve vertex 추출 (arm axis 직교 평면 기준)
- [ ] canonical cage 생성: ring당 16 vertex (원형 균등)
- [ ] S0 ↔ torso R1 seam 연속성 보장
- [ ] 좌/우 소매 독립 생성

### V-03: Body 단면 계측 [Step 1, Session A]

- [ ] ring별 body_half_width 계측
- [ ] ring별 body_half_depth 계측
- [ ] ring별 body_center_x, body_center_y 저장
- [ ] a_min, b_min 계산 (body + silhouette_profile clearance)
- [ ] 소매: arm body 반지름 계측
- [ ] `scripts/blender_proxy_cage.py` 작성

### V-04: Ellipse Section Solver [Step 1, Session B]

- [ ] Ramanujan 근사 함수 구현
- [ ] ratio 기반 유일 해 탐색 (a = ratio × b, bisection)
- [ ] a_min / b_min 제약 적용 (한쪽 고정 → 나머지 역산)
- [ ] 단위 변환 정확성 확인 (cm → m → 계산 → cm 리포트)
- [ ] torso 6-ring 전체 solve 동작

### V-05: Impossibility 판정 + 권고 [Step 1, Session B]

- [ ] P_min > P_target 감지
- [ ] gap_cm 계산
- [ ] 한 치수 업 권고 메시지 생성
- [ ] silhouette_profile 다운그레이드 시 재계산 리포트
- [ ] 정상 사이즈에서 impossibility 미발생 확인

### V-06: Arc-Length 기반 Vertex 재배치 [Step 2, 합류]

- [ ] seam landmark 4개 사전 정의 (SL_*)
- [ ] 누적 arc-length 비율 s ∈ [0,1] 계산 (시작: center_front)
- [ ] seam landmark의 s 값 고정
- [ ] 목표 ellipse에서 동일 s 위치 매핑
- [ ] vertex 이동 실행
- [ ] **seam landmark 순서 역전 0건 확인**
- [ ] side seam, center front/back 위치 보존 확인
- [ ] `scripts/blender_sectional_solve.py` 작성

### V-07: Cage → Dense Mesh Transfer [Step 3, Session A]

- [ ] Surface Deform modifier 적용 (1차)
- [ ] torso와 sleeve 별도 transfer
- [ ] bind 성공 확인
- [ ] bind 실패 시 cage-driven Lattice 폴백 동작
- [ ] transfer 후 garment mesh 외형 검사 (육안)

### V-08: Smoothing + Seam 보정 [Step 3, Session A]

- [ ] Corrective Smooth modifier 적용 (factor 0.3~0.5, iter 5~8)
- [ ] neck opening vertex 연속성 확인 (soft)
- [ ] armhole continuity 확인: torso↔sleeve 경계 vertex 거리 < 0.5cm (soft)
- [ ] seam vertex group 기반 국소 smooth
- [ ] 불일치 시 average snap 보정
- [ ] `scripts/blender_cage_transfer.py` 작성

### V-09: 5-Metric + 2-Soft 검증 [Step 3, Session B]

- [ ] shoulder_width: ANC_shoulder_L↔R 거리, ±0.5cm
- [ ] total_length: ANC_hps→ANC_hem_center path, ±0.5cm
- [ ] sleeve_length: ANC_shoulder→ANC_cuff path, ±0.5cm
- [ ] chest_flat_equiv: R2 perimeter/2, ±1.0cm
- [ ] hem_flat_equiv: R5 perimeter/2, ±1.0cm
- [ ] [soft] neck_opening 연속성
- [ ] [soft] armhole_continuity L/R < 0.5cm
- [ ] 검증 리포트 출력 (cm 단위)
- [ ] **anchor 재현성: 동일 파일 재측정 편차 <= 0.2cm**

### V-10: Clearance Ray Test [Step 3, Session B]

- [ ] solidify 후 inner surface 기준 계측
- [ ] body → garment inner surface 최소 거리 계산
- [ ] 관통 (음수 거리) = 0건
- [ ] very tight (< 0.3cm) < 5% vertices
- [ ] clearance 리포트 출력
- [ ] `scripts/blender_verify_fit.py` 작성

### V-11: Solidify → Weight Transfer → Export [Step 4, 순차]

- [ ] V-09 PASS 확인 후 진행
- [ ] Solidify modifier 적용 (1~2mm, inward)
- [ ] V-10 clearance PASS 확인 후 진행
- [ ] Corrective Smooth 최종
- [ ] auto_rig_weight_transfer.py 실행
- [ ] blender_export_garment.py 실행

### V-12: validate_glb.py 통과 [Step 4, 순차]

- [ ] Load PASS
- [ ] SkinnedMesh PASS
- [ ] JOINTS_0 PASS
- [ ] WEIGHTS_0 PASS
- [ ] node.skin PASS
- [ ] Required Bones PASS (상의 16본)
- [ ] NaN/Inf PASS
- [ ] Scale PASS
- [ ] **전체 8/8 PASS**
- [ ] garment_L_vol.glb 배치 → `ever/frontend/public/models/`

---

## 스프린트 완료 게이트

### Hard Gate (전항 필수)

- [ ] proxy cage 생성 (torso 6-ring 32v + sleeve 5-ring 16v)
- [ ] ellipse solver 동작 (ratio 기반 유일 해)
- [ ] impossibility 판정 정상 (권고 리포트 포함)
- [ ] Surface Deform transfer 성공 (seam 무너짐 없음)
- [ ] 5-metric 전항 오차 이내
- [ ] body clearance >= 0.3cm (관통 0건)
- [ ] validate_glb.py 8/8 PASS
- [ ] bone order smoke check PASS (`rigged_avatar.glb`와 export 결과 joint 순서 일치, `rebindGarment()` 예외 없음)
- [ ] Blender 5포즈 추종 확인 (T-pose, 양팔 올림/벌림, 비틀기, 다리)

### Robustness Gate (전항 필수)

- [ ] anchor 측정 재현성: 동일 파일 재측정 편차 <= 0.2cm
- [ ] ring ordering 안정성: seam landmark 역전 0건
- [ ] transfer binding 성공률: 샘플 3벌 이상에서 bind 실패 0건

### Soft Gate (경고, 수동 검토)

- [ ] neck opening 연속성
- [ ] armhole continuity L/R < 0.5cm
- [ ] 육안 검사: 자연스러운 의류 형태

---

## Phase 6: Grading (선택)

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

## Sprint 3 (MediaPipe, 보류) — 백업: `docs/plans/s3-sprint-backup/`

S3-00 ~ S3-08: dev pull 후 진행. 체크리스트는 백업 참조.

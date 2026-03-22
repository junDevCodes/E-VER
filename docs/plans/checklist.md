# 의류 에셋 파이프라인 검증 체크리스트

기준일: 2026-03-22
문서 정의: 현재 스프린트(의류 에셋) 및 이후 단계 검증 항목 관리
관련 문서: `plan.md`(전체 계획), `task.md`(현재 태스크), `history.md`(완료 이력)

---

## 현재 스프린트: 의류 에셋 파이프라인

### GA-01: bone contract ✅ (3차 리뷰 PASS)

- [x] `scripts/extract_mhr_bones.py` 작성
- [x] `rigged_avatar.glb` → `lib/ar/mhr-bones.ts` 자동 생성 확인
- [x] garment type별 required bones 분리 (UPPER 16본 / LOWER 8본 / FULL 22본)
- [x] Blender 스크립트 본 이름과 교차 확인 (auto_rig + batch_auto_rig 모두 PASS)
- [x] 상의 GLB에 다리 본 없어도 valid 판정 (오탐 방지)
- [x] TS 주석 동적 카운트 (하드코딩 15/19 → len() 동적)
- [x] JSON 단일 소스 (`mhr_bones_dump.json`) — Blender 스크립트 동기화
- [x] Python↔TS↔JSON↔Blender 4자 정합성 검증 에러 0건

### GA-02: GLB 검증 도구

- [ ] `scripts/validate_glb.py` 작성
- [ ] SkinnedMesh 검증 동작
- [ ] JOINTS_0 / WEIGHTS_0 검증 동작
- [ ] node.skin 연결 검증 동작
- [ ] 정적 GLB(trellis2_output.glb) → REJECTED 정상 반환

### GA-03: 의류 메시 확보

- [ ] 경로 결정 (C: 아바타 추출 / A: TRELLIS / B: 외부)
- [ ] 정적 의류 GLB 1벌 확보

### GA-04: Decimate

- [ ] 5K~8K vertex 범위 달성
- [ ] Shape Key 제거 확인 (있었을 경우)
- [ ] Laplacian smoothing 적용

### GA-05: 위치 정렬

- [ ] 의류가 아바타 위에 자연스럽게 배치됨
- [ ] 관통 없음 (1~3cm 바깥)
- [ ] (경로 C 시 자동 정렬 → 이 항목 스킵)

### GA-06: Weight Transfer

- [ ] auto_rig_weight_transfer.py 또는 extract_garment.py 실행 완료
- [ ] 빈 vertex group 정리 (126개 → 14~19개)
- [ ] Blender 5포즈 시각 검증:
  - [ ] T-pose 기본 → 형태 정상
  - [ ] 양팔 올림 → 소매 따라감
  - [ ] 양팔 벌림 → 겨드랑이 정상
  - [ ] 몸통 비틀기 → 옷 따라감
  - [ ] 한 발 앞으로 → 밑단 정상

### GA-07: 압축 + 익스포트

- [ ] GLB 익스포트 (export_skins=True)
- [ ] Draco 압축 (텍스처 있으면 KTX2도)
- [ ] 파일 크기 < 2MB

### GA-08: 최종 검증

- [ ] `validate_glb.py` → PASS
- [ ] `public/models/garment_M.glb` 배치 완료

---

## 스프린트 완료 게이트

- [x] bone contract 확정 (mhr-bones.ts 존재)
- [ ] validate_glb.py 동작 (PASS/REJECTED 판정)
- [ ] 리깅된 의류 GLB 1벌 (SkinnedMesh, 14~19본)
- [ ] Blender 5포즈 통과
- [ ] validate_glb.py PASS
- [ ] public/models/ 배치

---

## 다음 스프린트 (프론트엔드 빌드 + 런타임) — 미리보기

### 빌드 복구

- [ ] tsconfig.json `.next/dev/types/**/*.ts` include 제거
- [ ] 깨진 import 해소 (useSideCapture, body-model-input)
- [ ] 테스트 파일 정리 (side-capture.test.ts 등)
- [ ] `pnpm build` 통과
- [ ] vitest 환경 구축 + `pnpm test` 동작

### 런타임 연결부

- [ ] AvatarLoader: GLB → skeleton 추출
- [ ] GarmentLoader: GLB → SkinnedMesh + validator
- [ ] rebindGarment: garment.bind(avatar.skeleton, avatar.bindMatrix)
- [ ] DebugPosePlayer: 슬라이더로 본 수동 회전
- [ ] 브라우저에서 리깅된 GLB 로드 → 5포즈 검증

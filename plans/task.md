# 다음 작업 계획서 (2026-03-06, GT 벤치마크 + AR MVP 착수 스프린트)

## 0) 현재 상태 요약

### 완료 (코드 — 2026-03-05)

- accuracy_grade 3등급 리팩토링: contracts.py / service.py / app.js / tests (50 passed)
  - `strict_1pct` 활성 참조 0건, `per_sample_each_metric_pass` 0건
- Depth Anything V2 Metric Indoor Small ONNX 통합 완료
  - 모델: 99.1MB, input `pixel_values` [1,3,518,518], output `predicted_depth` [1,518,518]
  - app.js: `ensureOrtLoaded()` → `ensureDepthSession()` → `preprocessFrameForDepth()` → `extractBodyDepthFromMap()`
  - contracts.py: `WebcamBodyScaleDepthMetaInputV1`에 `shoulder_depth_cm`, `waist_depth_cm` 추가
  - service.py: depth_meta 값 우선 사용 로직 추가
  - 비동기 전환 완료 (WASM 8.9초, WebGL int64 미지원 → non-blocking 보조 신호 방향)
  - 기하 보정 계수 적용 (11점 수평 프로파일, shoulder×3.0, waist×7.0)
- 캡처 루프 안정성 개선 3건 (timestamp 가드 +1ms, stableFrames 점진 감소, foot 임계값 0.08→0.15)
- `foot_y_ratio > 1` clamp 수정 (SCHEMA_MISMATCH 방지)
- 폐기 문서 아카이브 이동 완료 (SWIFTTRY_API_SPEC.md, planning.md, virtual-tryon-planning.md)

### 완료 (검증 — 2026-03-05)

- `python -m pytest contract_api/tests -q` → **50 passed**
- `node --check webcam-baseline/app.js` → OK
- 브라우저 실기: Front/Side 캡처 정상, 게이트 15/15 안정, timestamp 에러 해소
- E2E API 호출: accuracy_grade: standard, 200 OK, accuracy_grade_met 필드 확인
- Depth Anything 브라우저 추론: WASM 폴백 정상, depth 8.7초 후 백그라운드 완료
- 정책 회귀 5항목 통과 (원본 저장 0건, TTL, SCHEMA_MISMATCH, 로그 버전, 회귀 테스트)

### 미완료 (이번 스프린트 대상)

- GT 벤치마크 (줄자 실측 vs 시스템 측정)
- 감도 파라미터 튜닝 (Depth 모델 환경)
- 1-step 전환 Go/No-Go 판정
- GT 벤치마크 준비 도구 (MAE 산출 스크립트, Depth 세션 프리로드)
- Phase 3 AR 오버레이 사전 조사

---

## 1) 이번 스프린트 작업명

`GT 벤치마크 + 감도 튜닝 + AR MVP 착수 준비 스프린트`

## 2) 작업 목적

- Depth 모델 환경에서 감도 파라미터를 최적화하고 측정 성공률 80% 이상을 확보한다.
- GT 벤치마크로 정확도 기준선을 확보하고 Standard 등급 달성 여부를 판정한다.
- 1-step 전환 Go/No-Go를 근거와 함께 결정한다.
- AR 2D MVP 착수에 필요한 사전 준비(스크립트, 기술 조사)를 완료한다.

## 3) 범위 (In Scope)

### Step 1. GT 벤치마크 준비 도구

- `scripts/gt_benchmark.py` 생성
  - 입력: GT(줄자) + 시스템 측정값 JSON/CSV
  - 출력: 부위별 MAE, 최대 오차, 편향(bias), Standard 등급 판정
- Depth 세션 프리로드: 카메라 초기화 시 `ensureDepthSession()` 백그라운드 호출
  - 첫 depth 추론 cold start 제거 (~3초 분리)

### Step 2. 감도 파라미터 튜닝 (Depth 환경 기반)

현재 게이트 임계값이 Depth 모델 도입 환경에서 적절한지 테스트 후 조정.

| 파라미터 | 현재값 | 역할 |
|---------|--------|------|
| `kpMin` | `0.6` | 정면 KP 최소 신뢰도 (↓ = 더 관대) |
| `kpMinSide` | `0.3` | 측면 KP 최소 신뢰도 |
| `motionMax` | `0.015` | 허용 최대 모션 (↑ = 더 관대) |
| `stableWindow` | `10` | 게이트 통과 안정 프레임 (↓ = 더 빠름) |
| `BODY_SPAN_MIN` | `0.50` | 전신 최소 비율 (↓ = 가까이 서도 OK) |
| `ALIGN_STABLE_N` | `15` | 정렬 안정 프레임 (↓ = 더 빠름) |
| `GRADE_THRESHOLDS.standard.minTrackingConfidence` | `0.65` | 등급별 트래킹 하한 |
| `GRADE_THRESHOLDS.standard.minGuideScore` | `70` | 등급별 가이드 점수 하한 |

전략: Depth 모델 동작 확인 → 현재 설정 5회 측정 → 실패율 분석 → 조정 → 재측정

### Step 3. GT 벤치마크 실행 (5명 × 3회 = 15세트)

- 줄자 실측 항목: 키, 어깨 너비, 허리 너비, 상의 기장, 인심, (어깨/허리 둘레)
- 시스템 측정: 동일 5명 × 3회 (Depth 모델 활성 + 튜닝된 파라미터)
- MAE / Max Error / Bias 산출 (`scripts/gt_benchmark.py` 사용)
- Standard 등급 판정: 핵심 ≤ 2.0cm, 둘레 ≤ 3.5cm
- **Depth 모델 vs 고정 ratio 둘레 비교** (핵심 데이터)

### Step 4. 1-step 전환 판단

- Depth 둘레 MAE < 고정 ratio 둘레 MAE → GO (side 캡처 제거)
- 그렇지 않으면 → NO-GO (2-step 유지, depth는 둘레 보조로만 활용)
- 판정 결과 문서화

### Step 5. Phase 3 AR 오버레이 사전 조사

- Three.js + WebGL 기초 렌더링 기술 요소 정리
- MediaPipe 33 랜드마크 → 의류 앵커포인트 매핑 설계
- TPS/어핀 워핑 알고리즘 후보 정리
- `docs/ar-overlay-research.md` 조사 문서 생성

## 4) 비범위 (Out of Scope)

- AR 2D 오버레이 렌더링 구현 (Phase 3 — Go Gate 통과 후)
- TRELLIS.2 3D 의류 생성
- SMPL-X 바디 모델
- 센서 하드웨어

## 5) 작업 순서

```
Step 1: GT 준비 도구 (MAE 스크립트 + Depth 프리로드) ──┐
                                                        ▼
Step 2: 감도 파라미터 튜닝 ──────────────────────────────┐
  (Depth 환경에서 게이트 임계값 최적화, 성공률 80%+)      │
                                                        ▼
Step 3: GT 벤치마크 실행 ────────────────────────────────┐
  (5명 × 3회, Depth 활성 + 튜닝된 파라미터)               │
                                                        ▼
Step 4: 1-step 전환 Go/No-Go ────────────────────────────┐
  (GT 결과 기반 판단)                                     │
                                                        ▼
Step 5: AR 사전 조사 (병행 가능)
```

## 6) 완료 기준 (DoD)

- `scripts/gt_benchmark.py --help` 실행 가능, 샘플 데이터로 리포트 출력
- 감도 파라미터 Depth 환경 조정 완료, 성공률 80% 이상
- GT 벤치마크 15세트 MAE 리포트 생성
- 1-step 전환 Go/No-Go 판정 문서화
- AR 오버레이 기술 요소 조사 문서 완성

## 7) AR 2D 오버레이 MVP 착수 조건 (Go Gate)

- [x] P0 실기 검증 완료
- [x] accuracy_grade 리팩토링 완료 (50 passed)
- [x] Depth Anything 코드 통합 + ONNX 모델 + 비동기 전환 완료
- [x] foot_y_ratio clamp 수정 완료
- [x] 캡처 루프 안정성 개선 완료 (timestamp, stableFrames, foot)
- [x] E2E API 호출 검증 완료
- [x] 정책 회귀 5항목 통과
- [x] 폐기 문서 아카이브 완료
- [ ] 감도 파라미터 튜닝 완료
- [ ] GT 벤치마크 15세트 리포트
- [ ] Standard 등급 달성 또는 보정 방향 확정
- [ ] 1-step 전환 Go/No-Go 판정

## 8) 백로그 (Phase 3~5)

### Phase 3: AR 2D MVP + 에셋 기반 구축

- [ ] Three.js + WebGL 오버레이 렌더링 엔진 구현
- [ ] MediaPipe 33 키포인트 → 의류 앵커 매핑 테이블
- [ ] TPS/어핀 워핑 알고리즘 구현
- [ ] BodyScale 측정값 → 의류 스케일 매핑
- [ ] 의류 에셋 파이프라인 확정 및 구현 (검토 중)
- [ ] 사이즈 추천 로직(측정값 → S/M/L)
- [ ] TRELLIS.2 PoC: 의류 이미지 → .glb 3D 메쉬 생성 품질 확인
- [ ] 센서 스테이션 구성 A(STM32 → 개발 PC)

### Phase 4: AR 2.5D + SMPL-X + TRELLIS.2 Fine-tune

- [ ] AR 2.5D 깊이감/그림자 (parallax, ambient occlusion)
- [ ] SMPL-X β 파라미터 ↔ BodyScale 측정값 매핑 regression
- [ ] BlazePose → SMPL-X θ 실시간 포즈 피팅
- [ ] TRELLIS.2 의류 데이터셋 fine-tuning (GPU 서버)
- [ ] 센서 스테이션 구성 B(RPi4 단독)

### Phase 5: 3D 드레이핑 + 멀티레이어

- [ ] UNIC Neural Cloth Sim 단일 의류 실시간 드레이핑
- [ ] 착용 스타일 템플릿: 빼입(P0) → 넣입/단추(P1) → 레이어드(P3)
- [ ] GNN 기반 멀티레이어 충돌 처리 (최대 3레이어)
- [ ] 센서 스테이션 구성 C(RPi4 + GPU 서버)

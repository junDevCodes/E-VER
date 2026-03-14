# 가상 의류 피팅 전처리 파이프라인 기획서 (노트북 웹캠 기준 v1)

> **목적:** 인체 데이터 입력 및 전처리를 구현 가능한 수치/정책/계약으로 고정해, 구현 단계에서 추가 의사결정 없이 개발이 가능하도록 한다.

---

## 1. 전처리 기술 스택 세부 설계

### 1-1. 포즈 추정 (Pose Estimation)

클라이언트 단에서 MediaPipe Pose를 실행하고, 서버 요청 전 **입력 품질 게이트(균형형)** 를 통과한 프레임만 트리거한다.

- **확정 기술:** MediaPipe Pose
- **라이선스:** Apache 2.0 (상업 무료)
- **실행 환경:** 클라이언트 브라우저 (WASM 네이티브)
- **성능 목표:** 30fps (노트북 웹캠 720p 기준)

#### 입력 품질 게이트 (균형형 고정)

| 항목 | 기준 |
|------|------|
| 안정화 프레임 수 | `N=10` 연속 프레임 |
| 키포인트 가시성 | 필수 관절 평균 신뢰도 `>= 0.60` |
| 프레임 이동량 | 정규화 이동 평균 `< 0.015` |
| 조도 | 평균 luma `60~200` |
| 블러 | Laplacian variance `>= 80` |

#### 게이트 실패 코드 및 UI 가이드

| 코드 | 의미 | 기본 동작 |
|------|------|------|
| `LOW_LIGHT` | 조도 부족/과다 | 밝은 환경 안내 문구 표시 |
| `MOTION_BLUR` | 모션 블러 과다 | 카메라 고정/움직임 완화 안내 |
| `UNSTABLE_POSE` | 자세 불안정 | 정면 고정 및 0.5초 유지 유도 |

---

### 1-2. 인체 파싱 (Human Parsing)

- **확정 기술:** SCHP (1차) → SAM2 (Fallback)
- **실행 환경:** H200 GPU 서버
- **라이선스:** SCHP (MIT), SAM2 (Apache 2.0)

#### 폴백 판정 규칙 (규칙기반 임계값 고정)

`fallback=true` 조건: 아래 규칙 중 **2개 이상** 충족

1. `R1`: 마스크 면적 비율 `<3%` 또는 `>85%`
2. `R2`: 최대 연결요소 비율 `<0.70`
3. `R3`: 경계 품질 점수 임계치 미달
4. `R4`: 핵심 파트(상의 기준 torso/arm) 누락

- 판정 로그에 `rule_id` 배열(`R1..R4`) 저장
- 규칙 미충족 시 SCHP 결과를 그대로 사용

---

### 1-3. 의류 세그멘테이션 (Clothing Segmentation)

- **확정 기술:** rembg (1차) → SAM2 (Fallback)
- **실행 환경:** CPU/GPU 하이브리드
- **라이선스:** rembg (MIT), SAM2 (Apache 2.0)

#### 실행 시점 정책 (업로드 시 사전계산 고정)

1. 상품 등록/변경 시 마스크 선계산
2. 캐시 키: `garment_id + image_hash + seg_model_version`
3. 런타임은 캐시 우선 조회
4. 캐시 미스 시 1회 지연계산 후 write-through 저장

#### 폴백 판정

의류 세그멘테이션도 인체 파싱과 동일한 `R1~R4` 규칙(2개 이상 충족)으로 SAM2 폴백을 트리거한다.

---

## 2. 전처리 파이프라인 실행 흐름

```text
[상품 등록/변경 Onboarding]
  1. 의류 이미지 업로드
  2. rembg 수행
  3. (필요 시) R1~R4 기반 SAM2 폴백
  4. ClothMaskAssetV1 저장 (캐시 키: garment_id+image_hash+seg_model_version)
        ↓
[클라이언트 브라우저 런타임]
  5. MediaPipe Pose 구동 (30fps)
  6. 입력 품질 게이트(균형형) 통과 시에만 서버 요청
        ↓
[FastAPI 서버 & Celery 큐]
  7. 계약 v1 schema validation
  8. 의류 마스크 캐시 조회 (miss 시 1회 지연계산 + write-through)
        ↓
[SSAFY H200 GPU Worker]
  9. 인체 파싱: SCHP → (R1~R4 충족 시) SAM2 폴백
 10. SwiftTry 연동용 아티팩트 생성 (4 MP4 + test_pairs.txt)
 11. `TryOnController.tryon_video()` 호출 입력으로 전달
```

---

## 3. 개인정보/보관 정책

### 3-1. 원본 프레임 정책

- 원본 웹캠 프레임 **영구 저장 금지**
- 서버 메모리 내 처리 후 즉시 폐기
- 디버깅 시에도 원본 프레임 저장 금지(지표 기반 진단만 허용)
- SwiftTry 연동 시 `video_path` 전달을 위한 임시 MP4 파일은 허용하되, 추론 완료 즉시 삭제(운영 TTL 최대 24h)

### 3-2. 로그/산출물 정책

- 저장 허용: 품질지표, 처리시간, 오류코드, trace id
- 사용자 유래 중간 산출물 TTL: `24h` 자동 삭제
- 접근 제어: 운영 계정 최소 권한 원칙

---

## 4. 브라우저 지원 매트릭스 (MVP)

| 항목 | Chrome Desktop | Edge Desktop | Safari Desktop | Firefox Desktop |
|------|----------------|--------------|----------------|-----------------|
| 공식 지원 | ✅ | ✅ | ❌ (Phase 2 검토) | ❌ (Phase 2 검토) |
| 필수 WebGL2 | ✅ | ✅ | - | - |
| 필수 getUserMedia | ✅ | ✅ | - | - |
| WebGPU | 선택 | 선택 | 비공식 | 비공식 |
| ONNX WASM 폴백 | ✅ | ✅ | ✅ (비공식) | ✅ (비공식) |

정책:
- 공식 지원 범위는 Chrome/Edge 데스크톱으로 고정
- WebGPU 미지원 시 ONNX WASM으로 자동 폴백

---

## 5. 파이프라인 I/O 계약 v1

### 5-1. 공통 검증 정책

- 계약 버전: `contract_version = "v1"`
- 모든 worker 단계 입출력은 schema validation 필수
- 불일치 시 즉시 실패(비재시도), 오류코드 `SCHEMA_MISMATCH`

### 5-2. 타입 정의

#### `CaptureQualityResultV1`

- `stability_frames`
- `kp_conf_mean`
- `motion_score`
- `luma_mean`
- `blur_score`
- `gate_pass`
- `reject_reason`

#### `FallbackDecisionV1`

- `component` (`SCHP` / `REMBG`)
- `rule_hits` (`R1..R4`)
- `fallback_required`

#### `ClothMaskAssetV1`

- `garment_id`
- `image_hash`
- `seg_model_version`
- `mask_uri`
- `quality_score`
- `created_at`

#### `PreprocessBundleV1`

- `contract_version`
- `pose_meta`
- `human_parse_uri`
- `cloth_mask_uri`
- `trace_id`

#### `SwiftTryInferenceInputV1` (연동 어댑터)

- `ref_cloth_image`
- `video_path`
- `masked_video_path`
- `mask_video_path`
- `pose_video_path`
- `clip_length`
- `repaint`
- `save_dir`
- `overlap_value`

비고:

- 위 5개 경로 입력은 모두 MP4/PNG 파일 경로 기준이며, 프레임 디렉토리 경로를 허용하지 않는다.
- 전처리 출력 MP4는 `libx264`, `yuv420p`, 원본 FPS 유지를 기본으로 한다.

---

## 6. 테스트/수용 기준

### 6-1. 핵심 테스트

1. 게이트 판정 테스트: 저조도/블러/흔들림/정상 포즈별 `gate_pass`, `reject_reason` 검증
2. 폴백 판정 테스트: `R1~R4` 단독/복합 조건에서 `fallback_required` 검증
3. 통합 테스트: 캐시 hit/miss, write-through, 후속 재요청 지연 검증
4. 브라우저 E2E: Chrome/Edge 정상 플로우, 비지원 브라우저 안내 확인
5. 개인정보 테스트: 원본 프레임 저장 0건, TTL 자동삭제 검증
6. 계약 테스트: 필드 누락/타입 오류 시 `SCHEMA_MISMATCH` fail-fast 검증
7. 추론 경계 테스트: `videos`, `videos_masked`, `videos_mask`, `videos_dwpose`, `test_pairs.txt` 생성/형식 검증
8. SwiftTry 연동 테스트: `tryon_video()` 호출 성공, 결과 FPS 보정(원본 FPS 재인코딩) 검증

### 6-2. 수용 기준

1. `false trigger < 5%`
2. `missed trigger < 8%`
3. 의류 마스크 캐시 히트율 `>=95%` (7일 이동평균)
4. fallback 비율 `<=20%` (상품군 편차 모니터링)
5. 원본 프레임 영구 저장 0건

---

## 7. SwiftTry 연동 시 추가 고정 정책

### 7-1. 역할 분리

- 클라이언트 MediaPipe Pose는 품질 게이트 전용으로 사용한다.
- SwiftTry 입력용 `pose_video_path` 생성에는 DWPose 시각화 결과를 사용한다.
- SCHP/rembg 산출물은 공통 전처리/캐시 정책 용도로 유지하되, SwiftTry 직접 입력 의존성으로 두지 않는다.

### 7-2. 전처리-추론 인터페이스 제약

- 파일 시스템 계약(4 MP4 + `test_pairs.txt`)을 경계로 사용한다.
- `read_frames()` 제약으로 추론 입력은 MP4 파일만 허용한다.
- 전처리 프레임 네이밍은 가급적 `%05d`로 통일하되, masked 루프 legacy `%04d` 패턴도 인코딩 단계에서 호환한다.

### 7-3. 추론 안정화 패치

- `REPAINT_BINARIZE=True` 적용 (H.264 gray 경계 보정)
- `MASK_RESIZE_NEAREST=True` 적용 (리사이즈 gray 혼입 방지)
- 추론 호출 시 CWD를 SwiftTry 루트로 고정 후 종료 시 원복
- 결과 영상 30fps 고정 이슈를 고려해 원본 FPS로 후처리 재인코딩

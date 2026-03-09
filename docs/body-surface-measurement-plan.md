# 체표면 반영 신체 측정 정확도 개선 계획

> 작성일: 2026-03-09
> 목적: 현재 pose-keypoint 기반 측정의 구조적 과소추정 해결
> 근거: ljy_gt.md Step 3 GT 벤치마크 결과 (너비 -17~54%, 둘레 -35~62% 오차)

---

## 1. 현재 문제 진단

### 1-1. 근본 원인

| 측정 항목 | 현재 방식 | 문제점 |
|-----------|----------|--------|
| 어깨 너비 | `left_shoulder ~ right_shoulder` keypoint 간 거리 | **관절 중심(glenohumeral joint)** 측정 → 체표면 acromion 대비 ~8cm 부족 |
| 허리 너비 | `left_hip ~ right_hip` keypoint 간 거리 | **고관절 중심** 측정 → 피하지방·근육 두께 미반영, ~25cm 부족 |
| 둘레 | `너비 × depth 기반 타원 모델` | 너비 자체가 과소 + 정면 depth 불안정 → 붕괴 |

### 1-2. 해결 방향

**Keypoint 위치 → 체표면(Body Surface) 실루엣 너비로 교체**

```
Before: shoulder_width = distance(kp_left_shoulder, kp_right_shoulder)  → 39cm
After:  shoulder_width = silhouette_pixel_width_at(shoulder_y) × scale  → ~47cm
```

---

## 2. 리서치 기반 근거

### 2-1. 실루엣 기반 둘레 추정 (Front+Side Ellipse Model)

**핵심 논문/사례:**

| 출처 | 방법 | 정확도 |
|------|------|--------|
| MeasureNet (Nature npj Digital Medicine, 2023) | 3-view CNN segmentation → direct prediction | 허리 MAE 1.6~2.2cm, 엉덩이 MAE 1.4cm, 가슴 MAE 1.6~2.0cm |
| Silhouette Body Measurement Benchmarks (ICPR 2020) | Front+Side silhouette → ellipse circumference | 전체 정확도 91.6% |
| NOMO-3D (2024) | 3-view silhouette regression | 평균 MAE 2.83cm (3D scan GT 대비) |
| 비제어 환경 (in-the-wild) | RGB → segmentation → regression | MAE 6~7cm |

**핵심 결론**: 제어된 환경에서 front+side 실루엣 기반 타원 모델은 **둘레 MAE 1.5~3cm** 달성 가능.
현재 시스템(GT 대비 -35~62%)과 비교하면 **획기적 개선**.

### 2-2. 타원 둘레 공식 (Ramanujan Approximation)

체단면을 타원으로 모델링:
- `a` = 정면 실루엣 반폭 (front semi-width)
- `b` = 측면 실루엣 반폭 (side semi-depth)

```
C ≈ π × (3(a + b) - √((3a + b)(a + 3b)))
```

**검증 (LJY GT 데이터):**
- 허리: a = 47/2 = 23.5cm, 추정 b ≈ 15cm → C ≈ 122cm (GT 105cm → 보정 계수 필요)
- 가슴: a = 47/2 = 23.5cm, 추정 b ≈ 14cm → C ≈ 119cm (GT 110cm → 근접)

> 타원 모델의 한계: 인체 단면은 완벽한 타원이 아님.
> **보정 계수 k ≈ 0.85~0.92** 를 곱하면 GT에 근접 (체형·BMI별 캘리브레이션).

### 2-3. 브라우저에서 사용 가능한 세그멘테이션 모델

| 모델 | 출력 | FPS (브라우저) | 적합성 |
|------|------|---------------|--------|
| **MediaPipe Selfie Segmentation** | 이진 마스크 (person/bg) | 30+ fps | **최적** — 가볍고, 이미 MediaPipe 런타임 로드됨 |
| MediaPipe Pose + `outputSegmentationMasks` | 이진 마스크 (pose와 동시) | ~25 fps | 양호 — pose와 동시 추출 |
| BodyPix (TF.js) | 24 body-part 마스크 | ~25 fps | 가능 — 부위별 분리 가능하나 아카이브 상태 |
| MediaPipe Image Segmenter (multiclass) | 다중 클래스 마스크 | ~20 fps | 과도 — body part까지 필요 없음 |

**선택: MediaPipe Selfie Segmentation** (이진 마스크) + 기존 pose landmark로 높이 좌표 지정

### 2-4. SMPL 기반 접근법 (참고)

| 방법 | 정확도 | 브라우저 가능 | 비고 |
|------|--------|-------------|------|
| HMR 2.0 → SMPL → Anthropometry | MAE 1~3cm | X (서버 GPU 필요) | 최고 정확도, 서버 전용 |
| PyMAF-X → SMPL-X | MAE 1~2cm | X | SMPL-X 고해상도 메시 |
| SMPL-Anthropometry 라이브러리 | 16개 치수 추출 | N/A (후처리) | SMPL 파라미터 필요 |

> **현 단계에서는 SMPL 불채택** — 서버 GPU 의존성. Phase 2로 보류.

---

## 3. 구현 아키텍처

### 3-1. 전체 파이프라인

```
┌─ 정면 캡처 (Front) ──────────────────────────────┐
│  ① Pose Landmark → Y좌표 (어깨, 가슴, 허리, 엉덩이) │
│  ② Selfie Segmentation → 이진 마스크                │
│  ③ 마스크에서 각 Y좌표의 수평 body 픽셀 너비 추출     │
│  → front_shoulder_px, front_waist_px, ...          │
└──────────────────────────────────────────────────┘
        ↓
┌─ 측면 캡처 (Side) ───────────────────────────────┐
│  ① Pose Landmark → Y좌표 (동일 높이 대응)           │
│  ② Selfie Segmentation → 이진 마스크                │
│  ③ 마스크에서 각 Y좌표의 수평 body 픽셀 너비 추출     │
│  → side_shoulder_px, side_waist_px, ...            │
└──────────────────────────────────────────────────┘
        ↓
┌─ 치수 계산 ──────────────────────────────────────┐
│  scale = ref_height_cm / pixel_height              │
│                                                    │
│  ■ 너비 (Width):                                   │
│    shoulder_width_cm = front_shoulder_px × scale    │
│                                                    │
│  ■ 둘레 (Circumference):                           │
│    a = front_width_px × scale / 2  (정면 반폭)      │
│    b = side_width_px × scale / 2   (측면 반폭)      │
│    C = π(3(a+b) - √((3a+b)(a+3b))) × k            │
│    k = 체형 보정 계수 (BMI 기반, 기본값 0.88)         │
└──────────────────────────────────────────────────┘
```

### 3-2. 실루엣 너비 추출 알고리즘

```javascript
/**
 * 세그멘테이션 마스크에서 특정 Y 높이의 body 픽셀 너비를 추출
 * @param {Uint8Array} mask - 이진 마스크 (0 or 255)
 * @param {number} width - 마스크 가로 해상도
 * @param {number} y - 추출할 Y 좌표 (픽셀)
 * @param {number} bandHeight - Y 주변 평균화 범위 (기본 5px)
 * @returns {{ leftPx: number, rightPx: number, widthPx: number }}
 */
function extractSilhouetteWidth(mask, width, y, bandHeight = 5) {
  let totalLeft = 0, totalRight = 0, count = 0;

  for (let dy = -bandHeight; dy <= bandHeight; dy++) {
    const row = y + dy;
    if (row < 0 || row >= mask.length / width) continue;
    const offset = row * width;

    // 왼쪽 경계: 첫 번째 body 픽셀
    let left = -1, right = -1;
    for (let x = 0; x < width; x++) {
      if (mask[offset + x] > 128) { left = x; break; }
    }
    // 오른쪽 경계: 마지막 body 픽셀
    for (let x = width - 1; x >= 0; x--) {
      if (mask[offset + x] > 128) { right = x; break; }
    }
    if (left >= 0 && right >= 0) {
      totalLeft += left;
      totalRight += right;
      count++;
    }
  }

  if (count === 0) return null;
  const avgLeft = totalLeft / count;
  const avgRight = totalRight / count;
  return {
    leftPx: avgLeft,
    rightPx: avgRight,
    widthPx: avgRight - avgLeft,
  };
}
```

### 3-3. Ramanujan 둘레 계산

```javascript
/**
 * Ramanujan 근사를 이용한 타원 둘레 계산
 * @param {number} a - 정면 반폭 (cm)
 * @param {number} b - 측면 반폭 (cm)
 * @param {number} k - 체형 보정 계수 (기본 0.88)
 * @returns {number} 둘레 (cm)
 */
function ellipseCircumference(a, b, k = 0.88) {
  const raw = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
  return raw * k;
}
```

### 3-4. 체형 보정 계수 k 산출 가이드

| BMI 범위 | k 값 | 근거 |
|----------|------|------|
| < 18.5 (저체중) | 0.92 | 체표면이 타원에 가까움 |
| 18.5~24.9 (정상) | 0.90 | 표준 체형 |
| 25~29.9 (과체중) | 0.88 | 복부 돌출로 타원 이탈 |
| ≥ 30 (비만) | 0.85 | 복부가 돌출된 비원형 단면 |

> k는 GT 캘리브레이션으로 튜닝 가능. LJY GT 기준 초기값 산출 후 적용.

---

## 4. 구현 단계

### Phase 1: 실루엣 너비 추출 (1~2일)

| 항목 | 내용 |
|------|------|
| **목표** | 정면·측면 캡처 시 body 실루엣 너비(px) 추출 |
| **작업** | |
| 1-1 | MediaPipe Selfie Segmentation 또는 Pose `outputSegmentationMasks` 통합 |
| 1-2 | 캡처 시점에 마스크 추출 → `extractSilhouetteWidth()` 호출 |
| 1-3 | 어깨·가슴·허리·엉덩이 4개 높이에서 front/side 실루엣 너비 저장 |
| 1-4 | 기존 keypoint 너비와 실루엣 너비를 **동시 로깅** (비교용) |
| **산출물** | `silhouetteWidths: { front: {...}, side: {...} }` 데이터 |
| **검증** | 실루엣 어깨 너비 px → cm 변환 → GT 47cm과 비교 |

### Phase 2: 타원 둘레 계산 교체 (0.5일)

| 항목 | 내용 |
|------|------|
| **목표** | 실루엣 너비 기반 Ramanujan 둘레로 교체 |
| **작업** | |
| 2-1 | `ellipseCircumference(front_a, side_b, k)` 함수 추가 |
| 2-2 | API payload에 `silhouette_front_width`, `silhouette_side_depth` 필드 추가 |
| 2-3 | FastAPI service.py에서 둘레 계산 로직에 실루엣 데이터 우선 사용 |
| 2-4 | k 보정 계수: BMI 기반 초기값 적용 |
| **산출물** | 개선된 둘레 추정값 |
| **검증** | GT 대비 오차 10% 이내 목표 |

### Phase 3: 너비 측정 교체 (0.5일)

| 항목 | 내용 |
|------|------|
| **목표** | 어깨·허리 너비를 실루엣 기반으로 교체 |
| **작업** | |
| 3-1 | `shoulder_width = silhouette_front_shoulder_px × scale` |
| 3-2 | `waist_width = silhouette_front_waist_px × scale` |
| 3-3 | keypoint 너비는 fallback으로 유지 |
| **검증** | 어깨 GT 47cm 대비 ±5% 이내 목표 |

### Phase 4: GT 재벤치마크 (0.5일)

| 항목 | 내용 |
|------|------|
| **목표** | 개선 후 6세트 GT 벤치마크 재실행 |
| **작업** | |
| 4-1 | LJY GT 실측값 동일 기준으로 6회 재측정 |
| 4-2 | 오차 분석 및 k 계수 튜닝 |
| 4-3 | ljy_gt.md 업데이트 |
| **성공 기준** | 너비 오차 ≤5%, 둘레 오차 ≤10% |

---

## 5. 예상 정확도 개선

### 5-1. Before vs After 예측

| 항목 | GT | Before (kp) | After (silhouette) 예측 | 개선 |
|------|-----|-------------|----------------------|------|
| 어깨 너비 | 47 cm | 39.04 (-17%) | ~46±2 (-2~6%) | **+15%p** |
| 허리 너비 | 47 cm | 21.73 (-54%) | ~45±3 (-4~9%) | **+50%p** |
| 어깨 둘레 | 110 cm | 70.99 (-35%) | ~105±5 (-5~9%) | **+30%p** |
| 허리 둘레 | 105 cm | 39.57 (-62%) | ~100±5 (-5~10%) | **+57%p** |

> 실루엣 너비는 체표면 경계를 직접 측정하므로, keypoint 대비 구조적 과소추정 제거.
> 둘레는 front+side 실루엣 조합 타원 모델로 GT에 근접 가능.

### 5-2. 리스크

| 리스크 | 영향 | 완화 |
|--------|------|------|
| 의류 포함 실루엣 (옷 두께) | 너비 +1~3cm 과대 | 밀착 의류 안내 또는 clothing offset 차감 |
| 측면 촬영 시 팔 겹침 | side depth 오염 | 팔 벌리기 가이드, body-part seg 사용 검토 |
| 세그멘테이션 경계 노이즈 | 너비 ±1~2px 진동 | bandHeight 평균화 (5~10px) |
| 조명 불균일 → 마스크 품질 저하 | 실루엣 끊김 | lumaMin/lumaMax 게이트 유지 |

---

## 6. 참고 자료

- [MeasureNet — Nature npj Digital Medicine 2023](https://pmc.ncbi.nlm.nih.gov/articles/PMC10495406/)
  - 3-view CNN, 허리 MAE 1.6~2.2cm, 엉덩이 1.4cm, 가슴 1.6~2.0cm
- [Silhouette Body Measurement Benchmarks (ICPR 2020)](https://webpages.tuni.fi/vision/public_data/publications/icpr2020_silhouette.pdf)
  - Front+Side silhouette, 전체 정확도 91.6%
- [SMPL-Anthropometry (GitHub)](https://github.com/DavidBoja/SMPL-Anthropometry)
  - SMPL 메시에서 16개 인체 치수 추출, 둘레는 평면 슬라이싱
- [Focused Human Body Model (CVPR 2025)](https://openaccess.thecvf.com/content/CVPR2025/papers/Chen_A_Focused_Human_Body_Model_for_Accurate_Anthropometric_Measurements_Extraction_CVPR_2025_paper.pdf)
  - SMPLer-X + Bypass Network, ISO 8559 기준 측정
- [MediaPipe Selfie Segmentation](https://blog.tensorflow.org/2022/01/body-segmentation.html)
  - 브라우저 30+ fps, 이진 마스크
- [Ramanujan Ellipse Approximation](https://www.johndcook.com/blog/2013/05/05/ramanujan-circumference-ellipse/)
  - 오차 O(λ^10), worst-case 0.40%
- [Size Korea](https://pubmed.ncbi.nlm.nih.gov/28504058/)
  - 14,200명, 119 항목, ISO 7250/8559/15535 준수
- [BodyM Dataset](https://registry.opendata.aws/bodym/)
  - Front+Side silhouette + 14 body measurements
- [Two-View Body Measurement (Symmetry 2024)](https://www.mdpi.com/2073-8994/16/1/49)
  - Front+Side 2-camera 타원 모델
- [Body Measurement using Computer Vision (GitHub)](https://github.com/ankesh007/Body-Measurement-using-Computer-Vision)
  - 2D 이미지 → pixel-to-inch ratio → circumference 계산 오픈소스

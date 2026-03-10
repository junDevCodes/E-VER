# AutoFit v2 — 기술 구현 가능성 종합 검토

## Context
WebAR 가상 의류 피팅 프로젝트(6주, 6명)에서 기술간 연동 포인트와 고난이도 기능을 식별하여,
기획 단계에서 리스크를 사전에 파악하고 구현 전략을 수립하기 위한 검토 문서.

---

# Part 1: 기술간 연동 포인트 (7개)

---

## A-1. MediaPipe Pose v2 → Kalidokit → VRM 본 회전 [HIGH RISK]

```
MediaPipe v2 NormalizedLandmark[]
  → v2→v1 어댑터 (lib/kalidokit/index.ts)
  → Kalidokit Pose.solve()
  → VRM 본 쿼터니언 (PoseMapper.ts)
  → SkinnedMesh 의류 변형
```

### v1 vs v2 구체적 차이점

| 항목 | v1 | v2 | 영향 |
|------|----|----|------|
| 접근 경로 | `results.poseLandmarks[i]` | `result.landmarks[0][i]` | 래퍼 변환 필요 |
| presence 필드 | 없음 | visibility와 별도 존재 | 오클루전 판단 오류 가능 |
| worldLandmarks | 동일 객체 | 별도 배열 (미터 단위) | 현재 완전히 버려지고 있음 |
| z 좌표 의미 | 카메라 기준 깊이 | 힙 중심 기준 상대 깊이 | 팔 전후 움직임 15-25도 회전 오차 |

### Kalidokit 내부 충돌 지점
- `Pose.solve()` 내부에서 `poseLandmarks`가 직접 존재한다고 가정
- `faceLandmarks` 존재 가정 (v2에서는 Face Landmarker가 별도 모듈)
- z를 0.5 스케일로 클램프하는 하드코딩 존재
- 오일러 각 기반 회전 → gimbal lock 발생 (어깨 90도 외전 시)

### 좌표계 3중 변환 (숨겨진 복잡성)
- MediaPipe: 카메라 좌표계 (Y-down)
- Three.js: 씬 좌표계 (Y-up, right-handed)
- VRM: Unity 좌표계 (Y-up, left-handed)
- `@pixiv/three-vrm`의 본 회전 적용 시 Y축/Z축 뒤집기 필요 → 빠뜨리면 전체 회전 미러링

### 다운스트림 영향
- 어댑터 오차 → SkinnedMesh 본 바인딩에서 소매 관통/비틀림으로 직결
- 사용자는 AR 시착 중 팔을 움직이며 확인 → 소매 비정상 움직임 시 체감 품질 급락

### 현재 상태 (구현 완료)
- `solvePose()` Tier B 직접 쿼터니언 계산 구현
- 1-Euro 필터 적용 (떨림 억제)
- **파일**: `frontend/src/lib/kalidokit/index.ts`

---

## A-2. 세그멘테이션 마스크 → 실루엣 너비 → 둘레 추정 [MEDIUM-HIGH]

### 팔 클리핑 구현 (PoC-3)
- **이전**: whole-body mask → 팔 포함 → 허리 너비 +79.7% 과대측정
- **현재**: 어깨/팔꿈치/손목 랜드마크 기반 팔 배제 영역 계산
- Polyline 보간으로 각 스캔라인에서 팔 x-range 제외
- A/B 테스트용 `setArmClipping(enabled)` 스위치 제공
- **파일**: `frontend/src/ar/PersonTracker.ts`

---

## A-3. Depth Anything V2 → 측정 보정 [MEDIUM]

### 8.9초 지연 → 측정 완료 시 1회 추론 권장
- WebGPU 백엔드 (~15ms) 가능하나 데스크톱 Chrome 113+ 전용
- INT8 양자화 시 2-3초이나 정확도 20-30% 하락
- **결론**: 측정 시 1회 보정으로 충분

---

## A-4. 포즈 랜드마크 → 의류 앵커 → TPS 워핑 [HIGH]

### TPS 구현 (PoC-2)
- 12-16 제어점 (neck, shoulders, elbows, wrists, waist, hem, armpits)
- Gaussian elimination으로 TPS 계수 해법
- 20×20 PlaneGeometry (441 정점) 워핑
- 성능 예산: TPS 계수 1-3ms + mesh 갱신 1-2ms → 실시간 가능
- **파일**: `frontend/src/ar/GarmentWarper.ts`

---

## A-5. 신체 측정 → 핏 평가 → 사이즈 추천 [MEDIUM]

### 측정 파이프라인 구현 완료
- 3-path 캘리브레이션: user_input → world_landmark → pinhole_fallback
- BMI 기반 둘레 보정 (keypoint/silhouette 별도 breakpoints)
- Ramanujan II 타원 둘레 근사
- **파일**: `frontend/src/ar/BodyMeasurer.ts`

---

## A-6. TRELLIS.2 → 에셋 파이프라인 → 런타임 [MEDIUM-HIGH]

### GLB 로딩 구현
- GLTFLoader + DRACOLoader (DRACO CDN)
- 인메모리 캐시 (clone 반환)
- DoubleSide + alpha 최적화
- **파일**: `frontend/src/ar/GarmentLoader.ts`

---

## A-7. VRM 본 매핑 [MEDIUM]

### PoseMapper 구현 완료
- solvePose() → 13개 본 쿼터니언 → VRM humanoid bone 적용
- 1-Euro 필터 자동 적용
- VRM model change 시 필터 리셋
- **파일**: `frontend/src/ar/PoseMapper.ts`

---

# Part 2: 고난이도 기능 — PoC 상태

## PoC-1: Kalidokit v2 호환 — 포즈→본 매핑 ✅ 구현 완료
- Tier B: 직접 쿼터니언 계산 (Kalidokit 의존성 없음)
- 좌표계 변환: MediaPipe(Y-down) → Three.js(Y-up)
- 1-Euro 필터 통합
- Go/No-Go 기준: T-pose ±10°, ≥20fps, 떨림 <5°/frame

## PoC-2: AR 2D TPS 실시간 워핑 ✅ 구현 완료
- TPS 커널 + Gaussian elimination 솔버
- 20×20 mesh grid warping
- 랜드마크 → body anchors 자동 변환
- Go/No-Go: 자연스러운 변형, 찢어짐 없음

## PoC-3: 팔 클리핑 ✅ 구현 완료
- 어깨/팔꿈치/손목 polyline 기반 arm zone 계산
- 스캔라인별 동적 배제
- A/B 테스트 스위치
- Go/No-Go: 어깨 너비 MAE 50%↓

## B-4. TRELLIS.2 의류 3D — MVP: 수작업 5-10벌

## B-5. 모바일 30fps — 데스크톱 MVP 먼저

## B-6. 멀티레이어 — 단일 레이어 MVP 먼저

---

# Part 3: 구현 완료 모듈 요약

| 모듈 | 파일 | 상태 |
|------|------|------|
| BodyTracker | `ar/BodyTracker.ts` | ✅ MediaPipe v2 PoseLandmarker + 세그멘테이션 마스크 |
| PersonTracker | `ar/PersonTracker.ts` | ✅ 실루엣 너비 + 팔 클리핑 |
| BodyMeasurer | `ar/BodyMeasurer.ts` | ✅ 전체 측정 파이프라인 (Python 포팅) |
| QualityGate | `ar/QualityGate.ts` | ✅ 3등급 품질 게이트 |
| Kalidokit | `lib/kalidokit/index.ts` | ✅ Tier B 쿼터니언 + 1-Euro 필터 |
| PoseMapper | `ar/PoseMapper.ts` | ✅ VRM 본 매핑 |
| GarmentWarper | `ar/GarmentWarper.ts` | ✅ TPS 2D 워핑 |
| BodyMeshManager | `ar/BodyMeshManager.ts` | ✅ VRM 로딩 |
| GarmentLoader | `ar/GarmentLoader.ts` | ✅ GLB/GLTF + DRACO |
| Scene components | `scene/*` | ✅ TryOnScene, CameraFeed, LightingSetup |
| Hooks | `hooks/*` | ✅ useBodyTracking, useFitEvaluation, useGarment |
| Stores | `stores/*` | ✅ tryOnStore, catalogStore |

## 다음 단계 (Week 2+)

1. **통합 테스트**: PoC-1/2/3 각각의 Go/No-Go 기준 검증
2. **Golden file 테스트**: Python↔TS 수치 교차 검증
3. **카메라+Pose+측정 통합**: useBodyTracking + PersonTracker + BodyMeasurer 파이프라인
4. **AR 2D 데모**: CameraFeed + GarmentWarper + TryOnScene 통합
5. **의류 에셋 5벌**: 수작업 앵커 정의

# AR 2D 오버레이 기술 조사서

> **작성일**: 2026-03-05
> **목적**: Phase 3 AR 2D MVP 착수를 위한 기술 요소 사전 조사
> **대상**: Three.js + WebGL 렌더링, MediaPipe 랜드마크→의류 앵커 매핑, TPS/어핀 워핑

---

## 1. Three.js + WebGL 기초 렌더링

### 1.1 웹캠 피드를 Three.js 텍스처로 사용

```javascript
// getUserMedia로 받은 <video> 요소를 Three.js VideoTexture로 변환
const videoTexture = new THREE.VideoTexture(video);
videoTexture.minFilter = THREE.LinearFilter;
videoTexture.magFilter = THREE.LinearFilter;
videoTexture.format = THREE.RGBAFormat;
// VideoTexture는 매 프레임 needsUpdate = true 자동 설정
```

- `texSubImage2D()`는 첫 호출 후 ~0.1ms로 매우 빠름
- video의 `currentTime` 비교로 중복 업로드 방지

### 1.2 OrthographicCamera + PlaneGeometry 2D 오버레이

2D 오버레이에는 **원근 왜곡 없는** `OrthographicCamera`를 사용한다. 1 unit = 1 pixel 매핑으로 랜드마크→화면 좌표 변환이 직관적이다.

```javascript
const camera = new THREE.OrthographicCamera(
  0, canvasWidth,   // left, right
  0, canvasHeight,  // top, bottom (y-down = 비디오 좌표계)
  -1, 1             // near, far
);

// Layer 0: 웹캠 배경
const bgMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(canvasWidth, canvasHeight),
  new THREE.MeshBasicMaterial({ map: videoTexture })
);
bgMesh.renderOrder = 0;

// Layer 1: 의류 오버레이 (투명)
const garmentMat = new THREE.MeshBasicMaterial({
  map: garmentTexture,
  transparent: true,
  alphaTest: 0.01,
  depthWrite: false,
});
const garmentMesh = new THREE.Mesh(garmentGeom, garmentMat);
garmentMesh.renderOrder = 1;
```

### 1.3 Canvas2D vs WebGL 성능 비교

| 항목 | Canvas2D | WebGL |
|------|----------|-------|
| 프레임 draw 비용 | ~1.2ms | ~0.01ms |
| 비선형 워핑 | 미지원 (pixel 단위 수동 처리 필요) | Fragment shader로 GPU 가속 |
| 일괄 스프라이트 렌더링 | 느림 (개별 drawImage) | 빠름 (instancing) |

**결론**: 매 프레임 의류 워핑이 필요한 가상 피팅에는 **WebGL(Three.js)이 적합**.

### 1.4 Alpha Compositing 전략

- Renderer: `new THREE.WebGLRenderer({ alpha: true, premultipliedAlpha: false })`
- 의류 Material: `transparent: true`, `depthWrite: false`
- `renderOrder`로 back-to-front 강제: 웹캠(0) → 의류(1) → UI(2)
- `alphaTest: 0.01`로 완전 투명 fragment 조기 폐기 (가장자리 아티팩트 방지)

---

## 2. MediaPipe 33 랜드마크 → 의류 앵커포인트 매핑

### 2.1 MediaPipe PoseLandmarker 33 랜드마크 인덱스

**얼굴 (0-10):**

| Index | Name |
|-------|------|
| 0 | NOSE |
| 1-3 | LEFT_EYE (INNER/CENTER/OUTER) |
| 4-6 | RIGHT_EYE (INNER/CENTER/OUTER) |
| 7 | LEFT_EAR |
| 8 | RIGHT_EAR |
| 9-10 | MOUTH (LEFT/RIGHT) |

**상체 (11-22):**

| Index | Name | 의류 앵커 활용 |
|-------|------|-------------|
| 11 | LEFT_SHOULDER | 어깨 좌측 끝, 소매 기점 |
| 12 | RIGHT_SHOULDER | 어깨 우측 끝, 소매 기점 |
| 13 | LEFT_ELBOW | 반소매 끝 (short sleeve) |
| 14 | RIGHT_ELBOW | 반소매 끝 (short sleeve) |
| 15 | LEFT_WRIST | 긴소매 끝 (long sleeve) |
| 16 | RIGHT_WRIST | 긴소매 끝 (long sleeve) |
| 17-22 | HAND (PINKY/INDEX/THUMB) | 직접 사용 안함 |

**하체 (23-32):**

| Index | Name | 의류 앵커 활용 |
|-------|------|-------------|
| 23 | LEFT_HIP | 허리밴드 좌측, 상의 밑단 |
| 24 | RIGHT_HIP | 허리밴드 우측, 상의 밑단 |
| 25 | LEFT_KNEE | 반바지 밑단 |
| 26 | RIGHT_KNEE | 반바지 밑단 |
| 27 | LEFT_ANKLE | 긴바지 밑단 |
| 28 | RIGHT_ANKLE | 긴바지 밑단 |
| 29-30 | HEEL (L/R) | 직접 사용 안함 |
| 31-32 | FOOT_INDEX (L/R) | 직접 사용 안함 |

### 2.2 의류 유형별 앵커포인트 매핑

#### 상의 (T-shirt / Jacket)

| 앵커 용도 | 사용 랜드마크 | 유도 방법 |
|-----------|-------------|----------|
| 목 중심 | 11, 12 | midpoint(L_SHOULDER, R_SHOULDER) + 어깨-힙 거리 15% 상향 |
| 좌측 어깨 끝 | 11 | LEFT_SHOULDER 직접 사용 |
| 우측 어깨 끝 | 12 | RIGHT_SHOULDER 직접 사용 |
| 좌측 겨드랑이 | 11, 13 | weighted(75% shoulder, 25% elbow) |
| 우측 겨드랑이 | 12, 14 | weighted(75% shoulder, 25% elbow) |
| 좌측 소매 끝 | 13 (반) / 15 (긴) | ELBOW 또는 WRIST |
| 우측 소매 끝 | 14 (반) / 16 (긴) | ELBOW 또는 WRIST |
| 몸통 중심 | 11, 12, 23, 24 | 4점 centroid |
| 밑단 | 23, 24 | midpoint(L_HIP, R_HIP) |

#### 하의 (Pants)

| 앵커 용도 | 사용 랜드마크 | 유도 방법 |
|-----------|-------------|----------|
| 허리밴드 | 23, 24 | LEFT_HIP, RIGHT_HIP |
| 가랑이 | 23, 24, 25, 26 | 힙 midpoint에서 무릎 방향 오프셋 |
| 좌측 외봉 | 23, 25, 27 | L_HIP → L_KNEE → L_ANKLE 보간선 |
| 우측 외봉 | 24, 26, 28 | R_HIP → R_KNEE → R_ANKLE 보간선 |
| 밑단 | 27, 28 | LEFT_ANKLE, RIGHT_ANKLE |

### 2.3 가시성(Visibility) 및 오클루전 처리

각 랜드마크의 `visibility` 값 (0.0~1.0)을 활용:

| 전략 | 설명 |
|------|------|
| Freeze-on-low | visibility < 0.5 시 마지막 유효 위치 유지 (최대 N 프레임) |
| Symmetric fallback | 한쪽 어깨 가려지면 반대쪽 미러링 |
| Confidence blending | `finalPos = vis * detected + (1-vis) * lastGood` |
| Interpolation decay | 장기 가림 시 중립 위치로 점진 복귀 |

**현재 app.js 기준**: `REQUIRED_JOINT_INDEXES = [11,12,13,14,15,16,23,24,25,26,27,28,29,30,31,32]`로 이미 주요 앵커 인덱스를 사용 중. AR 오버레이에서도 동일 인덱스 집합을 재사용.

---

## 3. TPS / 어핀 워핑 알고리즘

### 3.1 Thin Plate Spline (TPS) 워핑

**원리**: N개 소스→타겟 제어점 쌍에 대해 가장 부드러운 보간을 수행하는 비선형 변환.

```
f(x, y) = a₀ + a₁x + a₂y + Σ wᵢ · U(||(x,y) - sᵢ||)
U(r) = r² · log(r)  (방사 기저 함수)
```

(N+3)×(N+3) 선형 시스템을 풀어 가중치 `wᵢ`와 어파인 파라미터 `[a₀, a₁, a₂]`를 구함.

### 3.2 어핀 vs TPS 비교

| 속성 | 어핀 변환 | TPS 워핑 |
|------|---------|---------|
| 자유도 | 6 (이동, 회전, 스케일, 전단) | N+3/축 |
| 변형 유형 | 전역, 선형 | 국소, 비선형 |
| 포즈 대응 | 정면 직립만 | 팔 위치/기울기 대응 가능 |
| 계산 비용 | O(1)/pixel | O(N)/pixel |
| 적합 용도 | 빠른 MVP, 정면 셀피 | 다양한 포즈 대응 |

**권장**: 몸통은 **어핀**(빠르고 안정), 소매/하의는 **TPS**(비선형 변형 필요) 조합.

### 3.3 TPS의 가상 피팅 적용 시 알려진 문제

1. **오클루전**: 머리카락/팔 교차 시 1:1 매핑 붕괴 → 왜곡 발생
2. **소매 자기 교차**: 팔 교차 시 소매 제어점 충돌 → 제어점 추가로도 해결 불가
3. **완화 방법**:
   - **파트별 분리 TPS**: 몸통 / 좌소매 / 우소매 독립 변환
   - **Inpainting 전처리**: 가려진 영역을 먼저 채운 후 워핑

### 3.4 JS/WebGL TPS 라이브러리

| 라이브러리 | 특징 | 라이선스 |
|-----------|------|---------|
| [antimatter15/2d-thin-plate-spline](https://github.com/antimatter15/2d-thin-plate-spline) | 순수 JS, 간결한 API | MIT |
| [tilemapjp/ThinPlateSplineJS](https://github.com/tilemapjp/ThinPlateSplineJS) | 정방향/역방향 변환, 직렬화 지원 | MIT |
| [GMTurbo/tps](https://github.com/GMTurbo/tps) | npm 설치, 1D/2D 지원 | MIT |

### 3.5 GPU 가속 TPS 워핑 전략 (권장)

**접근법 A: Displacement Map** — CPU에서 저해상도(64×64) 변위 맵 생성 → WebGL 텍스처로 업로드 → Fragment shader에서 적용.

```glsl
// Fragment shader
uniform sampler2D u_garmentTex;
uniform sampler2D u_displacementMap;
varying vec2 v_uv;
void main() {
  vec2 disp = texture2D(u_displacementMap, v_uv).rg;
  gl_FragColor = texture2D(u_garmentTex, v_uv + disp);
}
```

**접근법 B: Mesh Grid 변형 (Three.js 권장)** — 20×20 분할 PlaneGeometry의 정점을 TPS로 이동.

```javascript
const garmentGeom = new THREE.PlaneGeometry(w, h, 20, 20);
// 매 프레임: 441개 정점 위치를 TPS 결과로 갱신
const pos = garmentGeom.attributes.position.array;
for (let i = 0; i < pos.length; i += 3) {
  const [wx, wy] = warpFn(pos[i], pos[i+1]);
  pos[i] = wx; pos[i+1] = wy;
}
garmentGeom.attributes.position.needsUpdate = true;
```

**접근법 B 권장 이유**: Three.js 내장 UV 보간 활용, 커스텀 셰이더 불필요, 구현 단순.

---

## 4. 실시간 성능 고려사항

### 4.1 프레임 성능 예산 (목표: 15+ FPS = 66ms/frame)

| 단계 | 예상 시간 | 비고 |
|------|----------|------|
| 웹캠 프레임 캡처 | ~1ms | currentTime 비교로 중복 방지 |
| MediaPipe PoseLandmarker | 15-30ms | Lite 모델 CPU ~30ms, GPU ~15ms |
| TPS 계수 계산 | 1-3ms | 랜드마크 유의미 변화 시만 재계산 |
| Mesh/변위맵 갱신 | 1-2ms | 20×20 grid = 441 정점 |
| WebGL 렌더링 | 2-5ms | texSubImage2D + 2 draw calls |
| **합계** | **~20-42ms** | **24-50 FPS 달성 가능** |

### 4.2 최적화 기법

1. **랜드마크 변화량 임계치**: delta < 0.005 시 TPS 재계산 생략 (미세 떨림 방지)
2. **텍스처 프리로드**: 의류 텍스처를 시작 시 전부 로드, POT 크기(512/1024) 사용
3. **비디오 프레임 스킵**: `video.currentTime` 비교로 동일 프레임 재업로드 방지
4. **적응형 품질**: FPS < 15 시 변위맵 해상도 축소 (64→32) 또는 어핀 폴백
5. **셰이더 사전 컴파일**: `KHR_parallel_shader_compile` 확장으로 비차단 컴파일
6. **GC 압박 최소화**: 렌더 루프 내 객체 할당 회피

---

## 5. 권장 아키텍처

```
┌──────────────────────────────────────────────────────┐
│                  프레임별 파이프라인                     │
│                                                      │
│  Webcam <video> ──┬──> VideoTexture (WebGL 업로드)    │
│                   │                                  │
│                   └──> MediaPipe PoseLandmarker       │
│                              │ (33 랜드마크)          │
│                              ▼                       │
│                   Landmark → 의류 앵커 매핑            │
│                   (shoulder, hip, knee 등)            │
│                              │                       │
│                              ▼                       │
│                   TPS Solve (CPU, ~441 점)            │
│                   또는 어핀 폴백                       │
│                              │                       │
│                              ▼                       │
│                   Mesh Grid 정점 갱신                  │
│                   (20×20 분할 PlaneGeometry)          │
│                              │                       │
│  ┌───────────────────────────────────────────────┐   │
│  │ Three.js Scene (OrthographicCamera)           │   │
│  │                                               │   │
│  │  Layer 0: 웹캠 배경 PlaneGeometry             │   │
│  │  Layer 1: 워핑된 의류 메시 (투명)              │   │
│  │  Layer 2: 디버그 오버레이 (선택)               │   │
│  │                                               │   │
│  │  WebGLRenderer { alpha: true }                │   │
│  └───────────────────────────────────────────────┘   │
│                              │                       │
│                              ▼                       │
│                        출력 Canvas                    │
└──────────────────────────────────────────────────────┘
```

**예상 성능**: 중급 노트북(내장 GPU)에서 20-50 FPS — 목표 15 FPS 달성 가능.

---

## 6. Phase 3 MVP 구현 우선순위

| 우선순위 | 항목 | 난이도 | 의존성 |
|---------|------|-------|-------|
| P0 | Three.js 씬 구성 + 웹캠 배경 렌더링 | 낮음 | 없음 |
| P0 | MediaPipe 랜드마크 → 앵커 매핑 유틸 | 낮음 | 현재 app.js 코드 |
| P1 | 어핀 변환 기반 상의 오버레이 (정면) | 중간 | P0 |
| P1 | TPS 라이브러리 통합 + Mesh Grid 워핑 | 중간 | P0 |
| P2 | 파트별 분리 TPS (몸통/좌소매/우소매) | 높음 | P1 |
| P2 | 하의(바지) 오버레이 | 높음 | P1 |
| P3 | 적응형 품질 + 성능 프로파일링 | 중간 | P1 |

---

## 참고 자료

- [Three.js OrthographicCamera docs](https://threejs.org/docs/#api/en/cameras/OrthographicCamera)
- [MediaPipe Pose Landmark Detection](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker)
- [Problems in Using TPS for Virtual Try-On](https://khanhha.github.io/posts/Problems-In-Using-Thin-Plate-Spline-For-Virtual-Try-On/)
- [CP-VTON: Characteristic-Preserving Virtual Try-On](https://arxiv.org/pdf/1807.07688)
- [antimatter15/2d-thin-plate-spline](https://github.com/antimatter15/2d-thin-plate-spline)
- [WebGL Best Practices - MDN](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices)
- [Building High-Performance Virtual Try-On Systems with WebGL](https://dev.to/mpoiiii/building-high-performance-virtual-try-on-systems-with-webgl-and-threejs-technical-implementation-b19)

# Cloth Simulation 설계 문서 (우선순위 기반 계층화)

> **문서 버전**: 2.2
> **최종 갱신**: 2026-03-18
> **범위**: 웹 브라우저 의류 시뮬레이션 설계 (SkinnedMesh 본 바인딩 MVP + 확장 계층)

---

## 1. 개요

### 1.1 목표

웹 브라우저에서 실시간으로 의류의 물리적 거동(중력, 흔들림, 주름)을
시뮬레이션하여, 가상 시착의 몰입감을 극대화한다.

### 1.2 우선순위 계층화

```
┌─────────────────────────────────────────────────────────────┐
│                  우선순위 기반 Cloth Simulation                │
│                                                             │
│  P0 (MVP): SkinnedMesh 본 바인딩 + LBS + Spring 보정          │
│    → PoseMapper 본 회전으로 의류 SkinnedMesh 변형              │
│    → MHR 126본 스켈레톤에 의류 바인딩                          │
│    → 사이즈별(S~3XL) 독립 GLB 자동 선택                       │
│    → 소매/밑단 Spring 보정으로 관성·흔들림 표현                │
│                                                             │
│  P0.5 (텍스처 디테일): Normal Map Animation                  │
│    → 관절 각도 기반 주름 노멀맵 블렌딩                         │
│    → 실측+실시간+물리 위에 시각적 디테일 보완                  │
│    → GPU 비용 < 0.5ms, 정면 뷰에서 사실감 향상                │
│                                                             │
│  P2: VAT 프리베이크                                          │
│    → Blender cloth sim → 텍스처 인코딩                       │
│    → 사전 정의 모션에 대한 고품질 변형                         │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### 1.3 도전 과제

| 과제 | 설명 |
|------|------|
| 디바이스 다양성 | 데스크톱 GPU부터 저사양 모바일까지 커버 |
| 브라우저 API 파편화 | WebGPU(Chrome/Edge) vs WebGL(Firefox/Safari) |
| 실시간 제약 | 16.67ms(60fps) 프레임 버짓 내에서 렌더 + 트래킹 동시 |
| 인터랙션 | 포즈 변경에 따른 의류 반응 |

### 1.4 해결 전략

MVP에서는 SkinnedMesh 본 바인딩(P0) + Normal Map Animation(P0.5)을 함께 구현한다.
P0만으로는 LBS의 Candy-Wrapper 효과, 주름/접힘 부재, 드레이프 미표현 등
시각적 사실성이 부족하다 (EA DICE, Activision GDC 2019 "Wrinkling Normal Maps" 등
산업 레퍼런스에서 확인). P0.5는 GPU 비용 < 0.5ms로 정면 뷰에서 사실감을 대폭 향상시키므로
MVP 필수로 포함한다. VAT(P2)는 특정 모션 시퀀스에 대한 고품질 표현이 필요할 때 확장한다.
런타임 물리(LBS + Spring 보정)는 P0에 포함한다. Normal Map Animation은 P0.5이다.

> **본 조작 규칙**: 본 스켈레톤 조작은 회전(rotation)만 허용한다. 본 스케일(scale) 및 위치(position) 변경은 금지한다. (root 본의 위치 이동만 예외)
> **피팅 원칙**: 본 문서의 의류 변형은 body-first fitting 구조를 전제로 한다. 즉, 먼저 body preset 선택과 body mesh coarse morph를 수행하고, 그 결과 바디 위에 garment mesh를 사이즈(S~3XL) 기준으로 미세 조정한다. 목표는 가상 공간 연출이 아니라 실시간 영상에서 실제로 입은 것처럼 보이는 시각적 사실성이다.
> **로드맵**: Level 2에서는 body morph + garment adjustment의 책임을 분리해 안정화를 우선한다. 이후 Level 3에서는 garment deformation 품질도 함께 끌어올려 신체 사실성과 의류 사실성을 동시에 높인다.
> **품질 목표**: 고사양 데스크톱의 상의 중심 캐주얼 룩에서는 P0+P0.5(+선택적 P2 VAT) 조합으로 거의 실사급에 근접한 라이브 피팅을 지향한다. 모바일은 같은 구조를 유지하되 품질 저감 폴백을 허용한다.
> **적용 범위**: 초기 high-realism 보장 범위는 캐주얼 상의/상하의, 정면~3-쿼터 시점, 단일 사용자, 실내 조명 조건으로 한정한다.
> **Level 3 우선순위 해석**: 의류 변형 고도화는 중요하지만, high-realism 인상에 더 큰 영향을 주는 `occlusion`과 `lighting`을 먼저 해결한 뒤 고급 deformation(VAT/garment-specific sim)을 강화한다.

---

## 2. P0: SkinnedMesh 본 바인딩 (MVP)

### 2.1 개요

MHR(Meta Human Rig) 126본 스켈레톤에 의류 glTF 메쉬를 바인딩하여,
아바타 포즈 변경 시 의류가 자동으로 따라가도록 한다.
LBS + Spring 보정으로 의류 변형을 구현하며,
모든 디바이스에서 안정적인 성능을 보장한다.

### 2.2 MHR 스켈레톤 → 의류 바인딩

의류 메쉬는 MHR 126본 스켈레톤과 동일한 계층 구조를 공유한다.
의류 glTF를 제작할 때 rigged_avatar.glb의 MHR 스켈레톤 기준으로 본 가중치를 설정하면,
런타임에는 스켈레톤 참조만 교체하면 된다.

```typescript
// 초기 바인딩 (GLB 최초 로드 시 1회)
function bindGarmentToAvatar(
  garmentMesh: THREE.SkinnedMesh,
  avatarSkeleton: THREE.Skeleton
): void {
  // 의류 GLB 최초 로드 시 아바타 스켈레톤에 바인딩
  garmentMesh.bind(avatarSkeleton);
}

// 의류 교체 (이미 바인딩된 메쉬의 스켈레톤만 교체)
function rebindGarmentSkeleton(
  garmentMesh: THREE.SkinnedMesh,
  newAvatarSkeleton: THREE.Skeleton
): void {
  // ⚠️ bind()는 bindMatrix를 리셋하므로, 이미 바인딩된 메쉬에는
  // skeleton 프로퍼티만 교체하는 것이 안전하다.
  garmentMesh.skeleton = newAvatarSkeleton;
}
```

### 2.2b MHR 스켈레톤-의류 본 매핑 가이드

의류 glTF의 본 이름은 MHR(Meta Human Rig) 본 이름과 일치해야 한다:

| MHR 본 | 용도 | MediaPipe 매핑 소스 | 단계 |
|--------|------|-------------------|------|
| root | 전체 위치/회전 루트 | 23+24 중점 | MVP ✅ |
| c_spine0~3 | 상체 기울기 | 11+12 중점 | MVP ✅ |
| l_clavicle / l_uparm | 왼쪽 어깨 | 11 L shoulder | MVP ✅ |
| l_lowarm | 왼쪽 팔꿈치 | 13 L elbow | MVP ✅ |
| l_wrist | 왼쪽 손목 | 15 L wrist | MVP ✅ |
| r_clavicle / r_uparm | 오른쪽 어깨 | 12 R shoulder | MVP ✅ |
| r_lowarm | 오른쪽 팔꿈치 | 14 R elbow | MVP ✅ |
| r_wrist | 오른쪽 손목 | 16 R wrist | MVP ✅ |
| l_upleg | 왼쪽 힙 | 23 L hip | MVP ✅ |
| l_lowleg | 왼쪽 무릎 | 25 L knee | MVP ✅ |
| r_upleg | 오른쪽 힙 | 24 R hip | MVP ✅ |
| r_lowleg | 오른쪽 무릎 | 26 R knee | MVP ✅ |
| c_head | 머리 | 0 nose→head | MVP ✅ |
| twist 본 44개 | 팔/몸통 회전 시 의류 변형 | (부모 본에서 보간) | MVP ✅ |
| face 본 14개 | 향후 확장 | — | P2 |

Blender에서 의류를 리깅할 때, rigged_avatar.glb의 MHR 아마추어를 임포트하여
Weight Transfer(POLYINTERP_NEAREST)로 본 가중치를 전사한다.

### 2.3 본 가중치 전이 (Bone Weight Transfer)

의류 메쉬에 본 가중치를 부여하는 두 가지 방법:

**방법 1: 오프라인 가중치 전이 (권장)**
- Blender에서 아바타 메쉬 → 의류 메쉬로 "Transfer Weights" 수행
- 의류 glTF에 가중치가 포함된 상태로 내보내기
- 런타임 비용 제로

**방법 2: 런타임 가중치 계산**
- 의류 버텍스에서 가장 가까운 아바타 버텍스의 가중치를 복사
- 초기 로드 시 1회만 수행
- 범용성은 높으나 로드 시간 증가

```typescript
interface GarmentAsset {
  mesh: THREE.SkinnedMesh;      // 본 가중치 포함 의류 메쉬
  pinBones: string[];           // 고정 본 (어깨, 허리 등)
  garmentType: 'top' | 'bottom' | 'dress' | 'outer' | 'accessory'; // 치마는 bottom에 포함
}

// 의류 로드 및 MHR 아바타 바인딩
async function loadAndBindGarment(
  garmentUrl: string,
  avatarRoot: THREE.Object3D,
  mhrSkeleton: THREE.Skeleton
): Promise<GarmentAsset> {
  const gltf = await loader.loadAsync(garmentUrl);
  const garmentMesh = gltf.scene.children[0] as THREE.SkinnedMesh;

  // MHR 스켈레톤에 바인딩
  bindGarmentToAvatar(garmentMesh, mhrSkeleton);

  // 씬에 추가 (아바타는 visible=false, skeleton만 구동)
  avatarRoot.add(garmentMesh);

  return {
    mesh: garmentMesh,
    pinBones: gltf.userData.pinBones ?? [],
    garmentType: gltf.userData.garmentType ?? 'top',
  };
}
```

### 2.4 의류 타입별 고정 본

| 의류 타입 | 고정 본 | 자유 영역 |
|----------|---------|----------|
| 상의/top (T셔츠) | l_clavicle, r_clavicle, c_head | 소매 끝단, 밑단 |
| 아우터/outer (재킷) | l_clavicle, r_clavicle, c_head, c_spine2 | 소매, 라펠, 밑단 |
| 하의/bottom (바지) | root | 바지 끝단 |
| 하의/bottom (치마) | root | 전체 치맛단 |
| 원피스/dress | l_clavicle, r_clavicle, c_spine1 | 치맛단 |

### 2.5 한계 및 보완

- **Candy-Wrapper 효과**: LBS(Linear Blend Skinning)가 관절 회전 시 중간 메쉬를 과도 수축 (팔꿈치/무릎 굽힘 시 소매가 비정상적으로 납작해짐) → P0.5 Normal Map으로 시각적 보완
- **주름/접힘 부재**: 정적 토폴로지만 변환하므로 새 주름 생성 불가 → P0.5 Normal Map 필수
- **드레이프 미표현**: 중력에 의한 처짐/흔들림 표현 불가 → P0.5 Normal Map으로 시각적 보완
- **관통 문제**: 빠른 포즈 변경 시 의류가 바디를 관통할 수 있음 → **MVP에서는 미해결** (본 회전(rotation only) 기반 변형으로 관통 마진을 최소화)
- **소재별 차이 없음**: 면/실크/데님 등 재질 차이 표현 불가 → P0.5 Normal Map + 텍스처로 보완

### 2.5b Stage A 검증 기준 (상의 단독)

초기 검증은 상의 단독 피팅으로 제한한다. 목적은 cloth simulation 자체보다 `body morph + garment adjustment + PoseMapper` 정합 문제를 먼저 제거하는 것이다.

| 카테고리 | 우선순위 | 주요 확인 항목 |
|---------|---------|----------------|
| 남성 반팔 티셔츠 | P0 | 어깨선, 가슴 여유량, 밑단 위치 |
| 남성 맨투맨/후드 | P0 | torso fullness, 소매 길이, 관절 주름 |
| 남성 캐주얼 셔츠 | P0 | 카라/플래킷 정합, 어깨 seam |
| 여성 캐주얼 티셔츠 | P1 | chest/waist 실루엣, 밑단 위치 |
| 여성 캐주얼 셔츠/맨투맨 | P1 | 상체 볼륨 반영, 소매/어깨 정합 |

> 상의 단독 검증이 안정화되면 `상의+하의 동시 피팅`으로 확장한다.

| 합격 게이트 | 권장 기준 |
|------------|----------|
| 데스크톱 FPS | 평균 `>= 50fps`, P95 `>= 45fps` |
| 정합 품질 | 어깨/목/밑단/소매의 지속 오차 `2~3cm equivalent` 이내 |
| 관통 억제 | 눈에 띄는 body clipping `< 2% frames` |
| 사실성 평가 | 내부 리뷰 평균 `>= 4.0/5` |

> 위 게이트를 통과하면 Stage B(`상의+하의 동시 피팅`)로 확장한다.

| Stage A 장면 조건 | 권장 범위 |
|-------------------|----------|
| 카메라 거리 | `1.5~2.5m` |
| 해상도 | `>= 1280×720` |
| 조명 | 정면광/약한 측면광, 강한 역광 제외 |
| 기본 포즈 | 정면 중립, 팔 벌림 30~45도, 팔 올림 90도, 3-쿼터 20~35도 |

> Stage A는 상의 단독 정합 문제를 보기 위한 테스트다. 복잡한 동작, 강한 가림, 하의 동시 검증은 Stage B 이후로 넘긴다.

### 2.5c Stage B 검증 기준 (상의+하의 동시)

Stage B는 상의+하의 동시 피팅에서 waist/hip 연결부와 2벌 동시 렌더 성능을 확인하는 단계다.

| 조합 | 우선순위 | 주요 확인 항목 |
|------|---------|----------------|
| 남성 티셔츠 + 스트레이트 팬츠 | P0 | 허리선 연결, 밑단/팬츠 상단 간섭 |
| 남성 맨투맨/후드 + 조거/와이드 팬츠 | P0 | torso fullness, 골반 볼륨, 무릎 추종 |
| 남성 셔츠 + 슬랙스/데님 | P0 | 카라/허리선/인심 정합 |
| 여성 티셔츠 + 스트레이트 팬츠 | P1 | waist/hip 연결, 밑단 위치 |
| 여성 맨투맨/셔츠 + 캐주얼 팬츠 | P1 | 골반 실루엣, 상하의 겹침 |

> Stage B는 Stage A 통과 후 진행하며, 원피스/스커트/아우터는 그 다음 확장 범위로 둔다.

| 합격 게이트 | 권장 기준 |
|------------|----------|
| 2벌 동시 FPS | 데스크톱 평균 `>= 45fps`, 모바일 평균 `>= 25fps` |
| 허리선/밑단 정합 | 지속 오차 `<= 3~4cm equivalent` |
| 하의 추종 품질 | 무릎/인심/밑단 정합이 동작 중 유지 |
| 간섭 억제 | 상하의 간섭 및 body clipping `< 3% frames` (모바일 `< 7%`) |
| 내부 사실성 평가 | 데스크톱 평균 `>= 3.8/5` |

> 위 게이트를 통과하면 재킷/아우터, 원피스/스커트, robustness test로 확장한다.

### 2.6 사이즈별 독립 GLB 및 시뮬레이션 파라미터

> **설계 변경**: FitType 3-variant(slim/regular/oversize) 시스템을 폐기하고,
> 사이즈별(S~3XL) 독립 GLB를 사용한다. 각 사이즈는 Lattice Modifier(6×4×4)로
> rigged_avatar.glb 기준 비균일 변형하여 생성한다. 본 스케일링은 근본적으로
> 부정확하므로 채택하지 않는다. (archive.md §12 참조)

#### 사이즈별 GLB 선택 로직

사용자의 신체 측정 결과에 따라 사이즈 매칭 알고리즘(archive.md §13)이
최적 사이즈를 결정하고, 해당 사이즈의 독립 GLB를 로드한다.

```typescript
type SizeLabel = 'S' | 'M' | 'L' | 'XL' | '2XL' | '3XL';

interface SizeGLBConfig {
  sizeLabel: SizeLabel;
  modelUrl: string;           // 사이즈별 독립 GLB URL
  normalMapIntensity: number; // 노멀맵 강도 (0~1)
}

async function loadSizeGLB(
  sizeLabel: SizeLabel,
  garmentId: string,
  mhrSkeleton: THREE.Skeleton
): Promise<GarmentAsset> {
  const modelUrl = `/assets/garments/${garmentId}/${sizeLabel}.glb`;
  const gltf = await loader.loadAsync(modelUrl);
  const garmentMesh = gltf.scene.children[0] as THREE.SkinnedMesh;

  // MHR 스켈레톤에 바인딩
  garmentMesh.bind(mhrSkeleton);

  return {
    mesh: garmentMesh,
    sizeLabel,
    pinBones: gltf.userData.pinBones ?? [],
    garmentType: gltf.userData.garmentType ?? 'top',
  };
}
```

#### 사이즈별 GLB 특성

| 사이즈 | Lattice 변형 | 노멀맵 강도 | 설명 |
|--------|-------------|-----------|------|
| S | 기준 대비 축소 | 0.8 | 작은 사이즈, 의류-바디 간격 좁음 → 주름 강조 |
| M | 기준 (rigged_avatar 기준) | 0.6 | 기준 사이즈 (Lattice 원본) |
| L | 기준 대비 확대 | 0.5 | 의류-바디 간격 약간 넓음 |
| XL | 기준 대비 확대 | 0.4 | 의류-바디 간격 넓음 |
| 2XL | 기준 대비 확대 + 허용 오차 확장 | 0.3 | 의류-바디 간격 넓음, 허용 오차 확장 |
| 3XL | 기준 대비 확대 + 허용 오차 확장 | 0.3 | 최대 사이즈, 의류-바디 간격 가장 넓음 |

> **참고**: 각 사이즈 GLB는 Blender Lattice Modifier(6×4×4)로 비균일 변형되어
> 어깨/가슴/허리/힙 비율이 사이즈별로 독립적으로 조정된다.
> 2XL/3XL은 사이즈 차트 기반 역산 허용 오차가 확장된다 (archive.md §13 참조).

---

## 3. 런타임 물리 시뮬레이션

> **P0 핵심 — LBS + Spring 보정**
>
> SkinnedMesh LBS를 기본으로 하고, 소매/밑단에 Spring 보정을 적용하여
> 포즈 변화에 따른 관성 표현을 구현한다. WebGPU XPBD는 향후 확장 시 참고 자료로 보존한다.

### 3.1 Tier 1: WebGPU Compute Shader XPBD

#### 3.1.1 알고리즘 개요

XPBD(Extended Position-Based Dynamics)는 위치 기반 물리 시뮬레이션의 확장판으로,
compliance 파라미터를 통해 재질 특성을 정밀하게 제어한다.

```
매 프레임 물리 스텝:

1. 외력 적용 (중력, 바람)
   │  v_i = v_i + dt * f_ext / m_i
   │  x_pred = x_i + dt * v_i
   │
2. 충돌 감지 (바디 SDF)
   │  SDF(x_pred) < 0 → 충돌 후보
   │
3. XPBD 솔버 반복 (서브스텝 × 반복)
   │  for each substep:
   │    for each constraint:
   │      Δx = solve_constraint(x, λ, α)
   │      x_pred += Δx
   │
4. 속도 업데이트
   │  v_i = (x_pred - x_i) / dt
   │
5. 위치 확정
      x_i = x_pred
```

#### 3.1.2 제약 조건 (Constraints)

| 제약 | 설명 | compliance (α) | 역할 |
|------|------|----------------|------|
| Distance | 인접 파티클 간 거리 유지 | 1e-8 ~ 1e-6 | 천 늘어남 방지 |
| Bending | 삼각형 쌍의 이면각 유지 | 1e-6 ~ 1e-3 | 주름/구김 강성 |
| Pin | 고정점을 본 위치에 부착 | 0 (무한 강성) | 어깨/허리 고정 |

#### 3.1.3 고정 핀 정의

의류 메쉬의 특정 버텍스를 바디 본에 부착(pin)하여 의류가 떨어지지 않게 한다.

| 의류 타입 | 고정 핀 위치 | 부착 본 |
|----------|------------|---------|
| 상의/top (T셔츠) | 양쪽 어깨 꼭대기, 목둘레 | l_clavicle, r_clavicle, c_head |
| 아우터/outer (재킷) | 양쪽 어깨, 목둘레, 가슴 중앙 | l_clavicle, r_clavicle, c_head, c_spine2 |
| 하의/bottom (바지) | 허리 둘레 전체 | root |
| 하의/bottom (치마) | 허리 둘레 전체 | root |
| 원피스/dress | 양쪽 어깨 + 허리 | l_clavicle, r_clavicle, c_spine1 |

**자유 노드 (물리 시뮬레이션 대상)**:
- 치맛단, 소매 끝단, 후드, 칼라, 리본
- 고정 핀에서 멀수록 자유도 높음

#### 3.1.4 바디 충돌 (SDF 기반)

```
바디 SDF = union(타원체 10개)

타원체 매핑:
  머리      → 구 (키포인트 0 중심)
  몸통 상부 → 타원체 (키포인트 11-12-23-24)
  몸통 하부 → 타원체 (키포인트 23-24)
  왼팔 상부 → 캡슐 (키포인트 11-13)
  왼팔 하부 → 캡슐 (키포인트 13-15)
  오른팔 상부 → 캡슐 (키포인트 12-14)
  오른팔 하부 → 캡슐 (키포인트 14-16)
  왼다리    → 캡슐 (키포인트 23-25-27)
  오른다리  → 캡슐 (키포인트 24-26-28)
  힙       → 타원체 (키포인트 23-24 중심)
```

충돌 해소:
```typescript
function resolveCollision(
  particlePos: vec3,
  bodySDF: (p: vec3) => number
): vec3 {
  const distance = bodySDF(particlePos);

  if (distance < 0) {
    // SDF 그래디언트 = 표면 법선
    const normal = sdfGradient(bodySDF, particlePos);
    // 표면 바깥으로 밀어냄
    return vec3.add(particlePos, vec3.scale(normal, -distance + 0.001));
  }

  return particlePos;
}
```

#### 3.1.5 WebGPU Compute Shader 구조

```wgsl
// XPBD 솔버 compute shader (WGSL)

@group(0) @binding(0) var<storage, read_write> positions: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> velocities: array<vec4f>;
@group(0) @binding(2) var<storage, read> constraints: array<Constraint>;
@group(0) @binding(3) var<storage, read_write> lambdas: array<f32>;
@group(0) @binding(4) var<uniform> params: SimParams;

struct SimParams {
  dt: f32,
  gravity: vec3f,
  num_substeps: u32,
  num_iterations: u32,
}

struct Constraint {
  type: u32,        // 0=distance, 1=bending, 2=pin
  idx_a: u32,
  idx_b: u32,
  rest_value: f32,
  compliance: f32,
}

@compute @workgroup_size(256)
fn predict_positions(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&positions)) { return; }

  // 외력 적용
  velocities[i] += vec4f(params.gravity * params.dt, 0.0);
  positions[i] += velocities[i] * params.dt;
}

@compute @workgroup_size(256)
fn solve_distance_constraints(@builtin(global_invocation_id) id: vec3u) {
  let c = id.x;
  if (c >= arrayLength(&constraints)) { return; }

  let constraint = constraints[c];
  if (constraint.type != 0u) { return; }

  let a = constraint.idx_a;
  let b = constraint.idx_b;
  let diff = positions[b].xyz - positions[a].xyz;
  let dist = length(diff);
  let rest = constraint.rest_value;

  // XPBD 보정
  let alpha_tilde = constraint.compliance / (params.dt * params.dt);
  let delta_lambda = (dist - rest - alpha_tilde * lambdas[c]) /
                     (1.0 + 1.0 + alpha_tilde);

  let correction = normalize(diff) * delta_lambda * 0.5;

  // 원자적 업데이트 (실제로는 Jacobi 스타일로 분리 필요)
  positions[a] += vec4f(correction, 0.0);
  positions[b] -= vec4f(correction, 0.0);
  lambdas[c] += delta_lambda;
}
```

#### 3.1.6 시뮬레이션 파라미터

| 파라미터 | 값 | 설명 |
|---------|-----|------|
| 타임스텝 (dt) | 1/60초 | 60fps 기준 |
| 서브스텝 | 4회 | dt를 4분할하여 안정성 확보 |
| 솔버 반복 | 10회 | 서브스텝당 제약 반복 횟수 |
| 중력 | (0, -9.81, 0) m/s^2 | 기본 중력 |
| 댐핑 | 0.99 | 속도 감쇠 (에너지 소산) |

#### 3.1.7 재질 프리셋

| 재질 | Distance α | Bending α | 파티클 질량 | 특성 |
|------|-----------|-----------|-----------|------|
| 면 (Cotton) | 1e-8 | 1e-5 | 0.3 kg/m^2 | 중간 강성, 자연스러운 주름 |
| 실크 (Silk) | 1e-7 | 1e-3 | 0.1 kg/m^2 | 유연, 흐르는 느낌 |
| 데님 (Denim) | 1e-9 | 1e-7 | 0.5 kg/m^2 | 높은 강성, 적은 주름 |
| 니트 (Knit) | 1e-6 | 1e-4 | 0.2 kg/m^2 | 신축성, 부드러운 주름 |
| 가죽 (Leather) | 1e-9 | 1e-8 | 0.6 kg/m^2 | 매우 높은 강성 |
| 시폰 (Chiffon) | 1e-6 | 1e-2 | 0.05 kg/m^2 | 매우 유연, 투명 |

---

### 3.2 LBS + Spring 보정 (P0 런타임 물리)

#### 3.2.1 개요

SkinnedMesh LBS를 기본으로 하고, 소매/밑단 등 자유 영역에 Spring 보정을
적용하여 포즈 변화에 따른 관성·흔들림을 표현한다. 외부 물리 엔진(Rapier.js 등)은
사용하지 않으며, 경량 Spring 시뮬레이션으로 구현한다.

```typescript
interface SpringNode {
  boneIndex: number;       // 대상 본 인덱스
  restOffset: THREE.Vector3; // 본 기준 rest 위치
  velocity: THREE.Vector3;   // 현재 속도
  stiffness: number;       // 스프링 강성 (0~1)
  damping: number;         // 감쇠 계수 (0~1)
}

// MHR 스켈레톤에서 Spring 보정 대상 본 조회
function createSpringNodes(
  mhrSkeleton: THREE.Skeleton,
  garmentType: GarmentAsset['garmentType']
): SpringNode[] {
  const freeZoneBones = FREE_ZONE_BONES[garmentType]; // 소매 끝단, 밑단 등
  return freeZoneBones.map(boneName => {
    const bone = mhrSkeleton.getBoneByName(boneName);
    if (!bone) return null;
    return {
      boneIndex: mhrSkeleton.bones.indexOf(bone),
      restOffset: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      stiffness: 0.3,
      damping: 0.85,
    };
  }).filter(Boolean) as SpringNode[];
}

// 매 프레임 Spring 보정 업데이트
function updateSpringCorrection(
  nodes: SpringNode[],
  skeleton: THREE.Skeleton,
  dt: number
): void {
  for (const node of nodes) {
    const bone = skeleton.bones[node.boneIndex];
    const target = bone.position.clone().add(node.restOffset);
    const displacement = target.clone().sub(bone.position);

    // Spring force: F = -k * x - c * v
    const force = displacement.multiplyScalar(node.stiffness)
      .sub(node.velocity.clone().multiplyScalar(node.damping));

    node.velocity.add(force.multiplyScalar(dt));
    bone.position.add(node.velocity.clone().multiplyScalar(dt));
  }
}
```

#### 3.2.2 Spring 보정 대상 본 (garmentType별)

| 의류 타입 | 자유 영역 본 | 설명 |
|----------|------------|------|
| top | l_lowarm, r_lowarm, c_spine0 | 소매 끝단, 밑단 |
| outer | l_lowarm, r_lowarm, c_spine0 | 소매, 밑단, 라펠 |
| bottom | l_lowleg, r_lowleg | 바지 끝단 |
| dress | l_lowarm, r_lowarm, l_upleg, r_upleg | 소매 끝단, 치맛단 |

#### 3.2.3 Ammo.js btSoftBody (참고용)

> **참고**: 아래 코드는 P3 향후 검토용 참고 자료이다. P0 MVP에서는 LBS + Spring 보정만 사용하며, 외부 물리 엔진(Ammo.js, Rapier.js 등)은 사용하지 않는다.

```typescript
import Ammo from 'ammo.js';

function createClothSoftBody(
  meshVertices: Float32Array,
  meshIndices: Uint32Array,
  pinVertices: number[]
): Ammo.btSoftBody {
  const softBodyHelper = new Ammo.btSoftBodyHelpers();
  const worldInfo = physicsWorld.getWorldInfo();

  // 메쉬에서 소프트 바디 생성
  const softBody = softBodyHelper.CreateFromTriMesh(
    worldInfo,
    meshVertices,
    meshIndices,
    meshIndices.length / 3,
    true  // 랜덤 인덱스
  );

  // 재질 설정
  const sbConfig = softBody.get_m_cfg();
  sbConfig.set_viterations(10);     // 속도 솔버 반복
  sbConfig.set_piterations(10);     // 위치 솔버 반복
  sbConfig.set_kDF(0.5);           // 동적 마찰
  sbConfig.set_kDP(0.01);          // 댐핑
  sbConfig.set_kCHR(1.0);         // 강체 충돌 경도

  // 고정 핀 설정
  for (const vertexIdx of pinVertices) {
    softBody.appendAnchor(vertexIdx, rigidBody, false, 1.0);
  }

  // 질량 설정
  softBody.setTotalMass(0.3, false);

  return softBody;
}
```

---

## 4. P2: VAT 프리베이크 (Vertex Animation Texture)

### 4.1 개요

VAT는 사전에 Blender 등에서 물리 시뮬레이션을 수행하고,
프레임별 버텍스 위치를 텍스처로 인코딩하는 기법이다.
런타임에는 vertex shader에서 텍스처를 샘플링하여 버텍스를 변위시킨다.

```
┌──────────────────────────────────────────────┐
│              오프라인 제작 (Blender)           │
│                                              │
│  1. 바디 + 의류 메쉬 설정                     │
│  2. 모션 시퀀스 재생 (걷기, 팔 올리기 등)     │
│  3. Cloth Simulation 실행                    │
│  4. 프레임별 버텍스 위치 → 텍스처 인코딩       │
│  5. glTF + VAT 확장으로 내보내기              │
│                                              │
└──────────────────────────────┬───────────────┘
                               │
                               ▼
┌──────────────────────────────────────────────┐
│              런타임 (브라우저)                 │
│                                              │
│  1. glTF + VAT 텍스처 로드                    │
│  2. 현재 포즈 → 가장 가까운 모션 프레임 선택  │
│  3. Vertex shader에서 텍스처 샘플링           │
│  4. 버텍스 위치 변위                          │
│                                              │
└──────────────────────────────────────────────┘
```

### 4.2 제작 공정

#### 4.2.1 모션 시퀀스 정의

| 시퀀스 ID | 동작 | 프레임 수 | 루프 | 설명 |
|----------|------|----------|------|------|
| idle | 정면 서기 | 60 | O | 기본 대기 |
| walk | 걷기 | 120 | O | 좌우 팔 흔들림 |
| turn_left | 왼쪽 회전 | 60 | X | 90도 회전 |
| turn_right | 오른쪽 회전 | 60 | X | 90도 회전 |
| arm_raise | 양팔 올리기 | 90 | X | T-포즈까지 |
| squat | 스쿼트 | 90 | X | 하체 굽힘 |

#### 4.2.2 텍스처 인코딩

```
VAT 텍스처 레이아웃:
  - 너비: 버텍스 수 (최대 4096)
  - 높이: 프레임 수 (최대 4096)
  - 채널: RGBA (x, y, z, 예비)
  - 포맷: RGBA16F (half-float, 정밀도 + 크기 균형)

텍스처 좌표:
  u = vertex_index / num_vertices
  v = frame_index / num_frames

인코딩:
  texel.rgb = vertex_position - rest_position  (변위 벡터)
  texel.a = 예비 (노멀 z 성분 또는 메타데이터)
```

#### 4.2.3 Blender 내보내기 스크립트

```python
# Blender Python 스크립트 (개요)
import bpy
import numpy as np

def export_vat(cloth_obj, frame_start, frame_end, output_path):
    """의류 오브젝트의 VAT 텍스처를 생성한다."""
    mesh = cloth_obj.data
    num_verts = len(mesh.vertices)
    num_frames = frame_end - frame_start + 1

    # 기본 포즈 (frame 0) 의 버텍스 위치
    bpy.context.scene.frame_set(frame_start)
    rest_positions = np.array([v.co for v in mesh.vertices])

    # 프레임별 변위 수집
    displacements = np.zeros((num_frames, num_verts, 4), dtype=np.float16)

    for f in range(num_frames):
        bpy.context.scene.frame_set(frame_start + f)
        # 평가된 메쉬에서 버텍스 위치 추출
        depsgraph = bpy.context.evaluated_depsgraph_get()
        eval_obj = cloth_obj.evaluated_get(depsgraph)
        eval_mesh = eval_obj.data

        for v_idx, vert in enumerate(eval_mesh.vertices):
            disp = np.array(vert.co) - rest_positions[v_idx]
            displacements[f, v_idx, :3] = disp

    # 텍스처로 저장 (OpenEXR 또는 PNG16)
    save_vat_texture(displacements, output_path)
```

#### 4.2.4 런타임 Vertex Shader

```glsl
// VAT vertex shader (GLSL ES 3.0)

uniform sampler2D vatTexture;    // VAT 텍스처
uniform float numVertices;       // 총 버텍스 수
uniform float numFrames;         // 총 프레임 수
uniform float currentFrame;      // 현재 프레임 (0 ~ numFrames-1)

attribute float vertexIndex;     // 버텍스 인덱스 (0 ~ numVertices-1)

void main() {
  // VAT 텍스처에서 변위 샘플링
  float u = (vertexIndex + 0.5) / numVertices;
  float v = (currentFrame + 0.5) / numFrames;

  vec4 displacement = texture2D(vatTexture, vec2(u, v));

  // 원본 위치 + 변위 = 최종 위치
  vec3 animatedPosition = position + displacement.xyz;

  gl_Position = projectionMatrix * modelViewMatrix * vec4(animatedPosition, 1.0);
}
```

### 4.3 장단점 분석

| 항목 | 장점 | 단점 |
|------|------|------|
| 성능 | 물리 연산 제로, GPU 텍스처 샘플링만 | - |
| 품질 | Blender의 고품질 cloth sim 결과 그대로 | 사전 정의된 동작만 재현 |
| 인터랙션 | - | 실시간 포즈 반응 불가 |
| 용량 | - | 텍스처 추가 (모션당 2~10MB) |
| 제작 비용 | - | 모션별 별도 베이킹 필요 |

### 4.4 포즈→VAT 프레임 매핑

런타임에서 사용자 포즈와 가장 유사한 VAT 프레임을 선택한다.

```typescript
interface VATSequence {
  id: string;
  frames: number;
  loop: boolean;
  poseKeyframes: PoseSnapshot[];  // 각 프레임의 포즈 정보
}

function selectVATFrame(
  currentPose: PoseRigResult,
  sequences: VATSequence[]
): { sequenceId: string; frame: number; blend: number } {
  let bestMatch = { sequenceId: '', frame: 0, distance: Infinity, blend: 0 };

  for (const seq of sequences) {
    for (let f = 0; f < seq.frames; f++) {
      const dist = poseSimilarity(currentPose, seq.poseKeyframes[f]);
      if (dist < bestMatch.distance) {
        bestMatch = { sequenceId: seq.id, frame: f, distance: dist, blend: 0 };
      }
    }
  }

  // 인접 프레임 간 보간 (부드러운 전환)
  const nextFrame = (bestMatch.frame + 1) % sequences.find(
    s => s.id === bestMatch.sequenceId
  )!.frames;
  bestMatch.blend = calculateBlendFactor(currentPose, bestMatch);

  return bestMatch;
}
```

---

## 5. P0.5: Normal Map Animation

### 5.1 개요

P0(실측 + 실시간 + 물리) 위에 텍스처 디테일을 추가하기 위해,
프리셋 노멀맵을 블렌딩하는 방식이다.
물리 연산 비용 제로로 시각적 품질을 향상시킨다.

> **에셋 파이프라인 연동**: 관절 주름 노멀맵은 ASSET_PIPELINE.md Section 2-2b에 정의된
> Blender 자동 베이킹 파이프라인에서 생성된다.
> 저장 경로: `assets/optimized/wrinkle-maps/{garment_type}/`
> 포맷: KTX2 (UASTC), 의류 타입별 2-4장 프리셋.

### 5.2 관절 각도→주름 매핑

```
관절 각도 범위 → 노멀맵 세트

팔꿈치 (0°~150°):
  0°~30°   → 노멀맵 A (주름 없음, 펴진 소매)
  30°~90°  → 노멀맵 A→B 블렌딩 (약한 주름)
  90°~150° → 노멀맵 B→C 블렌딩 (강한 주름)

무릎 (0°~120°):
  0°~20°   → 노멀맵 A (펴진 바지)
  20°~70°  → 노멀맵 A→B 블렌딩
  70°~120° → 노멀맵 B→C 블렌딩

허리 굽힘 (0°~90°):
  0°~30°   → 노멀맵 A (펴진 상태)
  30°~60°  → 노멀맵 A→B 블렌딩
  60°~90°  → 노멀맵 B (최대 주름)
```

### 5.3 노멀맵 프리셋 세트

의류 타입별로 2~4장의 노멀맵 프리셋을 준비한다.

> **MVP 제작 전략**:
> - Stage A 착수 시점에는 의류 타입별 generic 노멀맵 1세트를 최소 기준으로 준비한다.
> - Launch 전 품질 고정 단계에서 우선 의류 5벌에 대해 2~4장 preset 세트로 확장한다.
> - 베이킹 자동화 일정이 밀릴 경우, Launch 합격 기준은 `generic preset + 사이즈별 강도 조절` 조합으로 먼저 맞추고 이후 per-garment 세트를 보강한다.

| 의류 타입 | 노멀맵 수 | 변화 영역 | 설명 |
|----------|----------|----------|------|
| T셔츠 | 3장 | 소매(팔꿈치), 앞판(허리) | 팔꿈치 굽힘, 허리 굽힘 주름 |
| 셔츠 | 4장 | 소매, 앞판, 등판 | 칼라 포함, 더 정밀한 주름 |
| 바지 | 3장 | 무릎, 허벅지, 엉덩이 | 무릎 굽힘 주름 |
| 치마 | 2장 | 전체 | 정적(서기)/동적(걷기) |
| 재킷 | 4장 | 소매, 앞판, 등판, 라펠 | 가장 복잡한 주름 패턴 |

### 5.3b 사이즈별 노멀맵 강도

사이즈별 독립 GLB에 내장된 노멀맵 강도를 조정한다.
작은 사이즈일수록 몸에 밀착되어 주름이 강하고, 큰 사이즈일수록 여유가 많아 주름이 약하다.
(§2.6 사이즈별 GLB 특성 테이블 참조)

```typescript
function getAdjustedWrinkleBlend(
  elbowAngle: number,
  sizeLabel: SizeLabel
): { blendFactorAB: number; blendFactorBC: number } {
  const intensity = SIZE_NORMAL_MAP_INTENSITY[sizeLabel];

  let blendFactorAB = 0;
  let blendFactorBC = 0;

  if (elbowAngle < 30) {
    blendFactorAB = 0;
    blendFactorBC = 0;
  } else if (elbowAngle < 90) {
    blendFactorAB = ((elbowAngle - 30) / 60) * intensity;
    blendFactorBC = 0;
  } else {
    blendFactorAB = intensity;
    blendFactorBC = Math.min(((elbowAngle - 90) / 60) * intensity, intensity);
  }

  return { blendFactorAB, blendFactorBC };
}

// §2.6 테이블과 동일한 값
const SIZE_NORMAL_MAP_INTENSITY: Record<SizeLabel, number> = {
  S: 0.8,
  M: 0.6,
  L: 0.5,
  XL: 0.4,
  '2XL': 0.3,
  '3XL': 0.3,
};
```

### 5.4 런타임 블렌딩

```typescript
// Three.js ShaderMaterial에서 노멀맵 블렌딩

const wrinkleShader = {
  uniforms: {
    normalMapA: { value: normalTexA },  // 주름 없음
    normalMapB: { value: normalTexB },  // 약한 주름
    normalMapC: { value: normalTexC },  // 강한 주름
    blendFactorAB: { value: 0.0 },     // A↔B 블렌딩 (0~1)
    blendFactorBC: { value: 0.0 },     // B↔C 블렌딩 (0~1)
  },

  fragmentShader: `
    uniform sampler2D normalMapA;
    uniform sampler2D normalMapB;
    uniform sampler2D normalMapC;
    uniform float blendFactorAB;
    uniform float blendFactorBC;

    varying vec2 vUv;

    void main() {
      vec3 normalA = texture2D(normalMapA, vUv).xyz * 2.0 - 1.0;
      vec3 normalB = texture2D(normalMapB, vUv).xyz * 2.0 - 1.0;
      vec3 normalC = texture2D(normalMapC, vUv).xyz * 2.0 - 1.0;

      // 2단계 블렌딩
      vec3 blendedAB = mix(normalA, normalB, blendFactorAB);
      vec3 finalNormal = mix(blendedAB, normalC, blendFactorBC);

      // 참고: WebGL 2.0 (GLSL ES 3.0)에서는 gl_FragColor 대신 out 변수 사용이 표준이나,
      // Three.js ShaderMaterial이 내부적으로 변환 처리하므로 현재 코드로 동작한다.
      gl_FragColor = vec4(normalize(finalNormal) * 0.5 + 0.5, 1.0);
    }
  `,
};

// 관절 각도에 따라 블렌드 팩터 업데이트
function updateWrinkleBlend(elbowAngle: number): void {
  if (elbowAngle < 30) {
    material.uniforms.blendFactorAB.value = 0;
    material.uniforms.blendFactorBC.value = 0;
  } else if (elbowAngle < 90) {
    material.uniforms.blendFactorAB.value = (elbowAngle - 30) / 60;
    material.uniforms.blendFactorBC.value = 0;
  } else {
    material.uniforms.blendFactorAB.value = 1;
    material.uniforms.blendFactorBC.value = Math.min((elbowAngle - 90) / 60, 1);
  }
}
```

### 5.5 Normal Map + SkinnedMesh 결합

P0(SkinnedMesh 본 바인딩)과 P0.5(Normal Map Animation)을 결합하면
큰 동작은 본 바인딩으로, 미세한 주름은 노멀맵으로 표현하여 최적의 품질을 달성한다.

```
SkinnedMesh 본 바인딩 (거시적 동작)     Normal Map (미시적 주름)
  │ 본 회전에 의한 메쉬 변형              │ 표면 디테일
  │ 포즈 추종                            │ 관절 주름, 접힘
  │                                      │
  └──────────────┬───────────────────────┘
                 │
                 ▼
          최종 렌더링 출력
  (본 바인딩 메쉬 + 주름 노멀맵)
```

---

## 6. 품질 모드 선택

### 6.1 기능 감지 플로우

MVP에서는 SkinnedMesh(P0) + Normal Map(P0.5)이 기본이다. P0.5는 MVP 필수이며,
저사양 디바이스에서만 P0 only로 폴백한다.

```
시작
  │
  ▼
WebGL 2.0 지원?  ──(예)──▶  GPU Tier ≥ 2?  ──(예)──▶  P0 + P0.5: SkinnedMesh + NormalMap (MVP 기본)
  │                            │
  (아니오)                     (아니오)
  │                            │
  ▼                            ▼
P0 only:                    P0 only:
SkinnedMesh만              SkinnedMesh만
(저사양 폴백)              (저사양 폴백)
```

### 6.2 구현

```typescript
type ClothMode = 'skinned-normalmap' | 'skinned-only';

function detectClothMode(): ClothMode {
  // WebGL 2.0 + GPU 성능 확인
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  if (gl) {
    const gpuTier = estimateGPUTier(gl);
    if (gpuTier >= 2) {
      return 'skinned-normalmap';  // P0 + P0.5
    }
  }

  return 'skinned-only';  // P0만
}

function estimateGPUTier(gl: WebGL2RenderingContext): number {
  // GPU 성능 추정 (0~4)
  // TODO: 프로덕션에서는 detect-gpu 라이브러리(https://github.com/TimvanScherpenzeel/detect-gpu) 사용 권장
  // 정규식 기반 판별은 GPU 모델명 패턴 변화에 취약하다
  const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
  if (!debugInfo) return 1;

  const renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);

  // 알려진 GPU 등급 매핑
  if (/RTX|RX\s?[567]/i.test(renderer)) return 4;  // 고성능 데스크톱
  if (/GTX|RX\s?[34]/i.test(renderer)) return 3;   // 중간 데스크톱
  if (/Intel.*Iris|Adreno\s?[67]/i.test(renderer)) return 2;  // iGPU/모바일 고성능
  if (/Intel.*UHD|Adreno\s?[45]|Mali/i.test(renderer)) return 1;  // 저성능

  return 1;  // 알 수 없음 → 보수적
}
```

### 6.3 사용자 수동 전환

자동 선택 외에 사용자가 직접 품질을 전환할 수 있는 UI를 제공한다.

```typescript
interface ClothQualityOption {
  mode: ClothMode;
  label: string;
  description: string;
  available: boolean;
}

const qualityOptions: ClothQualityOption[] = [
  {
    mode: 'skinned-normalmap',
    label: '표준 품질',
    description: 'SkinnedMesh + Normal Map (주름 표현)',
    available: hasWebGL2,
  },
  {
    mode: 'skinned-only',
    label: '경량 모드',
    description: 'SkinnedMesh만 (노멀맵 생략)',
    available: true,  // 항상 가능
  },
];
```

---

## 6b. 핏 평가 오버레이 렌더링

### 6b.1 UI 구성

핏 평가 결과를 3D 씬 위에 오버레이하여 사용자에게 실시간 피드백을 제공한다.

```
┌──────────────────────────────────────────────────────────┐
│  ┌─────────────────┐                                     │
│  │ 핏 평가 사이드바 │     [3D 시착 씬]                    │
│  │                 │                                     │
│  │ 사이즈: M       │                                     │
│  │ 신뢰도: 87%     │                                     │
│  │ 정확도: 92%     │                                     │
│  │                 │                                     │
│  │ ▼ 상세 보기     │                                     │
│  │ ┌─────────────┐ │                                     │
│  │ │ 어깨 +2.8cm │ │                                     │
│  │ │ 가슴 +3.5cm │ │                                     │
│  │ │ 허리 -0.3cm │ │                                     │
│  │ │ 힙   +4.2cm │ │                                     │
│  │ └─────────────┘ │                                     │
│  └─────────────────┘                                     │
└──────────────────────────────────────────────────────────┘
```

### 6b.2 시각 디자인

| 요소 | 스타일 | 설명 |
|------|--------|------|
| 사이드바 배경 | 반투명 (rgba(0,0,0,0.7)) | 3D 씬 위 오버레이, 씬 가리지 않음 |
| 사이즈 뱃지 | S~M=파란, L~XL=초록, 2XL~3XL=주황 | 색상으로 사이즈 구간 구분 |
| 신뢰도 게이지 | 0~100% 프로그레스 바 | Size Matching 신뢰도 표시 |
| 정확도 표시 | 소수점 1자리 | 상한 99% 명시 |
| 치수 차이 | 양수=초록(여유), 음수=빨강(타이트) | 색상으로 여유/타이트 구분 |
| 조명 상태 인디케이터 | 좋음=초록, 보통=노랑, 역광=빨강 | LightEstimator 출력 기반, 역광 시 "조명 조정" 안내 |

### 6b.3 업데이트 주기

| 항목 | 주기 | 설명 |
|------|------|------|
| 사이즈 매칭 | 1초 | 신체 재측정 결과 반영 |
| 신뢰도/정확도 | 1초 | 측정 갱신에 연동 |
| 상세 치수 차이 | 1초 | 각 항목별 갱신 |
| 시각 애니메이션 | 60fps | 게이지/뱃지 트랜지션 |

```typescript
interface FitOverlayProps {
  recommendedSize: SizeLabel;
  confidence: number;        // Size Matching Algorithm 신뢰도 (0~1)
  accuracyPct: number;
  details: {
    shoulder: { diffCm: number; sizeLabel: SizeLabel };
    chest: { diffCm: number; sizeLabel: SizeLabel };
    waist: { diffCm: number; sizeLabel: SizeLabel };
    hip: { diffCm: number; sizeLabel: SizeLabel };
  };
  isExpanded: boolean;
  onToggleExpand: () => void;
}

// 사이즈 구간별 뱃지 색상
function getSizeBadgeColor(sizeLabel: SizeLabel): string {
  if (['S', 'M'].includes(sizeLabel)) return '#3B82F6';     // 파란색
  if (['L', 'XL'].includes(sizeLabel)) return '#10B981';    // 초록색
  return '#F59E0B';                                          // 주황색 (2XL, 3XL)
}
```

### 6b.4 환경 조명 연동

LightEstimator의 조명 추정 결과는 의류 렌더링에 직접 반영된다.

- **DirectionalLight 방향**: 추정된 dominant direction에 맞춰 의류 그림자 방향이 카메라 환경과 일치
- **AmbientLight 강도**: luma 정규화값으로 전체 밝기 매칭
- **조명 상태 인디케이터**: 핏 평가 오버레이에 조명 품질(좋음/보통/역광) 표시
- **역광 경고**: `backlit=true` 시 측정 신뢰도 감쇠(0.85×) + 사용자 안내

```typescript
// 조명 상태 색상
const LIGHT_STATUS_COLORS = {
  good: '#10B981',     // 초록 — 조명 양호
  moderate: '#F59E0B', // 노랑 — 조명 보통
  backlit: '#EF4444',  // 빨강 — 역광 감지
};

function getLightStatus(estimation: LightEstimation): keyof typeof LIGHT_STATUS_COLORS {
  if (estimation.backlit) return 'backlit';
  if (estimation.lumaMean < 80 || estimation.lumaMean > 200) return 'moderate';
  return 'good';
}
```

---

## 7. 성능 목표 및 최적화

### 7.1 성능 목표

| 모드 | 타겟 FPS | 프레임 버짓 | GPU 메모리 | 비고 |
|------|---------|-----------|-----------|------|
| SkinnedMesh + NormalMap (P0+P0.5) | 60fps | < 3ms | ~20MB | MVP 기본 |
| SkinnedMesh only (P0) | 60fps | < 1ms | ~10MB | 저사양 폴백 |
| + VAT (P2) | 60fps | ~0ms (텍스처 샘플링) | ~30MB | 확장 |

### 7.2 최적화 전략

#### 메쉬 LOD (Level of Detail)

```
카메라 거리에 따른 메쉬 LOD:

거리 < 1m  → LOD 0: 원본 메쉬 (5,000 버텍스)
거리 1~2m  → LOD 1: 간소화 (3,000 버텍스)
거리 2~3m  → LOD 2: 간소화 (1,500 버텍스)
거리 > 3m  → LOD 3: 최소 (800 버텍스)

※ 가상 시착은 보통 1~2m 거리이므로 LOD 0~1이 주 사용 범위
```

#### 서브스텝 적응

```typescript
function adaptSubsteps(currentFps: number, targetFps: number): number {
  if (currentFps >= targetFps) return 4;        // 여유 있음: 최대 서브스텝
  if (currentFps >= targetFps * 0.8) return 3;  // 약간 부족
  if (currentFps >= targetFps * 0.6) return 2;  // 부족
  return 1;                                      // 심각: 최소 서브스텝
}
```

#### 프레임 스킵

```typescript
class PhysicsScheduler {
  private frameCount = 0;
  private physicsInterval = 1;  // 매 프레임 물리 (기본)

  // FPS 부족 시 물리를 2프레임에 1회만 실행
  adaptInterval(currentFps: number, targetFps: number): void {
    if (currentFps < targetFps * 0.7) {
      this.physicsInterval = 2;  // 격 프레임 물리
    } else {
      this.physicsInterval = 1;  // 매 프레임 물리
    }
  }

  shouldRunPhysics(): boolean {
    this.frameCount++;
    return this.frameCount % this.physicsInterval === 0;
  }
}
```

### 7.3 메모리 관리

| 리소스 | 예상 크기 | 관리 전략 |
|--------|----------|----------|
| MHR 아바타 (rigged_avatar.glb) | 5~15MB | 초기 1회 로드, 캐시. visible=false (skeleton만 구동) |
| 의류 메쉬 (사이즈별 GLB) | 1~5MB | Draco 압축, 온디맨드 로드 |
| VAT 텍스처 | 2~10MB/모션 | KTX2 압축, 필요 모션만 로드 |
| 노멀맵 프리셋 | 0.5~1MB/장 | KTX2 압축, 의류 로드 시 함께 |
| Depth Anything V2 ONNX (P2) | ~25MB (FP16 Small) | IndexedDB 캐시, 세션간 재사용 |

---

## 8. 에셋 파이프라인

### 8.1 의류 에셋 제작→배포 플로우

```
1. 3D 모델링 (Blender/CLO3D/Marvelous Designer)
   │  의류 메쉬 + 리깅 + UV 맵핑
   │
2. 물리 프리셋 정의
   │  고정 핀 위치, 재질 파라미터
   │
3. VAT 베이킹 (선택)
   │  모션별 cloth sim → VAT 텍스처 내보내기
   │
4. 노멀맵 제작
   │  관절 각도별 주름 노멀맵 렌더링
   │
5. glTF 내보내기
   │  메쉬 + 리깅 + 텍스처 + VAT + 노멀맵
   │
6. 서버 업로드
   │  Draco 압축 + KTX2 변환 (자동)
   │
7. CDN 배포
      클라이언트에서 on-demand 로드
```

### 8.2 glTF 확장 정의

```json
{
  "extensions": {
    "EVER_cloth_physics": {
      "material": "cotton",
      "pinVertices": [0, 1, 2, 50, 51, 52],
      "pinBones": ["l_clavicle", "r_clavicle", "c_head"],
      "distanceCompliance": 1e-8,
      "bendingCompliance": 1e-5,
      "particleMass": 0.3
    },
    "EVER_vat": {
      "sequences": [
        {
          "id": "idle",
          "texture": "vat_idle.ktx2",
          "frames": 60,
          "fps": 30,
          "loop": true
        },
        {
          "id": "walk",
          "texture": "vat_walk.ktx2",
          "frames": 120,
          "fps": 30,
          "loop": true
        }
      ]
    },
    "EVER_wrinkle_maps": {
      "sets": [
        {
          "joint": "l_lowarm",
          "maps": ["wrinkle_elbow_flat.ktx2", "wrinkle_elbow_mid.ktx2", "wrinkle_elbow_deep.ktx2"],
          "angleRange": [0, 150]
        }
      ]
    }
  }
}
```

---

## 부록 A: XPBD 수학 요약

### Distance Constraint

두 파티클 `i`, `j` 사이 거리를 `d` 로 유지:

```
C(x_i, x_j) = |x_j - x_i| - d = 0

∇C_i = -(x_j - x_i) / |x_j - x_i|
∇C_j = +(x_j - x_i) / |x_j - x_i|

Δλ = (-C - α̃ · λ) / (w_i + w_j + α̃)
  여기서 α̃ = α / (Δt)²
  w = 1/mass (역질량)

Δx_i = -w_i · Δλ · ∇C_i
Δx_j = -w_j · Δλ · ∇C_j
```

### Bending Constraint

삼각형 쌍의 이면각 `θ`를 `θ_rest`로 유지:

```
C(θ) = θ - θ_rest = 0

θ = arccos(n_1 · n_2)
  여기서 n_1, n_2는 인접 삼각형의 법선 벡터
```

---

## 부록 B: 브라우저 API 호환성 참고

| API | Chrome | Firefox | Safari | Android Chrome | iOS Safari |
|-----|--------|---------|--------|---------------|------------|
| WebGPU | 113+ | Flag only | 17.4+ (일부) | 미지원 | 미지원 |
| WebGL 2.0 | 56+ | 51+ | 15+ | 56+ | 15+ |
| SharedArrayBuffer | 68+ | 79+ | 15.2+ | 89+ | 15.2+ |
| WASM SIMD | 91+ | 89+ | 16.4+ | 91+ | 16.4+ |
| OffscreenCanvas | 69+ | 105+ | 16.4+ | 69+ | 16.4+ |

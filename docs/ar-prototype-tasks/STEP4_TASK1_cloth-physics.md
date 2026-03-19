# STEP 4 - TASK 1: Cloth Physics 엔진 (Spring-Mass 시뮬레이션)

## 메타정보
| 항목 | 값 |
|------|------|
| Task ID | STEP4_TASK1 |
| 선행 작업 | STEP3_TASK1 완료 |
| 병렬 그룹 | STEP 4 (TASK 2,3과 동시 실행 가능) |
| 작업 디렉토리 | `C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104/frontend` |

## 프로젝트 컨텍스트
STEP 3까지 완성된 포즈 추적 + 의류 애니메이션에 물리 시뮬레이션을 추가한다. 의류 메시에 Spring-Mass 시스템을 적용하여 자연스러운 천 드레이프, 관성, 중력 효과를 구현하고, 사용자 신체와의 충돌 처리를 수행한다.

Verlet Integration 기반 Position-Based Dynamics를 사용한다. 이 방식은 명시적 속도 적분보다 안정적이며, 제약 조건 기반이라 의류 형태를 잘 유지한다.

## 작업 목표
1. ClothSimulation 클래스 (Verlet Integration + 제약 조건)
2. 메시 → 파티클/제약 조건 자동 생성
3. 신체 충돌체 (MediaPipe 랜드마크 기반 캡슐 콜라이더)
4. R3F 통합 (useFrame에서 시뮬레이션 스텝)
5. 디버그용 파라미터 튜닝 UI (leva)

## 상세 작업 지시

### 1. 물리 타입 정의

`frontend/src/types/physics.ts`:

```typescript
/** 파티클 (질량 입자) */
export interface Particle {
  position: Float32Array; // [x, y, z]
  prevPosition: Float32Array; // 이전 프레임 위치
  acceleration: Float32Array; // 가속도 누적
  mass: number;
  invMass: number; // 1/mass (0이면 고정)
  pinned: boolean; // 고정 파티클 (본에 바인딩된 정점)
}

/** 거리 제약 조건 (스프링) */
export interface DistanceConstraint {
  particleA: number; // 인덱스
  particleB: number;
  restLength: number; // 원래 길이
  stiffness: number; // 강성 (0-1)
}

/** 충돌체 (캡슐) */
export interface CapsuleCollider {
  start: Float32Array; // [x, y, z]
  end: Float32Array;   // [x, y, z]
  radius: number;
}

/** 시뮬레이션 파라미터 */
export interface ClothParams {
  gravity: number;         // 중력 가속도 (기본: -9.81)
  damping: number;         // 감쇠 계수 (기본: 0.99)
  stiffness: number;       // 스프링 강성 (기본: 0.8)
  bendStiffness: number;   // 굽힘 강성 (기본: 0.3)
  iterations: number;      // 제약 조건 반복 횟수 (기본: 5)
  timestep: number;        // 시뮬레이션 dt (기본: 1/60)
  colliderRadius: number;  // 신체 충돌 반경 (기본: 0.05)
}

export const DEFAULT_CLOTH_PARAMS: ClothParams = {
  gravity: -9.81,
  damping: 0.99,
  stiffness: 0.8,
  bendStiffness: 0.3,
  iterations: 5,
  timestep: 1 / 60,
  colliderRadius: 0.05,
};
```

### 2. ClothSimulation 코어 클래스

`frontend/src/lib/physics/clothSimulation.ts`:

```typescript
/**
 * Verlet Integration 기반 Cloth Simulation.
 *
 * 알고리즘:
 * 1. 외력 적용 (중력)
 * 2. Verlet 위치 적분: x' = 2x - x_prev + a*dt^2
 * 3. 감쇠 적용
 * 4. 제약 조건 반복 해결 (거리 제약, 굽힘 제약)
 * 5. 충돌 감지 및 응답
 * 6. 메시 위치 업데이트
 */
import type { Particle, DistanceConstraint, CapsuleCollider, ClothParams } from '@/types/physics';
import { DEFAULT_CLOTH_PARAMS } from '@/types/physics';
import * as THREE from 'three';

export class ClothSimulation {
  particles: Particle[] = [];
  constraints: DistanceConstraint[] = [];
  bendConstraints: DistanceConstraint[] = [];
  colliders: CapsuleCollider[] = [];
  params: ClothParams;

  private geometry: THREE.BufferGeometry | null = null;

  constructor(params: Partial<ClothParams> = {}) {
    this.params = { ...DEFAULT_CLOTH_PARAMS, ...params };
  }

  /**
   * Three.js BufferGeometry에서 파티클과 제약 조건을 생성한다.
   */
  initFromGeometry(geometry: THREE.BufferGeometry, pinnedIndices: Set<number> = new Set()): void {
    this.geometry = geometry;
    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    const indexAttr = geometry.index;
    const vertexCount = posAttr.count;

    // 1. 파티클 생성
    this.particles = [];
    for (let i = 0; i < vertexCount; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      const pinned = pinnedIndices.has(i);

      this.particles.push({
        position: new Float32Array([x, y, z]),
        prevPosition: new Float32Array([x, y, z]),
        acceleration: new Float32Array([0, 0, 0]),
        mass: 1.0,
        invMass: pinned ? 0 : 1.0,
        pinned,
      });
    }

    // 2. 거리 제약 조건 생성 (메시 엣지 기반)
    this.constraints = [];
    const edgeSet = new Set<string>();

    if (indexAttr) {
      const indices = indexAttr.array;
      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i];
        const b = indices[i + 1];
        const c = indices[i + 2];
        this.addEdgeConstraint(a, b, edgeSet);
        this.addEdgeConstraint(b, c, edgeSet);
        this.addEdgeConstraint(a, c, edgeSet);
      }
    } else {
      // Non-indexed geometry
      for (let i = 0; i < vertexCount; i += 3) {
        this.addEdgeConstraint(i, i + 1, edgeSet);
        this.addEdgeConstraint(i + 1, i + 2, edgeSet);
        this.addEdgeConstraint(i, i + 2, edgeSet);
      }
    }

    // 3. 굽힘 제약 조건 (2칸 거리 정점)
    this.bendConstraints = [];
    if (indexAttr) {
      const adjacency = this.buildAdjacencyMap(indexAttr.array, vertexCount);
      for (const [v, neighbors] of adjacency) {
        const neighborsArray = Array.from(neighbors);
        for (let i = 0; i < neighborsArray.length; i++) {
          for (let j = i + 1; j < neighborsArray.length; j++) {
            const n1 = neighborsArray[i];
            const n2 = neighborsArray[j];
            const key = n1 < n2 ? `${n1}-${n2}` : `${n2}-${n1}`;
            if (!edgeSet.has(key)) {
              const dist = this.distance(n1, n2);
              this.bendConstraints.push({
                particleA: n1,
                particleB: n2,
                restLength: dist,
                stiffness: this.params.bendStiffness,
              });
              edgeSet.add(key);
            }
          }
        }
      }
    }

    console.log(`[ClothSim] Init: ${this.particles.length} particles, ${this.constraints.length} structural, ${this.bendConstraints.length} bend constraints`);
  }

  private addEdgeConstraint(a: number, b: number, edgeSet: Set<string>): void {
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (edgeSet.has(key)) return;
    edgeSet.add(key);

    const dist = this.distance(a, b);
    this.constraints.push({
      particleA: a,
      particleB: b,
      restLength: dist,
      stiffness: this.params.stiffness,
    });
  }

  private buildAdjacencyMap(indices: ArrayLike<number>, vertexCount: number): Map<number, Set<number>> {
    const adj = new Map<number, Set<number>>();
    for (let i = 0; i < vertexCount; i++) adj.set(i, new Set());

    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      adj.get(a)!.add(b); adj.get(a)!.add(c);
      adj.get(b)!.add(a); adj.get(b)!.add(c);
      adj.get(c)!.add(a); adj.get(c)!.add(b);
    }
    return adj;
  }

  private distance(a: number, b: number): number {
    const pa = this.particles[a].position;
    const pb = this.particles[b].position;
    const dx = pa[0] - pb[0], dy = pa[1] - pb[1], dz = pa[2] - pb[2];
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  /**
   * 신체 충돌체를 MediaPipe 랜드마크에서 업데이트한다.
   */
  updateColliders(colliders: CapsuleCollider[]): void {
    this.colliders = colliders;
  }

  /**
   * 고정 파티클(본에 바인딩)의 위치를 업데이트한다.
   */
  updatePinnedPositions(positions: Map<number, [number, number, number]>): void {
    for (const [idx, pos] of positions) {
      if (idx < this.particles.length && this.particles[idx].pinned) {
        this.particles[idx].position[0] = pos[0];
        this.particles[idx].position[1] = pos[1];
        this.particles[idx].position[2] = pos[2];
        this.particles[idx].prevPosition[0] = pos[0];
        this.particles[idx].prevPosition[1] = pos[1];
        this.particles[idx].prevPosition[2] = pos[2];
      }
    }
  }

  /**
   * 시뮬레이션 1 스텝 실행.
   */
  step(dt?: number): void {
    const h = dt ?? this.params.timestep;
    const { gravity, damping } = this.params;

    // 1. 외력 적용 (중력)
    for (const p of this.particles) {
      if (p.invMass === 0) continue;
      p.acceleration[0] = 0;
      p.acceleration[1] = gravity;
      p.acceleration[2] = 0;
    }

    // 2. Verlet Integration
    for (const p of this.particles) {
      if (p.invMass === 0) continue;

      const px = p.position[0], py = p.position[1], pz = p.position[2];
      const ppx = p.prevPosition[0], ppy = p.prevPosition[1], ppz = p.prevPosition[2];

      // x' = 2x - x_prev + a*dt^2
      const nx = 2 * px - ppx + p.acceleration[0] * h * h;
      const ny = 2 * py - ppy + p.acceleration[1] * h * h;
      const nz = 2 * pz - ppz + p.acceleration[2] * h * h;

      // 감쇠: 속도 = (x - x_prev) * damping
      p.prevPosition[0] = px;
      p.prevPosition[1] = py;
      p.prevPosition[2] = pz;

      p.position[0] = px + (nx - px) * damping;
      p.position[1] = py + (ny - py) * damping;
      p.position[2] = pz + (nz - pz) * damping;
    }

    // 3. 제약 조건 해결 (반복)
    for (let iter = 0; iter < this.params.iterations; iter++) {
      this.solveConstraints(this.constraints);
      this.solveConstraints(this.bendConstraints);
    }

    // 4. 충돌 처리
    this.solveCollisions();

    // 5. 메시 업데이트
    this.updateGeometry();
  }

  private solveConstraints(constraints: DistanceConstraint[]): void {
    for (const c of constraints) {
      const pa = this.particles[c.particleA];
      const pb = this.particles[c.particleB];

      const dx = pb.position[0] - pa.position[0];
      const dy = pb.position[1] - pa.position[1];
      const dz = pb.position[2] - pa.position[2];
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

      if (dist < 1e-7) continue;

      const diff = (dist - c.restLength) / dist;
      const totalMass = pa.invMass + pb.invMass;
      if (totalMass === 0) continue;

      const correction = diff * c.stiffness;
      const wA = pa.invMass / totalMass;
      const wB = pb.invMass / totalMass;

      pa.position[0] += dx * correction * wA;
      pa.position[1] += dy * correction * wA;
      pa.position[2] += dz * correction * wA;

      pb.position[0] -= dx * correction * wB;
      pb.position[1] -= dy * correction * wB;
      pb.position[2] -= dz * correction * wB;
    }
  }

  private solveCollisions(): void {
    for (const collider of this.colliders) {
      for (const p of this.particles) {
        if (p.invMass === 0) continue;

        // 캡슐 콜라이더와의 충돌 체크
        const closest = this.closestPointOnSegment(
          p.position,
          collider.start,
          collider.end
        );

        const dx = p.position[0] - closest[0];
        const dy = p.position[1] - closest[1];
        const dz = p.position[2] - closest[2];
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

        if (dist < collider.radius && dist > 1e-7) {
          // 파티클을 충돌체 표면으로 밀어냄
          const factor = (collider.radius - dist) / dist;
          p.position[0] += dx * factor;
          p.position[1] += dy * factor;
          p.position[2] += dz * factor;
        }
      }
    }
  }

  private closestPointOnSegment(
    point: Float32Array,
    segStart: Float32Array,
    segEnd: Float32Array
  ): Float32Array {
    const dx = segEnd[0] - segStart[0];
    const dy = segEnd[1] - segStart[1];
    const dz = segEnd[2] - segStart[2];
    const lenSq = dx * dx + dy * dy + dz * dz;

    if (lenSq < 1e-7) return segStart;

    let t = (
      (point[0] - segStart[0]) * dx +
      (point[1] - segStart[1]) * dy +
      (point[2] - segStart[2]) * dz
    ) / lenSq;

    t = Math.max(0, Math.min(1, t));

    return new Float32Array([
      segStart[0] + t * dx,
      segStart[1] + t * dy,
      segStart[2] + t * dz,
    ]);
  }

  private updateGeometry(): void {
    if (!this.geometry) return;

    const posAttr = this.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.particles.length && i < posAttr.count; i++) {
      posAttr.setXYZ(i, this.particles[i].position[0], this.particles[i].position[1], this.particles[i].position[2]);
    }
    posAttr.needsUpdate = true;

    // 법선 재계산
    this.geometry.computeVertexNormals();
  }

  /**
   * 시뮬레이션 리셋 (원래 위치로).
   */
  reset(): void {
    for (const p of this.particles) {
      p.position[0] = p.prevPosition[0];
      p.position[1] = p.prevPosition[1];
      p.position[2] = p.prevPosition[2];
    }
    this.updateGeometry();
  }

  /**
   * 파라미터 업데이트.
   */
  updateParams(params: Partial<ClothParams>): void {
    Object.assign(this.params, params);

    // stiffness 변경 시 기존 제약에 반영
    if (params.stiffness !== undefined) {
      for (const c of this.constraints) c.stiffness = params.stiffness;
    }
    if (params.bendStiffness !== undefined) {
      for (const c of this.bendConstraints) c.stiffness = params.bendStiffness;
    }
  }
}
```

### 3. 신체 충돌체 생성 유틸리티

`frontend/src/lib/physics/bodyColliders.ts`:

MediaPipe 랜드마크에서 간소화된 신체 충돌체(캡슐)를 생성한다.

```typescript
/**
 * MediaPipe 랜드마크 → 신체 캡슐 콜라이더 변환.
 */
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { CapsuleCollider } from '@/types/physics';
import { LANDMARK } from '@/types/pose';

/**
 * 랜드마크에서 주요 신체 부위의 캡슐 콜라이더를 생성한다.
 * @param landmarks - MediaPipe 33 랜드마크 (Three.js 좌표계로 변환된 상태)
 * @param baseRadius - 기본 충돌 반경
 */
export function createBodyColliders(
  landmarks: Array<{ x: number; y: number; z: number }>,
  baseRadius: number = 0.04
): CapsuleCollider[] {
  if (landmarks.length < 33) return [];

  const colliders: CapsuleCollider[] = [];

  const toF32 = (lm: { x: number; y: number; z: number }) =>
    new Float32Array([lm.x, lm.y, lm.z]);

  // 1. 토르소 (어깨 중심 → 엉덩이 중심)
  const shoulderCenter = {
    x: (landmarks[LANDMARK.LEFT_SHOULDER].x + landmarks[LANDMARK.RIGHT_SHOULDER].x) / 2,
    y: (landmarks[LANDMARK.LEFT_SHOULDER].y + landmarks[LANDMARK.RIGHT_SHOULDER].y) / 2,
    z: (landmarks[LANDMARK.LEFT_SHOULDER].z + landmarks[LANDMARK.RIGHT_SHOULDER].z) / 2,
  };
  const hipCenter = {
    x: (landmarks[LANDMARK.LEFT_HIP].x + landmarks[LANDMARK.RIGHT_HIP].x) / 2,
    y: (landmarks[LANDMARK.LEFT_HIP].y + landmarks[LANDMARK.RIGHT_HIP].y) / 2,
    z: (landmarks[LANDMARK.LEFT_HIP].z + landmarks[LANDMARK.RIGHT_HIP].z) / 2,
  };
  colliders.push({
    start: toF32(shoulderCenter),
    end: toF32(hipCenter),
    radius: baseRadius * 3,
  });

  // 2. 왼쪽 상완 (어깨 → 팔꿈치)
  colliders.push({
    start: toF32(landmarks[LANDMARK.LEFT_SHOULDER]),
    end: toF32(landmarks[LANDMARK.LEFT_ELBOW]),
    radius: baseRadius * 1.5,
  });

  // 3. 왼쪽 전완 (팔꿈치 → 손목)
  colliders.push({
    start: toF32(landmarks[LANDMARK.LEFT_ELBOW]),
    end: toF32(landmarks[LANDMARK.LEFT_WRIST]),
    radius: baseRadius,
  });

  // 4. 오른쪽 상완
  colliders.push({
    start: toF32(landmarks[LANDMARK.RIGHT_SHOULDER]),
    end: toF32(landmarks[LANDMARK.RIGHT_ELBOW]),
    radius: baseRadius * 1.5,
  });

  // 5. 오른쪽 전완
  colliders.push({
    start: toF32(landmarks[LANDMARK.RIGHT_ELBOW]),
    end: toF32(landmarks[LANDMARK.RIGHT_WRIST]),
    radius: baseRadius,
  });

  return colliders;
}
```

### 4. R3F 물리 통합 컴포넌트

`frontend/src/components/scene/ClothPhysicsEffect.tsx`:

```typescript
/**
 * R3F useFrame 기반 Cloth Physics 통합.
 * AnimatedGarment의 메시에 물리 시뮬레이션을 적용한다.
 */
'use client';

import { useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { ClothSimulation } from '@/lib/physics/clothSimulation';
import { createBodyColliders } from '@/lib/physics/bodyColliders';
import { useAppStore } from '@/lib/store';
import { landmarkToThreePosition } from '@/lib/pose/coordinateTransform';
import type { ClothParams } from '@/types/physics';

interface ClothPhysicsEffectProps {
  /** 물리를 적용할 메시 */
  meshRef: React.RefObject<THREE.Mesh | THREE.SkinnedMesh | null>;
  /** 물리 활성화 여부 */
  enabled?: boolean;
  /** 물리 파라미터 */
  params?: Partial<ClothParams>;
}

export function ClothPhysicsEffect({
  meshRef,
  enabled = true,
  params,
}: ClothPhysicsEffectProps) {
  const simRef = useRef<ClothSimulation | null>(null);
  const initializedRef = useRef(false);
  const landmarks = useAppStore((s) => s.landmarks);
  const { viewport } = useThree();

  // 시뮬레이션 초기화
  useEffect(() => {
    if (!enabled || !meshRef.current || initializedRef.current) return;

    const mesh = meshRef.current;
    const geometry = mesh.geometry;

    if (!geometry || !geometry.attributes.position) return;

    const sim = new ClothSimulation(params);

    // 상단 정점을 고정 (본에 바인딩된 영역)
    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    const bbox = new THREE.Box3().setFromBufferAttribute(posAttr);
    const height = bbox.max.y - bbox.min.y;
    const pinnedThreshold = bbox.max.y - height * 0.15; // 상단 15% 고정

    const pinnedSet = new Set<number>();
    for (let i = 0; i < posAttr.count; i++) {
      if (posAttr.getY(i) > pinnedThreshold) {
        pinnedSet.add(i);
      }
    }

    sim.initFromGeometry(geometry, pinnedSet);
    simRef.current = sim;
    initializedRef.current = true;

    console.log(`[ClothPhysics] Initialized: ${pinnedSet.size} pinned / ${posAttr.count} total`);

    return () => {
      simRef.current = null;
      initializedRef.current = false;
    };
  }, [enabled, meshRef, params]);

  // 파라미터 업데이트
  useEffect(() => {
    if (simRef.current && params) {
      simRef.current.updateParams(params);
    }
  }, [params]);

  // 매 프레임 시뮬레이션 실행
  useFrame((_, delta) => {
    if (!enabled || !simRef.current || !landmarks) return;

    const sim = simRef.current;

    // 신체 충돌체 업데이트
    const threePositions = landmarks.map((lm) =>
      landmarkToThreePosition(lm, viewport.width, viewport.height)
    );
    const colliders = createBodyColliders(
      threePositions.map((v) => ({ x: v.x, y: v.y, z: v.z })),
      sim.params.colliderRadius
    );
    sim.updateColliders(colliders);

    // 시뮬레이션 스텝 (고정 타임스텝, 최대 3 서브스텝)
    const maxSubsteps = 3;
    const fixedDt = sim.params.timestep;
    const steps = Math.min(maxSubsteps, Math.ceil(delta / fixedDt));

    for (let i = 0; i < steps; i++) {
      sim.step(fixedDt);
    }
  });

  return null; // 렌더링할 요소 없음 (side-effect만)
}
```

### 5. leva 디버그 GUI 통합

`frontend/src/components/ui/PhysicsControls.tsx`:

```typescript
/**
 * leva GUI를 통한 물리 파라미터 실시간 조정.
 */
'use client';

import { useControls, folder } from 'leva';
import type { ClothParams } from '@/types/physics';
import { DEFAULT_CLOTH_PARAMS } from '@/types/physics';

export function usePhysicsControls(): { params: ClothParams; enabled: boolean } {
  const values = useControls('Cloth Physics', {
    enabled: { value: true, label: 'Enable Physics' },
    ...folder({
      gravity: { value: DEFAULT_CLOTH_PARAMS.gravity, min: -20, max: 0, step: 0.1, label: 'Gravity' },
      damping: { value: DEFAULT_CLOTH_PARAMS.damping, min: 0.9, max: 1.0, step: 0.005, label: 'Damping' },
      stiffness: { value: DEFAULT_CLOTH_PARAMS.stiffness, min: 0.1, max: 1.0, step: 0.05, label: 'Stiffness' },
      bendStiffness: { value: DEFAULT_CLOTH_PARAMS.bendStiffness, min: 0.0, max: 1.0, step: 0.05, label: 'Bend' },
      iterations: { value: DEFAULT_CLOTH_PARAMS.iterations, min: 1, max: 20, step: 1, label: 'Iterations' },
      colliderRadius: { value: DEFAULT_CLOTH_PARAMS.colliderRadius, min: 0.01, max: 0.2, step: 0.01, label: 'Collider R' },
    }, { collapsed: true }),
  });

  return {
    params: {
      gravity: values.gravity,
      damping: values.damping,
      stiffness: values.stiffness,
      bendStiffness: values.bendStiffness,
      iterations: values.iterations,
      timestep: DEFAULT_CLOTH_PARAMS.timestep,
      colliderRadius: values.colliderRadius,
    },
    enabled: values.enabled,
  };
}
```

### 6. 메시 간소화 유틸리티 (선택사항)

TRELLIS.2 생성 메시가 134K 정점으로 매우 크다면 물리 시뮬레이션 성능이 저하된다. 물리용 저해상도 프록시 메시를 생성하고, 결과를 원본에 전파하는 방식을 사용할 수 있다.

```typescript
// frontend/src/lib/physics/meshProxy.ts
/**
 * 저해상도 프록시 메시 생성 유틸리티.
 * 물리 시뮬레이션은 프록시에서 수행하고, 결과를 원본 메시에 보간 전파한다.
 *
 * 구현 우선순위: LOW
 * 기본 시뮬레이션이 동작한 후 성능 문제가 있을 때 적용한다.
 */

export function createProxyMesh(
  geometry: THREE.BufferGeometry,
  targetVertexCount: number = 5000
): { proxy: THREE.BufferGeometry; mapping: Map<number, number[]> } {
  // TODO: 격자 기반 정점 병합 또는 Three.js SimplifyModifier 사용
  // 현재는 원본을 그대로 반환
  return {
    proxy: geometry,
    mapping: new Map(),
  };
}
```

## 생성/수정 파일 목록

```
frontend/src/
├── types/
│   └── physics.ts                       (신규)
├── lib/physics/
│   ├── clothSimulation.ts               (신규)
│   ├── bodyColliders.ts                  (신규)
│   └── meshProxy.ts                     (신규, 선택)
├── components/
│   ├── scene/
│   │   └── ClothPhysicsEffect.tsx       (신규)
│   └── ui/
│       └── PhysicsControls.tsx          (신규)
```

## 검증 체크리스트

- [ ] TypeScript 컴파일 에러 없음
- [ ] `ClothSimulation` 클래스가 정상 인스턴스화됨
- [ ] `initFromGeometry()`가 메시에서 파티클/제약 조건 생성
- [ ] `step()` 호출 시 중력에 의해 고정되지 않은 정점이 아래로 떨어짐
- [ ] 고정(pinned) 정점은 위치 불변
- [ ] 캡슐 콜라이더 충돌 시 파티클이 표면 밖으로 밀려남
- [ ] leva GUI에서 파라미터 조정 시 실시간 반영
- [ ] FPS 20 이상 유지 (메시 크기에 따라 조정)
- [ ] 시뮬레이션 리셋 기능 동작

## 주의사항
- 134K 정점 메시에 직접 물리를 적용하면 성능이 매우 떨어진다. 초기에는 `iterations`를 3으로 낮추고, 필요시 프록시 메시를 사용한다.
- Verlet Integration은 타임스텝이 크면 불안정해진다. `delta`가 큰 프레임(예: 탭 전환 후 복귀)에서는 서브스텝 수를 제한한다.
- 감쇠(damping)가 1.0에 가까우면 안정적이지만 반응이 느리고, 0.9에 가까우면 빠르지만 발산 위험이 있다.
- 충돌 처리 후에도 관통이 발생할 수 있다. `iterations`를 높이면 완화된다.
- `geometry.computeVertexNormals()`는 매 프레임 호출 시 성능 비용이 있다. 2-3 프레임마다 호출하는 최적화를 고려한다.

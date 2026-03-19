import * as THREE from 'three';
import {
  DEFAULT_CLOTH_PARAMS,
  type CapsuleCollider,
  type ClothParams,
  type DistanceConstraint,
  type Particle,
} from '@/types/physics';

type PinnedPositionMap = Map<number, Float32Array | readonly [number, number, number]>;
type ParticleGeometryWriter = (
  index: number,
  particle: Particle,
  target: Float32Array,
) => ArrayLike<number>;

const EPSILON = 1e-7;
const NORMAL_UPDATE_INTERVAL = 2;
export const MAX_SIMULATION_SUBSTEPS = 2;
export const MAX_ACCUMULATOR_STEPS = 2;

export class ClothSimulation {
  particles: Particle[] = [];
  constraints: DistanceConstraint[] = [];
  bendConstraints: DistanceConstraint[] = [];
  colliders: CapsuleCollider[] = [];
  params: ClothParams;

  private geometry: THREE.BufferGeometry | null = null;
  private positionAttribute: THREE.BufferAttribute | null = null;
  private normalFrameCounter = 0;
  private readonly closestPoint = new Float32Array(3);
  private readonly writeTarget = new Float32Array(3);

  constructor(params: Partial<ClothParams> = {}) {
    this.params = { ...DEFAULT_CLOTH_PARAMS, ...params };
  }

  /** 메시에서 파티클과 제약 조건을 구성한다. */
  initFromGeometry(
    geometry: THREE.BufferGeometry,
    pinnedIndices: Set<number> = new Set<number>(),
  ): void {
    const positionAttribute = geometry.getAttribute('position');

    if (!(positionAttribute instanceof THREE.BufferAttribute)) {
      return;
    }

    this.geometry = geometry;
    this.positionAttribute = positionAttribute;
    this.normalFrameCounter = 0;
    this.particles = [];
    this.constraints = [];
    this.bendConstraints = [];

    for (let index = 0; index < positionAttribute.count; index += 1) {
      const x = positionAttribute.getX(index);
      const y = positionAttribute.getY(index);
      const z = positionAttribute.getZ(index);
      const pinned = pinnedIndices.has(index);

      this.particles.push({
        position: new Float32Array([x, y, z]),
        prevPosition: new Float32Array([x, y, z]),
        originPosition: new Float32Array([x, y, z]),
        acceleration: new Float32Array(3),
        mass: 1,
        invMass: pinned ? 0 : 1,
        pinned,
      });
    }

    const edgeSet = new Set<string>();
    const indexAttribute = geometry.getIndex();

    if (indexAttribute) {
      const indices = indexAttribute.array;
      for (let index = 0; index < indices.length; index += 3) {
        this.addEdgeConstraint(indices[index], indices[index + 1], edgeSet);
        this.addEdgeConstraint(indices[index + 1], indices[index + 2], edgeSet);
        this.addEdgeConstraint(indices[index], indices[index + 2], edgeSet);
      }

      const adjacency = this.buildAdjacencyMap(indices, positionAttribute.count);
      const bendEdgeSet = new Set<string>(edgeSet);

      adjacency.forEach((neighbors) => {
        const neighborList = Array.from(neighbors);
        for (let leftIndex = 0; leftIndex < neighborList.length; leftIndex += 1) {
          for (
            let rightIndex = leftIndex + 1;
            rightIndex < neighborList.length;
            rightIndex += 1
          ) {
            const a = neighborList[leftIndex];
            const b = neighborList[rightIndex];
            const key = this.getEdgeKey(a, b);

            if (bendEdgeSet.has(key)) {
              continue;
            }

            bendEdgeSet.add(key);
            this.bendConstraints.push({
              particleA: a,
              particleB: b,
              restLength: this.distance(a, b),
              stiffness: this.params.bendStiffness,
            });
          }
        }
      });
    } else {
      for (let index = 0; index < positionAttribute.count; index += 3) {
        this.addEdgeConstraint(index, index + 1, edgeSet);
        this.addEdgeConstraint(index + 1, index + 2, edgeSet);
        this.addEdgeConstraint(index, index + 2, edgeSet);
      }
    }

    this.syncGeometry(undefined, true);
  }

  /** 신체 충돌체를 교체한다. */
  updateColliders(colliders: CapsuleCollider[]): void {
    this.colliders = colliders;
  }

  /** 고정 정점을 최신 스킨 위치로 맞춘다. */
  updatePinnedPositions(positions: PinnedPositionMap): void {
    positions.forEach((value, index) => {
      const particle = this.particles[index];

      if (!particle || !particle.pinned) {
        return;
      }

      particle.position[0] = value[0];
      particle.position[1] = value[1];
      particle.position[2] = value[2];
      particle.prevPosition[0] = value[0];
      particle.prevPosition[1] = value[1];
      particle.prevPosition[2] = value[2];
    });
  }

  /** 천 시뮬레이션을 한 스텝 진행한다. */
  step(dt: number = this.params.timestep, updateGeometry: boolean = true): void {
    if (!this.positionAttribute) {
      return;
    }

    const gravity = this.params.gravity;
    const damping = this.params.damping;
    const deltaSquared = dt * dt;

    for (let index = 0; index < this.particles.length; index += 1) {
      const particle = this.particles[index];

      if (particle.invMass === 0) {
        continue;
      }

      particle.acceleration[0] = 0;
      particle.acceleration[1] = gravity;
      particle.acceleration[2] = 0;

      const positionX = particle.position[0];
      const positionY = particle.position[1];
      const positionZ = particle.position[2];
      const velocityX = (particle.position[0] - particle.prevPosition[0]) * damping;
      const velocityY = (particle.position[1] - particle.prevPosition[1]) * damping;
      const velocityZ = (particle.position[2] - particle.prevPosition[2]) * damping;

      particle.prevPosition[0] = positionX;
      particle.prevPosition[1] = positionY;
      particle.prevPosition[2] = positionZ;

      particle.position[0] = positionX + velocityX + particle.acceleration[0] * deltaSquared;
      particle.position[1] = positionY + velocityY + particle.acceleration[1] * deltaSquared;
      particle.position[2] = positionZ + velocityZ + particle.acceleration[2] * deltaSquared;
    }

    for (let iteration = 0; iteration < this.params.iterations; iteration += 1) {
      this.solveConstraints(this.constraints);
      this.solveConstraints(this.bendConstraints);
      this.solveCollisions();
    }

    if (updateGeometry) {
      this.syncGeometry();
    }
  }

  /** 초기 바인드 위치로 되돌린다. */
  reset(): void {
    for (let index = 0; index < this.particles.length; index += 1) {
      const particle = this.particles[index];

      particle.position[0] = particle.originPosition[0];
      particle.position[1] = particle.originPosition[1];
      particle.position[2] = particle.originPosition[2];
      particle.prevPosition[0] = particle.originPosition[0];
      particle.prevPosition[1] = particle.originPosition[1];
      particle.prevPosition[2] = particle.originPosition[2];
      particle.acceleration[0] = 0;
      particle.acceleration[1] = 0;
      particle.acceleration[2] = 0;
    }

    this.syncGeometry(undefined, true);
  }

  /** 외부에서 조정한 물리 파라미터를 반영한다. */
  updateParams(params: Partial<ClothParams>): void {
    this.params = { ...this.params, ...params };

    if (params.stiffness !== undefined) {
      for (let index = 0; index < this.constraints.length; index += 1) {
        this.constraints[index].stiffness = params.stiffness;
      }
    }

    if (params.bendStiffness !== undefined) {
      for (let index = 0; index < this.bendConstraints.length; index += 1) {
        this.bendConstraints[index].stiffness = params.bendStiffness;
      }
    }
  }

  private addEdgeConstraint(a: number, b: number, edgeSet: Set<string>): void {
    const key = this.getEdgeKey(a, b);

    if (edgeSet.has(key)) {
      return;
    }

    edgeSet.add(key);
    this.constraints.push({
      particleA: a,
      particleB: b,
      restLength: this.distance(a, b),
      stiffness: this.params.stiffness,
    });
  }

  private buildAdjacencyMap(
    indices: ArrayLike<number>,
    vertexCount: number,
  ): Map<number, Set<number>> {
    const adjacency = new Map<number, Set<number>>();

    for (let index = 0; index < vertexCount; index += 1) {
      adjacency.set(index, new Set<number>());
    }

    for (let index = 0; index < indices.length; index += 3) {
      const a = indices[index];
      const b = indices[index + 1];
      const c = indices[index + 2];

      adjacency.get(a)?.add(b);
      adjacency.get(a)?.add(c);
      adjacency.get(b)?.add(a);
      adjacency.get(b)?.add(c);
      adjacency.get(c)?.add(a);
      adjacency.get(c)?.add(b);
    }

    return adjacency;
  }

  private getEdgeKey(a: number, b: number): string {
    return a < b ? `${a}-${b}` : `${b}-${a}`;
  }

  private distance(a: number, b: number): number {
    const particleA = this.particles[a];
    const particleB = this.particles[b];
    const dx = particleA.position[0] - particleB.position[0];
    const dy = particleA.position[1] - particleB.position[1];
    const dz = particleA.position[2] - particleB.position[2];

    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  private solveConstraints(constraints: DistanceConstraint[]): void {
    for (let index = 0; index < constraints.length; index += 1) {
      const constraint = constraints[index];
      const particleA = this.particles[constraint.particleA];
      const particleB = this.particles[constraint.particleB];
      const dx = particleB.position[0] - particleA.position[0];
      const dy = particleB.position[1] - particleA.position[1];
      const dz = particleB.position[2] - particleA.position[2];
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

      if (distance < EPSILON) {
        continue;
      }

      const totalInvMass = particleA.invMass + particleB.invMass;

      if (totalInvMass === 0) {
        continue;
      }

      const correction = ((distance - constraint.restLength) / distance) * constraint.stiffness;
      const correctionX = dx * correction;
      const correctionY = dy * correction;
      const correctionZ = dz * correction;
      const weightA = particleA.invMass / totalInvMass;
      const weightB = particleB.invMass / totalInvMass;

      if (particleA.invMass > 0) {
        particleA.position[0] += correctionX * weightA;
        particleA.position[1] += correctionY * weightA;
        particleA.position[2] += correctionZ * weightA;
      }

      if (particleB.invMass > 0) {
        particleB.position[0] -= correctionX * weightB;
        particleB.position[1] -= correctionY * weightB;
        particleB.position[2] -= correctionZ * weightB;
      }
    }
  }

  private solveCollisions(): void {
    for (let colliderIndex = 0; colliderIndex < this.colliders.length; colliderIndex += 1) {
      const collider = this.colliders[colliderIndex];

      for (let particleIndex = 0; particleIndex < this.particles.length; particleIndex += 1) {
        const particle = this.particles[particleIndex];

        if (particle.invMass === 0) {
          continue;
        }

        this.closestPointOnSegment(
          particle.position,
          collider.start,
          collider.end,
          this.closestPoint,
        );
        const dx = particle.position[0] - this.closestPoint[0];
        const dy = particle.position[1] - this.closestPoint[1];
        const dz = particle.position[2] - this.closestPoint[2];
        const distanceSquared = dx * dx + dy * dy + dz * dz;
        const radiusSquared = collider.radius * collider.radius;

        if (distanceSquared >= radiusSquared) {
          continue;
        }

        if (distanceSquared < EPSILON) {
          particle.position[1] += collider.radius;
          continue;
        }

        const distance = Math.sqrt(distanceSquared);
        const push = (collider.radius - distance) / distance;

        particle.position[0] += dx * push;
        particle.position[1] += dy * push;
        particle.position[2] += dz * push;
      }
    }
  }

  private closestPointOnSegment(
    point: Float32Array,
    start: Float32Array,
    end: Float32Array,
    target: Float32Array,
  ): void {
    const abX = end[0] - start[0];
    const abY = end[1] - start[1];
    const abZ = end[2] - start[2];
    const abLengthSquared = abX * abX + abY * abY + abZ * abZ;

    if (abLengthSquared < EPSILON) {
      target[0] = start[0];
      target[1] = start[1];
      target[2] = start[2];
      return;
    }

    let factor =
      ((point[0] - start[0]) * abX +
        (point[1] - start[1]) * abY +
        (point[2] - start[2]) * abZ) /
      abLengthSquared;

    factor = Math.max(0, Math.min(1, factor));
    target[0] = start[0] + abX * factor;
    target[1] = start[1] + abY * factor;
    target[2] = start[2] + abZ * factor;
  }

  syncGeometry(
    writer?: ParticleGeometryWriter,
    forceNormalUpdate: boolean = false,
  ): void {
    if (!this.positionAttribute || !this.geometry) {
      return;
    }

    for (let index = 0; index < this.particles.length; index += 1) {
      const particle = this.particles[index];
      const position = writer
        ? writer(index, particle, this.writeTarget)
        : particle.position;

      this.positionAttribute.setXYZ(
        index,
        position[0],
        position[1],
        position[2],
      );
    }

    this.positionAttribute.needsUpdate = true;

    if (forceNormalUpdate || this.normalFrameCounter % NORMAL_UPDATE_INTERVAL === 0) {
      this.geometry.computeVertexNormals();
      const normalAttribute = this.geometry.getAttribute('normal');
      if (normalAttribute instanceof THREE.BufferAttribute) {
        normalAttribute.needsUpdate = true;
      }
    }

    this.normalFrameCounter += 1;
  }
}

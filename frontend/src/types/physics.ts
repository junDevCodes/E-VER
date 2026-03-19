/** 파티클 (질량 입자) */
export interface Particle {
  position: Float32Array;
  prevPosition: Float32Array;
  originPosition: Float32Array;
  acceleration: Float32Array;
  mass: number;
  invMass: number;
  pinned: boolean;
}

/** 거리 제약 조건 (스프링) */
export interface DistanceConstraint {
  particleA: number;
  particleB: number;
  restLength: number;
  stiffness: number;
}

/** 충돌체 (캡슐) */
export interface CapsuleCollider {
  start: Float32Array;
  end: Float32Array;
  radius: number;
}

/** 시뮬레이션 파라미터 */
export interface ClothParams {
  gravity: number;
  damping: number;
  stiffness: number;
  bendStiffness: number;
  iterations: number;
  timestep: number;
  colliderRadius: number;
}

export const DEFAULT_CLOTH_PARAMS: ClothParams = {
  gravity: -9.81,
  damping: 0.99,
  stiffness: 0.78,
  bendStiffness: 0.22,
  iterations: 2,
  timestep: 1 / 60,
  colliderRadius: 0.045,
};

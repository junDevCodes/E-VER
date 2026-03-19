'use client';

import { folder, useControls } from 'leva';
import { DEFAULT_CLOTH_PARAMS, type ClothParams } from '@/types/physics';

/** leva 패널에서 천 물리 파라미터를 조정한다. */
export function usePhysicsControls(): {
  params: ClothParams;
} {
  const values = useControls('천 물리', {
    simulation: folder(
      {
        gravity: {
          value: DEFAULT_CLOTH_PARAMS.gravity,
          min: -20,
          max: 0,
          step: 0.1,
          label: '중력',
        },
        damping: {
          value: DEFAULT_CLOTH_PARAMS.damping,
          min: 0.9,
          max: 0.999,
          step: 0.001,
          label: '감쇠',
        },
        stiffness: {
          value: DEFAULT_CLOTH_PARAMS.stiffness,
          min: 0.1,
          max: 1,
          step: 0.01,
          label: '구조 강성',
        },
        bendStiffness: {
          value: DEFAULT_CLOTH_PARAMS.bendStiffness,
          min: 0,
          max: 1,
          step: 0.01,
          label: '굽힘 강성',
        },
        iterations: {
          value: DEFAULT_CLOTH_PARAMS.iterations,
          min: 1,
          max: 12,
          step: 1,
          label: '반복 횟수',
        },
        colliderRadius: {
          value: DEFAULT_CLOTH_PARAMS.colliderRadius,
          min: 0.02,
          max: 0.12,
          step: 0.005,
          label: '충돌 반경',
        },
      },
      { collapsed: false },
    ),
  }) as {
    gravity: number;
    damping: number;
    stiffness: number;
    bendStiffness: number;
    iterations: number;
    colliderRadius: number;
  };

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
  };
}

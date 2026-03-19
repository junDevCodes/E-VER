import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import { ClothSimulation } from '@/lib/physics/clothSimulation';

function createTriangleGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([
      0, 1, 0,
      1, 1, 0,
      0, 0, 0,
    ], 3),
  );
  geometry.setIndex([0, 1, 2]);
  geometry.computeVertexNormals();
  return geometry;
}

describe('ClothSimulation', () => {
  it('파티클 초기화 시 위치를 보존해야 한다', () => {
    const simulation = new ClothSimulation();
    simulation.initFromGeometry(createTriangleGeometry());

    expect(Array.from(simulation.particles[0].position)).toEqual([0, 1, 0]);
    expect(Array.from(simulation.particles[0].originPosition)).toEqual([0, 1, 0]);
  });

  it('중력 적용 시 Y 좌표가 감소해야 한다', () => {
    const simulation = new ClothSimulation({ gravity: -9.81, damping: 1, iterations: 1 });
    simulation.initFromGeometry(createTriangleGeometry());

    const beforeY = simulation.particles[2].position[1];
    simulation.step(1 / 60, false);

    expect(simulation.particles[2].position[1]).toBeLessThan(beforeY);
  });

  it('핀된 파티클 위치를 고정해야 한다', () => {
    const simulation = new ClothSimulation({ gravity: -9.81, damping: 1, iterations: 2 });
    simulation.initFromGeometry(createTriangleGeometry(), new Set([0]));

    simulation.step(1 / 60, false);

    expect(Array.from(simulation.particles[0].position)).toEqual([0, 1, 0]);
  });

  it('거리 제약 조건으로 길이를 복원해야 한다', () => {
    const simulation = new ClothSimulation({ gravity: 0, damping: 1, stiffness: 1, iterations: 8 });
    simulation.initFromGeometry(createTriangleGeometry());

    const constraint = simulation.constraints[0];
    const particleB = simulation.particles[constraint.particleB];
    particleB.position[0] = 4;
    particleB.prevPosition[0] = 4;

    simulation.step(0, false);

    const particleA = simulation.particles[constraint.particleA];
    const restoredDistance = Math.hypot(
      particleB.position[0] - particleA.position[0],
      particleB.position[1] - particleA.position[1],
      particleB.position[2] - particleA.position[2],
    );

    expect(restoredDistance).toBeCloseTo(constraint.restLength, 3);
  });

  it('핀 위치 갱신과 리셋을 반영해야 한다', () => {
    const simulation = new ClothSimulation();
    simulation.initFromGeometry(createTriangleGeometry(), new Set([0]));

    simulation.updatePinnedPositions(new Map([[0, new Float32Array([2, 3, 4])]]));
    expect(Array.from(simulation.particles[0].position)).toEqual([2, 3, 4]);

    simulation.reset();
    expect(Array.from(simulation.particles[0].position)).toEqual([0, 1, 0]);
  });

  it('물리 파라미터 갱신 시 제약 강성을 동기화해야 한다', () => {
    const simulation = new ClothSimulation();
    simulation.initFromGeometry(createTriangleGeometry());

    simulation.updateParams({ stiffness: 0.5, bendStiffness: 0.3 });

    expect(simulation.constraints.every((constraint) => constraint.stiffness === 0.5)).toBe(true);
    expect(simulation.bendConstraints.every((constraint) => constraint.stiffness === 0.3)).toBe(true);
  });

  it('기하 동기화 시 작성기 결과를 정점에 반영해야 한다', () => {
    const geometry = createTriangleGeometry();
    const simulation = new ClothSimulation();
    simulation.initFromGeometry(geometry);
    simulation.updateColliders([
      {
        start: new Float32Array([0, 0, 0]),
        end: new Float32Array([0, 1, 0]),
        radius: 0.1,
      },
    ]);

    simulation.syncGeometry((index, particle, target) => {
      target[0] = particle.position[0] + 1;
      target[1] = particle.position[1] + 2;
      target[2] = particle.position[2] + 3;
      return target;
    }, true);

    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    expect(simulation.colliders).toHaveLength(1);
    expect(position.getX(0)).toBeCloseTo(1);
    expect(position.getY(0)).toBeCloseTo(3);
    expect(position.getZ(0)).toBeCloseTo(3);
  });
});

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import { createProxyMesh } from '@/lib/physics/meshProxy';

describe('meshProxy', () => {
  it('정점 수가 적으면 동일한 정점 수의 프록시를 유지해야 한다', () => {
    const geometry = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2);
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;

    const result = createProxyMesh(geometry, 500);
    const proxyPosition = result.proxy.getAttribute('position') as THREE.BufferAttribute;

    expect(proxyPosition.count).toBe(position.count);
    expect(result.originalToProxy.length).toBe(position.count);
    expect(result.mapping.get(0)).toEqual([0]);
  });

  it('정점 수가 많으면 더 작은 프록시 메쉬와 전체 매핑을 생성해야 한다', () => {
    const geometry = new THREE.BoxGeometry(4, 6, 2, 28, 32, 10);
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;

    const result = createProxyMesh(geometry, 220);
    const proxyPosition = result.proxy.getAttribute('position') as THREE.BufferAttribute;

    let mappedVertexCount = 0;
    result.mapping.forEach((originalIndices) => {
      mappedVertexCount += originalIndices.length;
    });

    expect(proxyPosition.count).toBeLessThan(position.count);
    expect(proxyPosition.count).toBeLessThanOrEqual(Math.ceil(220 * 1.2));
    expect(mappedVertexCount).toBe(position.count);
    expect(result.originalToProxy.length).toBe(position.count);
  });
});

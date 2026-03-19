import * as THREE from 'three';

export interface MeshProxyResult {
  proxy: THREE.BufferGeometry;
  mapping: Map<number, number[]>;
  originalToProxy: Uint32Array;
}

interface ClusterAccumulator {
  sumX: number;
  sumY: number;
  sumZ: number;
  originalIndices: number[];
}

const CLUSTER_OVERSHOOT_RATIO = 1.12;
const MAX_CLUSTER_RESOLUTION = 36;
const MIN_AXIS_SIZE = 1e-4;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function createIdentityProxy(geometry: THREE.BufferGeometry): MeshProxyResult {
  const position = geometry.getAttribute('position');

  if (!(position instanceof THREE.BufferAttribute)) {
    return {
      proxy: geometry.clone(),
      mapping: new Map<number, number[]>(),
      originalToProxy: new Uint32Array(),
    };
  }

  const proxy = new THREE.BufferGeometry();
  proxy.setAttribute('position', position.clone());

  const index = geometry.getIndex();
  if (index) {
    proxy.setIndex(index.clone());
  }

  proxy.computeBoundingBox();
  proxy.computeBoundingSphere();
  proxy.computeVertexNormals();

  const mapping = new Map<number, number[]>();
  const originalToProxy = new Uint32Array(position.count);

  for (let vertexIndex = 0; vertexIndex < position.count; vertexIndex += 1) {
    mapping.set(vertexIndex, [vertexIndex]);
    originalToProxy[vertexIndex] = vertexIndex;
  }

  return {
    proxy,
    mapping,
    originalToProxy,
  };
}

function getSourceTriangleIndices(
  geometry: THREE.BufferGeometry,
  vertexCount: number,
): number[] {
  const index = geometry.getIndex();

  if (index) {
    return Array.from(index.array, (value) => Number(value));
  }

  return Array.from({ length: vertexCount }, (_, vertexIndex) => vertexIndex);
}

function computeAxisResolution(
  axisSize: number,
  maxAxis: number,
  baseScale: number,
): number {
  return clamp(
    Math.round((Math.max(axisSize, MIN_AXIS_SIZE) / maxAxis) * baseScale),
    1,
    MAX_CLUSTER_RESOLUTION,
  );
}

function computeQuantizedCoordinate(
  value: number,
  minimum: number,
  size: number,
  resolution: number,
): number {
  if (resolution <= 1) {
    return 0;
  }

  const normalized = (value - minimum) / Math.max(size, MIN_AXIS_SIZE);
  return clamp(Math.floor(normalized * resolution), 0, resolution - 1);
}

function buildProxyClusters(
  position: THREE.BufferAttribute,
  bounds: THREE.Box3,
  resolutionX: number,
  resolutionY: number,
  resolutionZ: number,
): {
  clusters: ClusterAccumulator[];
  mapping: Map<number, number[]>;
  originalToProxy: Uint32Array;
} {
  const clusterMap = new Map<string, ClusterAccumulator>();
  const { min } = bounds;
  const size = bounds.getSize(new THREE.Vector3());

  for (let vertexIndex = 0; vertexIndex < position.count; vertexIndex += 1) {
    const x = position.getX(vertexIndex);
    const y = position.getY(vertexIndex);
    const z = position.getZ(vertexIndex);
    const key = [
      computeQuantizedCoordinate(x, min.x, size.x, resolutionX),
      computeQuantizedCoordinate(y, min.y, size.y, resolutionY),
      computeQuantizedCoordinate(z, min.z, size.z, resolutionZ),
    ].join('|');
    let cluster = clusterMap.get(key);

    if (!cluster) {
      cluster = {
        sumX: 0,
        sumY: 0,
        sumZ: 0,
        originalIndices: [],
      };
      clusterMap.set(key, cluster);
    }

    cluster.sumX += x;
    cluster.sumY += y;
    cluster.sumZ += z;
    cluster.originalIndices.push(vertexIndex);
  }

  const clusters = Array.from(clusterMap.values());
  const mapping = new Map<number, number[]>();
  const originalToProxy = new Uint32Array(position.count);

  clusters.forEach((cluster, proxyIndex) => {
    mapping.set(proxyIndex, cluster.originalIndices);
    cluster.originalIndices.forEach((vertexIndex) => {
      originalToProxy[vertexIndex] = proxyIndex;
    });
  });

  return {
    clusters,
    mapping,
    originalToProxy,
  };
}

function buildProxyGeometry(
  geometry: THREE.BufferGeometry,
  position: THREE.BufferAttribute,
  clusters: ClusterAccumulator[],
  originalToProxy: Uint32Array,
): THREE.BufferGeometry | null {
  if (clusters.length < 3) {
    return null;
  }

  const proxyGeometry = new THREE.BufferGeometry();
  const proxyPositions = new Float32Array(clusters.length * 3);

  clusters.forEach((cluster, proxyIndex) => {
    const offset = proxyIndex * 3;
    const count = cluster.originalIndices.length || 1;
    proxyPositions[offset] = cluster.sumX / count;
    proxyPositions[offset + 1] = cluster.sumY / count;
    proxyPositions[offset + 2] = cluster.sumZ / count;
  });

  proxyGeometry.setAttribute('position', new THREE.Float32BufferAttribute(proxyPositions, 3));

  const sourceIndices = getSourceTriangleIndices(geometry, position.count);
  const proxyIndices: number[] = [];
  const triangleSet = new Set<string>();

  for (let triangleIndex = 0; triangleIndex < sourceIndices.length; triangleIndex += 3) {
    const a = originalToProxy[sourceIndices[triangleIndex]];
    const b = originalToProxy[sourceIndices[triangleIndex + 1]];
    const c = originalToProxy[sourceIndices[triangleIndex + 2]];

    if (a === b || b === c || a === c) {
      continue;
    }

    const dedupeKey = [a, b, c].sort((left, right) => left - right).join('|');
    if (triangleSet.has(dedupeKey)) {
      continue;
    }

    triangleSet.add(dedupeKey);
    proxyIndices.push(a, b, c);
  }

  if (proxyIndices.length < 3) {
    proxyGeometry.dispose();
    return null;
  }

  proxyGeometry.setIndex(proxyIndices);
  proxyGeometry.computeBoundingBox();
  proxyGeometry.computeBoundingSphere();
  proxyGeometry.computeVertexNormals();

  return proxyGeometry;
}

export function createProxyMesh(
  geometry: THREE.BufferGeometry,
  targetVertexCount = 5000,
): MeshProxyResult {
  const position = geometry.getAttribute('position');

  if (!(position instanceof THREE.BufferAttribute)) {
    return {
      proxy: geometry.clone(),
      mapping: new Map<number, number[]>(),
      originalToProxy: new Uint32Array(),
    };
  }

  if (position.count <= targetVertexCount) {
    return createIdentityProxy(geometry);
  }

  const bounds = new THREE.Box3().setFromBufferAttribute(position);
  const size = bounds.getSize(new THREE.Vector3());
  const maxAxis = Math.max(size.x, size.y, size.z, MIN_AXIS_SIZE);
  const volumeRatio = Math.max(
    (Math.max(size.x, MIN_AXIS_SIZE) / maxAxis) *
      (Math.max(size.y, MIN_AXIS_SIZE) / maxAxis) *
      (Math.max(size.z, MIN_AXIS_SIZE) / maxAxis),
    1e-3,
  );

  let baseScale = Math.cbrt(targetVertexCount / volumeRatio);
  let selectedResult:
    | {
        clusters: ClusterAccumulator[];
        mapping: Map<number, number[]>;
        originalToProxy: Uint32Array;
      }
    | null = null;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const result = buildProxyClusters(
      position,
      bounds,
      computeAxisResolution(size.x, maxAxis, baseScale),
      computeAxisResolution(size.y, maxAxis, baseScale),
      computeAxisResolution(size.z, maxAxis, baseScale),
    );

    selectedResult = result;

    if (result.clusters.length <= targetVertexCount * CLUSTER_OVERSHOOT_RATIO) {
      break;
    }

    baseScale *= 0.84;
  }

  if (!selectedResult) {
    return createIdentityProxy(geometry);
  }

  const proxy = buildProxyGeometry(
    geometry,
    position,
    selectedResult.clusters,
    selectedResult.originalToProxy,
  );

  if (!proxy) {
    console.warn(
      `[천 물리] 프록시 메쉬 생성에 실패해 원본 정점 ${position.count.toLocaleString()}개를 그대로 사용합니다.`,
    );
    return createIdentityProxy(geometry);
  }

  console.info(
    `[천 물리] 프록시 메쉬 생성: 원본 ${position.count.toLocaleString()}개 -> 프록시 ${selectedResult.clusters.length.toLocaleString()}개`,
  );

  return {
    proxy,
    mapping: selectedResult.mapping,
    originalToProxy: selectedResult.originalToProxy,
  };
}

/**
 * E2-06: Segmentation mask connected component analysis.
 *
 * Identifies distinct body-sized regions in a binary segmentation mask
 * using a union-find (disjoint set) approach for efficient labeling.
 *
 * Used by checkMultiPerson to count the number of separate person-sized
 * regions in the frame.
 */

export interface ConnectedComponent {
  label: number
  area: number
}

export interface ConnectedComponentResult {
  components: ConnectedComponent[]
  totalForeground: number
}

type MaskData = Uint8Array | Float32Array | number[]

/**
 * Find root with path compression.
 */
function find(parent: Int32Array, i: number): number {
  while (parent[i] !== i) {
    parent[i] = parent[parent[i]]
    i = parent[i]
  }
  return i
}

/**
 * Union two components by rank.
 */
function union(parent: Int32Array, rank: Int32Array, a: number, b: number): void {
  const rootA = find(parent, a)
  const rootB = find(parent, b)
  if (rootA === rootB) return

  if (rank[rootA] < rank[rootB]) {
    parent[rootA] = rootB
  } else if (rank[rootA] > rank[rootB]) {
    parent[rootB] = rootA
  } else {
    parent[rootB] = rootA
    rank[rootA]++
  }
}

/**
 * Extract connected components from a binary segmentation mask.
 *
 * The mask is expected to be a flat array (Uint8Array or similar) of length
 * width * height, where non-zero values indicate foreground pixels.
 *
 * Uses 4-connectivity (up, left neighbors).
 */
export function extractConnectedComponents(
  maskData: MaskData | null | undefined,
  width: number,
  height: number,
): ConnectedComponentResult {
  const fallback: ConnectedComponentResult = { components: [], totalForeground: 0 }

  if (!maskData || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return fallback
  }

  const w = Math.floor(width)
  const h = Math.floor(height)
  const totalPixels = w * h

  if (maskData.length < totalPixels) {
    return fallback
  }

  const parent = new Int32Array(totalPixels)
  const rank = new Int32Array(totalPixels)

  // Initialize: each foreground pixel is its own component
  for (let i = 0; i < totalPixels; i++) {
    parent[i] = i
  }

  let totalForeground = 0

  // First pass: union adjacent foreground pixels (4-connectivity)
  for (let y = 0; y < h; y++) {
    const rowOffset = y * w
    for (let x = 0; x < w; x++) {
      const idx = rowOffset + x
      if (!maskData[idx]) continue

      totalForeground++

      // Check left neighbor
      if (x > 0 && maskData[idx - 1]) {
        union(parent, rank, idx, idx - 1)
      }

      // Check top neighbor
      if (y > 0 && maskData[idx - w]) {
        union(parent, rank, idx, idx - w)
      }
    }
  }

  if (totalForeground === 0) {
    return fallback
  }

  // Second pass: count area per root label
  const areaCounts = new Map<number, number>()
  for (let i = 0; i < totalPixels; i++) {
    if (!maskData[i]) continue
    const root = find(parent, i)
    areaCounts.set(root, (areaCounts.get(root) || 0) + 1)
  }

  const components: ConnectedComponent[] = []
  for (const [label, area] of areaCounts) {
    components.push({ label, area })
  }

  // Sort by area descending (largest component first)
  components.sort((a, b) => b.area - a.area)

  return { components, totalForeground }
}

/**
 * Filter components by minimum area ratio, removing noise.
 */
export function filterComponentsByArea(
  components: ConnectedComponent[] | null,
  totalForeground: number,
  minAreaRatio: number,
): ConnectedComponent[] {
  if (!Array.isArray(components) || totalForeground <= 0 || !Number.isFinite(minAreaRatio)) {
    return []
  }

  const threshold = totalForeground * minAreaRatio
  return components.filter((c) => c.area >= threshold)
}

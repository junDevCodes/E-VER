import * as THREE from "three";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { landmarkToWorld } from "./coordinateTransform";

/** Grid resolution */
const COLS = 12;
const ROWS = 16;

/**
 * Depth multiplier: landmarkToWorld gives coords at unit distance.
 * Multiply by MESH_DEPTH so the mesh projects to the correct screen position.
 */
const MESH_DEPTH = 3;

/** Extend mesh past shoulder/hip edges so garment covers full torso */
const PAD_X = 0.15;
const PAD_Y = 0.1;

/** Body curvature strength (fraction of shoulder width) */
const CURVATURE = 0.12;

/** Forward offset so garment renders in front of body */
const CLOTH_OFFSET = 0.06;

/**
 * Creates a subdivided quad geometry for the torso mesh.
 * UVs are pre-baked. Positions are updated per-frame.
 */
export function createTorsoGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const vertexCount = COLS * ROWS;
  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices: number[] = [];

  // UV mapping: u left→right, v bottom→top (flipped so top of image = shoulders)
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const i = row * COLS + col;
      const u = col / (COLS - 1);
      const v = row / (ROWS - 1);
      uvs[i * 2] = u;
      uvs[i * 2 + 1] = 1 - v;
    }
  }

  // Triangle indices (two triangles per grid cell)
  for (let row = 0; row < ROWS - 1; row++) {
    for (let col = 0; col < COLS - 1; col++) {
      const tl = row * COLS + col;
      const tr = tl + 1;
      const bl = (row + 1) * COLS + col;
      const br = bl + 1;
      indices.push(tl, bl, tr);
      indices.push(tr, bl, br);
    }
  }

  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  return geo;
}

/**
 * Updates vertex positions based on current pose landmarks.
 * Builds a curved 3D surface between shoulders and hips.
 * Returns true if update was successful (all 4 anchors visible).
 */
export function updateTorsoVertices(
  geo: THREE.BufferGeometry,
  landmarks: NormalizedLandmark[],
  aspect: number,
  fov: number,
): boolean {
  const lShoulder = landmarks[11];
  const rShoulder = landmarks[12];
  const lHip = landmarks[23];
  const rHip = landmarks[24];

  if (!lShoulder || !rShoulder || !lHip || !rHip) return false;

  const minVis = 0.3;
  if (
    (lShoulder.visibility ?? 0) < minVis ||
    (rShoulder.visibility ?? 0) < minVis ||
    (lHip.visibility ?? 0) < minVis ||
    (rHip.visibility ?? 0) < minVis
  ) {
    return false;
  }

  const posAttr = geo.getAttribute("position") as THREE.BufferAttribute;
  const positions = posAttr.array as Float32Array;

  // Convert anchors to world coords, then scale to mesh depth
  const wLS = landmarkToWorld(lShoulder, aspect, fov);
  const wRS = landmarkToWorld(rShoulder, aspect, fov);
  const wLH = landmarkToWorld(lHip, aspect, fov);
  const wRH = landmarkToWorld(rHip, aspect, fov);

  const D = MESH_DEPTH;
  const lsx = wLS.x * D, lsy = wLS.y * D;
  const rsx = wRS.x * D, rsy = wRS.y * D;
  const lhx = wLH.x * D, lhy = wLH.y * D;
  const rhx = wRH.x * D, rhy = wRH.y * D;

  // Shoulder width for curvature scaling
  const sw = Math.sqrt((lsx - rsx) ** 2 + (lsy - rsy) ** 2);
  const curveZ = sw * CURVATURE;

  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const i = row * COLS + col;

      // Parametric coords with padding extension
      const u = -PAD_X + (1 + 2 * PAD_X) * (col / (COLS - 1));
      const v = -PAD_Y + (1 + 2 * PAD_Y) * (row / (ROWS - 1));

      // Bilinear interpolation between 4 anchor corners
      const topX = lsx + (rsx - lsx) * u;
      const topY = lsy + (rsy - lsy) * u;
      const botX = lhx + (rhx - lhx) * u;
      const botY = lhy + (rhy - lhy) * u;

      const x = topX + (botX - topX) * v;
      const y = topY + (botY - topY) * v;

      // Body curvature: center pushes forward, edges recede
      const cx = 1 - 2 * Math.abs(col / (COLS - 1) - 0.5);
      const cy = 1 - 2 * Math.abs(row / (ROWS - 1) - 0.4);
      const curve = curveZ * cx * Math.max(0, cy);

      const z = -D + curve + CLOTH_OFFSET;

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
    }
  }

  posAttr.needsUpdate = true;
  geo.computeVertexNormals();
  return true;
}

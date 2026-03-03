/**
 * GPU tier detection.
 * Tier 0: No WebGL / very old GPU
 * Tier 1: Integrated GPU / mobile (Intel HD, etc.)
 * Tier 2: Mid-range discrete GPU (GTX 1060, RX 580, etc.)
 * Tier 3: High-end GPU (RTX 3070+, RX 6800+, etc.)
 */
export interface GpuInfo {
  tier: number;
  renderer: string;
  vendor: string;
  supportsWebGPU: boolean;
}

const HIGH_END_PATTERNS = [
  /RTX\s*(30|40|50)/i,
  /RX\s*(6[89]|7[0-9])/i,
  /Apple\s*M[2-9]/i,
  /A1[5-9]\s*GPU/i,
];

const MID_RANGE_PATTERNS = [
  /GTX\s*(10[67]|16)/i,
  /RTX\s*20/i,
  /RX\s*(5[67]|58|59)/i,
  /Apple\s*M1/i,
  /Adreno\s*(6[3-9]|7)/i,
  /Mali-G7[7-9]/i,
];

export function detectGpu(): GpuInfo {
  const canvas = document.createElement("canvas");
  const gl =
    canvas.getContext("webgl2") ?? canvas.getContext("webgl");

  if (!gl) {
    return { tier: 0, renderer: "none", vendor: "none", supportsWebGPU: false };
  }

  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  const renderer = ext
    ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
    : "unknown";
  const vendor = ext
    ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)
    : "unknown";

  const supportsWebGPU = "gpu" in navigator;

  let tier = 1; // default: integrated/low

  if (HIGH_END_PATTERNS.some((p) => p.test(renderer))) {
    tier = 3;
  } else if (MID_RANGE_PATTERNS.some((p) => p.test(renderer))) {
    tier = 2;
  }

  // Clean up
  const loseCtx = gl.getExtension("WEBGL_lose_context");
  loseCtx?.loseContext();

  return { tier, renderer: String(renderer), vendor: String(vendor), supportsWebGPU };
}

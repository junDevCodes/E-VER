"""
Garment 2D→3D conversion pipeline.

Converts a 2D garment image into a rigged 3D GLB model suitable for
real-time AR virtual try-on.

Pipeline:
  1. 2D→3D mesh conversion (Design2Cloth or TripoSR fallback)
  2. Texture extraction (Fabric Diffusion)
  3. Auto-rigging (KD-Tree bone weight transfer from VRM body)
  4. GLB export with SkinnedMesh
"""

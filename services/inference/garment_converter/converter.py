"""
2D→3D garment mesh conversion.

Adapter pattern: tries Design2Cloth first, falls back to TripoSR, then placeholder.
Returns a MeshResult with vertices, faces, and UVs.
"""

from __future__ import annotations

import logging
import sys
from abc import ABC, abstractmethod
from pathlib import Path

import numpy as np
from PIL import Image

logger = logging.getLogger(__name__)


class MeshResult:
    """Result from 2D→3D conversion."""

    def __init__(
        self,
        vertices: np.ndarray,
        faces: np.ndarray,
        uvs: np.ndarray | None = None,
        normals: np.ndarray | None = None,
    ):
        self.vertices = vertices  # (N, 3) float32
        self.faces = faces  # (M, 3) int32
        self.uvs = uvs  # (N, 2) float32 or None
        self.normals = normals  # (N, 3) float32 or None


class MeshConverter(ABC):
    """Abstract base for 2D→3D converters."""

    @abstractmethod
    def convert(self, image: Image.Image) -> MeshResult:
        """Convert a 2D garment image to a 3D mesh."""
        ...

    @abstractmethod
    def is_available(self) -> bool:
        """Check if this converter's dependencies are installed."""
        ...


class Design2ClothConverter(MeshConverter):
    """
    Design2Cloth: CVPR 2024 garment-specific 2D→3D.

    Requires:
    - vendor/design2cloth/ (cloned repo)
    - models/design2cloth/checkpoint.pth
    - PyTorch 2.x + CUDA
    - trimesh, scipy
    """

    def __init__(self) -> None:
        self._model = None
        self._device = None

    def is_available(self) -> bool:
        try:
            import torch  # noqa: F401
            import trimesh  # noqa: F401

            from . import config

            if not config.DESIGN2CLOTH_AVAILABLE:
                return False
            # Verify vendor repo has the inference module
            d2c_path = config.DESIGN2CLOTH_DIR
            return (d2c_path / "models").exists() or (d2c_path / "model").exists()
        except ImportError:
            return False

    def _load_model(self) -> None:
        if self._model is not None:
            return

        from . import config

        import torch

        self._device = torch.device(config.DEVICE)

        # Add vendor repo to sys.path so we can import Design2Cloth modules
        d2c_path = str(config.DESIGN2CLOTH_DIR)
        if d2c_path not in sys.path:
            sys.path.insert(0, d2c_path)

        logger.info("Loading Design2Cloth model from %s", config.DESIGN2CLOTH_CHECKPOINT)

        try:
            # Design2Cloth uses a MeshUDF-based network
            # The exact import path depends on the repo structure
            from models.network import MeshUDFNet  # type: ignore[import-not-found]

            # Initialize network
            net = MeshUDFNet()
            checkpoint = torch.load(
                str(config.DESIGN2CLOTH_CHECKPOINT),
                map_location=self._device,
                weights_only=False,
            )
            # Handle both bare state_dict and wrapped checkpoint formats
            state_dict = checkpoint.get("model_state_dict", checkpoint)
            net.load_state_dict(state_dict)
            net.to(self._device)
            net.eval()
            self._model = net
            logger.info("Design2Cloth model loaded on %s", self._device)

        except Exception as e:
            logger.error("Failed to load Design2Cloth model: %s", e)
            raise

    def convert(self, image: Image.Image) -> MeshResult:
        self._load_model()

        import torch
        import trimesh

        from . import config

        # 1. Preprocess: extract garment silhouette mask
        img = image.resize(
            (config.MESH_INPUT_SIZE, config.MESH_INPUT_SIZE)
        ).convert("RGB")
        img_array = np.array(img, dtype=np.float32) / 255.0

        # Background removal via simple thresholding
        # (assumes light background; production would use rembg or U2Net)
        gray = np.mean(img_array, axis=2)
        mask = (gray < 0.9).astype(np.float32)

        # 2. Prepare tensors for Design2Cloth
        # Input: silhouette mask (1, 1, H, W) + RGB image (1, 3, H, W)
        mask_tensor = torch.from_numpy(mask).unsqueeze(0).unsqueeze(0).to(self._device)
        img_tensor = (
            torch.from_numpy(img_array).permute(2, 0, 1).unsqueeze(0).to(self._device)
        )

        if config.HALF_PRECISION and self._device.type == "cuda":
            mask_tensor = mask_tensor.half()
            img_tensor = img_tensor.half()

        # 3. Design2Cloth inference → UDF field prediction
        with torch.no_grad():
            udf_pred = self._model(mask_tensor, img_tensor)

        # 4. UDF → mesh via marching cubes (MeshUDF approach)
        udf_np = udf_pred.squeeze().cpu().float().numpy()
        raw_mesh = self._udf_to_mesh(udf_np)

        # 5. Post-process: smooth + decimate to target face count
        if len(raw_mesh.faces) > config.MESH_TARGET_FACES:
            raw_mesh = raw_mesh.simplify_quadric_decimation(config.MESH_TARGET_FACES)
            logger.info("Decimated mesh to %d faces", len(raw_mesh.faces))

        # Laplacian smoothing
        trimesh.smoothing.filter_laplacian(raw_mesh, iterations=3)

        # 6. Generate UV coordinates via simple planar projection
        uvs = self._compute_planar_uvs(raw_mesh.vertices)

        return MeshResult(
            vertices=np.array(raw_mesh.vertices, dtype=np.float32),
            faces=np.array(raw_mesh.faces, dtype=np.int32),
            uvs=uvs,
            normals=np.array(raw_mesh.vertex_normals, dtype=np.float32),
        )

    @staticmethod
    def _udf_to_mesh(udf_field: np.ndarray) -> "trimesh.Trimesh":
        """Extract mesh from UDF field using marching cubes."""
        import trimesh
        from scipy.ndimage import gaussian_filter

        # Smooth the field slightly to reduce noise
        udf_smooth = gaussian_filter(udf_field, sigma=0.5)

        # Marching cubes at the zero-crossing of the UDF
        # UDF is unsigned, so we threshold at a small value
        threshold = 0.02
        try:
            from skimage.measure import marching_cubes  # type: ignore[import-untyped]

            verts, faces, normals, _ = marching_cubes(
                udf_smooth, level=threshold, step_size=1
            )
        except ImportError:
            # Fallback: use trimesh's built-in marching cubes via scipy
            # Create a signed field by subtracting threshold
            signed = udf_smooth - threshold
            mesh = trimesh.voxel.ops.points_to_marching_cubes(
                np.argwhere(signed <= 0).astype(float), pitch=1.0
            )
            return mesh

        # Center and normalize the mesh
        verts = verts - verts.mean(axis=0)
        scale = np.abs(verts).max()
        if scale > 0:
            verts = verts / scale * 0.3  # ~0.3m scale for a garment

        return trimesh.Trimesh(vertices=verts, faces=faces, vertex_normals=normals)

    @staticmethod
    def _compute_planar_uvs(vertices: np.ndarray) -> np.ndarray:
        """Simple planar UV projection from front view (XY plane)."""
        xy = vertices[:, :2]
        mn = xy.min(axis=0)
        mx = xy.max(axis=0)
        span = mx - mn
        span[span == 0] = 1.0
        uvs = (xy - mn) / span
        return uvs.astype(np.float32)


class TripoSRConverter(MeshConverter):
    """
    TripoSR: Fast general-purpose 2D→3D (MIT license).
    ~0.5s inference, 6GB VRAM. Not garment-specialized but reliable fallback.
    """

    def __init__(self) -> None:
        self._model = None

    def is_available(self) -> bool:
        try:
            import torch  # noqa: F401

            return True
        except ImportError:
            return False

    def _load_model(self) -> None:
        if self._model is not None:
            return

        logger.info("Loading TripoSR model")

        try:
            import torch  # noqa: F401

            # Placeholder for actual TripoSR model loading
            # from tsr.system import TSR
            # self._model = TSR.from_pretrained("stabilityai/TripoSR", ...)
            self._model = True  # Placeholder
            logger.info("TripoSR model loaded")
        except Exception as e:
            logger.error("Failed to load TripoSR: %s", e)
            raise

    def convert(self, image: Image.Image) -> MeshResult:
        self._load_model()

        img = image.resize((256, 256)).convert("RGB")
        img_array = np.array(img, dtype=np.float32) / 255.0

        logger.warning(
            "TripoSR inference not yet implemented — returning placeholder mesh"
        )
        return _generate_placeholder_garment(img_array)


class PlaceholderConverter(MeshConverter):
    """
    Fallback converter that generates a simple T-shirt mesh.
    Used when no ML models are available (e.g., no GPU, no Python ML deps).
    """

    def is_available(self) -> bool:
        return True

    def convert(self, image: Image.Image) -> MeshResult:
        img_array = np.array(image.resize((256, 256)).convert("RGB"), dtype=np.float32) / 255.0
        return _generate_placeholder_garment(img_array)


def get_converter() -> MeshConverter:
    """
    Get the best available converter.
    Priority: Design2Cloth > TripoSR > Placeholder.
    """
    d2c = Design2ClothConverter()
    if d2c.is_available():
        logger.info("Using Design2Cloth converter")
        return d2c

    tsr = TripoSRConverter()
    if tsr.is_available():
        logger.info("Using TripoSR converter (fallback)")
        return tsr

    logger.warning("No ML converters available — using placeholder")
    return PlaceholderConverter()


def _generate_placeholder_garment(
    _img_array: np.ndarray,
) -> MeshResult:
    """
    Generate a simple T-shirt-shaped mesh for testing.
    This is a rectangular panel roughly representing a garment front.
    """
    # Simple rectangular mesh (10x12 grid) shaped like a garment torso
    rows, cols = 12, 10
    vertices = []
    uvs = []

    for r in range(rows):
        for c in range(cols):
            # Normalized coordinates
            u = c / (cols - 1)
            v = r / (rows - 1)

            # X: left-right (centered)
            x = (u - 0.5) * 0.4

            # Y: top-bottom (garment hangs from shoulders)
            y = (1.0 - v) * 0.6 - 0.1

            # Z: slight curvature for body shape
            z = -0.02 * np.cos(np.pi * u)

            # Add slight tapering at waist
            if 0.3 < v < 0.7:
                x *= 0.9

            vertices.append([x, y, z])
            uvs.append([u, 1.0 - v])

    # Generate triangle faces
    faces = []
    for r in range(rows - 1):
        for c in range(cols - 1):
            i = r * cols + c
            # Two triangles per quad
            faces.append([i, i + cols, i + 1])
            faces.append([i + 1, i + cols, i + cols + 1])

    return MeshResult(
        vertices=np.array(vertices, dtype=np.float32),
        faces=np.array(faces, dtype=np.int32),
        uvs=np.array(uvs, dtype=np.float32),
    )

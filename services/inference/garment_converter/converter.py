"""
2D→3D garment mesh conversion.

Adapter pattern: tries Design2Cloth first, falls back to TripoSR, then placeholder.
Returns a MeshResult with vertices, faces, and UVs.
"""

from __future__ import annotations

import logging
import sys
from abc import ABC, abstractmethod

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

    Uses the actual D2C API: Design2Cloth_Model + meshudf.get_mesh_from_udf.
    Background removal via rembg (u2net_cloth_seg).

    Requires:
    - vendor/design2cloth/ (cloned repo with meshudf Cython built)
    - models/design2cloth/D2C_ckpt.pt
    - PyTorch 2.x + CUDA
    - rembg, open3d, trimesh
    """

    def __init__(self) -> None:
        self._model = None
        self._device = None
        self._rembg_session = None

    def is_available(self) -> bool:
        try:
            import torch  # noqa: F401
            import trimesh  # noqa: F401

            from . import config

            if not config.DESIGN2CLOTH_AVAILABLE:
                return False

            d2c_path = config.DESIGN2CLOTH_DIR

            # Check D2C_Model.py exists
            if not (d2c_path / "models" / "D2C_Model.py").exists():
                logger.debug("D2C_Model.py not found")
                return False

            # Check meshudf Cython extension is built
            meshudf_dir = d2c_path / "meshudf"
            if not meshudf_dir.exists():
                logger.debug("meshudf directory not found")
                return False
            so_files = list(meshudf_dir.glob("_marching_cubes_lewiner_cy*.so"))
            pyd_files = list(meshudf_dir.glob("_marching_cubes_lewiner_cy*.pyd"))
            if not so_files and not pyd_files:
                logger.warning(
                    "meshudf Cython extension not built. "
                    "Run: cd %s && python setup.py build_ext --inplace",
                    meshudf_dir,
                )
                return False

            return True
        except ImportError:
            return False

    def _load_model(self) -> None:
        if self._model is not None:
            return

        from . import config

        import torch

        self._device = torch.device(config.DEVICE)

        # Add vendor repo to sys.path for D2C imports
        d2c_path = str(config.DESIGN2CLOTH_DIR)
        if d2c_path not in sys.path:
            sys.path.insert(0, d2c_path)

        # Patch trimesh 4.x: restore removed methods used by vendor meshudf
        self._patch_trimesh_compat()

        # Patch StyleGAN2 custom CUDA ops to fall back to pure PyTorch
        # when nvcc is not available (JIT compilation would fail otherwise)
        self._patch_stylegan2_ops()

        logger.info("Loading Design2Cloth model from %s", config.DESIGN2CLOTH_CHECKPOINT)

        try:
            from models.D2C_Model import Design2Cloth_Model  # type: ignore[import-not-found]

            ckpt = torch.load(
                str(config.DESIGN2CLOTH_CHECKPOINT),
                map_location=self._device,
                weights_only=False,
            )
            model = Design2Cloth_Model(ckpt, latent_size=config.D2C_LATENT_SIZE)
            model.to(self._device)
            model.eval()
            self._model = model
            logger.info("Design2Cloth model loaded on %s", self._device)

        except Exception as e:
            logger.error("Failed to load Design2Cloth model: %s", e)
            raise

    @staticmethod
    def _patch_trimesh_compat() -> None:
        """Restore trimesh methods removed in 4.x that vendor meshudf needs."""
        import trimesh

        if not hasattr(trimesh.Trimesh, "remove_duplicate_faces"):

            def _remove_duplicate_faces(self: trimesh.Trimesh) -> None:
                """Remove duplicate faces (polyfill for trimesh 4.x)."""
                if len(self.faces) == 0:
                    return
                sorted_faces = np.sort(self.faces, axis=1)
                _, unique_idx = np.unique(
                    sorted_faces, axis=0, return_index=True
                )
                if len(unique_idx) < len(self.faces):
                    mask = np.zeros(len(self.faces), dtype=bool)
                    mask[unique_idx] = True
                    self.update_faces(mask)

            trimesh.Trimesh.remove_duplicate_faces = _remove_duplicate_faces  # type: ignore[attr-defined]

        if not hasattr(trimesh.Trimesh, "remove_degenerate_faces"):

            def _remove_degenerate_faces(self: trimesh.Trimesh) -> None:
                """Remove zero-area faces (polyfill for trimesh 4.x)."""
                if len(self.faces) == 0:
                    return
                # A face is degenerate if any two vertex indices are the same
                f = self.faces
                degenerate = (f[:, 0] == f[:, 1]) | (f[:, 1] == f[:, 2]) | (f[:, 0] == f[:, 2])
                if degenerate.any():
                    self.update_faces(~degenerate)

            trimesh.Trimesh.remove_degenerate_faces = _remove_degenerate_faces  # type: ignore[attr-defined]

    @staticmethod
    def _patch_stylegan2_ops() -> None:
        """Patch StyleGAN2 custom CUDA ops to use pure-PyTorch fallback.

        The vendor code tries to JIT-compile CUDA kernels via nvcc on every
        call to _init() (since _plugin stays None after a failed compile).
        We replace _init() with a version that tries once and caches failure,
        avoiding repeated slow compile attempts.
        """
        import importlib
        import shutil

        has_nvcc = shutil.which("nvcc") is not None

        for mod_name in [
            "torch_utils.ops.bias_act",
            "torch_utils.ops.upfirdn2d",
            "torch_utils.ops.filtered_lrelu",
        ]:
            try:
                mod = importlib.import_module(mod_name)
                if not has_nvcc:
                    # No nvcc → never attempt CUDA plugin, always use ref impl
                    mod._init = lambda: False  # type: ignore[attr-defined]
                else:
                    original_init = mod._init  # type: ignore[attr-defined]
                    _cache: dict[str, bool] = {}

                    def _safe_init(
                        _orig: object = original_init,
                        _c: dict[str, bool] = _cache,
                        _name: str = mod_name,
                    ) -> bool:
                        if "result" in _c:
                            return _c["result"]
                        try:
                            _c["result"] = _orig()  # type: ignore[operator]
                        except Exception:
                            _c["result"] = False
                        return _c["result"]

                    mod._init = _safe_init  # type: ignore[attr-defined]
                logger.debug("Patched %s._init (nvcc=%s)", mod_name, has_nvcc)
            except (ImportError, AttributeError):
                pass

    def _get_rembg_session(self) -> object:
        """Lazy-init rembg session for background removal."""
        if self._rembg_session is not None:
            return self._rembg_session

        from rembg import new_session  # type: ignore[import-untyped]
        from . import config

        self._rembg_session = new_session(config.REMBG_MODEL)
        logger.info("rembg session loaded (model=%s)", config.REMBG_MODEL)
        return self._rembg_session

    def convert(self, image: Image.Image) -> MeshResult:
        self._load_model()

        import torch
        import trimesh
        from torchvision import transforms  # type: ignore[import-untyped]

        from . import config

        # 1. Background removal via rembg → binary silhouette mask
        #    D2C expects: white garment silhouette on black background,
        #    centered in a 512x512 image occupying ~40-50% of the frame
        #    (matching the format of D2C training data / sample_data).
        #    We use the alpha channel from rembg (not RGB) to create this,
        #    so garment color (even black) doesn't affect the mask.
        d2c_mask_size = 512
        d2c_target_ratio = 0.45  # silhouette occupies ~45% of image dimension

        try:
            from rembg import remove  # type: ignore[import-untyped]

            session = self._get_rembg_session()
            rgba = remove(image.convert("RGB"), session=session, alpha_matting=False)
            alpha = np.array(rgba)[:, :, 3]  # Extract alpha channel
            binary_mask = (alpha > 127).astype(np.uint8) * 255

            # Crop to bounding box of white region
            coords = np.where(binary_mask > 0)
            if len(coords[0]) == 0:
                logger.warning("rembg produced empty mask, using raw image")
                mask_3ch = np.array(image.convert("RGB"))
            else:
                y_min, y_max = coords[0].min(), coords[0].max()
                x_min, x_max = coords[1].min(), coords[1].max()
                cropped = binary_mask[y_min:y_max + 1, x_min:x_max + 1]

                # Resize so max dimension = target_ratio * output_size
                import cv2

                crop_h, crop_w = cropped.shape[:2]
                target_px = int(d2c_target_ratio * d2c_mask_size)
                scale = target_px / max(crop_h, crop_w)
                new_w = int(crop_w * scale)
                new_h = int(crop_h * scale)
                resized = cv2.resize(cropped, (new_w, new_h), interpolation=cv2.INTER_AREA)

                # Center on black canvas
                canvas = np.zeros((d2c_mask_size, d2c_mask_size), dtype=np.uint8)
                y_off = (d2c_mask_size - new_h) // 2
                x_off = (d2c_mask_size - new_w) // 2
                canvas[y_off:y_off + new_h, x_off:x_off + new_w] = resized
                canvas = (canvas > 127).astype(np.uint8) * 255

                mask_3ch = np.stack([canvas, canvas, canvas], axis=-1)
                logger.info(
                    "rembg mask: %d white pixels / %d total (%.1f%%), "
                    "centered %dx%d in %dx%d",
                    np.count_nonzero(canvas), canvas.size,
                    np.count_nonzero(canvas) / canvas.size * 100,
                    new_w, new_h, d2c_mask_size, d2c_mask_size,
                )
        except ImportError:
            logger.warning("rembg not installed, using raw image as mask")
            mask_3ch = np.array(image.convert("RGB"))

        # 2. Preprocess: resize + ImageNet normalize (D2C expects 224x224)
        img_array = mask_3ch.astype(np.float32) / 255.0
        mask_tensor = (
            torch.from_numpy(img_array)
            .permute(2, 0, 1)
            .unsqueeze(0)  # (1, 3, H, W)
        )

        preprocess = transforms.Compose([
            transforms.Resize(config.MESH_INPUT_SIZE, antialias=True),
            transforms.Normalize(
                mean=[0.485, 0.456, 0.406],
                std=[0.229, 0.224, 0.225],
            ),
        ])
        mask_tensor = preprocess(mask_tensor).to(self._device)

        # 3. Load shape vector (10D) — use default dress shape
        shape_path = config.D2C_DEFAULT_SHAPE
        if shape_path.exists():
            shape_np = np.load(str(shape_path))
        else:
            logger.warning("Default shape file not found, using zeros")
            shape_np = np.zeros(10, dtype=np.float32)
        shape_tensor = torch.tensor(shape_np, dtype=torch.float32).to(self._device)
        if shape_tensor.dim() == 1:
            shape_tensor = shape_tensor.unsqueeze(0)  # (1, 10)

        # 4. Encode to latent space
        with torch.no_grad():
            latent_codes = self._model(mask_tensor, shape_tensor)

        # 5. Define UDF function (closure over model + latent codes)
        model = self._model
        udf_max_dist = config.D2C_UDF_MAX_DIST

        def udf_func(c: torch.Tensor) -> torch.Tensor:
            coords_encoded = model.coords_encoder.encode(c.unsqueeze(0))
            ray_dirs = torch.zeros((c.size(0), c.size(1), 3), device=c.device)
            ray_dirs[..., -1] = -1
            sampled_features = model.G.sample_mixed(
                c.unsqueeze(0),
                ray_dirs,
                latent_codes,
                truncation_psi=1,
                noise_mode="const",
            )
            p = model.decoder(coords_encoded, sampled_features)
            p = torch.sigmoid(p)
            p = (1 - p) * udf_max_dist
            return p

        # 6. Generate mesh via meshudf marching cubes
        from meshudf.meshudf import get_mesh_from_udf  # type: ignore[import-not-found]

        logger.info(
            "Running meshudf mesh extraction (N=%d, max_dist=%f)",
            config.D2C_GRID_RESOLUTION,
            udf_max_dist,
        )
        # Note: no torch.no_grad() here — meshudf needs autograd for
        # gradient computation (sample_grads uses backward())
        verts_tensor, faces_tensor = get_mesh_from_udf(
            udf_func,
            coords_range=(-1, 1),
            max_dist=udf_max_dist,
            N=config.D2C_GRID_RESOLUTION,
            max_batch=2**10,
            differentiable=False,
        )

        verts_np = verts_tensor.detach().cpu().numpy()
        faces_np = faces_tensor.cpu().numpy()

        # 7. Post-process with Open3D smoothing
        try:
            import open3d as o3d  # type: ignore[import-untyped]

            o3d_mesh = o3d.geometry.TriangleMesh(
                vertices=o3d.utility.Vector3dVector(verts_np),
                triangles=o3d.utility.Vector3iVector(faces_np),
            )
            o3d_mesh = o3d_mesh.filter_smooth_simple(number_of_iterations=2)
            o3d_mesh.compute_vertex_normals()
            verts_np = np.asarray(o3d_mesh.vertices, dtype=np.float32)
            faces_np = np.asarray(o3d_mesh.triangles, dtype=np.int32)
            normals_np = np.asarray(o3d_mesh.vertex_normals, dtype=np.float32)
        except ImportError:
            logger.warning("open3d not installed, skipping mesh smoothing")
            normals_np = None

        # 8. Decimate if too many faces
        raw_mesh = trimesh.Trimesh(vertices=verts_np, faces=faces_np)
        if len(raw_mesh.faces) > config.MESH_TARGET_FACES:
            try:
                raw_mesh = raw_mesh.simplify_quadric_decimation(
                    face_count=config.MESH_TARGET_FACES,
                )
            except TypeError:
                # trimesh 4.x API: use percent-based reduction
                ratio = config.MESH_TARGET_FACES / len(raw_mesh.faces)
                raw_mesh = raw_mesh.simplify_quadric_decimation(
                    percent=ratio,
                )
            logger.info("Decimated mesh to %d faces", len(raw_mesh.faces))
            normals_np = np.array(raw_mesh.vertex_normals, dtype=np.float32)
            verts_np = np.array(raw_mesh.vertices, dtype=np.float32)
            faces_np = np.array(raw_mesh.faces, dtype=np.int32)

        # 9. Generate UV coordinates via planar projection
        uvs = self._compute_planar_uvs(verts_np)

        logger.info(
            "Design2Cloth conversion complete: %d verts, %d faces",
            len(verts_np),
            len(faces_np),
        )

        return MeshResult(
            vertices=verts_np,
            faces=faces_np,
            uvs=uvs,
            normals=normals_np,
        )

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

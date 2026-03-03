"""
Texture extraction from garment images.

Uses Fabric Diffusion to generate tileable PBR textures from a garment photo.
Falls back to simple UV projection if Fabric Diffusion is not available.
"""

from __future__ import annotations

import logging
import sys

import numpy as np
from PIL import Image

from .converter import MeshResult

logger = logging.getLogger(__name__)


class TextureResult:
    """PBR texture maps extracted from a garment image."""

    def __init__(
        self,
        diffuse: Image.Image,
        normal: Image.Image | None = None,
        roughness: Image.Image | None = None,
    ):
        self.diffuse = diffuse  # RGB diffuse/albedo map
        self.normal = normal  # Normal map (optional)
        self.roughness = roughness  # Roughness map (optional)


# Singleton pipeline to avoid reloading on every request
_fabric_pipeline: object | None = None


def extract_texture(
    garment_image: Image.Image,
    mesh: MeshResult,
    resolution: int = 1024,
) -> TextureResult:
    """
    Extract PBR textures from a garment photo and project onto mesh UVs.

    Pipeline:
    1. Try Fabric Diffusion for high-quality tileable texture
    2. Fallback: direct UV projection from the source image

    Args:
        garment_image: Original garment photo
        mesh: 3D mesh with UV coordinates
        resolution: Output texture resolution

    Returns:
        TextureResult with diffuse (and optionally normal/roughness) maps
    """
    # Try Fabric Diffusion first
    if _fabric_diffusion_available():
        try:
            return _fabric_diffusion_extract(garment_image, resolution)
        except Exception as e:
            logger.warning("Fabric Diffusion failed, using fallback: %s", e)

    # Fallback: simple UV projection
    return _simple_projection(garment_image, mesh, resolution)


def _fabric_diffusion_available() -> bool:
    """Check if Fabric Diffusion dependencies are installed."""
    try:
        import torch  # noqa: F401
        import diffusers  # noqa: F401

        from . import config

        return config.FABRIC_DIFFUSION_AVAILABLE
    except ImportError:
        return False


def _load_fabric_pipeline() -> object:
    """Load or return cached Fabric Diffusion pipeline."""
    global _fabric_pipeline
    if _fabric_pipeline is not None:
        return _fabric_pipeline

    import torch
    from diffusers import StableDiffusionImg2ImgPipeline  # type: ignore[import-untyped]

    from . import config

    # Add vendor repo to path for any custom modules
    fd_path = str(config.FABRIC_DIFFUSION_DIR)
    if fd_path not in sys.path:
        sys.path.insert(0, fd_path)

    logger.info("Loading Fabric Diffusion pipeline...")

    # Use Fabric Diffusion HuggingFace model (auto-downloads on first run)
    model_id = config.FABRIC_DIFFUSION_HF_TEXTURE
    logger.info("Loading Fabric Diffusion from HuggingFace: %s", model_id)

    dtype = torch.float16 if config.HALF_PRECISION and config.DEVICE == "cuda" else torch.float32
    try:
        pipe = StableDiffusionImg2ImgPipeline.from_pretrained(
            model_id,
            torch_dtype=dtype,
            safety_checker=None,
            requires_safety_checker=False,
        )
    except Exception as e:
        # Fallback to base SD 1.5 if Fabric Diffusion model fails to load
        logger.warning("Fabric Diffusion model failed (%s), falling back to SD 1.5", e)
        pipe = StableDiffusionImg2ImgPipeline.from_pretrained(
            "runwayml/stable-diffusion-v1-5",
            torch_dtype=dtype,
            safety_checker=None,
            requires_safety_checker=False,
        )
    pipe.to(config.DEVICE)

    # Memory optimization for 6GB VRAM (RTX 4050)
    if config.DEVICE == "cuda":
        try:
            pipe.enable_attention_slicing()
        except Exception:
            pass

    _fabric_pipeline = pipe
    logger.info("Fabric Diffusion pipeline loaded on %s", config.DEVICE)
    return pipe


def _fabric_diffusion_extract(
    garment_image: Image.Image,
    resolution: int,
) -> TextureResult:
    """
    Use Fabric Diffusion to generate tileable PBR texture from a garment photo.

    Pipeline:
    1. Crop garment region from image
    2. Run img2img diffusion with fabric-texture prompt → tileable diffuse
    3. Generate normal map via Sobel-based estimation from diffuse
    4. Generate roughness map from diffuse luminance
    """
    import torch

    from . import config

    logger.info("Running Fabric Diffusion texture extraction")

    pipe = _load_fabric_pipeline()

    # Prepare input: center-crop + resize to square
    img = garment_image.convert("RGB")
    # Center crop to square
    w, h = img.size
    side = min(w, h)
    left = (w - side) // 2
    top = (h - side) // 2
    img = img.crop((left, top, left + side, top + side))
    img = img.resize((512, 512), Image.LANCZOS)

    # Generate tileable fabric texture via img2img
    prompt = "seamless tileable fabric texture, high quality, 4k, PBR material"
    negative_prompt = "text, watermark, logo, person, face, low quality"

    with torch.no_grad():
        result = pipe(
            prompt=prompt,
            negative_prompt=negative_prompt,
            image=img,
            strength=0.6,  # Keep fabric appearance, add tileability
            guidance_scale=7.5,
            num_inference_steps=30,
        )

    diffuse = result.images[0].resize((resolution, resolution), Image.LANCZOS)

    # Generate normal map from diffuse using Sobel gradient estimation
    normal = _estimate_normal_map(diffuse, resolution)

    # Generate roughness map from diffuse luminance
    roughness = _estimate_roughness_map(diffuse, resolution)

    return TextureResult(diffuse=diffuse, normal=normal, roughness=roughness)


def _estimate_normal_map(diffuse: Image.Image, resolution: int) -> Image.Image:
    """Estimate a normal map from a diffuse texture using Sobel gradients."""
    gray = np.array(diffuse.convert("L"), dtype=np.float32) / 255.0

    # Sobel gradients
    # dx: horizontal gradient, dy: vertical gradient
    from scipy.ndimage import sobel

    dx = sobel(gray, axis=1)
    dy = sobel(gray, axis=0)

    # Construct normal map: (dx, dy, 1) normalized
    strength = 2.0  # Normal map intensity
    nx = -dx * strength
    ny = -dy * strength
    nz = np.ones_like(nx)

    # Normalize
    length = np.sqrt(nx**2 + ny**2 + nz**2)
    length[length == 0] = 1.0
    nx /= length
    ny /= length
    nz /= length

    # Convert from [-1,1] to [0,255]
    normal_data = np.stack(
        [
            ((nx + 1) * 0.5 * 255).astype(np.uint8),
            ((ny + 1) * 0.5 * 255).astype(np.uint8),
            ((nz + 1) * 0.5 * 255).astype(np.uint8),
        ],
        axis=2,
    )
    return Image.fromarray(normal_data).resize((resolution, resolution), Image.LANCZOS)


def _estimate_roughness_map(diffuse: Image.Image, resolution: int) -> Image.Image:
    """Estimate roughness from diffuse texture variance (high detail → lower roughness)."""
    gray = np.array(diffuse.convert("L"), dtype=np.float32) / 255.0

    from scipy.ndimage import uniform_filter

    # Local variance as proxy for surface detail
    mean = uniform_filter(gray, size=8)
    variance = uniform_filter((gray - mean) ** 2, size=8)

    # More variance → more detail → lower roughness (shinier)
    # Less variance → flat color → higher roughness (matte)
    roughness = 1.0 - np.clip(variance * 50, 0, 0.6)
    roughness = (roughness * 255).astype(np.uint8)

    return Image.fromarray(roughness, mode="L").resize(
        (resolution, resolution), Image.LANCZOS
    )


def _simple_projection(
    garment_image: Image.Image,
    mesh: MeshResult,
    resolution: int,
) -> TextureResult:
    """
    Simple UV projection: resize the garment image to the texture resolution.
    No special processing — just use the image directly as diffuse.
    """
    logger.info("Using simple projection for texture extraction")

    diffuse = garment_image.resize((resolution, resolution)).convert("RGB")

    return TextureResult(diffuse=diffuse)

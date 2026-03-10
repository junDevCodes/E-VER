# AR virtual try-on: achieving photorealistic naturalness in 2024–2025

**Photorealistic virtual try-on has split into two fundamentally different paradigms**, and understanding this fork is essential for any implementation decision. Real-time AR systems (Zero10, Snap, Kivisense) achieve interactivity through **3D garment rendering with cloth simulation**, while offline systems (Google Shopping, Walmart/Zeekit) achieve photorealism through **diffusion-based image generation**. No current system delivers both simultaneously. The gap is narrowing—SwiftTry runs 4.7× faster than prior video methods, CatVTON fits in <8GB VRAM, and Gaussian splatting enables real-time photorealistic garment rendering—but true real-time photorealistic 2D VTON at 10+ fps on a single consumer GPU remains **2–3 years away**. This report dissects the full technical landscape across all eight critical areas, identifying what works now and what's practical for webcam applications.

---

## 1. How commercial AR try-on pipelines actually work

Commercial virtual try-on systems diverge sharply in architecture based on whether they prioritize real-time interactivity or photorealistic output quality.

**Zero10** operates the most technically ambitious real-time pipeline. Their AR Mirror uses proprietary 3D body tracking to construct a body model in real-time, multi-class body-part segmentation for proper occlusion, and **3D cloth simulation to render garments at 4K resolution** on dedicated "supercomputer" hardware. Their mobile SDK (iOS) downloads CV models to-device, suggesting a hybrid edge/server architecture. Each garment requires conversion to a 3D asset, which limits scalability but enables physics-based fabric behavior. Clients include Coach, Tommy Hilfiger, and Nike.

**Google Shopping** takes the opposite approach with **TryOnDiffusion**, a diffusion model using a novel Parallel-UNet architecture. Two UNets process simultaneously—a person-UNet handling the clothing-agnostic body representation and a garment-UNet encoding the target garment. Garment warping happens **implicitly through cross-attention** rather than explicit geometric transformation, eliminating TPS warping artifacts entirely. The system was trained on 4 million paired samples and requires **256 DDPM denoising steps** at the base resolution, making it server-side and asynchronous only. Their 2024 extension, Fashion-VDM, adds video diffusion for temporal consistency across 64 frames.

**Zeekit (Walmart)** maps both body and garment into "thousands of segments" using dense correspondence, then synthesizes the dressed image via neural networks that handle fabric draping and shadow simulation. This is an **AI-based 2D synthesis** approach—not traditional 3D rendering—available across 270,000+ items. Processing is server-side and asynchronous.

**Kivisense** differentiates through **WebAR delivery**, running 3D PBR rendering with a physics engine directly in the browser without app installation. Their engine supports leather, canvas, suede, and PVC material simulation. **Snap AR** uses Lens Studio's 3D body tracking, cloth simulation with vertex-color-based pinning (white vertices bound to body, red vertices physics-simulated), and body mesh occluders for proper layering. Over **250 million people** engage with Snap AR daily.

The key architectural insight: every real-time commercial system uses **3D rendering**, not 2D image generation. Diffusion-based quality remains an offline-only proposition.

| System | Body estimation | Rendering | Processing | Real-time |
|--------|----------------|-----------|------------|-----------|
| Zero10 | 3D body tracking + pose | 3D cloth simulation, 4K | Dedicated hardware / on-device | Yes |
| Google Shopping | DensePose + human parsing | Parallel-UNet diffusion | Server-side | No (async) |
| Zeekit/Walmart | ML body mapping | Neural 2D synthesis | Server-side | No (async) |
| Kivisense | AI body tracking + physics | PBR 3D + WebGL | On-device (browser) | Yes |
| Snap AR | 3D body tracking | 3D cloth sim + occluders | On-device (mobile) | Yes |

---

## 2. Body-part segmentation makes or breaks the compositing illusion

The core challenge in AR garment compositing is separating the body into layers—head, neck, arms, hands must appear in front of the garment while the torso sits behind it. The choice of segmentation model determines whether this layering looks natural or produces visible artifacts.

**BodyPix** remains the most directly useful model for garment compositing because it segments **24 distinct body parts** including left/right arms (front/back), hands, torso (front/back), and face regions. Running on a MobileNet backbone via TensorFlow.js, it achieves **25 FPS on a 2018 MacBook Pro** and 21 FPS on iPhone X. However, boundary accuracy is "rough" by modern standards, and the project is now deprecated. Its 24-channel output tensor assigns each pixel an integer ID (0–23) for body part classification, plus confidence scores.

**MediaPipe Selfie Segmentation** is faster (90–165 FPS on desktop, 25–60 FPS on mobile) but provides only binary person-vs-background masks—**it cannot distinguish arms from torso**, making it insufficient alone for garment compositing. It powers Google Meet's background replacement.

**SCHP (Self-Correction for Human Parsing)** delivers the highest accuracy for offline VTON pipelines at **59.36% mIoU on LIP** with 20 semantic classes covering both body parts and clothing categories. Its ResNet-101 backbone with iterative self-correction produces excellent masks but runs at only **1–5 FPS on GPU**, relegating it to non-real-time applications. Most research VTON systems (CatVTON, OOTDiffusion) use SCHP or its derivatives for human parsing.

**SAM2** achieves ~44 FPS for general segmentation but requires per-object prompts each frame—not designed for multi-part body parsing. **DeepLabV3+** with a MobileNetV2 backbone hits 20–40 FPS on GPU and can be fine-tuned on human parsing datasets, offering a practical middle ground. The most promising new entrant is a **2025 lightweight transformer-based parser** achieving 64.44% mIoU on LIP while running on a Raspberry Pi 4.

The commercial compositing pipeline uses these masks in a specific layer ordering: background → garment → visible skin regions → foreground occluders (hair, hands, accessories). The compositing formula is essentially:

```
final = background × (1 - person_mask) + garment × garment_mask × (1 - foreground_mask) 
        + body_skin × skin_visible_mask + foreground × foreground_mask
```

For real-time webcam applications, the recommended stack is BodyPix or a custom lightweight model for 24-part segmentation at 20+ FPS, with **RVM (Robust Video Matting)** running in parallel for hair alpha channels at **HD 104 FPS on a GTX 1080 Ti**.

---

## 3. 2D warping approaches are photorealistic but far too slow for real-time

Image-based virtual try-on has evolved through three generations: TPS warping + GANs, flow-based warping + GANs, and now implicit warping via diffusion models. Each generation dramatically improved quality while increasing computational cost.

**TPS (Thin Plate Spline) warping**, used in VITON-HD (CVPR 2021), predicts control points on a 5×5 grid to deform the garment image. VITON-HD achieved **SSIM=0.895 and FID=11.74** at 1024×768—the first method at this resolution—with inference around 0.6–1 second per image on a V100. Its ALIAS normalization cleverly removes misleading information from misaligned warped regions. But TPS warping fundamentally struggles with complex poses and large deformations.

**HR-VITON** (ECCV 2022) unified warping and segmentation into a single condition generator with flow-based dense prediction, enabling information exchange between the two tasks. This eliminated the "pixel-squeezing artifacts" that plagued separate warping+segmentation pipelines.

The **diffusion revolution** beginning in 2023–2024 eliminated explicit warping entirely. **IDM-VTON** (ECCV 2024) uses dual SDXL UNets with IP-Adapter integration, achieving the best LPIPS and **FID of 5.76** on VITON-HD through implicit garment deformation via cross-attention. **OOTDiffusion** (AAAI 2025) introduced "outfitting fusion" in self-attention layers across two parallel UNets. **CatVTON** (ICLR 2025) achieves **FID=5.43** with the simplest architecture—spatial concatenation of garment and person images along the width dimension, requiring only **49.57M trainable parameters** and <8GB VRAM.

The critical question of real-time feasibility has a definitive answer: **no current photorealistic VTON model achieves 10+ FPS on a consumer GPU**. CatVTON, the lightest diffusion model, takes ~8–15 seconds per image on an RTX 4090 (≈0.1 FPS). Even the older GAN-based VITON-HD needs ~0.6–1.5 seconds total pipeline time (≈1 FPS) when including pose estimation, parsing, warping, and generation. The fundamental bottleneck is iterative denoising—diffusion models require 20–50 steps minimum for quality output.

Emerging acceleration paths include **EfficientVITON** (72.4% inference time reduction via non-uniform timestep sampling), **LiteMP-VTON** (knowledge-distilled Stable Diffusion), and consistency distillation to reduce denoising to 1–4 steps. The most practical near-term solution for real-time applications is a **keyframe-propagation hybrid**: run full diffusion inference on keyframes every 1–2 seconds, then use optical flow warping to propagate garment appearance to intermediate frames, achieving apparent 15–30 FPS with keyframe updates at 0.5–1 Hz.

---

## 4. Temporal consistency separates demo videos from usable products

Frame-to-frame stability is the single biggest gap between image-based VTON research and deployable video try-on. Running even a perfect image model frame-by-frame produces flickering from stochastic diffusion noise, garment "swimming" from frame-to-frame misalignment, and boundary jittering from noisy per-frame pose estimation.

The research community has attacked this from multiple angles. **ClothFormer** (CVPR 2022) pioneered video VTON with ridge regression smoothing of dense flow sequences and optical flow correction for spatiotemporal garment consistency, but at only 256×192 resolution. **WildVidFit** (ECCV 2024) achieved temporal coherence without any video training data by using gradient-based guidance from pre-trained VideoMAE and DINO-V2 models during diffusion sampling—a training-free approach.

**ViViD** (2024) introduced the largest video VTON dataset (9,700 paired garment-video samples, 1.2M frames) and used temporal attention modules inserted into the Stable Diffusion UNet with image-video joint training. **SwiftTry** (AAAI 2025) achieved a **4.7× speedup** over ViViD through ShiftCaching—storing intermediate UNet features and performing partial computation on skipped chunks using cached features from previous denoising steps.

The most significant result comes from **DPIDM** (CVPR 2025), which achieved **VFID=0.506 on VVT**—a 60.5% improvement over prior state-of-the-art—through hierarchical pose-aware attention: spatial attention for intra-frame human-garment interaction, temporal-shift attention for adjacent frame feature sharing, and temporal attention for long-range pose dynamics, all regularized by a temporal attention consistency loss.

**Google's Fashion-VDM** (SIGGRAPH Asia 2024) demonstrated the most ambitious approach: a single-network video diffusion model generating **64 temporally consistent frames at 512px** in one pass, trained progressively from 1→8→16→32→64 frames with split classifier-free guidance for independent person/garment control.

For practical real-time applications, proven techniques include:

- **Kalman filtering** on pose keypoints and bounding boxes (used by Tunnel Try-on)
- **Exponential moving average** on warping parameters across frames
- **3D mask smoothing** via temporal morphological operations (CatV2TON)
- **One-euro filtering** on landmark coordinates to reduce jitter
- **Attention caching** to reuse high-level features across denoising steps (SwiftTry)

Commercial real-time systems (Zero10, Snap) sidestep this problem entirely through **3D mesh tracking**, which is inherently temporally stable—a tracked 3D body mesh produces smooth transformations by design, and physics-based cloth simulation maintains garment coherence naturally.

---

## 5. Five factors determine whether virtual garments look worn or pasted on

Perceptual research and production experience consistently identify five visual cues that separate convincing try-on from the "floating sticker" effect. Their impact ranking, supported by user studies and quality assessment literature, is not equal.

**Occlusion handling ranks highest** for perceived realism. When a garment renders on top of arms that should be in front of it, the illusion breaks instantly and completely. This is a binary failure—correct occlusion is invisible, but incorrect occlusion is immediately obvious. The VTONQA quality assessment dataset (2025, evaluating 8,132 images from 11 VTON models with 24,396 human ratings) uses "body compatibility" as a primary evaluation dimension, reflecting this criticality. Snap addresses this with Body Mesh occluders; Zero10 uses multi-class segmentation; research methods like DA-VITON (Nature, 2025) incorporate **depth maps** to provide spatial awareness for occlusion resolution.

**Body contour conformity ranks second**. Without garment deformation following the body's 3D surface, clothing appears as a flat 2D overlay rather than a draped 3D object. Santesteban et al. (Eurographics 2019) separated global garment fit (body shape) from local wrinkles (pose dynamics) using RNNs, achieving **250 FPS** for learning-based clothing animation. DensePose provides the dense body correspondence needed for accurate conformity, though it becomes unreliable with loose-fitting garments.

**Fabric fold response ranks third**. Google's Ipsos survey (n=1,614) found that **over half of online shoppers** were disappointed by how clothing materials fold on the body. DeepWrinkles (ECCV 2018) combined statistical PCA models from 3D scans with conditional adversarial networks for fine wrinkle detail. Zero10 uses real-time cloth simulation; Snap uses physics-based simulation with vertex-color pinning for selective dynamics.

**Garment boundary blending ranks fourth**—"unnatural edges" are frequently cited as the distinguishing artifact between realistic and unrealistic results. Diffusion models handle this implicitly by generating smooth transitions during denoising, while AR systems require explicit alpha matting or feathered blending.

**Lighting and shadow consistency provides the final polish**. Diffusion models trained on real photographs inherently capture natural lighting. For 3D rendering approaches, PBR materials with environment estimation produce adequate results. The cumulative effect of lighting mismatch creates an uncanny quality even when geometry is otherwise correct.

---

## 6. Lightweight body estimation works surprisingly well without SMPL

Full SMPL inference (6,890 vertices, 10 shape + 72 pose parameters) is overkill for many AR try-on applications. Lightweight alternatives can estimate body dimensions at **30 FPS on mobile** with practical accuracy.

**From 2D pose landmarks alone**, linear measurements (shoulder width, torso length, arm length) are directly computable as pixel distances between keypoints, scaled to metric units via a known height input. MediaPipe Pose provides 33 landmarks at 30–45 FPS on mobile; MoveNet Lightning runs in **6ms per frame**. A 2025 empirical study (arXiv 2601.01639) systematically compared approaches and found that pure pose-based regression achieves **±1–3 cm accuracy for linear measurements** but struggles with circumferential measurements (chest, waist, hip) because these require depth information. Adding silhouette contour analysis improves circumferential estimates to **±3–5 cm**.

Commercial mobile apps validate this approach at scale. **3DLOOK** uses 2 RGB photos (front + side) plus height/weight inputs to produce 80+ body measurements with claimed **96–97% accuracy** in <45 seconds, validated by IEEE research as matching human tailors. Their pipeline combines neural network probability maps with proprietary statistical modeling and 3D matching. **MySizeID** uniquely uses smartphone IMU sensors (gyroscope, accelerometer) rather than camera-based approaches.

For applications needing a parametric body model, **STAR** (ECCV 2020) provides a drop-in SMPL replacement with **only 20% of SMPL's parameters** due to sparse, spatially local corrective blend shapes. It achieves better generalization through training on 10,000+ additional scans. The **A2B model** (2024) bridges simple measurements and full mesh models by converting anthropometric measurements to SMPL-X body shape parameters, lowering MPJPE by **>30mm versus state-of-the-art**.

The practical mobile pipeline is: MediaPipe/MoveNet landmarks + lightweight segmentation (for silhouette) + trained regression MLP → body dimensions at 30 FPS. The regression MLP itself runs at >100 FPS since it's trivial computation once landmarks are available. Bojanić et al. (ECCV 2024 Workshop) demonstrated that **11 body measurements can be estimated from 70 sparse 3D landmarks** with accuracy comparable to dense geometry methods.

---

## 7. Hybrid 3D rendering plus 2D refinement is the most promising real-time path

The most viable architecture for real-time photorealistic try-on combines fast 3D garment rendering with learned 2D post-processing to bridge the synthetic-to-real gap.

**Gaussian splatting has transformed garment rendering.** Gaussian Garments (2024) uses a four-stage pipeline: mesh reconstruction → geometry registration → Gaussian appearance optimization → GNN-based simulation fine-tuning, achieving photorealistic garment appearance with disentangled albedo and view-dependent effects at **real-time frame rates** (30–100+ FPS). Animatable Gaussians (CVPR 2024) uses template-guided 2D Gaussian maps with StyleGAN-based CNNs for pose-dependent appearance. These methods render orders of magnitude faster than NeRF while approaching similar visual quality.

**Differentiable rendering frameworks** provide the computational backbone. **Nvdiffrast** (NVIDIA, ACM TOG 2020) offers high-performance rasterization, interpolation, texturing, and antialiasing primitives—significantly faster than PyTorch3D's soft rasterizer. **PyTorch3D** (Meta) provides modular differentiable rendering with heterogeneous batching. Both enable gradient-based optimization of garment appearance against real-scene targets.

**Image harmonization closes the lighting gap.** After compositing a 3D-rendered garment over the camera feed, harmonization networks adjust the garment's appearance to match scene lighting and color. **AICT** (NeurIPS 2024) achieves state-of-the-art on full-resolution iHarmony4 through adaptive-interval color transformations. **DiffHarmony** (2024) uses latent diffusion for superior results. For real-time applications, LUT-based or single-pass CNN harmonization at reduced resolution achieves ~10–20ms on GPU.

**Neural Gaffer** (NeurIPS 2024) estimates environment lighting from a single image for garment relighting. For real-time use, simplified spherical harmonics-based environment estimation provides adequate results. **Screen-space ambient occlusion** computed from the garment mesh's depth buffer adds critical contact shadows between garment and body in 1–3ms.

The deferred neural rendering paradigm (Thies et al., ACM TOG 2019) pioneered the concept of rendering learned "neural textures" on 3D mesh proxies, then decoding to photorealistic output via a CNN. This approach works with imperfect geometry and is directly applicable to garment compositing.

A complete real-time hybrid pipeline breaks down as:

| Stage | Latency | Status |
|-------|---------|--------|
| Pose estimation (MediaPipe) | 3–6 ms | Production-ready |
| Body segmentation | 3–5 ms | Production-ready |
| 3D garment mesh update | 2–5 ms | Feasible |
| 3DGS / Nvdiffrast rendering | 2–8 ms | Production-ready |
| Lightweight harmonization | 10–20 ms | Bottleneck; needs compression |
| Compositing + SSAO | 1–3 ms | Production-ready |
| **Total** | **21–47 ms** | **Achievable on desktop GPU** |

Desktop at 30 FPS is achievable today. Mobile at 15–20 FPS requires aggressive harmonization model compression, with Apple Neural Engine and Qualcomm Hexagon DSP as acceleration targets.

---

## 8. Garment boundary handling eliminates the "cutout sticker" artifact

The "cutout sticker" artifact—the most common visual failure in virtual try-on—results from applying hard binary segmentation masks directly to compositing. Pixels are either 100% garment or 100% skin, with no transition zone. Five techniques address this at increasing quality and computational cost.

**Gaussian edge feathering** is the simplest approach: apply a 3–15 pixel Gaussian blur to the binary mask edge, creating soft alpha transitions. This runs in **<1ms on GPU** and is sufficient for quick prototypes. MediaPipe and BodyPix provide built-in `edgeBlurAmount` parameters. The weakness is uniform blur that doesn't adapt to image content.

**Laplacian pyramid blending** (Burt & Adelson, 1983) decomposes both images into multi-resolution pyramids, blending at each level with level-appropriate radius. Fine details blend locally while low frequencies blend over wider areas. At 2–3 pyramid levels, this achieves high quality in **~2ms on GPU** while preserving fabric texture detail near edges.

**Trimap-based neural matting** delivers the highest boundary quality. The pipeline: erode the binary mask 5–15 pixels for definite foreground, dilate 5–15 pixels for definite background, and pass the unknown-region trimap to a matting network. **ViTMatte** (Information Fusion 2024) achieves state-of-the-art on Composition-1k using a ViT backbone with a lightweight Detail Capture Module (<3M parameters), though it requires trimap input and runs at only 2–5 FPS. **RVM (Robust Video Matting)** from ByteDance is the practical choice for video: trimap-free, recurrent architecture exploiting temporal coherence, achieving **4K at 76 FPS and HD at 104 FPS** on a GTX 1080 Ti with a MobileNetV3 backbone. Available in PyTorch, ONNX, TensorFlow, TensorFlow.js, and CoreML.

**MODNet** (AAAI 2022) offers trimap-free matting in a **7MB model** processing 2K images in real-time, decomposing matting into semantic estimation, detail prediction, and fusion. It's designed for portrait matting but can be applied to garment-skin transitions.

**Poisson blending** (Pérez et al., SIGGRAPH 2003) solves the Poisson equation in the gradient domain to ensure seamless color and lighting transitions at boundaries. OpenCV's `cv2.seamlessClone()` implements this, and GPU-accelerated versions achieve real-time performance. This is particularly effective for garment insertion where lighting must match between synthetic garment and real skin.

Modern diffusion-based VTON methods handle boundaries implicitly. **CatVTON** generates garment and body together in latent space rather than compositing them after the fact, producing natural transitions by construction. **DualFit** (2025) explicitly models boundary regions with Dynamic Gradient Truncation that adapts based on whether the garment is tucked-in or tucked-out. These approaches eliminate boundary artifacts at the generation stage rather than fixing them in post-processing.

For real-time webcam applications, the recommended boundary stack is: BodyPix or custom model for body-part masks → temporal EMA smoothing on mask boundaries across frames → 5–8 pixel Gaussian feathering via GPU fragment shader → RVM running in parallel for hair alpha compositing over the garment collar. This achieves clean, natural boundaries at 20+ FPS on a desktop GPU.

---

## Conclusion: practical paths forward for real-time webcam try-on

The state of the art reveals a clear tradeoff curve. **Photorealistic quality** (CatVTON FID=5.43, IDM-VTON FID=5.76) requires diffusion-based generation at 8–35 seconds per frame—unsuitable for real-time. **Real-time interactivity** (30 FPS) requires 3D rendering pipelines (Zero10, Snap) that need pre-built 3D garment assets and sacrifice some photorealistic texture fidelity.

Three practical architectures are viable for webcam applications today. First, the **3D rendering approach** (Zero10/Snap model): 3D body tracking + cloth simulation + PBR rendering, achieving real-time 4K but requiring manual 3D garment asset creation per item. Second, the **hybrid 3D+2D approach**: render 3D garment meshes or Gaussian splats, then apply lightweight harmonization CNNs—achievable at 20–30 FPS on desktop with a total pipeline latency of 21–47ms. Third, the **keyframe-propagation approach**: run full diffusion inference on keyframes every 1–2 seconds, propagate to intermediate frames via optical flow with temporal smoothing, achieving apparent 15–30 FPS.

The most transformative near-term development will be **consistency-distilled diffusion models** reducing denoising to 1–4 steps. No VTON-specific distilled model exists yet, but the technique has been proven for text-to-image generation. When this arrives—likely within 12–18 months—photorealistic 2D VTON at 5–10 FPS on consumer GPUs becomes plausible, potentially closing the quality-speed gap that currently defines the field.
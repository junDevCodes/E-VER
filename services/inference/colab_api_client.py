"""
Colab Hunyuan3D-2.1 API Client

Sends preprocessed garment image to Colab Gradio server,
receives OBJ mesh back. Replaces local test_hunyuan3d.py inference.

Usage:
    python colab_api_client.py <image_path> <colab_url> [--steps 30] [--octree 380]

Example:
    python colab_api_client.py test_output/preprocess/image_clean.png https://xxxxx.gradio.live
"""

import argparse
import os
import shutil
import sys
import time


def generate_mesh(image_path: str, colab_url: str, steps: int = 30,
                  octree_res: int = 380, guidance: float = 7.5,
                  seed: int = 42, output_dir: str = 'test_output/mesh') -> str:
    """Call Colab Gradio API to generate 3D mesh from image.

    Returns path to downloaded OBJ file.
    """
    try:
        from gradio_client import Client
    except ImportError:
        print('Installing gradio_client...')
        os.system(f'{sys.executable} -m pip install -q gradio_client')
        from gradio_client import Client

    print(f'Connecting to Colab: {colab_url}')
    client = Client(colab_url)

    print(f'Uploading: {image_path}')
    print(f'Params: steps={steps}, octree={octree_res}, guidance={guidance}, seed={seed}')

    t0 = time.time()
    result = client.predict(
        image_path,     # Garment image
        steps,          # Inference steps
        octree_res,     # Octree resolution
        guidance,       # Guidance scale
        seed,           # Seed
        api_name='/predict',
    )
    elapsed = time.time() - t0

    # result is (file_path, stats_text)
    obj_path, stats = result
    print(f'Stats: {stats}')
    print(f'Round-trip: {elapsed:.1f}s')

    # Copy to output directory
    os.makedirs(output_dir, exist_ok=True)
    stem = os.path.splitext(os.path.basename(image_path))[0]
    dest = os.path.join(output_dir, f'hunyuan3d_{stem}.obj')
    shutil.copy2(obj_path, dest)
    print(f'Saved: {dest}')

    return dest


def main():
    parser = argparse.ArgumentParser(description='Colab Hunyuan3D-2.1 API Client')
    parser.add_argument('image', help='Path to preprocessed garment image')
    parser.add_argument('url', help='Colab Gradio public URL (https://xxxxx.gradio.live)')
    parser.add_argument('--steps', type=int, default=30, help='Inference steps (default: 30)')
    parser.add_argument('--octree', type=int, default=380, help='Octree resolution (default: 380)')
    parser.add_argument('--guidance', type=float, default=7.5, help='Guidance scale (default: 7.5)')
    parser.add_argument('--seed', type=int, default=42, help='Random seed (default: 42)')
    parser.add_argument('--output-dir', default='test_output/mesh', help='Output directory')
    args = parser.parse_args()

    if not os.path.exists(args.image):
        print(f'Error: {args.image} not found')
        sys.exit(1)

    generate_mesh(
        image_path=args.image,
        colab_url=args.url,
        steps=args.steps,
        octree_res=args.octree,
        guidance=args.guidance,
        seed=args.seed,
        output_dir=args.output_dir,
    )


if __name__ == '__main__':
    main()

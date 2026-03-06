# AR-VTON Project Memory

## Project Overview
- AR 가상 피팅 프로토타입: 웹캠 + 3D 의류 오버레이
- 프론트엔드: Vite + React + Three.js (apps/web/)
- 백엔드: FastAPI + WSL2 Python (services/inference/)
- 활성 작업 문서: `dev/active/pose-garment-overlay/`

## WSL2 환경 (중요!)
- Ubuntu-22.04, 사용자 `kmw1638`
- venv: `/home/kmw1638/ar-vton-venv` (Python 3.10, torch 2.7.1+cu118)
- **절대 Windows 마운트에 venv 만들지 말 것** — 실패함
- Git Bash에서 WSL 실행: `MSYS_NO_PATHCONV=1 wsl -d Ubuntu-22.04 -u kmw1638 bash << 'WSLEOF' ... WSLEOF`
- Blender 3.0.1: `/usr/bin/blender`
- GPU: RTX 4050 Laptop 6GB

## Colab 환경 (Session 15~)
- GPU: RTX PRO 6000 Blackwell 94GB, CUDA 13.0, PyTorch 2.10+cu128
- `hy3dgen`: `pip install git+Hunyuan3D-2.git` (base repo에서 설치)
- **use_safetensors=False** 필수 (2.1 모델은 .ckpt만 존재)
- **total_memory** 사용 (PyTorch 2.10에서 total_mem 없음)
- 2mv image dict: `{'front': img, 'back': img, 'left': img, 'right': img}`
- **rembg 배경 제거 필수** — 안 하면 배경이 네모판 형상으로 생성
- 2mv는 text prompt 미지원 (__call__에 prompt 파라미터 없음)
- 노트북: `services/inference/colab_hunyuan3d_21.ipynb`

## Hunyuan3D 모델 크기 (중요! 착각 주의)
- **2mini-Turbo: 0.6B** (로컬용)
- **2mv: 1.1B** (멀티뷰, 작은 모델!)
- **2.1: 3.3B shape + 2B texture** (가장 큼, 단일뷰 only)
- 2.1은 멀티뷰 미지원 (GitHub issue #143)
- 3.3B+멀티뷰 조합은 현재 존재하지 않음
- LATTICE 10B: 미공개, UltraShape: Colab 2026 호환 안됨

## 3D 파이프라인
1. `preprocess_garment.py` — rembg + 로고 인페인팅
2. ~~`test_hunyuan3d.py`~~ → `colab_api_client.py` (Colab Gradio API 호출)
3. `inflate_mesh.py` — 메시 팽창 후처리 (품질 불만족 → 2mv가 대안)
4. `test_composite_texture.py` — xatlas UV + PBR + 로고 projection
5. `blender_rig_tpose.py` — bbox 기반 T-pose 뼈 자동 배치 + bone heat

## 메시 depth 비교 (핵심!)
- mini-Turbo 단일뷰: 5% (종이)
- 2.1 단일뷰: 11% (납작)
- 2mv front-only: 18.8% (불룩+아티팩트)
- 2mv front+back (no rembg): 문어전병 (배경이 형상화)
- 2mv + rembg + 4뷰: 테스트 예정 (목표 25-35%)
- inflate_mesh.py: 15-30% (사용자 품질 불만족)
- octree/steps 올리면 오히려 depth 감소 (모델이 보수적으로 변함)

## 핵심 문제 & 해결
- **납작한 메시**: 단일뷰 근본 한계 → 2mv 멀티뷰가 해결책
- **Solidify 실패**: 법선 불일치 → 정점 폭발. inflate_mesh.py가 대안
- **bone heat 실패**: 메시 disconnected → remove_doubles 필수
- **TRELLIS.2**: 최유력 대안. 4B, PBR, 품질 최고. **로컬 4070 Super 12GB에서 설치 예정**
- **TRELLIS.2 설치**: `./setup.sh`, conda, CUDA 12.4, PyTorch 2.6, WSL2 동작 확인됨
- **TRELLIS.2 속도**: H100에서 1024³=17초, 4070 Super에서 ~60-90초 예상
- **Colab deps 충돌 심각**: PyTorch 2.10/transformers 5.0과 대부분의 3D 모델 비호환
- **Dream-Pro 류 HF Space**: 모델 동일, SaaS 래퍼일 뿐 (낚시)
- **확인 안 하고 말하지 말 것**: 소스코드 직접 확인 후 답변

## 사용자 선호
- 한국어로 대화
- 질문하지 말고 바로 실행 ("일단 해봐")
- 빠르게 진행, 중간 확인 최소화
- 대량 의류 3D 모델 사전 생성 목적 (실시간 아님)

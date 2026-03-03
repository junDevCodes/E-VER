# Tasks: 3D Mesh AR VTON (P0 + P1 + P0.5)

## 다음 할 일
> **converter.py를 실제 Design2Cloth API에 맞게 수정 → meshudf Cython 빌드 → E2E 테스트**
> 다른 PC에서 WSL2 재설치 + 테스트 예정

### 다른 PC 설치 시 필요한 것
1. WSL2 Ubuntu 22.04 설치
2. `sudo apt-get install -y build-essential python3.10-dev` (meshudf Cython 빌드용)
3. `./setup_laptop.sh` 실행
4. `cd vendor/design2cloth/meshudf && python setup.py build_ext --inplace` (Cython 빌드)
5. converter.py 수정 후 `uvicorn main:app --host 0.0.0.0 --port 8000`

---

## 4050 랩탑 환경 설정 ✅ (세션 7 완료)
- [x] WSL2 Ubuntu 22.04 설치
- [x] `./setup_laptop.sh` 실행 — 7단계 모두 성공
- [x] PyTorch 2.7.1+cu118 설치, CUDA available: True 확인
- [x] Design2Cloth 클론 + checkpoint 450MB 다운로드
- [x] Fabric Diffusion 클론 + HuggingFace 모델 캐시
- [x] `python-multipart` 추가 설치 + requirements.txt 반영
- [x] `uvicorn main:app --host 0.0.0.0 --port 8000` → `/health` OK 확인
- [ ] ⚠️ `build-essential` + `python3.10-dev` 미설치 (sudo 패스워드 필요)
- [ ] ⚠️ meshudf Cython 확장 미빌드

## converter.py 수정 필요 (세션 7 발견)
- [ ] `from models.network import MeshUDFNet` → `from models.D2C_Model import Design2Cloth_Model`
- [ ] 모델 초기화: `Design2Cloth_Model(ckpt, latent_size=64)` — ckpt dict를 생성자에 전달
- [ ] 추론 플로우: mask 전처리(224px, ImageNet normalize) + shape(1,10) → `model(mask, shape)` → latent codes
- [ ] UDF 함수 정의: latent codes + model.G + model.decoder + model.coords_encoder 조합
- [ ] 메시 추출: `meshudf.get_mesh_from_udf(udf_func, coords_range=(-1,1), max_dist=0.05, N=512)`
- [ ] smoothing: trimesh로 대체 (open3d 불필요)
- [ ] setup_laptop.sh에 `build-essential`, `python3.10-dev`, meshudf 빌드 단계 추가

---

## AR 3D 파이프라인 구현 ✅ (세션 6 완료)

### 백엔드 — RTX 4050 랩탑 (WSL2)
- [x] `config.py` — vendor dir, Fabric Diffusion config, `_detect_device()` auto GPU
- [x] `converter.py` — Design2Cloth 추론 연결 (API 불일치 → 수정 필요)
- [x] `texture_extractor.py` — Fabric Diffusion SD 1.5 img2img → PBR
- [x] `main.py` — CORS `["*"]`, `_log_network_info()` startup event
- [x] `requirements.txt` — ML 의존성 활성화
- [x] `setup_laptop.sh` — WSL2 원클릭 설치

### 프론트엔드
- [x] `vite.config.ts` — `VITE_BACKEND_URL` env var → proxy target
- [x] `.env.local.example` — 환경변수 템플릿
- [x] `arStore.ts` — vrmUrl 기본값 복원
- [x] `npm run build` 통과 ✅

---

## 이전 세션 완료 항목 (접기)

### 런타임 수정 1차 ✅ (세션 5)
- [x] PoseDriver, GarmentMesh3D, TryOnView 등 수정

### Phase 0~11 코드 구현 ✅ (세션 1~4)
- [x] 전체 프론트엔드/백엔드 코드 구현

### 미착수
- [ ] Phase 11: 천 물리 (three-simplecloth + WebGPU)
- [ ] VRM 에셋 확보 (VRoid Hub)
- [ ] E2E 통합 테스트

# Tasks: 3D Mesh AR VTON (P0 + P1 + P0.5)

## 다음 할 일
> **4050 랩탑에서 setup_laptop.sh 실행 → 모델 다운로드 → E2E 테스트**
> VRM 모델도 VRoid Hub에서 다운로드 → `apps/web/public/models/avatar.vrm`에 배치

---

## AR 3D 파이프라인 구현 ✅ (세션 6 완료)

### 백엔드 — RTX 4050 랩탑 (WSL2)
- [x] `config.py` — vendor dir, Fabric Diffusion config, `_detect_device()` auto GPU
- [x] `converter.py` — Design2Cloth 실제 추론 연결 (MeshUDF → marching cubes → smoothing)
- [x] `texture_extractor.py` — Fabric Diffusion SD 1.5 img2img → PBR (diffuse, normal, roughness)
- [x] `main.py` — CORS `["*"]`, `_log_network_info()` startup event
- [x] `requirements.txt` — ML 의존성 활성화 (torch, diffusers, trimesh 등)
- [x] `setup_laptop.sh` — WSL2 원클릭 설치 (uv, PyTorch CUDA 11.8, D2C+FD clone)

### 프론트엔드 — 이 PC
- [x] `vite.config.ts` — `VITE_BACKEND_URL` env var → proxy target (http+ws)
- [x] `.env.local.example` — 환경변수 템플릿
- [x] `arStore.ts` — vrmUrl 기본값 `"/models/avatar.vrm"` 복원
- [x] `public/models/.gitkeep` — VRM 모델 배치 디렉토리
- [x] `npm run build` 통과 ✅

---

## 런타임 수정 1차 ✅ (세션 5 완료)
- [x] `ar/PoseDriver.tsx` 신규 — 포즈 감지를 VRM에서 분리
- [x] `ar/GarmentMesh3D.tsx` 신규 — 3D 토르소 메시 (임시 폴백)
- [x] `ar/GarmentOverlay2D.tsx` 신규 — 2D 오버레이 (유저 거부, 폐기 예정)
- [x] `lib/torsoMesh.ts` 신규 — 12x16 그리드 메시 빌더
- [x] `TryOnView.tsx` 수정 — PoseDriver + GarmentMesh3D 오케스트레이션
- [x] `ar/VRMAvatar.tsx` 수정 — 포즈 감지 제거, poseResultRef만 받음
- [x] `ar/WebcamBackground.tsx` 수정 — lazy texture + 미러 수정
- [x] `ar/GarmentModel.tsx` 수정 — DEFAULT_VRM_URL 제거
- [x] `useGarmentConverter.ts` 수정 — 이미지 즉시 done, 백엔드 optional
- [x] `ar/PoseLandmarkVisualizer.tsx` 수정 — LANDMARK_DEPTH 스케일링
- [x] `npm run build && npm run lint` 통과

---

## Phase 0~11 코드 구현 ✅ (이전 세션 완료)

### Phase 0: 기반 구축 ✅
- [x] npm 의존성 설치
- [x] types.ts, arStore.ts, lib 유틸 (emaFilter, coordinateTransform, boneMap, gpuDetect)

### Phase 1: MediaPipe 포즈 추정 ✅
- [x] usePoseEstimation.ts (Heavy, GPU, EMA)

### Phase 2: R3F 씬 기반 ✅
- [x] ARScene.tsx, WebcamBackground.tsx, TryOnView.tsx 리팩터

### Phase 3: VRM 아바타 + 본 드라이빙 ✅ (코드만)
- [x] useVRM.ts, useBoneMapping.ts, VRMAvatar.tsx
- [ ] VRM 에셋 확보 — VRoid Hub에서 다운로드 필요
- [ ] 좌표 정렬 튜닝 — VRM 로드 후

### Phase 4: 의류 SkinnedMesh 바인딩 ✅ (코드만)
- [x] useGarmentBinding.ts, GarmentModel.tsx
- [ ] 테스트 의류 GLB — 백엔드 연결 후

### Phase 5: Python 백엔드 ✅
- [x] converter.py, texture_extractor.py, auto_rigger.py, glb_exporter.py, main.py
- [x] Design2Cloth 실제 추론 연결
- [x] Fabric Diffusion 실제 텍스처 추출

### Phase 6~10 ✅
- [x] useGarmentConverter.ts, App.tsx, DebugOverlay, PoseLandmarkVisualizer
- [x] wrinkleBlend.ts, WrinkleMaterial.tsx
- [x] useGpuTier.ts, gpuDetect.ts

### Phase 11 (P0.5): 천 물리 — 미착수
- [ ] three-simplecloth 설치 + WebGPU 전환

---

## 남은 작업 (환경 설정 + 에셋 + E2E)

### 4050 랩탑 환경 설정
- [ ] WSL2 Ubuntu 22.04 설치 (이미 있으면 스킵)
- [ ] `./setup_laptop.sh` 실행
- [ ] Design2Cloth checkpoint 수동 다운로드 → `models/design2cloth/checkpoint.pth`
- [ ] Windows 방화벽 포트 8000 허용
- [ ] `uvicorn main:app --host 0.0.0.0 --port 8000` 실행
- [ ] `curl http://localhost:8000/health` → `{"status": "ok"}` 확인

### 프론트엔드 에셋 + 연결
- [ ] VRoid Hub에서 VRM 다운로드 → `apps/web/public/models/avatar.vrm`
- [ ] `apps/web/.env.local` 생성 → `VITE_BACKEND_URL=http://<랩탑IP>:8000`
- [ ] `npm run dev` → 브라우저 열기

### E2E 통합 테스트
- [ ] 웹캠 승인 → 카메라 피드 표시
- [ ] "Upload Garment" → 의류 사진 선택
- [ ] `POST /api/convert-garment` → GLB 반환
- [ ] 3D 의류가 카메라 피드 위에 렌더링
- [ ] 몸 움직이면 의류가 포즈 따라 변형
- [ ] 30fps 이상 유지 확인

### 클린업
- [ ] `GarmentOverlay2D.tsx` 삭제 (유저 거부, 불필요)
- [ ] `GarmentMesh3D.tsx` + `torsoMesh.ts` — Design2Cloth GLB로 대체 후 삭제 여부 결정
- [ ] 커밋

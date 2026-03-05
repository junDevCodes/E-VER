# Tasks: Pose-Garment Overlay

## Completed
- [x] Mock Video 모드 구현 (useWebcam mockVideoSrc, arStore, UI 토글)
- [x] Mock Video ref null 버그 수정 (error early return → overlay 변경)
- [x] WSL2 Ubuntu 22.04 환경 설정 (setup_laptop.sh, RTX 4050)
- [x] D2C standalone 모듈 테스트 통과 (sample dress.png → 33K verts mesh)
- [x] D2C 벤치마크 (cloth.jpg → ~270s total, mesh extraction 72%)
- [x] D2C 입력 포맷 문제 발견 및 해결 (사진→실루엣 마스크 변환 필요)
- [x] converter.py rembg 전처리 수정 (RGBA→RGB 대신 alpha→binary mask)

## Phase 1: Audit & Baseline Measurement
- [ ] Run app on RTX 4070 Super, record baseline FPS (capture, render, pose)
- [ ] Test current GarmentOverlay2D tracking quality -- note drift, jitter, scaling issues
- [ ] Test current GarmentMesh3D deformation quality -- note mesh artifacts
- [ ] Document current EMA parameters and their observed effect
- [ ] Screenshot/record overlay accuracy at rest, during slow movement, during fast movement

## Phase 2: Improve 2D Pose-Garment Alignment
- [ ] Review and tune scaling multipliers in `GarmentOverlay2D.tsx` (width=1.4, height=1.25)
- [ ] Add z-depth based perspective scaling (closer shoulder = larger side)
- [ ] Tune EMA alpha (test 0.3, 0.5, 0.7, 0.8) -- find best jitter/lag balance
- [ ] Improve fallback behavior when landmarks drop below visibility threshold
- [ ] Test with different garment images (t-shirt, jacket, long-sleeve)
- [ ] Verify render FPS stays >=30fps after changes

## Phase 3: Improve 3D Deformable Mesh
- [ ] Review `torsoMesh.ts` grid resolution (12x16) -- test if higher helps quality
- [ ] Tune curvature parameter (0.12) for natural body shape
- [ ] Tune cloth_offset (0.06) to prevent z-fighting across camera distances
- [ ] Improve vertex interpolation at mesh edges (check for stretching)
- [ ] Test with different body sizes and poses (arms up, turned, leaning)
- [ ] Verify render FPS stays >=30fps after changes

## Phase 4: Edge Cases & Robustness
- [ ] Handle partial body visibility (one shoulder off-screen)
- [ ] Handle pose loss / re-acquisition (smooth transition, no snapping)
- [ ] Test rapid movement -- ensure overlay tracks without excessive delay
- [ ] Test with different lighting conditions (affects pose estimation)
- [ ] Handle garment aspect ratio variations gracefully
- [ ] Verify debug overlay shows accurate metrics (poseMs, boneMs)

## Phase 5: Verification
- [ ] Run full FPS test on RTX 4070 Super -- all metrics >= targets
- [ ] Visual quality check -- overlay alignment in various poses
- [ ] Run `npm run lint` -- no errors
- [ ] Run `npm run build` -- clean build
- [ ] Update MEMORY.md with tuned parameters and findings

## Session 9: 3D 모델 전환 및 텍스처 파이프라인
- [x] D2C T-pose 문제 분석 → D2C 부적합 결론
- [x] 대안 3D 모델 리서치 (TripoSR, InstantMesh, Wonder3D, TRELLIS, Hunyuan3D, SF3D)
- [x] Hunyuan3D-2mini-Turbo 설치 및 테스트 (43.7s, 4.14GB VRAM, 후디 형상 OK)
- [x] Fabric Diffusion 텍스처 결합 테스트 (로고 반복 문제 발견 → **폐기**)
- [x] 범용 텍스처 방식 심층 리서치 (5개 접근법 비교)
- [x] Tier 1 구현: FashionCLIP 소재 분류 + ambientCG PBR + 색조 변환
- [x] Tier 2 구현: StableMaterials LCM PBR 생성 (9.6s, 3.52GB)
- [x] 메시 후처리: xatlas UV, Laplacian smoothing, PBR material 설정

## Session 10: 전처리 + 합성 텍스처 (2026-03-05)
- [x] 로고 구멍 문제 발견 (Hunyuan3D가 곰 캐릭터를 별도 오브젝트로 인식)
- [x] preprocess_garment.py 구현 (rembg + LAB 로고 마스크 + cv2 inpaint)
- [x] 클린 이미지로 Hunyuan3D 재생성 → 구멍 없는 메시 확인
- [x] Tier1/Tier2 재생성 (클린 메시 기반)
- [x] test_output/ 디렉토리 구조 개편 (mesh/, texture/, render/, debug/, preprocess/)
- [x] 모든 스크립트 출력 경로 업데이트
- [ ] Composite 텍스처 테스트 (PBR 소재 + 원본 로고 블렌딩) — **실행 중**
- [ ] Composite GLB 품질 확인

## Next Step
- [ ] Composite 텍스처 품질 확인 → 필요시 블렌딩 파라미터 튜닝
- [ ] converter.py에 Hunyuan3D-2mini-Turbo를 새 converter class로 통합
- [ ] texture_extractor.py에 Tier1/Tier2/Composite 텍스처 모듈 통합
- [ ] 전체 파이프라인 E2E 테스트: 사진 → 전처리 → 3D mesh → 텍스처+로고 → GLB
- [ ] FastAPI `/api/convert-garment` 엔드포인트에 새 파이프라인 연결
- [ ] 프론트엔드 ↔ 백엔드 WebSocket 연동 테스트
- [ ] 다양한 옷 이미지 테스트 (티셔츠, 자켓, 바지 등)
- [ ] 모델 로딩 시간 최적화 (사전 로드, 캐시 전략)

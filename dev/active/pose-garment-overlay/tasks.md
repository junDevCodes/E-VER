# Tasks: Pose-Garment Overlay

## Completed (Previous Sessions)
- [x] Mock Video 모드 구현
- [x] WSL2 Ubuntu 22.04 환경 설정
- [x] D2C 테스트 → 부적합 결론
- [x] Hunyuan3D-2mini-Turbo 설치 및 테스트 (43.7s, 4.14GB)
- [x] Tier1/Tier2 텍스처 파이프라인 구현
- [x] preprocess_garment.py (로고 인페인팅)
- [x] test_composite_texture.py (PBR + 로고 합성)
- [x] 리깅 리서치 3개 보고서 + background agent 리서치
- [x] `process=False` trimesh 버그 수정 (3개 스크립트)

## Completed (Session 13: Rigging)
- [x] Blender 3.0.1 WSL2 설치 + numpy
- [x] blender_rig.py 작성 (headless bone heat rigging)
- [x] Blender edit_bones 버그 수정 (명시적 모드 관리)
- [x] remove_doubles로 3,443개 프래그먼트 연결 → bone heat 성공
- [x] analyze_mesh.py로 소매 중심선 정밀 측정
- [x] BONES_ABSOLUTE 절대 좌표로 뼈 위치 교정
- [x] distance-based fallback 구현 (bone heat 실패 시)
- [x] test_bone_viewer.html 업데이트
- [x] Bone heat 성공: 41K weighted assignments, 18 bones
- [x] Flux T-pose 변환 프롬프트 작성 (다른 에이전트용)

## Completed (Session 14: T-pose E2E Pipeline)
- [x] T-pose 이미지(image.jpg)로 Hunyuan3D 재생성 (42.3s, 43K verts)
- [x] blender_rig_tpose.py 작성 (메시 bbox 기반 자동 T-pose 뼈 배치)
- [x] T-pose 리깅 성공 (bone heat 38,916 weighted, 16 bones)
- [x] inflate_mesh.py 작성 (법선 수리 + 코사인 프로파일 팽창)
- [x] 2회 팽창으로 depth 0.10 → 0.30 달성
- [x] 전체 파이프라인 E2E: preprocess → hunyuan3d → inflate → composite → rig → GLB
- [x] 프론트엔드 garment.glb 로드 (arStore 기본값 변경)
- [x] WSL2 venv 구성 ($HOME/ar-vton-venv, torch+cu118, hy3dgen, trimesh 등)
- [x] 팀원 humanParsing 레포 구조 파악 (BodyScale API, webcam-baseline 포즈)

## Completed (Session 15: Colab 3D Model Upgrade)
- [x] 3D 생성 모델 심층 리서치 (NotebookLM 요약 → research/2Dto3DmodelResearch)
- [x] Colab 노트북 작성 (colab_hunyuan3d_21.ipynb)
- [x] Colab 환경 검증 (RTX PRO 6000 Blackwell 94GB, PyTorch 2.10+cu128)
- [x] Hunyuan3D-2.1 single-view 테스트 → depth 11% (부족)
- [x] Hunyuan3D-2mv front-only 테스트 → depth 18.8% (불룩+아티팩트)
- [x] 로컬 API 클라이언트 작성 (colab_api_client.py)
- [x] Gradio 서버 front+back 2장 입력 지원 추가

## Completed (Session 16: 3D 모델 품질 리서치 + 노트북 개선)
- [x] Hunyuan3D-2mv 실제 크기 확인: 1.1B (3.3B 아님!)
- [x] Hunyuan3D-2.1(3.3B) 멀티뷰 미지원 확인 (GitHub issue #143)
- [x] Hunyuan3D-2mv text prompt 미지원 확인 (소스코드 __call__ 시그니처)
- [x] Dream-Hunyuan3D-2.1-Pro 분석 → 낚시 (모델 동일, SaaS 래퍼)
- [x] LATTICE 10B 확인 → 코드/가중치 미공개
- [x] UltraShape 1.0 분석 → Colab 2026 호환 불가 (PyTorch/transformers 버전)
- [x] rembg 배경 제거 노트북에 추가 (문어전병 해결)
- [x] 4뷰(front/back/left/right) 입력 노트북 업데이트
- [x] colab_ultrashape.ipynb 작성 (보류 — deps 호환 문제)

## In Progress: 2mv + rembg 멀티뷰 테스트 (Colab)
- [ ] front만 + rembg → depth ratio baseline 확인
- [ ] front+back + rembg → 문어전병 해결 확인
- [ ] 4뷰(front+back+left+right) + rembg → 최대 품질 테스트

## Next Priority: TRELLIS.2 로컬 설치 (RTX 4070 Super 12GB)
- [ ] WSL2에 TRELLIS.2 설치 (`./setup.sh`, conda env, CUDA 12.4, PyTorch 2.6)
- [ ] `microsoft/TRELLIS.2-4B` 가중치 다운로드
- [ ] 의류 이미지로 3D 메시 생성 테스트 (depth ratio, 품질, 속도 측정)
- [ ] Hunyuan3D-2mv 결과와 품질 비교
- [ ] TRELLIS.2 품질 OK면 → Gradio API 서버 구축 or 직접 파이프라인 연동
- [ ] 12GB VRAM OOM 발생 시 → torch.cuda.empty_cache, 해상도 조절 등 최적화

## Next: 최종 모델 확정 → 파이프라인 통합
- [ ] 2mv vs TRELLIS.2 최종 품질 비교 후 메인 모델 확정
- [ ] 확정 모델로 Gradio API 서버 고정
- [ ] colab_api_client.py or 로컬 스크립트로 OBJ/GLB 생성
- [ ] 기존 파이프라인 연결: 3D mesh → composite texture → rig → GLB
- [ ] 프론트엔드 garment.glb 교체 및 품질 확인

## Next: 프론트엔드 SkinnedMesh 통합
- [ ] GarmentModel.tsx에서 SkinnedMesh로 rigged GLB 로드 (현재는 static mesh)
- [ ] 팀원 포즈 추적(humanParsing webcam-baseline) 통합 검토
- [ ] MediaPipe pose → bone rotation 적용 (KalidoKit 또는 직접 매핑)
- [ ] 카메라-의류 위치/스케일 매칭
- [ ] 30fps 성능 최적화

## Future: E2E Pipeline Integration
- [ ] FastAPI `/api/convert-garment` 엔드포인트에 Colab API 연결
- [ ] 프론트엔드 garment upload → Colab 3D 변환 → GLB 다운로드 플로우
- [ ] 다양한 옷 이미지 테스트 (티셔츠, 자켓, 바지 등)
- [ ] 대량 의류 3D 모델 사전 생성 (배치 처리)

## Future: Advanced Features
- [ ] BodyScale 통합 (팀원 humanParsing 레포)
- [ ] SMPL-X weight transfer (더 정확한 스키닝)
- [ ] Occlusion, Cloth physics
- [ ] Next.js 마이그레이션

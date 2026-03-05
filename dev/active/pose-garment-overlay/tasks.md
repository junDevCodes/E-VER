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

## In Progress: T-pose Pipeline 전환
- [ ] Flux2 4B Klein T-pose 변환 레포 구성 (사용자가 별도 에이전트로)
- [ ] T-pose 이미지로 Hunyuan3D 재생성 테스트
- [ ] T-pose 메시에 표준 T-pose 스켈레톤 적용 (blender_rig.py 수정)
- [ ] T-pose 리깅 품질 검증 (test_bone_viewer.html)

## Next: Frontend 3D Garment Integration
- [ ] rigged GLB를 GarmentModel.tsx에서 SkinnedMesh로 로드
- [ ] MediaPipe pose → KalidoKit → VRM bone rotation 적용
- [ ] 실시간 포즈 추적으로 의류 움직임 테스트
- [ ] 카메라-의류 위치/스케일 매칭 (shoulder landmarks 기반)
- [ ] 성능 최적화 (30fps 타겟)

## Future: E2E Pipeline Integration
- [ ] converter.py에 Hunyuan3D-2mini-Turbo를 새 converter class로 통합
- [ ] texture_extractor.py에 Tier2/Composite 텍스처 모듈 통합
- [ ] FastAPI `/api/convert-garment` 엔드포인트에 새 파이프라인 연결
- [ ] 프론트엔드 garment upload → 백엔드 3D 변환 → GLB 다운로드 플로우
- [ ] 다양한 옷 이미지 테스트 (티셔츠, 자켓, 바지 등)

## Future: Advanced Features
- [ ] BodyScale 통합 (팀원 프로젝트 S14P21M104)
- [ ] SMPL-X weight transfer (더 정확한 스키닝)
- [ ] Occlusion (팔이 몸통 앞으로 올 때)
- [ ] Cloth physics (three-simplecloth 또는 GPU sim)
- [ ] Next.js 마이그레이션 + 최적화

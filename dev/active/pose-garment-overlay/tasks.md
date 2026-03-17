# Tasks: Weight Transfer Pipeline (Session 33)

## Completed (Session 33)
- [x] Deep research 3개 병렬: pose mismatch, Blender bind pose, reverse approach
- [x] 외부 리서치 결과 통합 → `research/weight_transfer_research_results.md`
- [x] blender_weights.py v2: BFS segmentation + PCA sleeve + VNORPROJ
- [x] weight_transfer.py v4: region whitelist + confident copy + Laplacian inpaint
- [x] weight_transfer.py v5: avatar-native (rigged_avatar.glb에서 직접 body weights 읽기)
- [x] Avatar GLB 좌표계 완전 분석 (body_world scale=0.01, rot 90°X, skinning 상쇄)
- [x] Static mesh 테스트: clothing scene root 배치 → body와 크기/위치 대략 일치 확인

## In Progress: Arm Pose Matching + Skinning
- [ ] PCA로 clothing 소매 각도 감지
- [ ] body arm angle vs sleeve angle delta 계산
- [ ] body arm vertex를 shoulder 기준으로 delta 회전 (Python forward kinematics)
- [ ] 회전된 body에서 clothing으로 KDTree weight transfer
- [ ] skinning 복원: scene root + `bind(avatarSkeleton, identity)`
- [ ] bone slider 테스트 (tearing 확인)

## Next: 미세 조정
- [ ] 스케일 축소 (옷이 살짝 큼)
- [ ] 어깨선 정밀 정렬
- [ ] confident copy dist_thresh 조정 (현재 36% → 목표 60%+)
- [ ] 다양한 의류 형태 테스트 (티셔츠, 자켓 등)

## Uncommitted Changes
- `scripts/postprocess_rigged.py` — UV V축 flipud 추가 (alpha mask 방향 수정)
- `.claude/CLAUDE.md`, `_context_pack.md` — 자동 생성 파일, 내용 변경 없음

## Current Work
**VTON 웹캠 데모 Phase 1 수정 완료, Phase 2 대기 중**

### 완료된 것
- UniRig Colab 파이프라인 전체 검증 (flash_attn shim, MHA, Box, 139초 E2E)
- 리깅 데모 페이지 (Three.js, 한글 관절 라벨, UniRig 52-bone 매핑)
- Weight sync (co-located vertex, 파편화 방지)
- 투명화 v3 (multi-view SegFormer + vertex projection, 97% coverage, 47초)
- VTON 데모 Phase 1 (GLB visibility fix, X mirror, landmark 시각화)
- MHR 126→UniRig 52 스켈레톤 매핑 테이블

### 검수 결과 (미수정 버그)
Phase 2에서 수정할 항목:
1. clothing_mask_v3.py: 머리 세모 안 잡힘 → skeleton joint 위치 기반으로 변경
2. clothing_mask_v3.py: 팔 파편 → SegFormer skin label에 2x hide 가중치
3. clothing_mask_v3.py: voting 루프 vectorize (960K×16 Python loop 느림)
4. vton_demo.html: restDir 하드코딩 → GLB에서 실제 추출 또는 A/T-pose 오프셋

## Next Steps
1. Phase 2: clothing_mask_v3.py 버그 수정 (머리/팔/성능)
2. VTON 데모: restDir GLB 추출 + 웹캠 실제 테스트
3. 팀 코드 (humanParsing repo) 통합 테스트

## Key Files
- scripts/vton_demo.html — VTON 웹캠 데모
- scripts/clothing_mask_v3.py — 투명화 v3 (multi-view SegFormer)
- scripts/postprocess_rigged.py — Weight sync 후처리
- scripts/skeleton_mapping.json — MHR↔UniRig 매핑
- scripts/rigging_demo.html — 리깅 테스트 데모

## Notes
- 브랜치: prototype/sam3Dbody
- 팀 웹캠 코드: C:\Users\SSAFY\Desktop\gitlab\humanParsing\S14P21M104\ever\frontend\lib\ar\
- Trellis 메쉬 83% duplicate vertex (per-face UV) — weight 수정 시 co-located sync 필수
- pyrender headless 서버: http://localhost:9090/

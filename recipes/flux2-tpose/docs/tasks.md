# Tasks — FLUX.2 Klein 9B Garment T-pose Conversion

## Setup
- [x] Copy _template to `recipes/flux2-tpose`
- [x] SSOT docs triad (plan.md, context.md, tasks.md)
- [x] recipe.yaml
- [x] requirements_opt1.txt
- [x] install.sh, run.sh

## Notebook Cells
- [x] Cell A: GPU Check + VRAM 확인
- [x] Cell B: Dependencies 설치 (diffusers probe-upgrade + SIGKILL 재시작)
- [x] Cell C: HuggingFace Auth (토큰)
- [x] Cell D: Model Loading (Flux2KleinPipeline, VRAM 자동 분기)
- [x] Cell D2: Qwen2.5-VL-3B Captioner (bf16 + SDPA)
- [x] Cell E: Preprocessing + Auto-Captioning 함수
- [x] Cell F: VLM-Guided Prompt Builder (Anchor-Delta 패턴)
- [x] ~~Cell G: Single Inference Test~~ (제거됨 — Gradio API 전용으로 전환)
- [x] Cell G: Gradio App + API Endpoint (구 Cell H)

## Notebook Generation
- [x] notebook_manifest.yaml 작성
- [x] .ipynb 생성 완료 (outputs/notebooks/flux2-tpose.ipynb)

## API Fix (2026-03-05 Session 1)
- [x] Flux2KleinPipeline API 검증: strength 파라미터 존재하지 않음 확인
- [x] In-context conditioning 방식으로 노트북 수정 (strength 제거)
- [x] 4B → 9B 전환
- [x] 1024x1024 → 1536x1024 (소매 공간 확보)
- [x] garment_type 하드코딩 제거
- [x] rembg 배경제거 제거

## VLM Captioning + Prompt Rewrite (2026-03-05 Session 2)
- [x] 맨투맨→후디, 반팔→긴팔 변환 문제 진단
- [x] Florence-2 VLM 자동 캡셔닝 도입
- [x] Anchor-Delta 프롬프트 패턴 적용
- [x] guidance_scale이 distilled에서 무시됨 확인
- [x] Florence-2 transformers 5.x 호환 이슈 해결 (3단계 디버깅)
- [x] florence-community 네이티브 체크포인트로 최종 전환
- [x] Colab 로드 + 추론 동작 확인

## Florence-2 → Qwen2.5-VL 교체 (2026-03-05 Session 3)
- [x] Florence-2 lm_head weight tying 버그 진단 (transformers 5.x)
- [x] dtype 문제 분석: bf16 buffer 불일치 + lm_head 랜덤 초기화
- [x] tie_weights() 시도 → 실패
- [x] Qwen2.5-VL-3B-Instruct로 교체 → 캡셔닝 정상 동작 확인
- [x] Blackwell 최적화: SDPA + torch.compile + bf16 (flash-attn 소스빌드 제거)
- [x] 캡션 프롬프트 축소: 상세 묘사 → 짧은 식별만 (VLM 환각 차단)
- [x] "sleeves fully extended" 제거 (반팔 고스트 방지)
- [x] "symmetric" 제거 (비대칭 디자인 강제 대칭화 방지)
- [x] 보존 전략: 텍스트 묘사 → "reference image" 기반 시각 보존으로 전환
- [x] Cell G "Florence-2" 출력 메시지 → "Qwen2.5-VL" 수정

## Spatial Precision + 조건부 프롬프트 (2026-03-06 Session 4)
- [x] NUM_STEPS 4→8 변경 (공간 정밀도 개선)
- [x] short-sleeve 감지 시 T-pose 스킵 로직 추가
- [x] VLM 3종 감지 도입: caption + orientation + logo
- [x] _vlm_query() 공통 헬퍼 추출
- [x] detect_orientation(): front/back 감지 (Qwen2.5-VL)
- [x] detect_logo(): 로고/그래픽 유무 감지 (Qwen2.5-VL)
- [x] 조건부 프롬프트 분기: (front/back) × (logo/plain)
- [x] 로고 환각 차단: "same logos" 제거 → 로고 없으면 "plain and undecorated"
- [x] 뒷면 보존: "showing the back" + "Do not flip or rotate" 프롬프트
- [x] "Preserve every visual detail" → "Do not change" 프레이밍 (BFL 권장)
- [x] context.md 아키텍처/프롬프트 전략 전면 업데이트
- [x] smoke_test 통과

## 캡션 구조적 특징 + 앞/뒤 동시 입력 (2026-03-06 Session 4 후반)
- [x] 캡션 프롬프트에 hood/zipper/collar 구조적 특징 추가
- [x] 앞/뒤 사진 동시 업로드 → 독립 T-pose 생성 (Cell G Gradio)
- [x] 2-stage 파이프라인 시도 (front T-pose → back 형태 추종) → 색상/재질 손실로 revert
- [x] Stage 1.5 hood fold 시도 → in-context conditioning이 텍스트 오버라이드 불가 확인 → revert
- [x] 이미지 순서 변경 시도 (back first) → 퀄리티 개선 없음 → revert
- [x] 최종: 앞/뒤 독립 생성으로 단순화

## Known Limitations
- 프롬프트로 후드 접기 불가 (in-context conditioning > 텍스트)
- 앞/뒤 후드 상태 불일치 시 3D 메시 깨짐 가능 (해결 미정)
- 색상/재질 보존은 모델 한계 (후순위)

## Validation
- [x] smoke_test 통과
- [x] Colab 테스트: 모델 로드 동작 확인
- [x] Colab 테스트: Qwen2.5-VL 캡셔닝 정상 동작 확인
- [x] Colab 테스트: detect_orientation() front/back 동작 확인
- [x] Colab 테스트: 앞/뒤 독립 T-pose 생성 동작 확인
- [ ] 로고 환각 차단 확인 (로고 없는 옷에서 로고 안 생김)
- [ ] 로고 위치 보존 확인 (로고 있는 옷에서 위치 유지)
- [ ] 의류 종류 보존 품질 확인 (맨투맨→맨투맨)
- [ ] T-pose 변환 포즈 정확도 확인
- [ ] Gradio API 엔드투엔드 테스트

---

> Check off each task upon completion. Record decisions in context.md.

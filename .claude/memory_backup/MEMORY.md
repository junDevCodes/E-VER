# TPoseTest Project Memory

## Project Structure
- Root: `C:\Users\SSAFY\Desktop\gitlab\TPoseTest\S14P21M104`
- Branch: `prototype/flux2-tpose`
- Active recipe: `flux2-tpose`
- Notebook: `outputs/notebooks/flux2-tpose.ipynb`
- Manifest: `recipes/flux2-tpose/notebook_manifest.yaml`
- SSOT docs: `recipes/flux2-tpose/docs/{plan,context,tasks}.md`
- Notebook generator: `python tools/generate_notebook.py flux2-tpose`
- Git user: chip718828 / chip718828@naver.com

## Architecture
- FLUX.2 Klein 9B (distilled) + Qwen2.5-VL-3B captioner
- In-context conditioning (not img2img strength)
- 앞/뒤 사진 독립 T-pose 생성 (각 1회 추론)
- VLM 3종 감지: caption + orientation + logo

## Key Issues & Solutions
- Florence-2 broken on transformers 5.x → replaced with Qwen2.5-VL-3B
- "sleeves fully extended" → ghost long sleeves → removed
- "symmetric" → forced asymmetric designs to symmetrize → removed
- guidance_scale ignored by distilled model → only prompt text matters
- Logo hallucination: "same logos" → conditional detect_logo() branch
- Back view flipping: detect_orientation() + "Do not flip" prompt
- Caption missing hood: added structural features (hood/zipper/collar) to caption prompt

## Prompt Engineering Key Learnings (BFL Guide)
- FLUX doesn't support negative prompts — negation generates unwanted elements
- "Model already sees the reference — don't re-describe what's there"
- "Do not change X" framing > "Preserve same X" (stronger constraint)
- Logo없으면 "plain and undecorated" 명시, 있으면 "Keep in exact positions"
- **in-context conditioning > 텍스트**: 프롬프트로 구조 변경(hood fold 등) 불가

## Failed Experiments (don't retry)
- Stage 1.5 hood fold: 프롬프트로 후드 접기 → in-context conditioning이 항상 우선 → 실패
- 2-stage multi-reference back: [front_tpose, back_pp] → 색상/재질 심각 손실
- Image order swap [back_pp, front_tpose]: 퀄리티 개선 없음
- "hood laid flat behind neckline" prompt: 모델이 무시

## Known Limitations (후순위)
- 앞/뒤 후드 상태 불일치 → 3D 메시 깨짐 가능
- 색상/재질 보존 한계 (distilled 모델)
- 쇼핑몰 사진 통제 불가 → 입력 품질 의존

## Current State (2026-03-06)
- NUM_STEPS=8, conditional prompt (orientation × logo), short-sleeve skip
- 앞/뒤 독립 생성, Gradio 앞/뒤 동시 입력 UI
- Remaining: logo 환각 차단 확인, 포즈 정확도, Gradio API e2e

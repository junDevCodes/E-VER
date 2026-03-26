# Context — FLUX.2 Klein 9B Garment T-pose Conversion

## Architecture

```
Input (garment photo)
  |
  +- Phase 1: VLM 3종 분석
  |   +- Qwen2.5-VL-3B-Instruct (bf16 + SDPA)
  |   +- caption_garment(): "a black long-sleeve hoodie"
  |   +- detect_orientation(): "front" / "back"
  |   +- detect_logo(): true / false
  |
  +- Phase 2: Preprocessing
  |   +- 1536x1024 흰색 캔버스 중앙 배치 (70% fill)
  |   +- 배경 제거 없음 — in-context conditioning이 처리
  |
  +- Phase 3: Conditional Prompt Construction
  |   +- 조건부 분기: (front/back) × (logo/plain)
  |   +- Anchor: "Do not change fabric, color, neckline, closures"
  |   +- Delta: "Both arms spread straight out, forming a T-shape"
  |
  +- Phase 4: In-Context Conditioned Generation
  |   +- Flux2KleinPipeline (9B distilled, bfloat16)
  |   +- image=[preprocessed] (리스트, BFL Space 패턴)
  |   +- num_inference_steps=8, guidance_scale=2.5 (distilled에서 무시됨)
  |   +- NOTE: strength 파라미터 없음
  |
  +- Phase 5: Output
      +- T-pose 의류 이미지 (PNG, 흰배경, 1536x1024)
```

## Models

| 항목 | 생성 모델 | 캡셔닝 모델 |
|------|----------|------------|
| Model ID | `black-forest-labs/FLUX.2-klein-9B` | `Qwen/Qwen2.5-VL-3B-Instruct` |
| Parameters | 9B | 3B |
| Class | `Flux2KleinPipeline` | `Qwen2_5_VLForConditionalGeneration` |
| VRAM | ~29GB (bf16) | ~6GB (bf16) |
| Steps | 8 (distilled, 4→8 for spatial precision) | N/A |
| License | Non-commercial (gated) | Apache 2.0 |

## Prompt Engineering — Conditional Anchor-Delta Pattern

BFL Kontext Guide + 심층 리서치 기반. VLM 3종 감지로 조건부 분기.

### VLM 3종 감지 (Cell E)
1. **caption_garment()** — 의류 종류/색상/소매 길이 식별
2. **detect_orientation()** — front / back 감지
3. **detect_logo()** — 로고/그래픽/프린트 유무 감지

### 프롬프트 분기 전략 (Cell F)
| 조건 | 프롬프트 변화 |
|------|-------------|
| front + no logo | 기본 + "plain and undecorated surface" |
| front + logo | 기본 + "Keep logos in exact original positions" |
| back + no logo | "showing the back" + "Do not flip" + plain surface |
| back + logo | "showing the back" + "Do not flip" + logo 보존 |
| short-sleeve | T-pose 스킵, 전처리 이미지 그대로 반환 |

### 프롬프트 템플릿 (현재)
```
Professional flat-lay product photograph of {caption},
{showing the front/back of the garment},
laid flat on a white surface, viewed from directly above.
Both arms spread straight out to the left and right, forming a T-shape.
The garment is neatly arranged with smooth fabric.
{back일 때: Maintain back-view orientation... Do not flip...}
{logo 있을 때: Keep all logos in exact original positions...}
{logo 없을 때: The garment surface is plain and undecorated...}
Do not change the fabric, color, neckline, closures, or proportions.
Pure white background, centered, no person, no mannequin, no hanger.
```

### 핵심 원칙
1. **캡션 = 식별만** — "a black long-sleeve hoodie" (로고/패턴 묘사 X)
2. **"logos" 언급 조건부** — 로고 없는 옷에 "same logos" 쓰면 로고 환각 유발 (BFL 가이드)
3. **plain 명시** — 로고 없으면 "plain and undecorated" 적극 명시 → 환각 차단
4. **뒷면 보존** — "showing the back" + "Do not flip or rotate" 명시
5. **소매 중립** — 소매 길이/확장 언급 안 함 → 캡션의 sleeve length가 자연 반영
6. **"Do not change" 프레이밍** — "Preserve same"보다 더 강한 제약 (BFL 권장)
7. **guidance_scale 무시됨** — distilled 모델에서는 프롬프트 텍스트만 유효

## Florence-2 → Qwen2.5-VL 교체 경위

Florence-2는 transformers 5.x에서 전면 실패:
1. MiaoshouAI: remote code가 transformers ≤4.49까지만 호환
2. florence-community: lm_head.weight tying 깨짐 → 가비지 캡션
   - dtype 문제(bf16 buffer 불일치)와 별개로 weight tying 자체 미작동
   - `tie_weights()` 강제 호출로도 해결 불가
3. 근본 원인: transformers 5.x의 Florence2 weight tying 구현 버그

**최종 해결**: `Qwen/Qwen2.5-VL-3B-Instruct`로 교체
- transformers 5.x 네이티브, weight tying 문제 없음
- chat template API (apply_chat_template → processor → generate)
- bf16 + Flash Attention 2 (Blackwell 최적화)

## Dependencies

| Package | Version | Notes |
|---------|---------|-------|
| torch | Colab native | CUDA 12.x+ |
| diffusers | git HEAD | Flux2KleinPipeline |
| transformers | >=5.0.0 | Qwen2_5_VLForConditionalGeneration 네이티브 |
| flash-attn | latest | Blackwell Flash Attention 2 |
| accelerate | >=1.12.0 | model loading |
| sentencepiece | latest | Qwen3 tokenizer |
| gradio | >=5.0 | Web UI + API |

## Key Decisions

- **9B 선택**: 102GB Blackwell에서 full GPU mode. 4B보다 변환 품질 우수
- **VLM 자동 캡셔닝**: 맨투맨→후디, 반팔→긴팔 변환 방지. 입력 이미지를 구체적으로 묘사
- **Qwen2.5-VL 교체**: Florence-2 전면 실패 (lm_head weight tying 버그) → Qwen2.5-VL-3B
- **Blackwell 최적화**: flash-attn + torch.compile + bf16 텐서코어
- **rembg 제거**: 불필요 — in-context conditioning이 원본 해석
- **garment_type 하드코딩 제거**: VLM 캡션이 자동으로 의류 종류 파악
- **Anchor-Delta 패턴**: 보존 먼저, 변경 나중 + 명시적 부정 제약
- **guidance_scale 무시**: distilled 모델에서는 효과 없음 (Base 9B에서만 작동)
- **NUM_STEPS 4→8**: 공간 정밀도 개선 (로고 위치 복제/이동 완화 테스트)
- **반팔 T-pose 스킵**: 반팔은 소매 펼칠 필요 없음 → 캡션 "short-sleeve" 감지 시 패스스루
- **VLM 3종 감지**: caption + orientation + logo 각각 별도 호출 (정확도 우선)
- **조건부 프롬프트**: "same logos" 항상 포함 → 로고 환각 유발 (BFL 가이드) → 조건부 분기로 해결
- **"Do not change" 프레이밍**: BFL 권장, "Preserve same"보다 더 강한 제약
- **뒷면 보존**: "showing the back" + "Do not flip or rotate" 명시 (모델 front-view 편향 대응)
- **캡션에 구조적 특징 포함**: hood/zipper/collar 등 → 후드 바람막이가 "jacket"으로 캡셔닝되어 후드 손실 방지
- **2-stage 파이프라인 시도→실패**: front T-pose를 shape template로 back 생성 → 색상/재질 손실 심각
- **hood fold 시도→실패**: 프롬프트로 후드 접기 불가 (in-context conditioning이 텍스트보다 항상 우선)
- **앞/뒤 독립 생성**: multi-reference 대비 색상/재질 보존 우수, 형태 일관성은 후순위

## References

- FLUX.2 Klein 9B: https://huggingface.co/black-forest-labs/FLUX.2-klein-9B
- Qwen2.5-VL-3B: https://huggingface.co/Qwen/Qwen2.5-VL-3B-Instruct
- BFL Kontext Prompting Guide: https://docs.bfl.ml/guides/prompting_guide_kontext_i2i
- fal.ai Klein Prompt Guide: https://fal.ai/learn/devs/flux-2-klein-prompt-guide

---

> **Rule**: When a decision is made during implementation, add it to "Key Decisions" with the reasoning.

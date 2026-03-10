# AI 에셋 전처리 프로토타입 설계 문서

> **문서 버전**: 1.0
> **최종 갱신**: 2026-03-10
> **프로토타입 브랜치**: `prototype/flux2-tpose` → `prototype/trellis2` → `prototype/ar-vton-pipeline`
> **검증 환경**: Google Colab (NVIDIA Blackwell 102GB / A100 80GB / RTX PRO 6000 96GB)

---

## 1. 개요

### 1.1 목적

본 문서는 3개 프로토타입 브랜치에서 검증한 **의류 이미지 T-Pose 정규화 파이프라인**의
기술 스택, 구현 방법, 데이터 흐름, 설계 결정사항을 기록한다.

### 1.2 파이프라인 연결 관계

3개 브랜치는 순차적으로 확장되며 하나의 파이프라인을 구성한다:

```
prototype/flux2-tpose  →  prototype/trellis2  →  prototype/ar-vton-pipeline
(T-Pose 변환 초기 구현)    (하니스 프레임워크 +      (파이프라인 확장 +
                          레시피 구조화)             통합 검증)
```

**에셋 파이프라인 내 위치:**

```
의류 원본 사진 (플랫레이/행거샷, 단일 의류)
    │
    ▼
[flux2-tpose] T-Pose 정규화 ← 본 문서
    │ FLUX.2 Klein 9B + Qwen2.5-VL-3B
    │ 출력: T-Pose 정면/후면 이미지 (1536×1024)
    │
    ▼
[TRELLIS.2] Image-to-3D + PBR 생성 ← ASSET_PIPELINE.md Step 1
    │
    ▼
[Blender] 후처리 (리토폴로지 + 리깅 + 검증) ← ASSET_PIPELINE.md Step 2
    │
    ▼
[gltf-transform] 최적화 (Draco + KTX2) ← ASSET_PIPELINE.md Step 3
    │
    ▼
CDN 서빙 → WebAR 실시간 시착
```

### 1.3 프로토타입 인프라: AI OpenSource Harness

모든 프로토타입은 **AI OpenSource Harness** 프레임워크로 개발되었다.

| 항목 | 설명 |
|------|------|
| 코드 관리 | YAML notebook manifest (`recipes/<name>/notebook_manifest.yaml`) |
| 노트북 생성 | `tools/generate_notebook.py` — YAML → `.ipynb` 자동 변환 |
| 문서화 | 레시피별 `docs/context.md` (아키텍처), `docs/plan.md` (목표), `docs/tasks.md` (체크리스트) |
| 컨텍스트 관리 | Claude Code hooks 기반 세션 관리, `scripts/make_context_pack.py` |
| 유효성 검증 | `scripts/smoke_test.py` — Python 구문 + 임포트 검증 |

**핵심 디렉토리 구조:**

```
recipes/
└── flux2-tpose/
    ├── notebook_manifest.yaml    # T-Pose 변환 Colab 노트북 (578줄)
    ├── recipe.yaml               # 모델 ID, 런타임 사양
    ├── docs/                     # context.md, plan.md, tasks.md
    ├── install.sh                # 의존성 설치
    ├── run.sh                    # CLI 러너
    ├── requirements_opt1.txt     # 최소 의존성 (Colab)
    └── requirements_opt2.txt     # 전체 의존성

outputs/notebooks/
└── flux2-tpose.ipynb             # 생성된 Colab 노트북

tools/
└── generate_notebook.py          # YAML → ipynb 변환기
```

---

## 2. flux2-tpose: T-Pose 정규화

> 에셋 파이프라인 내 위치: `docs/ASSET_PIPELINE.md` Step 0.5 참조

### 2.1 목적

다양한 촬영 조건(플랫레이, 행거샷)의 단일 의류 사진을 **표준 T-Pose 이미지**로
변환하여 하류 3D 메쉬 생성(TRELLIS.2)의 입력 품질을 표준화한다.

**T-Pose 정규화가 필요한 이유:**
- 팔이 접히거나 몸에 붙은 사진 → TRELLIS.2가 소매와 몸통을 하나로 인식 → **소매가 몸통에 붙은 메쉬** 생성
- 소매가 붙은 메쉬 → 리깅 시 소매 본에 독립 웨이트 할당 불가 → **팔 움직임이 몸통과 뭉개짐**
- T-Pose로 양팔을 펼치면 소매/몸통 분리 → VRM 본 구조(T-Pose 기준)와 일치 → **정상 리깅 가능**

### 2.2 기술 스택

| 구성 요소 | 모델/라이브러리 | 사양 |
|-----------|----------------|------|
| 이미지 생성 | FLUX.2 Klein 9B (`black-forest-labs/FLUX.2-klein-9B`) | 9B 증류, bfloat16, `Flux2KleinPipeline` |
| VLM 분석 | Qwen2.5-VL-3B-Instruct (`Qwen/Qwen2.5-VL-3B-Instruct`) | 3B, bfloat16, SDPA attention |
| 파이프라인 | `diffusers` (git HEAD) | Flux2KleinPipeline 지원 |
| 텍스트 인코더 | Qwen3-8B (FLUX.2 내장) | CLIP이 아닌 151K 어휘, 512 토큰, 119개 언어 |
| 추론 최적화 | `torch.compile(mode="reduce-overhead")` | Blackwell GPU 가속 |
| VRAM | ~29GB (FLUX.2) + ~6GB (Qwen2.5-VL) = ~35GB | A100 80GB / Blackwell 102GB |

### 2.3 데이터 흐름

```
입력: 단일 의류 사진 (정면 + 후면 필수, 사람 착용샷 제외)
    │
    ▼
[Phase 1] VLM 분석 (Qwen2.5-VL-3B, 이미지당 3회 쿼리)
    │ ├── caption_garment(img) → "a black long-sleeve hooded jacket"
    │ ├── detect_orientation(img) → "front" / "back"
    │ └── detect_logo(img) → true / false
    │
    ▼
[Phase 2] 전처리
    │ └── 1536×1024 흰색 캔버스에 70% 채움 비율로 중앙 배치
    │     상의는 소매를 좌우로 최대한 펼친 T-pose 유사 배치 권장
    │     (배경 제거 불필요 — in-context conditioning이 처리)
    │
    ▼
[Phase 3] 조건부 프롬프트 생성 (Anchor-Delta 패턴)
    │ ├── 4분기: (정면/후면) × (로고 유/무)
    │ ├── 반소매 감지 → T-Pose 변환 스킵 (패스스루)
    │ ├── 후드 감지 → "laid flat behind neckline" 정규화 구문 추가
    │ └── 앵커: 직물/색상/넥라인/비율 유지
    │     델타: 양팔 수평 T-shape 펼침 지시
    │
    ▼
[Phase 4] In-Context Conditioned Generation
    │ └── pipe(prompt=..., image=[preprocessed], steps=8, guidance=2.5)
    │     정면/후면 독립 생성 (2단계 방식 시도 후 폐기)
    │
    ▼
출력: tpose_front.png + tpose_back.png (1536×1024, 흰색 배경)
```

### 2.4 핵심 설계 결정

| # | 결정 | 근거 | 시도 후 폐기된 대안 |
|---|------|------|-------------------|
| 1 | In-context conditioning | FLUX.2 Klein은 strength 파라미터 미지원, 시각 토큰으로 참조 이미지 전달 | 기존 img2img (strength 기반) |
| 2 | Anchor-Delta 프롬프트 패턴 | BFL 공식 권장, 변경/비변경 속성 분리로 형태 보존율 향상 | 단순 지시형 프롬프트 |
| 3 | 조건부 로고 프롬프트 | "keep same logos" 사용 시 무지 의류에 로고 환각 발생 | 로고 언급 없는 단일 프롬프트 |
| 4 | 독립 정면/후면 생성 | 2단계 방식(정면 → 후면 템플릿) 시 색상/소재 손실 | 정면 T-Pose를 후면의 형태 참조로 사용 |
| 5 | 반소매 패스스루 | 반소매는 소매 수평 확장 불필요 | 모든 의류 T-Pose 변환 |
| 6 | Florence-2 → Qwen2.5-VL 교체 | transformers 5.x `lm_head` 가중치 연결 버그 | Florence-2 (0.7B, 더 경량) |

### 2.5 알려진 제한사항

| # | 제한사항 | 영향 | 완화 방안 |
|---|---------|------|----------|
| 1 | 후드 상태 프롬프트 제어 불가 | 정면/후면 후드 불일치 → 3D 메쉬 불일치 | 후드 의류 별도 QA 필수 |
| 2 | 로고 위치/크기 미세 변화 | 브랜드 로고 정확도 제한 | 프로덕션에서 로고 텍스처 별도 처리 검토 |
| 3 | 8 스텝 생성 한계 | 복잡한 패턴(체크, 스트라이프)의 공간 정확도 한계 | 스텝 수 증가 (속도 트레이드오프) |

### 2.6 API 인터페이스

**Gradio Web UI + API** (Cell H, `share=True`):

| 파라미터 | 타입 | 기본값 | 설명 |
|---------|------|--------|------|
| `front_image` | Image | 필수 | 정면 의류 사진 |
| `back_image` | Image | 필수 | 후면 의류 사진 |
| `guidance` | float | 2.5 | Guidance scale (1~10) |
| `num_steps` | int | 8 | 추론 스텝 수 (4~50) |
| `seed` | int | 42 | 랜덤 시드 |
| `out_w` | int | 1536 | 출력 너비 (1024/1280/1536) |
| `out_h` | int | 1024 | 출력 높이 (768/1024) |

**반환값**: `(front_tpose: Image, back_tpose: Image, info: str)`

---

## 3. 모델 의존성 매트릭스

| 모델 | 파라미터 | VRAM | 용도 | 라이선스 |
|------|---------|------|------|---------|
| FLUX.2 Klein 9B | 9B | ~29GB | T-Pose 이미지 생성 | 확인 필요 |
| Qwen2.5-VL-3B-Instruct | 3B | ~6GB | 의류 캡셔닝 + 방향/로고 감지 | Apache 2.0 |
| Qwen3-8B (FLUX.2 내장 인코더) | 8B | (FLUX.2에 포함) | 텍스트 인코딩 | 확인 필요 |

---

## 4. 프로토타입 성숙도 및 프로덕션 전환

### 4.1 성숙도 현황

| 항목 | 상태 |
|------|------|
| 구현 완료 | O |
| Colab 검증 | O (모델 로드 + 캡셔닝 + 추론) |
| API 테스트 | 부분 (Gradio) |
| 프로덕션 준비도 | 높음 — 에셋 파이프라인 통합 가능 |

### 4.2 프로덕션 전환 시 고려사항

| 항목 | 현재 (프로토타입) | 프로덕션 목표 |
|------|-----------------|--------------|
| 런타임 | Google Colab | 셀프호스트 GPU 서버 (A100/H100) |
| API | Gradio (share=True) | FastAPI REST API + 큐 시스템 |
| 모델 관리 | HuggingFace 직접 다운로드 | 모델 레지스트리 + 버전 관리 |
| 스케일링 | 단일 GPU | GPU 클러스터 + 로드 밸런싱 |
| 모니터링 | Colab 출력 | Prometheus + Grafana |
| 라이선스 | 프로토타입 | FLUX.2 상업 라이선스 확인 필수 |
| 에러 처리 | 기본 try/except | 재시도 로직 + 데드레터 큐 + 알림 |

### 4.3 에셋 파이프라인 통합 위치

```
Step 0: 업체 상품 등록
    ↓
Step 0.5: T-Pose 정규화 (flux2-tpose) ← 프로토타입 검증 완료, 본 문서
    ↓
Step 1: Image-to-3D + PBR (TRELLIS.2)
    ↓
Step 2: Blender 후처리
    ↓
Step 3: 에셋 최적화 (Draco + KTX2)
    ↓
CDN 서빙 → WebAR 실시간 시착
```

---

## 5. 주요 실패 기록 및 교훈

| # | 시도 | 실패 원인 | 교훈 |
|---|------|----------|------|
| 1 | Florence-2 VLM | transformers 5.x `lm_head` 버그 | 메이저 프레임워크 버전 업 시 모델 호환성 반드시 사전 검증 |
| 2 | 2단계 T-Pose (정면→후면 템플릿) | 색상/소재 정보 손실 | In-context conditioning은 시각 토큰 의존도가 매우 높음 |

---

## 부록: 프로토타입 브랜치 커밋 통계

| 브랜치 | 커밋 수 | 변경 파일 | 추가/삭제 라인 |
|--------|---------|----------|---------------|
| `prototype/flux2-tpose` | 초기 구현 | flux2-tpose 레시피 | T-Pose 변환 핵심 코드 |
| `prototype/trellis2` | 54 | 141 | +17,838 / -25,728 |
| `prototype/ar-vton-pipeline` | trellis2 기반 확장 | 파이프라인 통합 검증 | 에셋 파이프라인 연동 |

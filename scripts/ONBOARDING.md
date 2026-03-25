# AI 파이프라인 통합 — 온보딩 가이드

## 현재 상태

`integration/ai-pipeline-rehearsal` 브랜치에 MR#2(의류 파이프라인) + MR#3(body-avatar) 전체 구현이 완료되어 있다.
10개 커밋, 183개 테스트 통과, 문서 드리프트 정리 완료.

## 브랜치

```
git checkout integration/ai-pipeline-rehearsal
```

## 구현 완료 항목

### MR#2: 의류 파이프라인
- `colab_gradio.py`: Gradio 공통 래퍼 (to_thread + wait_for)
- `flux_tpose.py`: flux2-tpose /convert (front 필수, back 선택)
- `trellis.py`: Bearer + Gradio 이중 provider, runtime_state, 9-arg positional
- `generate_3d.py`: runtime guard (503), front-only 허용
- `pipeline.py`: flux→trellis→rigging 통합, sample fallback 차단
- `garment.py`: source/internal 이미지 분리, detail source-only override
- face count 5000 통일
- `image_validation.py`: 공통 이미지 검증 helper

### MR#3: Body Avatar
- `generated_avatar.py`: ORM (user_id UNIQUE, JSON, failed CHECK)
- `sam3d.py`: SAM3D Colab /generate 호출
- `body_avatar.py`: same-user lock, upsert, source photo private
- `body_avatar API`: POST /body-avatars/generate (self-service, vendor 차단)

## 수동 테스트 방법

### 1. Colab 노트북 실행
3개 노트북을 각각 Colab에서 실행하여 Gradio URL을 얻는다:
- `ever/colab/flux2-tpose/flux2-tpose.ipynb` → FLUX URL
- `ever/colab/trellis2/trellis2.ipynb` → TRELLIS URL
- `ever/colab/sam3d-body-avatar/sam3d-body-avatar.ipynb` → SAM3D URL

### 2. Gradio 직접 테스트 (서버 없이)
```bash
cd ever/backend
pip install gradio_client

FLUX_TPOSE_URL=https://xxx.gradio.live \
TRELLIS_GRADIO_URL=https://yyy.gradio.live \
SAM3D_URL=https://zzz.gradio.live \
TEST_GARMENT_IMAGE=./test_shirt.png \
TEST_BODY_PHOTO=./my_photo.jpg \
python ../scripts/test_pipeline_manual.py
```

### 3. FastAPI 서버 통합 테스트
```bash
# .env 설정
TRELLIS_PROVIDER=gradio
TRELLIS_GRADIO_URL=https://yyy.gradio.live
FLUX_TPOSE_API_URL=https://xxx.gradio.live
SAM3D_API_URL=https://zzz.gradio.live
INTERNAL_GENERATE_3D_ENABLED=true
BODY_AVATAR_ENABLED=true

# 서버 실행
uvicorn app.main:app --reload

# 테스트 스크립트로 통합 테스트
API_BASE=http://localhost:8000 \
API_TOKEN=<JWT토큰> \
python ../scripts/test_pipeline_manual.py
```

### 4. pytest 실행
```bash
cd ever/backend
python -m pytest tests/unit/ tests/integration/ tests/features/ \
  -k "colab or flux or trellis or generate_3d or pipeline or garment or sam3d or body_avatar or config_validation" \
  --tb=short -q
```

## 하드룰 체크리스트

1. prepare_generate_3d_request() 첫 줄 runtime guard
2. 공개 image API source-only
3. detail response source-only override
4. Gradio 전부 to_thread + wait_for
5. TRELLIS_PROVIDER validator + 503
6. flux 실패 즉시 에러 (폴백 금지)
7. stale tpose_back cleanup
8. body-avatar self-service, vendor 403
9. same-user 409 lock
10. generated_avatars JSON, uselist=False, failed CHECK
11. photo 검증 공통 helper

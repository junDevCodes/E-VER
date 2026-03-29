# Colab GPU Service HTTP Contract v1.0

> 모든 Colab GPU 서비스(Trellis, UniRig, Masking, VTON FLUX)가 따르는 공통 HTTP API 계약.
> Backend의 `colab_api.py` 클라이언트가 이 계약을 전제로 동작한다.

---

## 1. 인증

모든 요청에 `X-API-Key` 헤더를 포함한다.

```
X-API-Key: {서비스별_API_KEY}
```

인증 실패 시 `401 Unauthorized`를 반환한다.

---

## 2. Health Check

```
GET /health
```

**응답 (200 OK):**
```json
{
  "status": "ok",
  "service": "trellis | unirig | masking | vton_flux",
  "service_instance_id": "uuid (노트북 기동마다 새로 생성)",
  "started_at": "2026-03-27T12:34:56Z",
  "model_ready": true,
  "gpu": "NVIDIA A100-SXM4-40GB",
  "vram_used_gb": 12.34,
  "vram_total_gb": 40.00,
  "active_tasks": 1
}
```

**핵심 필드:**
- `service_instance_id`: 노트북 재시작 감지용. Backend는 poll 중 이 값이 바뀌면 현재 stage를 실패로 간주하고 예외를 발생시킨다. 재제출 여부는 상위 오케스트레이터가 결정한다.
- `model_ready`: 모델 로딩 완료 전에는 `false`. Backend는 `false`일 때만 거부하며, 필드가 아예 없으면 `status == ok`인 legacy 응답으로 간주하고 통과시킨다.

---

## 3. 비동기 Task 제출

각 서비스의 submit endpoint:

| Service | Endpoint | Input |
|---------|----------|-------|
| Trellis | `POST /generate` | `multipart: image` + form params |
| UniRig | `POST /auto_rig` | `multipart: input_glb` |
| Masking | `POST /mask_clothing` | `multipart: input_glb` |
| VTON | `POST /generate` | `multipart: person_image` + form params |

**응답 (202 Accepted):**
```json
{
  "task_id": "uuid",
  "status": "queued",
  "status_url": "/tasks/{task_id}",
  "result_url": "/tasks/{task_id}/result"
}
```

---

## 4. Task 상태 조회

```
GET /tasks/{task_id}
```

**응답 (200 OK):**
```json
{
  "task_id": "uuid",
  "status": "queued | waiting_gpu | running | completed | failed",
  "created_at": "ISO8601",
  "started_at": "ISO8601 | null",
  "completed_at": "ISO8601 | null",
  "error": "에러 메시지 | null",
  "service_instance_id": "uuid",
  "result": {
    "filename": "output.glb",
    "media_type": "model/gltf-binary",
    "download_url": "/tasks/{task_id}/result",
    "size_bytes": 1234567
  }
}
```

**Terminal states:** `completed`, `failed`
**Non-terminal states:** `queued`, `waiting_gpu`, `running`

`result` 필드는 `status == "completed"`일 때만 존재한다.

---

## 5. 결과 다운로드

```
GET /tasks/{task_id}/result
```

**응답:** 파일 바이너리 (Content-Type에 따라 `model/gltf-binary` 또는 `image/jpeg`)

VTON 호환 alias: `GET /tasks/{task_id}/image` (JPEG 결과)

추가 호환 규칙:
- Backend는 task 상태 응답의 `result.download_url`을 우선 사용한다.
- legacy VTON 응답이 `image_url`만 반환해도 download path fallback으로 허용한다.

---

## 6. 동기 엔드포인트 (VTON 전용)

VTON 서비스만 추가 동기 엔드포인트를 제공:

| Endpoint | Purpose | 응답 시간 |
|----------|---------|----------|
| `POST /analyze` | 체형 분석 + 핏 평가 + 프롬프트 생성 | 5-40초 |
| `POST /recognize` | 의류 이미지 → 카테고리 자동 인식 | 5-10초 |

---

## 7. ngrok 서버 시작 규칙

```python
from pyngrok import ngrok

# 반드시 reserved domain을 지정한다 (고정 URL)
ngrok.set_auth_token(NGROK_AUTH_TOKEN)
public_url = ngrok.connect(
    addr=SERVER_PORT,
    proto="http",
    domain=NGROK_DOMAIN,  # 예: "trellis2-dev.ngrok-free.dev"
).public_url
```

**필수 환경변수:**
- `NGROK_AUTH_TOKEN`: ngrok 계정 인증 토큰
- `NGROK_DOMAIN`: 예약된 고정 도메인
- `API_KEY`: 서비스 인증 키
- `HF_TOKEN`: HuggingFace gated model 접근 (서비스별)

**금지사항:**
- API key를 notebook output에 평문 출력하지 않는다
- `allow_origins=['*']`를 사용하지 않는다 (backend origin만 허용)

---

## 8. Task 생명주기 규칙

- 모든 task는 per-request 격리 workdir를 가진다: `/content/{service}_jobs/{task_id}/`
- TTL: 완료/실패 후 6시간 (21600초) 이내 자동 정리
- 부분 출력은 성공으로 간주하지 않는다
- 파일 검증 (GLB magic bytes, JPEG header 등)은 notebook 내부 1차 + backend 2차로 이중 검증

---

## 9. Backend 클라이언트 규칙

Backend(`colab_api.py`)가 이 계약을 사용할 때:

1. **Health check first**: task 제출 전 `/health` 확인. `model_ready`가 명시적으로 `false`이면 거부하고, 필드가 없으면 legacy 호환으로 통과
2. **Submit**: multipart POST → 202 수신 → `task_id` 획득
3. **Poll**: `GET /tasks/{task_id}`를 `poll_interval_seconds` 간격으로 반복
4. **Download**: terminal state `completed` 시 `result.download_url`에서 스트리밍 다운로드
5. **Instance restart detection**: poll 중 `service_instance_id` 변경 감지 시 예외 발생. 재제출은 상위 서비스가 담당
6. **Timeout**: submit/poll/download 각각 별도 timeout 적용

---

## 10. 서비스별 설정 요약

| Service | Submit Timeout | Poll Interval | Task Timeout | Download Timeout | Concurrency |
|---------|---------------|---------------|-------------|-----------------|-------------|
| Trellis | 30s | 5s | 300s | 300s | 1 |
| UniRig | 30s | 10s | 900s | 900s | 1 |
| Masking | 30s | 5s | 120s | 120s | 2 |
| VTON | 30s | 5s | 600s (generate) | 60s | 1 |

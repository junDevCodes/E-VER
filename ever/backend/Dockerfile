FROM python:3.11-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .

RUN mkdir -p \
    /app/data/uploads \
    /app/data/assets/glb \
    /app/data/assets/rigged \
    /app/data/assets/garments \
    /app/data/assets/thumbnails

EXPOSE 8000

# ── dev: 핫 리로드 (root OK — 로컬 전용) ──
FROM base AS dev
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]

# ── prod: 비 root 유저로 실행 ──
FROM base AS prod

ARG APP_UID=1000
ARG APP_GID=1000

RUN groupadd --gid "${APP_GID}" appgroup && \
    useradd --uid "${APP_UID}" --gid appgroup --create-home appuser && \
    chown -R appuser:appgroup /app

# Prometheus 멀티프로세스 모드: 워커별 메트릭을 공유 디렉토리로 통합
ENV PROMETHEUS_MULTIPROC_DIR=/tmp/prometheus_multiproc
RUN mkdir -p /tmp/prometheus_multiproc && \
    chown appuser:appgroup /tmp/prometheus_multiproc

USER appuser
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "4"]

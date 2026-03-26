FROM python:3.11-slim AS base

ARG BLENDER_VERSION=4.3.2
ARG BLENDER_SERIES=4.3

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        libdbus-1-3 \
        libegl1 \
        libgl1 \
        libopenal1 \
        libopengl0 \
        libsm6 \
        libtbb12 \
        libtbbmalloc2 \
        libwayland-client0 \
        libwayland-egl1 \
        libx11-6 \
        libxcb1 \
        libxcursor1 \
        libxfixes3 \
        libxi6 \
        libxinerama1 \
        libxkbcommon0 \
        libxrandr2 \
        libxrender1 \
        libxxf86vm1 \
        xz-utils && \
    curl -fsSL "https://download.blender.org/release/Blender${BLENDER_SERIES}/blender-${BLENDER_VERSION}-linux-x64.tar.xz" -o /tmp/blender.tar.xz && \
    mkdir -p /opt && \
    tar -xJf /tmp/blender.tar.xz -C /opt && \
    mv "/opt/blender-${BLENDER_VERSION}-linux-x64" /opt/blender && \
    ln -sf /opt/blender/blender /usr/local/bin/blender && \
    rm -f /tmp/blender.tar.xz && \
    rm -rf /var/lib/apt/lists/*

ENV PATH="/opt/blender:${PATH}" \
    BLENDER_PATH="/usr/local/bin/blender" \
    BLENDER_EXTERN_DRACO_LIBRARY_PATH="/opt/blender/4.3/python/lib/python3.11/site-packages/libextern_draco.so"

WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .

RUN mkdir -p \
    /app/data/uploads \
    /app/data/avatar-sources \
    /app/data/assets/glb \
    /app/data/assets/rigged \
    /app/data/assets/garments \
    /app/data/assets/body-presets \
    /app/data/assets/avatars \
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

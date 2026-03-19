FROM python:3.11-slim

ARG BLENDER_VERSION=4.3.2
ARG BLENDER_SERIES=4.3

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

ENV PATH="/opt/blender:${PATH}"
ENV BLENDER_EXTERN_DRACO_LIBRARY_PATH="/opt/blender/4.3/python/lib/python3.11/site-packages/libextern_draco.so"

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

RUN mkdir -p /app/uploads

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]

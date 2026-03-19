FROM jenkins/jenkins:lts-jdk21

# ─────────────────────────────────────────────────────────────────
# 마운트 오버라이드 고려사항:
#
# /var/jenkins_home (named volume: jenkins_data)
#   → 첫 기동: /usr/share/jenkins/ref/ 내용이 자동 복사됨
#   → 이후 기동: 볼륨 데이터 유지, ref 재복사 없음
#   → 여기에 bind mount를 겹치면 Jenkins 기본 파일 전부 소실
#   → 따라서 JCasC 설정은 /var/jenkins_casc (외부 경로)에 마운트
#
# /usr/share/jenkins/ref/plugins/
#   → 이미지 빌드 시 plugins.txt 기반으로 플러그인 사전 설치
#   → 첫 기동 시 named volume으로 복사됨
#   → 이후 볼륨에 이미 플러그인이 있으므로 재복사 안됨
#   → ⚠ 플러그인 업데이트 시: 볼륨 삭제 후 재기동 또는 UI에서 수동 업데이트
# ─────────────────────────────────────────────────────────────────

# ── Setup Wizard 비활성화 (JCasC로 대체) ──
ENV JAVA_OPTS="-Djenkins.install.runSetupWizard=false -Xmx512m \
    -Dhudson.model.DirectoryBrowserSupport.CSP=\"sandbox; default-src 'none'; img-src 'self'; style-src 'self';\""
ENV JENKINS_OPTS="--prefix=/jenkins"
ENV CASC_JENKINS_CONFIG="/var/jenkins_casc"

# ── 플러그인 사전 설치 ──
# 이미지 빌드 단계에서 설치 → 컨테이너 첫 기동 시간 대폭 단축
# /usr/share/jenkins/ref/plugins/ 에 설치되고 첫 기동 시 JENKINS_HOME으로 복사
COPY plugins.txt /usr/share/jenkins/ref/plugins.txt
RUN jenkins-plugin-cli --plugin-file /usr/share/jenkins/ref/plugins.txt

# ── Docker CLI 설치 (호스트 docker.sock 사용) ──
# Docker 데몬은 설치하지 않음 — 호스트 소켓을 bind mount하여 CLI만 사용
USER root
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        gnupg && \
    install -m 0755 -d /etc/apt/keyrings && \
    curl -fsSL https://download.docker.com/linux/debian/gpg \
        -o /etc/apt/keyrings/docker.asc && \
    chmod a+r /etc/apt/keyrings/docker.asc && \
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] \
        https://download.docker.com/linux/debian \
        $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
        > /etc/apt/sources.list.d/docker.list && \
    apt-get update && \
    apt-get install -y --no-install-recommends docker-ce-cli docker-compose-plugin && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/*
USER jenkins

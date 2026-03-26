# E-ver 프로젝트 API 문서 프론트엔드

## 프로젝트 실행

```bash
pnpm i
pnpm dev
```

## SDK 로컬 검증

`frontend`에서 로컬 `sdk` 변경사항을 확인할 때는 `package.json`을 손으로 `link:`로 바꾸지 않고 tarball 설치 스크립트를 사용합니다.

```bash
# frontend 디렉토리에서 실행
pnpm run sdk:use-tarball
```

이 명령은 아래 순서로 동작합니다.

1. `../sdk`에서 `pnpm build`
2. `../sdk/.tarballs/*.tgz` 생성
3. 생성된 tarball을 현재 `frontend`에 설치

검증이 끝나고 퍼블리시된 SDK 버전으로 되돌릴 때는 아래처럼 실행합니다.

```bash
# 예시: 1.0.3으로 복귀
pnpm run sdk:use-version -- 1.0.3
```

권장 흐름은 다음과 같습니다.

1. SDK 수정
2. `frontend`에서 `pnpm run sdk:use-tarball`
3. `frontend` 빌드/테스트로 검증
4. SDK publish
5. `frontend`에서 `pnpm run sdk:use-version -- <published-version>`
6. `frontend` 최종 빌드 후 배포

## 프로젝트 디렉토리 구조

```
📦 ever
├── 📂 sdk/               # sdk
├── 📂 frontend/          # 프론트엔드
│   ├── 📂 src/
│   │   ├── 📂 app/
│   │   ├── 📂 components
│   │   │   ├── 📂 common/
│   │   │   └── 📂 <page>/
│   │   ├── 📂 ar/
│   │   ├── 📂 scene/
│   │   ├── 📂 hooks/
│   │   │   ├── 📂 common/
│   │   │   └── 📂 <domain>/
│   │   ├── 📂 services/<domain>/
│   │   ├── 📂 stores/<domain>/
│   │   ├── 📂 utils/
│   │   └── 📂 assets/
│   └── ...
├── 📂 backend/           # 백엔드
│   ├── 📂 src/
│   │   ├── 📂 controllers/
│   │   ├── 📂 services/
│   │   ├── 📂 repositories/
│   │   ├── 📂 models/
│   │   ├── 📂 config/
│   │   └── 📂 utils/
│   └── ...
├── 📂 data/              # 데이터 파이프라인
│   ├── 📂 datasets/
│   ├── 📂 preprocessing/
│   ├── 📂 models/
│   ├── 📂 notebooks/
│   └── 📂 scripts/
├── 📂 embedded/          # 임베디드 / 비전
│   ├── 📂 vision/
│   ├── 📂 drivers/
│   └── 📂 configs/
├── 📂 infra/             # 인프라 / 배포
│   ├── 📂 docker/
│   ├── 📂 nginx/
│   ├── 📂 scripts/
│   └── 📂 k8s/           # (선택)
├── 📂 docs/              # 프로젝트 문서
│   ├── 📂 api/
│   ├── 📂 architecture/
│   └── 📂 meeting/
├── .gitignore
├── .gitlab-ci.yml
├── docker-compose.yml
└── README.md
```

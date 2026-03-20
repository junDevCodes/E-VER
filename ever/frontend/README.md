# E-ver 프로젝트 API 문서 프론트엔드

## 프로젝트 실행

```bash
cd ever/sdk
pnpm build
pnpm link --global
cd ../frontend
pnpm add ../sdk
```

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

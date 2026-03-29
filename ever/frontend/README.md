# E-VER Frontend

Next.js 16 기반 프론트엔드이다. 업체 의류 등록/카탈로그 관리 UI와 WebAR 피팅 UI를 함께 포함한다.

## 실행

```bash
pnpm install
pnpm dev
```

개발 서버는 기본적으로 `next dev`를 사용한다. Docker 개발 환경에서는 Windows bind mount 이슈를 피하기 위해 polling 기반 파일 감지를 사용한다.

## 주요 API 연동

- 의류 CRUD/이미지 업로드: `lib/api/garment.ts`
- 내부 `generate-3d` 상태 API: `POST/GET /api/v1/garments/{id}/generate-3d*`
- 카탈로그 고정모델 파이프라인 API: `POST /api/v1/garments/{id}/catalog-pipeline/run`, `GET /status`, `GET /catalog-assets`
- 현재 업체 의류 등록 폼은 `components/team/GarmentUploadForm.tsx`에서 `catalog-pipeline/run`을 호출한다.
- 단, 기본 backend 설정에서 `AUTO_PIPELINE_ON_FRONT_UPLOAD=true`이면 front 이미지 업로드 시 기존 front-image pipeline도 함께 트리거될 수 있다.

## SDK 로컬 검증

`frontend`에서 로컬 `sdk` 변경사항을 확인할 때는 tarball 설치 스크립트를 사용한다.

```bash
pnpm run sdk:use-tarball
pnpm run sdk:use-version -- 1.0.3
```

## 현재 디렉토리 구조

```
frontend/
├── app/                 # App Router 페이지
├── components/          # 화면/도메인 컴포넌트
├── hooks/               # 커스텀 훅
├── lib/                 # API, AR, 유틸리티
├── public/              # 정적 자산
├── tests/               # unit/integration 테스트
├── Dockerfile           # dev/prod 멀티스테이지
├── next.config.ts       # standalone + rewrites
├── package.json
└── tsconfig.json
```

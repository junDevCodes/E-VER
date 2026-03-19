# STEP 1 - TASK 1: 프로젝트 초기 설정

## 메타정보
| 항목 | 값 |
|------|------|
| Task ID | STEP1_TASK1 |
| 선행 작업 | 없음 (최초 작업) |
| 병렬 그룹 | STEP 1 (단독) |
| 작업 디렉토리 | `C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104` |

## 프로젝트 컨텍스트
웹 브라우저 기반 AR 가상 피팅 프로토타입을 구축한다. Next.js + React Three Fiber 프론트엔드, FastAPI 백엔드, Blender 리깅 파이프라인, MediaPipe 포즈 추적, Cloth Physics 시뮬레이션으로 구성된다.

TRELLIS.2 3D 생성 모델은 직접 실행 불가하므로 사전 생성된 GLB 파일을 사용하고, 신체 측정 코드는 `feat/LJY_body_measure` 브랜치에서 복사한다.

## 작업 목표
프로젝트 브랜치 생성, 디렉토리 구조 수립, Next.js/FastAPI 초기화, 기존 코드 복사를 완료하여 후속 STEP 2의 4개 병렬 에이전트가 즉시 작업을 시작할 수 있는 상태를 만든다.

## 상세 작업 지시

### 1. 브랜치 생성

```bash
cd C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104
git checkout dev
git pull origin dev
git checkout -b feat/ar-prototype
```

### 2. 디렉토리 구조 생성

아래 구조를 정확히 생성한다:

```
S14P21M104/
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   └── page.tsx
│   │   ├── components/
│   │   │   ├── scene/           # Three.js 3D 씬 컴포넌트
│   │   │   ├── pose/            # MediaPipe + Kalidokit
│   │   │   ├── ui/              # UI 컴포넌트
│   │   │   └── measurement/     # 신체 측정 UI
│   │   ├── hooks/               # Custom React hooks
│   │   ├── lib/
│   │   │   ├── physics/         # Cloth simulation
│   │   │   ├── pose/            # Pose solver 유틸리티
│   │   │   └── measurement/     # 측정 로직
│   │   └── types/               # TypeScript 타입 정의
│   ├── public/
│   │   └── models/              # GLB 파일
│   ├── package.json
│   ├── tsconfig.json
│   └── next.config.ts
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py
│   │   ├── api/
│   │   │   ├── __init__.py
│   │   │   ├── garment.py
│   │   │   ├── measurement.py
│   │   │   └── pipeline.py
│   │   ├── services/
│   │   │   ├── __init__.py
│   │   │   ├── rigging.py
│   │   │   └── garment.py
│   │   ├── models/
│   │   │   ├── __init__.py
│   │   │   └── schemas.py
│   │   └── core/
│   │       ├── __init__.py
│   │       └── config.py
│   ├── scripts/
│   │   └── blender/
│   │       └── auto_rig.py
│   ├── requirements.txt
│   └── uploads/                 # 업로드 파일 저장 (gitignored)
├── assets/
│   ├── glb/                     # 원본 GLB
│   └── rigged/                  # 리깅된 GLB 출력
├── measurement/                 # feat/LJY_body_measure 복사본
│   ├── contract_api/
│   └── webcam-baseline/
└── docs/
    └── ar-prototype-tasks/      # 이 태스크 문서들
```

### 3. Next.js 프로젝트 초기화

`frontend/` 디렉토리에서 Next.js 프로젝트를 초기화한다.

```bash
cd frontend
npx create-next-app@latest . --typescript --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm
```

만약 이미 디렉토리가 존재해서 실패하면, 빈 디렉토리에서 생성 후 파일을 이동하거나 수동으로 package.json을 작성한다.

**package.json에 추가할 핵심 의존성:**

```bash
npm install three @react-three/fiber @react-three/drei @mediapipe/tasks-vision kalidokit leva zustand
npm install -D @types/three
```

최종 `package.json` dependencies (주요 항목):
```json
{
  "dependencies": {
    "next": "^14.0.0",
    "react": "^18.0.0",
    "react-dom": "^18.0.0",
    "three": "^0.170.0",
    "@react-three/fiber": "^8.0.0",
    "@react-three/drei": "^9.0.0",
    "@mediapipe/tasks-vision": "^0.10.0",
    "kalidokit": "^1.1.0",
    "leva": "^0.9.0",
    "zustand": "^5.0.0"
  },
  "devDependencies": {
    "@types/three": "^0.170.0",
    "typescript": "^5.0.0"
  }
}
```

### 4. TypeScript 설정

`frontend/tsconfig.json`에 Three.js 관련 설정 확인:

```json
{
  "compilerOptions": {
    "strict": true,
    "target": "ES2017",
    "lib": ["dom", "dom.iterable", "esnext"],
    "jsx": "preserve",
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "esModuleInterop": true,
    "paths": {
      "@/*": ["./src/*"]
    }
  }
}
```

### 5. Next.js 설정

`frontend/next.config.ts`:

```typescript
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['three'],
  webpack: (config) => {
    config.module.rules.push({
      test: /\.glb$/,
      type: 'asset/resource',
    });
    return config;
  },
};

export default nextConfig;
```

### 6. FastAPI 백엔드 초기화

`backend/requirements.txt`:

```
fastapi==0.115.0
uvicorn[standard]==0.32.0
python-multipart==0.0.12
pydantic==2.10.0
aiofiles==24.1.0
python-dotenv==1.0.1
```

`backend/app/main.py` (최소 스켈레톤):

```python
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

app = FastAPI(title="AR-VTON API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health")
async def health():
    return {"status": "ok"}
```

`backend/app/core/config.py`:

```python
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent.parent
UPLOAD_DIR = BASE_DIR / "uploads"
ASSETS_DIR = BASE_DIR.parent / "assets"
GLB_DIR = ASSETS_DIR / "glb"
RIGGED_DIR = ASSETS_DIR / "rigged"

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
```

모든 `__init__.py` 파일은 빈 파일로 생성한다.

### 7. 샘플 GLB 파일 복사

```bash
cp "C:/Users/SSAFY/Desktop/project_ssafy/test_sample/sample_2026-03-05T063922.644.glb" \
   "C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104/assets/glb/sample_garment.glb"

cp "C:/Users/SSAFY/Desktop/project_ssafy/test_sample/sample_2026-03-05T063922.644.glb" \
   "C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104/frontend/public/models/sample_garment.glb"
```

### 8. feat/LJY_body_measure 코드 복사

```bash
cd C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104

# contract_api 복사
git show origin/feat/LJY_body_measure:contract_api/contracts.py > measurement/contract_api/contracts.py
git show origin/feat/LJY_body_measure:contract_api/service.py > measurement/contract_api/service.py
git show origin/feat/LJY_body_measure:contract_api/main.py > measurement/contract_api/main.py
git show origin/feat/LJY_body_measure:contract_api/errors.py > measurement/contract_api/errors.py

# webcam-baseline 복사
git show origin/feat/LJY_body_measure:webcam-baseline/app.js > measurement/webcam-baseline/app.js
git show origin/feat/LJY_body_measure:webcam-baseline/index.html > measurement/webcam-baseline/index.html
git show origin/feat/LJY_body_measure:webcam-baseline/styles.css > measurement/webcam-baseline/styles.css
```

주의: 파일이 없거나 경로가 다를 수 있다. `git ls-tree origin/feat/LJY_body_measure --name-only -r` 로 실제 파일 목록을 먼저 확인한 후 복사한다.

### 9. .gitignore 업데이트

프로젝트 루트 `.gitignore`에 다음 항목 추가 (기존 내용 유지):

```
# Uploads
backend/uploads/

# GLB files (대용량)
*.glb

# Python
__pycache__/
*.pyc
.venv/
venv/

# Node
node_modules/
.next/

# Environment
.env
.env.local
```

주의: `*.glb`를 gitignore하면 GLB 파일이 추적되지 않는다. 프로토타입에서는 GLB를 직접 커밋하지 않고 로컬에서만 사용한다. 만약 GLB를 커밋해야 한다면 이 규칙을 제거한다.

### 10. 기본 앱 페이지 플레이스홀더

`frontend/src/app/page.tsx`:

```tsx
export default function Home() {
  return (
    <main className="w-full h-screen bg-black flex items-center justify-center">
      <h1 className="text-white text-2xl">AR-VTON Prototype</h1>
      <p className="text-gray-400 mt-2">Loading...</p>
    </main>
  );
}
```

### 11. 빌드 확인

```bash
# Frontend 빌드 테스트
cd C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104/frontend
npm run dev &
# 잠시 후 종료. 빌드 에러 없는지만 확인

# Backend 실행 테스트
cd C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104/backend
pip install -r requirements.txt
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 &
# /health 엔드포인트 응답 확인 후 종료
```

## 생성 파일 전체 목록

```
frontend/
├── src/app/page.tsx
├── src/app/layout.tsx (create-next-app 자동 생성)
├── src/app/globals.css (create-next-app 자동 생성)
├── src/components/scene/.gitkeep
├── src/components/pose/.gitkeep
├── src/components/ui/.gitkeep
├── src/components/measurement/.gitkeep
├── src/hooks/.gitkeep
├── src/lib/physics/.gitkeep
├── src/lib/pose/.gitkeep
├── src/lib/measurement/.gitkeep
├── src/types/.gitkeep
├── public/models/sample_garment.glb
├── package.json
├── tsconfig.json
├── next.config.ts
└── tailwind.config.ts (자동 생성)

backend/
├── app/__init__.py
├── app/main.py
├── app/api/__init__.py
├── app/api/garment.py (빈 파일)
├── app/api/measurement.py (빈 파일)
├── app/api/pipeline.py (빈 파일)
├── app/services/__init__.py
├── app/services/rigging.py (빈 파일)
├── app/services/garment.py (빈 파일)
├── app/models/__init__.py
├── app/models/schemas.py (빈 파일)
├── app/core/__init__.py
├── app/core/config.py
├── scripts/blender/auto_rig.py (빈 파일)
├── requirements.txt
└── uploads/.gitkeep

assets/
├── glb/sample_garment.glb
└── rigged/.gitkeep

measurement/
├── contract_api/contracts.py
├── contract_api/service.py
├── contract_api/main.py
├── contract_api/errors.py
├── webcam-baseline/app.js
├── webcam-baseline/index.html
└── webcam-baseline/styles.css
```

## 검증 체크리스트

- [ ] `feat/ar-prototype` 브랜치가 dev 기반으로 생성됨
- [ ] `frontend/` 에서 `npm run dev` 실행 시 에러 없이 시작됨
- [ ] `backend/` 에서 `uvicorn app.main:app` 실행 시 `/health` 응답 정상
- [ ] `frontend/public/models/sample_garment.glb` 파일 존재 (13.4MB)
- [ ] `assets/glb/sample_garment.glb` 파일 존재
- [ ] `measurement/contract_api/service.py` 파일 존재 (복사 완료)
- [ ] `measurement/webcam-baseline/app.js` 파일 존재 (복사 완료)
- [ ] 모든 디렉토리 구조가 위 명세와 일치
- [ ] Three.js, R3F, MediaPipe 등 핵심 패키지가 `node_modules/`에 설치됨
- [ ] `.gitignore`에 uploads, node_modules, .next, __pycache__ 포함됨

## 주의사항
- `create-next-app`이 대화형 프롬프트를 띄울 수 있다. 비대화형 옵션을 사용하거나, 직접 package.json을 작성하여 `npm install`로 처리한다.
- GLB 파일은 13.4MB이므로 Git에 커밋하지 않는다. `.gitignore`에 포함되어 있는지 확인한다.
- `feat/LJY_body_measure` 브랜치의 파일 경로가 다를 수 있으므로 `git ls-tree`로 먼저 확인한다.
- 빈 디렉토리는 Git이 추적하지 않으므로 `.gitkeep` 파일을 생성해야 한다.

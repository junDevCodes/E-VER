# SSAFY 14기 M104팀 특화 프로젝트

> 본 문서는 6인 팀 협업의 일관성과 효율을 위한 **프로젝트 컨벤션 및 협업 가이드**입니다.
> 모든 팀원은 본 문서를 숙지하고, 규칙을 준수해 주세요.

---

## 목차

0. [의류 에셋 작업 문서 체계](#0-의류-에셋-작업-문서-체계)
1. [팀 구성](#1-팀-구성)
2. [브랜치 전략](#2-브랜치-전략)
3. [커밋 컨벤션](#3-커밋-컨벤션)
4. [이슈 컨벤션](#4-이슈-컨벤션)
5. [PR(Merge Request) 컨벤션](#5-prmerge-request-컨벤션)
6. [코드 리뷰 규칙](#6-코드-리뷰-규칙)
7. [개발 워크플로우](#7-개발-워크플로우)
8. [네이밍 컨벤션](#8-네이밍-컨벤션)
9. [프로젝트 디렉토리 구조](#9-프로젝트-디렉토리-구조)
10. [기타 협업 규칙](#10-기타-협업-규칙)

---

## 0. 의류 에셋 작업 문서 체계

현재 의류 에셋 수동 작업은 `dev` 기반 파생 브랜치 `docs/garment-workflow`에서 문서 중심으로 정리한다.

| 문서 | 역할 | 사용 시점 |
|------|------|----------|
| `README.md` | 문서 체계와 진입점 안내 | 작업 시작 전 |
| `plan.md` | 전체 작업 순서, 단계별 산출물, 완료 기준 | 작업 계획 수립 / 진행 순서 확인 |
| `task.md` | Blender 수동 작업 절차 가이드 | 실제 수동 작업 수행 시 |
| `checklist.md` | 단계별 점검표와 합격 기준 | 작업 중간 점검 / 완료 판정 |

이번 문서 세트의 기준 입력물은 아래 2가지다.

- `Trellis` 기반 맨투맨 의류 에셋
- `MHR 126본 rigged_avatar.glb`

빠르게 시작할 때는 아래 순서만 따라가면 된다.

```text
plan.md
  -> 전체 작업 순서와 종료 기준 확인
task.md
  -> Blender에서 실제 수동 작업 수행
checklist.md
  -> 단계별 합격 여부 체크
README.md
  -> 문서 체계와 진입 순서 확인
```

---

## 1. 팀 구성

| 포지션 | 이름 | 역할 상세 |
|--------|------|-----------|
| **PM / Frontend** | TBD | 프로젝트 관리, 일정 조율, 프론트엔드 개발 겸임 |
| **Frontend** | TBD | UI/UX 구현, 화면 개발 |
| **Backend** | TBD | API 설계 및 서버 개발 |
| **Data** | TBD | 데이터 수집·가공·분석, 모델 학습 |
| **Embedded (Vision)** | TBD | 비전 모델 개발, 임베디드 연동 |
| **Infra** | TBD | CI/CD, 배포, 서버 인프라 관리 |

---

## 2. 브랜치 전략

### 2.1 브랜치 구조

```
main (배포용 · 보호 브랜치)
 └── dev (개발 메인 · 보호 브랜치)
      ├── feat/기능명
      ├── fix/버그명
      ├── docs/문서명
      ├── refactor/대상명
      ├── chore/작업명
      └── hotfix/긴급수정명
```

### 2.2 브랜치 규칙

| 브랜치 | 용도 | 보호 여부 | 머지 대상 |
|--------|------|-----------|-----------|
| `main` | 프로덕션 배포 | ✅ 보호 브랜치 | `dev` → `main` (릴리즈 시) |
| `dev` | 개발 통합 | ✅ 보호 브랜치 | 기능 브랜치 → `dev` (PR) |
| `feat/*` | 새로운 기능 개발 | ❌ | `dev` |
| `fix/*` | 버그 수정 | ❌ | `dev` |
| `docs/*` | 문서 작업 | ❌ | `dev` |
| `refactor/*` | 리팩토링 | ❌ | `dev` |
| `chore/*` | 기타 잡무 (설정, 의존성 등) | ❌ | `dev` |
| `hotfix/*` | 긴급 프로덕션 버그 수정 | ❌ | `main` + `dev` |

### 2.3 브랜치 네이밍 규칙

```
<타입>/<이슈번호>-<간단한-설명>
```

**예시:**

```
feat/12-로그인-기능
fix/35-토큰-만료-에러
docs/8-API-문서-작성
refactor/42-유저-서비스-리팩토링
chore/15-eslint-설정
hotfix/50-결제-오류-긴급수정
```

### 2.4 브랜치 생명주기

- 기능 브랜치는 **반드시 `dev`에서 분기**한다.
- PR 머지 완료 후 해당 기능 브랜치는 **즉시 삭제**한다.
- `main`, `dev` 브랜치에 **직접 push 금지** (반드시 PR을 통해 머지).
- 작업 시작 전 `dev` 브랜치를 **최신 상태로 pull** 후 분기한다.

---

## 3. 커밋 컨벤션

### 3.1 커밋 메시지 형식

```
<타입>(<범위>): <제목>

<본문> (선택)

<꼬리말> (선택)
```

### 3.2 타입 종류

| 타입 | 설명 | 예시 |
|------|------|------|
| `feat` | 새로운 기능 추가 | `feat(login): 소셜 로그인 기능 구현` |
| `fix` | 버그 수정 | `fix(auth): 토큰 만료 시 무한 로딩 수정` |
| `docs` | 문서 수정 (README, 주석 등) | `docs(api): 유저 API 명세서 작성` |
| `style` | 코드 포맷팅, 세미콜론 누락 등 (로직 변경 없음) | `style(common): 코드 포맷팅 적용` |
| `refactor` | 코드 리팩토링 (기능 변경 없음) | `refactor(user): 유저 서비스 로직 분리` |
| `test` | 테스트 코드 추가/수정 | `test(auth): 로그인 단위 테스트 추가` |
| `chore` | 빌드, 패키지 매니저, 설정 파일 수정 | `chore(deps): axios 버전 업데이트` |
| `ci` | CI/CD 설정 변경 | `ci(pipeline): 자동 배포 파이프라인 구축` |
| `perf` | 성능 개선 | `perf(query): 유저 목록 쿼리 최적화` |
| `design` | UI/UX 디자인 변경 | `design(main): 메인 페이지 레이아웃 수정` |
| `rename` | 파일/폴더 이름 변경 또는 이동 | `rename(components): 컴포넌트 폴더 구조 변경` |
| `remove` | 파일/폴더 삭제 | `remove(legacy): 미사용 레거시 코드 제거` |
| `init` | 프로젝트 초기 설정 | `init(project): 프로젝트 초기 세팅` |

### 3.3 범위 (Scope)

범위는 **변경이 적용되는 모듈/기능 단위**를 기재합니다.

```
feat(login): ...     # 로그인 기능
fix(payment): ...    # 결제 기능
docs(readme): ...    # README 문서
chore(docker): ...   # Docker 설정
ci(gitlab): ...      # GitLab CI 설정
```

### 3.4 커밋 메시지 규칙

- 제목은 **50자 이내**, 본문은 **72자 줄 바꿈** 권장
- 제목 끝에 **마침표(.) 금지**
- 제목은 **명령형/현재형** 사용 (`추가한다` ❌ → `추가` ✅)
- 본문은 **무엇을, 왜** 변경했는지 기재
- 하나의 커밋은 **하나의 논리적 변경**만 포함
- **WIP(Work In Progress) 커밋은 push 전 squash** 권장

### 3.5 커밋 메시지 예시

```
feat(camera): 실시간 객체 인식 카메라 모듈 구현

- OpenCV 기반 실시간 프레임 캡처 기능 추가
- YOLO 모델 연동을 위한 전처리 파이프라인 구성
- FPS 제한 옵션 추가 (기본값 30fps)

Resolves: #24
```

```
fix(api): 유저 프로필 조회 시 500 에러 수정

- null 체크 누락으로 인한 NullPointerException 수정
- 탈퇴 유저 조회 시 404 응답 반환하도록 변경

Fixes: #37
```

---

## 4. 이슈 컨벤션

### 4.1 이슈 라벨

| 라벨 | 색상(추천) | 설명 |
|------|-----------|------|
| `feat` | `#0075ca` | 새로운 기능 요청 |
| `bug` | `#d73a4a` | 버그 리포트 |
| `docs` | `#0075ca` | 문서 관련 |
| `refactor` | `#a2eeef` | 리팩토링 |
| `infra` | `#e4e669` | 인프라/배포 관련 |
| `design` | `#f9d0c4` | UI/UX 디자인 |
| `data` | `#bfd4f2` | 데이터/모델 관련 |
| `embedded` | `#c5def5` | 임베디드/비전 관련 |
| `urgent` | `#b60205` | 긴급 |
| `discussion` | `#d4c5f9` | 논의 필요 |

### 4.2 이슈 제목 형식

```
[타입] 이슈 제목
```

**예시:**

```
[feat] 소셜 로그인 기능 구현
[bug] 메인 페이지 이미지 로딩 실패
[infra] Docker Compose 환경 구성
[data] 학습 데이터 전처리 파이프라인 구축
```

### 4.3 이슈 템플릿

**기능 요청:**

```markdown
## 📌 기능 설명
<!-- 구현할 기능을 간단히 설명해 주세요 -->

## 🔧 상세 작업 내용
- [ ] 작업 항목 1
- [ ] 작업 항목 2
- [ ] 작업 항목 3

## 📎 참고 자료
<!-- 관련 문서, 디자인 시안, API 명세 등 -->

## 👤 담당자
<!-- @멘션 또는 이름 -->
```

**버그 리포트:**

```markdown
## 🐛 버그 설명
<!-- 어떤 버그인지 간단히 설명해 주세요 -->

## 🔁 재현 방법
1. '...'로 이동
2. '...' 클릭
3. '...' 확인

## ✅ 기대 동작
<!-- 정상적으로 동작해야 하는 결과 -->

## ❌ 실제 동작
<!-- 실제로 발생하는 결과 -->

## 📸 스크린샷
<!-- 해당 시 첨부 -->

## 💻 환경
- OS:
- Browser:
- Version:
```

---

## 5. PR(Merge Request) 컨벤션

### 5.1 PR 제목 형식

커밋 컨벤션과 동일한 형식을 따릅니다.

```
<타입>(<범위>): <제목>
```

**예시:**

```
feat(login): 소셜 로그인 기능 구현
fix(auth): 토큰 갱신 로직 수정
docs(api): REST API 명세서 작성
```

### 5.2 PR 템플릿

```markdown
## 📌 작업 내용
<!-- 어떤 작업을 했는지 간단히 설명해 주세요 -->

## 🔀 변경 사항
- 변경 사항 1
- 변경 사항 2
- 변경 사항 3

## 📸 스크린샷 (선택)
<!-- UI 변경이 있는 경우 첨부 -->

## ✅ 체크리스트
- [ ] 코드 컨벤션을 준수했는가?
- [ ] 불필요한 console.log / print 를 제거했는가?
- [ ] 셀프 코드 리뷰를 진행했는가?
- [ ] 테스트를 수행했는가?
- [ ] 충돌(Conflict)을 해결했는가?

## 🔗 관련 이슈
<!-- Closes #이슈번호 -->
```

### 5.3 PR 규칙

| 규칙 | 설명 |
|------|------|
| **타겟 브랜치** | 기능 브랜치 → `dev` (기본), `hotfix/*` → `main` + `dev` |
| **리뷰어 지정** | 최소 **1명 이상** 리뷰어 지정 필수 |
| **승인 조건** | 최소 **1명 이상** Approve 필요 |
| **머지 방식** | `Squash and Merge` 권장 (깔끔한 히스토리 유지) |
| **충돌 해결** | PR 작성자가 직접 충돌 해결 후 재요청 |
| **PR 크기** | 가능한 **작은 단위**로 PR 생성 (파일 변경 300줄 이내 권장) |
| **셀프 리뷰** | PR 올리기 전 **반드시 셀프 리뷰** 수행 |
| **WIP PR** | 미완성 PR은 제목에 `[WIP]` 접두사 추가, Draft로 생성 |

---

## 6. 코드 리뷰 규칙

### 6.1 리뷰어 가이드

- PR 등록 후 **24시간 이내** 리뷰 완료를 목표로 한다.
- 단순한 승인보다 **건설적인 피드백**을 남긴다.
- 리뷰 코멘트에는 아래 접두사를 활용한다:

| 접두사 | 의미 | 예시 |
|--------|------|------|
| `[P1]` | 반드시 수정 필요 (블로커) | `[P1] null 체크가 누락되어 NPE 발생 가능` |
| `[P2]` | 수정 권장 (개선사항) | `[P2] 이 로직은 별도 함수로 분리하면 좋겠습니다` |
| `[P3]` | 사소한 제안 (선택) | `[P3] 변수명을 좀 더 직관적으로 바꾸면 어떨까요?` |
| `[Q]` | 질문 | `[Q] 이 부분의 의도가 궁금합니다` |
| `[Good]` | 칭찬 | `[Good] 깔끔한 로직이네요!` |

### 6.2 리뷰 체크포인트

- [ ] 기능이 요구사항대로 동작하는가?
- [ ] 보안 취약점은 없는가? (SQL Injection, XSS 등)
- [ ] 에러 처리가 적절한가?
- [ ] 네이밍이 명확하고 일관성 있는가?
- [ ] 불필요한 코드(주석, 디버깅 코드)가 없는가?
- [ ] 성능상 문제가 될 부분은 없는가?

---

## 7. 개발 워크플로우

### 7.1 기능 개발 플로우

```
1. 이슈 생성 및 담당자 배정
       ↓
2. dev 브랜치에서 최신 코드 pull
       ↓
3. 기능 브랜치 생성 (feat/<이슈번호>-<설명>)
       ↓
4. 로컬에서 개발 및 커밋
       ↓
5. 원격 저장소에 push
       ↓
6. dev 브랜치로 PR(MR) 생성
       ↓
7. 코드 리뷰 요청 및 수행
       ↓
8. 리뷰 반영 및 수정
       ↓
9. Approve 후 Squash Merge
       ↓
10. 기능 브랜치 삭제
       ↓
11. 관련 이슈 Close
```

### 7.2 릴리즈 플로우

```
1. dev 브랜치에서 릴리즈 준비 완료 확인
       ↓
2. dev → main PR 생성 (릴리즈 노트 포함)
       ↓
3. 팀 전체 리뷰 및 QA
       ↓
4. main 머지 → 자동 배포
       ↓
5. 릴리즈 태그 생성 (v1.0.0)
```

### 7.3 핫픽스 플로우

```
1. main 브랜치에서 hotfix 브랜치 생성
       ↓
2. 긴급 수정 작업
       ↓
3. main으로 PR → 머지
       ↓
4. dev에도 동일 변경 반영 (cherry-pick 또는 머지)
       ↓
5. hotfix 브랜치 삭제
```

### 7.4 자주 사용하는 Git 명령어

```bash
# 1. dev에서 최신 코드 가져오기
git checkout dev
git pull origin dev

# 2. 기능 브랜치 생성
git checkout -b feat/12-로그인-기능

# 3. 작업 후 커밋
git add .
git commit -m "feat(login): 로그인 폼 UI 구현"

# 4. 원격에 push
git push origin feat/12-로그인-기능

# 5. PR 머지 후 로컬 브랜치 삭제
git checkout dev
git pull origin dev
git branch -d feat/12-로그인-기능
```

---

## 8. 네이밍 컨벤션

### 8.1 공통 규칙

| 대상 | 규칙 | 예시 |
|------|------|------|
| 브랜치명 | `kebab-case` | `feat/12-로그인-기능` |
| 파일명 (컴포넌트) | `PascalCase` | `LoginForm.tsx`, `UserProfile.vue` |
| 파일명 (일반) | `camelCase` 또는 `kebab-case` | `userService.ts`, `auth-utils.js` |
| 파일명 (Python) | `snake_case` | `data_processor.py`, `model_trainer.py` |
| 변수/함수 (JS/TS) | `camelCase` | `getUserInfo`, `isLoggedIn` |
| 변수/함수 (Python) | `snake_case` | `get_user_info`, `is_logged_in` |
| 상수 | `UPPER_SNAKE_CASE` | `MAX_RETRY_COUNT`, `API_BASE_URL` |
| 클래스/컴포넌트 | `PascalCase` | `UserService`, `LoginController` |
| DB 테이블 | `snake_case` (복수형) | `users`, `order_items` |
| DB 컬럼 | `snake_case` | `created_at`, `user_id` |
| API 엔드포인트 | `kebab-case` (복수형) | `/api/v1/users`, `/api/v1/order-items` |
| 환경변수 | `UPPER_SNAKE_CASE` | `DB_HOST`, `JWT_SECRET` |

### 8.2 Boolean 네이밍

```
is, has, can, should + 의미
```

```javascript
isActive, hasPermission, canEdit, shouldRender
```

```python
is_active, has_permission, can_edit, should_render
```

---

## 9. 프로젝트 디렉토리 구조

> 실제 기술 스택에 따라 조정합니다. 아래는 참고용 기본 구조입니다.

```
📦 S14P21M104
├── 📂 frontend/          # 프론트엔드
│   ├── 📂 src/
│   │   ├── 📂 app/
│   │   ├── 📂 components/
│   │   ├── 📂 ar/
│   │   ├── 📂 scene/
│   │   ├── 📂 hooks/
│   │   ├── 📂 services/
│   │   ├── 📂 stores/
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

---

## 10. 기타 협업 규칙

### 10.1 커뮤니케이션

| 항목 | 규칙 |
|------|------|
| **데일리 스크럼** | 매일 오전 (시간 TBD), 어제 한 일 / 오늘 할 일 / 블로커 공유 |
| **주간 회고** | 매주 금요일 (시간 TBD), KPT(Keep-Problem-Try) 회고 |
| **긴급 공유** | 빌드 실패, 서버 장애 등은 즉시 팀 채널에 공유 |
| **문서화** | 주요 결정사항은 반드시 `docs/` 폴더 또는 Wiki에 기록 |

### 10.2 `.gitignore` 필수 항목

```gitignore
# IDE
.idea/
.vscode/
*.swp
*.swo

# OS
.DS_Store
Thumbs.db

# 환경변수 / 시크릿
.env
.env.local
.env.*.local
*.pem
*.key

# 빌드 산출물
node_modules/
dist/
build/
__pycache__/
*.pyc
*.egg-info/
target/

# 로그
*.log
logs/

# 데이터 (대용량)
*.csv
*.pkl
*.h5
*.pt
*.pth
*.onnx
datasets/raw/
```

### 10.3 시크릿 관리

- **절대 Git에 시크릿(비밀번호, API 키, 토큰 등)을 커밋하지 않는다.**
- 환경변수는 `.env` 파일로 관리하고, `.env.example` 파일에 키 목록만 공유한다.
- 시크릿이 실수로 커밋된 경우 **즉시 팀에 알리고**, 해당 키를 폐기·재발급한다.

### 10.4 버전 태깅 (Semantic Versioning)

```
v<MAJOR>.<MINOR>.<PATCH>
```

| 구분 | 설명 | 예시 |
|------|------|------|
| MAJOR | 호환되지 않는 큰 변경 | `v2.0.0` |
| MINOR | 하위 호환되는 기능 추가 | `v1.1.0` |
| PATCH | 하위 호환되는 버그 수정 | `v1.0.1` |

### 10.5 코드 품질

- **Lint / Formatter** 설정을 프로젝트 초기에 통일한다.
  - Frontend: ESLint + Prettier
  - Backend (Java/Kotlin): Checkstyle / ktlint
  - Python: Black + isort + flake8
- 가능하면 **pre-commit hook**을 설정하여 커밋 시 자동 검사한다.
- 주요 비즈니스 로직에는 **단위 테스트**를 작성한다.

### 10.6 머지 충돌 예방

- 기능 브랜치에서 작업 중 주기적으로 `dev`를 **rebase 또는 merge**하여 최신 상태를 유지한다.
- 같은 파일을 여러 명이 동시에 수정하지 않도록 **작업 영역을 분리**한다.
- 충돌 발생 시 **임의로 해결하지 말고**, 해당 코드 작성자와 상의 후 해결한다.

---

> **본 컨벤션은 프로젝트 진행 중 팀 합의를 통해 수정·보완될 수 있습니다.**

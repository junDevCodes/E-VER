# E-VER 아키텍처 전환 마스터 플랜

> **문서 버전**: v2.1 (TEAM 포털 / PANEL 역할 재정립)
> **작성일**: 2026-03-26
> **마감일**: 2026-04-03
> **상태**: 설계 완료, 구현 대기

---

## 1. 핵심 아키텍처

### 1.1 서비스 모델

E-VER은 **세 가지 영역**으로 동작한다:

```
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│  ❶ E-VER 메인 사이트 (우리가 운영하는 플랫폼)                    │
│  ─────────────────────────────────                              │
│  URL: e-ver.co.kr                                               │
│  인증: JWT (TEAM 채널 내부 로그인 모달)                           │
│  역할: 서비스 소개, 업체 등록, API 키 발급/관리,                  │
│        의류 등록/관리, SDK 문서 제공                              │
│  게스트: 서비스 소개, 등록 업체 조회, 문서 열람, 데모 체험         │
│                                                                 │
│  ❷ Showcase 데모 (SDK 사용 예시)                                │
│  ─────────────────────────────────                              │
│  URL: e-ver.co.kr/showcase                                      │
│  역할: "업체가 SDK를 도입하면 이렇게 동작합니다" 데모             │
│  웹캠 실시간 피팅 서비스가 여기에 위치 (이미 완성)                │
│  수정 금지                                                      │
│                                                                 │
│  ❸ 외부 업체 사이트 (업체가 SDK 설치하여 운영)                   │
│  ─────────────────────────────────────────                      │
│  URL: modernwear.co.kr (업체 자체 도메인)                        │
│  인증: API Key (환경변수로 설정)                                  │
│  SDK로 구축한 가상 시착 페이지                                    │
│  E-VER 백엔드와 통신하여 의류 데이터 조회/등록                    │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### 1.2 라우트 구조

```
app/
├── (main)/                        # 메인 라우트 그룹 (Sidebar 공유)
│   ├── layout.tsx                 # Sidebar + 콘텐츠
│   ├── page.tsx                   # / → 서비스 소개 랜딩 (변경)
│   ├── panel/page.tsx             # /panel → 등록 업체 목록 조회 (간소화)
│   ├── docs/
│   │   ├── layout.tsx             # Docs 하단 토글 네비게이션
│   │   ├── sdk/page.tsx           # /docs/sdk → SDK 문서 (보강 필요)
│   │   └── rest/page.tsx          # /docs/rest → REST API 문서 (수정 필요)
│   └── fit-test/                  # /fit-test → 피팅 테스트 (유지)
│
├── showcase/                      # /showcase → 건들지 않음 (기존 유지)
│   ├── layout.tsx
│   ├── page.tsx
│   ├── [id]/page.tsx
│   ├── [id]/fit/page.tsx
│   └── lab/page.tsx
│
├── team/                          # /team → 업체 포털 (docs처럼 서브 페이지 분리)
│   ├── layout.tsx                 # TopNavBar + vendor일 때 하단 토글 네비
│   ├── page.tsx                   # /team → 비로그인: 소개+로그인 모달
│   │                              #         user: 업체 등록
│   │                              #         vendor: API 키 관리 (기본)
│   ├── usage/page.tsx             # /team/usage → 사용량 통계
│   └── garments/
│       ├── page.tsx               # /team/garments → 등록된 의류 목록
│       └── new/page.tsx           # /team/garments/new → 의류 등록 폼
│
├── signup/page.tsx                # /signup → 회원가입 (유지)
└── auth/                          # OAuth 콜백 (유지)
```

**변경 사항 요약:**
- `/` 메인 페이지: 빈 페이지 → **서비스 소개 랜딩 페이지**
- `/showcase`: **건들지 않음** (SDK 데모, 실시간 피팅이 여기에 위치)
- `/team`: 빈 스텁 → **업체 포털** (로그인 모달 / 업체 등록 / API 키 / 사용량 / 의류 관리)
- `/team/usage`: 신규 → 사용량 통계
- `/team/garments`: 신규 → 의류 목록 + 등록
- `/panel`: 빈 스텁 → **등록 업체 목록 조회만** (의류 관리 없음)
- `/docs/sdk`: 44줄 → **완전한 SDK 가이드**
- `/docs/rest`: 가짜 엔드포인트 → **실제 API 문서**
- `/login`: 별도 페이지 **제거** → TEAM 내부 로그인 모달로 통합
- `/signup`: 유지

### 1.3 인증 구조

```
우리 메인 사이트:
  게스트 (비로그인):
  - 서비스 소개 페이지 열람 (/)
  - 등록 업체 목록 조회 (/panel)
  - SDK/REST 문서 열람 (/docs)
  - Showcase 데모 체험 (/showcase)

  로그인 (TEAM 채널 내부 모달로 처리, /login 별도 페이지 없음):
  - role=user: 업체 등록 가능
  - role=vendor: API 키 관리, 의류 등록/관리, 사용량 조회
  - role=admin: 전체 관리

외부 업체 SDK:
  업체 서버 → API Key 인증 (환경변수)
  - EverClient({ apiKey: process.env.EVER_API_KEY })
  - X-API-Key 헤더로 백엔드 통신
  - 해당 브랜드 의류만 조회/등록 가능
```

---

## 2. 페이지별 상세 명세

### 2.1 메인 페이지 `/` (서비스 소개 랜딩)

```
파일: ever/frontend/app/(main)/page.tsx
변경: 빈 페이지 → 서비스 소개 랜딩 페이지
```

게스트 사용자가 메인 URL에 접속하면 보이는 E-VER 서비스 소개 페이지.
AR 시착은 이곳이 아닌 `/showcase`에 위치.

```
┌────────────────────────────────────────┐
│                                        │
│  E-VER                                │
│  WebAR 가상 시착 SDK                  │
│                                        │
│  어떤 쇼핑몰이든, SDK 한 줄이면       │
│  실시간 가상 시착이 시작됩니다.        │
│                                        │
│  [Showcase 데모 체험 →]               │  → /showcase
│  [SDK 문서 보기 →]                    │  → /docs/sdk
│                                        │
│  ─── 핵심 기능 ───                    │
│  • WebAR 실시간 포즈 추적             │
│  • 3D 의류 자동 생성 파이프라인       │
│  • npm 패키지 한 줄 설치              │
│                                        │
│  ─── 도입 절차 ───                    │
│  1. TEAM에서 업체 등록                │
│  2. API 키 발급                       │
│  3. SDK 설치 + 환경변수 설정          │
│  4. 서비스 시작                        │
│                                        │
│  [업체 등록 시작하기 →]               │  → /team
│                                        │
└────────────────────────────────────────┘
```

### 2.2 Showcase `/showcase` (건들지 않음)

기존 데모 페이지 완전 유지. 수정 없음.
**웹캠 실시간 피팅 서비스가 여기에 위치** — SDK로 구축된 가상 시착의 실제 데모.

### 2.3 Team `/team` (대폭 확장 — 업체 포털, docs처럼 서브 페이지 분리)

```
파일: ever/frontend/app/team/
변경: 빈 스텁 → 업체 포털 (로그인 모달 / 업체 등록 / API 키 / 사용량 / 의류 관리)
레이아웃: /docs처럼 하단 고정 토글 네비게이션으로 서브 페이지 전환
```

> **TEAM = 업체가 E-VER 서비스에 입장하는 관문.**
> 여기서 로그인하고, 업체로 등록하고, API 키를 발급받고, 의류를 관리한다.
> vendor 권한이면 사이드바에서 "TEAM" 대신 **브랜드명** (예: "모던웨어")으로 표시.

#### 상태별 UI

```
Case 1: 비로그인 (게스트)
┌────────────────────────────────────────┐
│  [TopNavBar]                           │
│                                        │
│  E-VER 업체 포털                       │
│                                        │
│  SDK를 도입하여 가상 시착 서비스를      │
│  구축하세요.                           │
│                                        │
│  [로그인]  ← 클릭 시 모달 오픈        │
│                                        │
│  ─── E-VER 소개 ───                   │
│  • WebAR 기반 실시간 가상 시착         │
│  • SDK 한 줄 설치로 즉시 도입          │
│  • 3D 에셋 자동 생성 파이프라인        │
│                                        │
│  [SDK 문서 보기 →]  [Showcase 데모 →]  │
│                                        │
│  ─── E-VER 팀 ───                     │
│  (팀원 소개 카드 6명)                  │
│                                        │
└────────────────────────────────────────┘

※ 로그인 버튼 클릭 시 페이지 내부 모달 오픈 (/login으로 이동하지 않음)

로그인 모달:
┌──────────────────────────────────┐
│  로그인                          │
│                                  │
│  [이메일                    ]   │
│  [비밀번호                  ]   │
│                                  │
│  [로그인]  [Google 로그인]      │
│                                  │
│  계정이 없으신가요?              │
│  [회원가입 →]  → /signup        │
│                                  │
└──────────────────────────────────┘

기존 LoginForm 간소화 + 디자인 개선.
회원가입은 /signup 별도 페이지 유지.

Case 2: 로그인됨 (role=user, 업체 미등록)
┌────────────────────────────────────────┐
│  [TopNavBar]              환영, 홍길동  │
│                                        │
│  당사 업체를 등록하시겠습니까?          │
│                                        │
│  E-VER SDK를 도입하려면 업체 등록이    │
│  필요합니다.                           │
│                                        │
│  ┌──────────────────────────────┐     │
│  │  브랜드 이름: [모던웨어     ] │     │
│  │  웹사이트:   [modernwear.co.kr] │  │
│  │  담당자 연락처: [이메일     ] │     │
│  │                              │     │
│  │  [업체 등록 신청]            │     │
│  └──────────────────────────────┘     │
│                                        │
│  → POST /api/v1/users/me/vendor-onboarding │
│  → role: user → vendor 승격            │
│  → brand_id 할당                       │
│                                        │
└────────────────────────────────────────┘

Case 3: 로그인됨 (role=vendor, 업체 등록 완료)
→ docs처럼 하단 토글 네비게이션으로 3개 서브 페이지 전환

┌────────────────────────────────────────┐
│  [TopNavBar]         모던웨어 · 홍길동  │
│                                        │
│  (현재 활성 서브 페이지 콘텐츠)        │
│                                        │
│                                        │
│  ┌──────────────────────────────────┐ │
│  │ [API 키 관리] [사용량] [의류 관리] │ │
│  └──────────────────────────────────┘ │
│  (하단 고정 토글 네비게이션, docs와 동일 디자인) │
│                                        │
└────────────────────────────────────────┘
```

#### 서브 페이지: `/team` (API 키 관리 — vendor 기본 페이지)

```
┌────────────────────────────────────────┐
│  [TopNavBar]         모던웨어 · 홍길동  │
│                                        │
│  ═══ API 키 관리 ═══                   │
│                                        │
│  [+ 새 API 키 생성]                    │
│                                        │
│  ┌──────────────────────────────┐     │
│  │  클라이언트: 모던웨어 쇼핑몰  │     │
│  │  키: ever_live_AbCd...       │     │
│  │  권한: garment_catalog,      │     │
│  │        garment_manage        │     │
│  │  상태: ● 활성                │     │
│  │  생성일: 2026-03-25          │     │
│  │  마지막 사용: 2026-03-26     │     │
│  │  [키 재생성]  [비활성화]     │     │
│  └──────────────────────────────┘     │
│                                        │
│  (스크롤 ↓)                           │
│                                        │
│  ─── SDK 설치 안내 (Quick Start) ───  │
│                                        │
│  1. SDK 설치                           │
│     pnpm add @ssafy-mhk/e-ver         │
│                                        │
│  2. 환경변수 설정                      │
│     EVER_API_KEY=ever_live_AbCd...     │
│     EVER_API_URL=https://api.e-ver.co.kr/api/v1 │
│                                        │
│  3. 코드 작성                          │
│     (Quick Start 예제)                 │
│                                        │
│  [상세 SDK 문서 →]                     │
│                                        │
│  ─── E-VER 팀 ───                     │
│  (팀원 소개 카드)                      │
│                                        │
│  ┌──────────────────────────────────┐ │
│  │ [●API 키 관리] [사용량] [의류 관리] │ │
│  └──────────────────────────────────┘ │
└────────────────────────────────────────┘
```

#### 서브 페이지: `/team/usage` (사용량 통계)

```
┌────────────────────────────────────────┐
│  [TopNavBar]         모던웨어 · 홍길동  │
│                                        │
│  ═══ 사용량 통계 ═══                   │
│                                        │
│  이번 달 API 호출: 1,234회             │
│  일일 평균: 41회                       │
│                                        │
│  ┌──────────────────────────────┐     │
│  │  (일별 API 호출 차트)        │     │
│  └──────────────────────────────┘     │
│                                        │
│  ┌──────────────────────────────┐     │
│  │  엔드포인트별 호출 수        │     │
│  │  GET  /garments      820회   │     │
│  │  POST /garments      12회    │     │
│  │  GET  /garments/{id} 402회   │     │
│  └──────────────────────────────┘     │
│                                        │
│  ┌──────────────────────────────────┐ │
│  │ [API 키 관리] [●사용량] [의류 관리] │ │
│  └──────────────────────────────────┘ │
└────────────────────────────────────────┘
```

#### 서브 페이지: `/team/garments` (등록된 의류 목록)

```
┌────────────────────────────────────────┐
│  [TopNavBar]         모던웨어 · 홍길동  │
│                                        │
│  ═══ 등록된 의류 ═══                   │
│                                        │
│  [+ 의류 등록]                         │  → /team/garments/new
│                                        │
│  ┌──────────┐ ┌──────────┐            │
│  │ 썸네일   │ │ 썸네일   │            │
│  │ 기본티셔츠│ │ 후드     │            │
│  │ ₩29,900  │ │ ₩49,900  │            │
│  │ ready ●  │ │ 리깅중 ◐ │            │
│  │ [시착]   │ │ [대기중] │            │
│  └──────────┘ └──────────┘            │
│                                        │
│  (GET /api/v1/garment/?brand_id=자사)  │
│  (JWT 인증으로 자사 의류만 필터)       │
│                                        │
│  ┌──────────────────────────────────┐ │
│  │ [API 키 관리] [사용량] [●의류 관리] │ │
│  └──────────────────────────────────┘ │
└────────────────────────────────────────┘
```

#### 서브 페이지: `/team/garments/new` (의류 등록 폼)

```
┌────────────────────────────────────────┐
│  [TopNavBar]         모던웨어 · 홍길동  │
│                                        │
│  ═══ 의류 등록 ═══                     │
│                                        │
│  [← 목록으로]                          │  → /team/garments
│                                        │
│  이름: [                          ]    │
│  카테고리: [top ▼]                     │
│  소재: [                          ]    │
│  가격: [                          ]    │
│                                        │
│  정면 사진 (필수):                     │
│  [파일 선택]  front.jpg (2.1MB)        │
│                                        │
│  후면 사진 (선택):                     │
│  [파일 선택]                           │
│                                        │
│  [등록하기]                            │
│                                        │
│  → POST /api/v1/garment/ (JWT 인증)   │
│  → POST /api/v1/garment/{id}/images   │
│  → 파이프라인 자동 시작                │
│                                        │
│  ※ SDK로 원격 업체 사이트에서도        │
│     API Key로 의류 등록 가능           │
│                                        │
│  ┌──────────────────────────────────┐ │
│  │ [API 키 관리] [사용량] [●의류 관리] │ │
│  └──────────────────────────────────┘ │
└────────────────────────────────────────┘
```

#### TEAM 레이아웃 (vendor일 때 하단 토글 네비게이션)

```typescript
// 파일: ever/frontend/app/team/layout.tsx
// docs/layout.tsx와 동일한 패턴의 하단 고정 토글 네비게이션

"use client";
export default function TeamLayout({ children }) {
  const pathname = usePathname();
  const { user } = useAuthStore();
  const isVendor = user?.role === "vendor";

  const tabs = [
    { label: "API 키 관리", href: "/team", exact: true },
    { label: "사용량", href: "/team/usage" },
    { label: "의류 관리", href: "/team/garments" },
  ];

  return (
    <>
      <TopNavBar />
      <main>{children}</main>
      {isVendor && (
        <nav className="fixed bottom-12 left-1/2 -translate-x-1/2 z-50">
          <div className="flex items-start gap-0 bg-white rounded-[10px] outline-1 outline-primary p-1.5 shadow-lg">
            {tabs.map(tab => {
              const isActive = tab.exact
                ? pathname === tab.href
                : pathname.startsWith(tab.href);
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  className={`px-5 py-3 rounded-[6px] font-semibold text-lg transition-colors ${
                    isActive
                      ? "bg-primary text-white"
                      : "bg-transparent text-primary hover:bg-primary/10"
                  }`}
                >
                  {tab.label}
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </>
  );
}
```

#### API 키 생성 다이얼로그

```
[+ 새 API 키 생성] 클릭 시:

┌──────────────────────────────────┐
│  새 API 키 생성                   │
│                                  │
│  클라이언트 이름:                 │
│  [모던웨어 쇼핑몰          ]     │
│                                  │
│  권한:                           │
│  ☑ garment_catalog (의류 조회)   │
│  ☑ garment_manage (의류 등록)    │
│  ☑ fit_evaluation (핏 평가)      │
│  ☐ body_measurement (신체 측정)  │
│                                  │
│  허용 Origin:                    │
│  [https://modernwear.co.kr ]     │
│  [+ Origin 추가]                 │
│                                  │
│        [취소]  [생성]            │
└──────────────────────────────────┘

생성 후:
┌──────────────────────────────────┐
│  API 키가 생성되었습니다          │
│                                  │
│  이 키는 다시 표시되지 않습니다   │
│                                  │
│  ┌──────────────────────────┐   │
│  │ ever_live_AbCdEfGhIj...  │   │
│  │              [복사]       │   │
│  └──────────────────────────┘   │
│                                  │
│              [확인]              │
└──────────────────────────────────┘
```

#### API 키 보안 표준 (필수 준수)

- **해싱 저장**: 원문 API 키는 저장하지 않음. SHA-256 해시만 DB에 보관. 생성 직후 1회만 표시.
- **프리픽스 식별**: `ever_live_` (프로덕션) / `ever_test_` (테스트) 프리픽스로 환경 구분
- **키 재생성**: 기존 키 즉시 무효화 + 새 키 발급 (동시 유효 불가)
- **비활성화**: 소프트 삭제 (`is_active=false`). 감사 로그 보존.
- **레이트 리밋**: 키별 분당 요청 제한 (기본 60회/분)
- **Origin 제한**: 허용된 Origin에서만 요청 가능 (CORS 수준 + 서버 검증)
- **감사 로그**: 키 생성/재생성/비활성화 이력 기록
- **권한 스코핑**: 키마다 세분화된 권한 부여 (garment_catalog, garment_manage 등)
- **확장성**: 새로운 권한/스코프 추가 시 기존 키 영향 없음 (additive 방식)

#### TEAM에서 사용하는 백엔드 API

| 작업 | HTTP | 엔드포인트 | 인증 |
|------|------|-----------|------|
| 로그인 | POST | `/api/v1/auth/login` | 없음 |
| Google OAuth | GET/POST | `/api/v1/auth/google/*` | 없음 |
| 업체 등록 | POST | `/api/v1/users/me/vendor-onboarding` | JWT |
| API 키 목록 | GET | `/api/v1/sdk/configs` | JWT (vendor+) |
| API 키 생성 | POST | `/api/v1/sdk/configs` | JWT (vendor+) |
| API 키 재생성 | POST | `/api/v1/sdk/configs/{id}/regenerate-key` | JWT (vendor+) |
| API 키 비활성화 | DELETE | `/api/v1/sdk/configs/{id}` | JWT (vendor+) |
| 의류 목록 (자사) | GET | `/api/v1/garment/?brand_id={id}` | JWT (vendor+) |
| 의류 생성 | POST | `/api/v1/garment/` | JWT (vendor+) |
| 이미지 업로드 | POST | `/api/v1/garment/{id}/images` | JWT (vendor+) |
| 3D 생성 | POST | `/api/v1/garment/{id}/generate-3d` | JWT (vendor+) |

### 2.4 Panel `/panel` (등록 업체 목록 조회)

```
파일: ever/frontend/app/(main)/panel/page.tsx
변경: 빈 스텁 → 등록 업체 목록 (조회만, 누구나 접근 가능)
```

> **PANEL = 등록된 업체 목록을 누구나 조회할 수 있는 공개 페이지.**
> 의류 관리, 등록 기능 없음. 업체 관리는 모두 TEAM에서 처리.

```
┌────────────────────────────────────────┐
│                                        │
│  E-VER 등록 업체                       │
│                                        │
│  ┌──────────────────────────────┐     │
│  │  모던웨어                    │     │
│  │  modernwear.co.kr            │     │
│  └──────────────────────────────┘     │
│  ┌──────────────────────────────┐     │
│  │  ZAVANAS                     │     │
│  │  zavanas.com                 │     │
│  └──────────────────────────────┘     │
│                                        │
│  업체로 등록하려면 TEAM에서            │
│  로그인 후 업체 등록을 진행하세요.      │
│  [TEAM 바로가기 →]                     │
│                                        │
│  (GET /api/v1/brands 공개 API)         │
│                                        │
└────────────────────────────────────────┘
```

### 2.5 Sidebar 변경

```
파일: ever/frontend/components/common/Sidebar.tsx
변경: LOGIN → DEMO 버튼, vendor일 때 TEAM 라벨 동적 변경
```

```
변경 전:
┌────────────────────┐
│  [E-VER 로고]      │
│                    │
│  HOME      → /     │
│  DOCS      → /docs/sdk │
│  TEAM      → /team │
│  PANEL     → /panel│
│                    │
│  [LOGIN]   → /login│
└────────────────────┘

변경 후:
┌────────────────────┐
│  [E-VER 로고]      │
│                    │
│  HOME      → /           │
│  DOCS      → /docs/sdk   │
│  TEAM      → /team       │  ← vendor: 브랜드명 (예: "모던웨어")
│  PANEL     → /panel      │
│                    │
│  [DEMO →]  → /showcase   │  ← 기존 LOGIN 위치에 DEMO 버튼
└────────────────────┘
```

**Sidebar 동적 라벨 로직:**

```typescript
// Sidebar.tsx 내부
const { user } = useAuthStore();

const links = [
  { label: "HOME", href: "/" },
  { label: "DOCS", href: "/docs/sdk" },
  {
    label: user?.role === "vendor" && user?.brandName
      ? user.brandName
      : "TEAM",
    href: "/team",
  },
  { label: "PANEL", href: "/panel" },
];

// 하단: LOGIN → DEMO
<Link href="/showcase">DEMO</Link>
```

### 2.6 Docs `/docs/sdk` (SDK 문서 보강)

```
파일: ever/frontend/components/docs/sdk/content.md
변경: 44줄 → 완전한 SDK 가이드
```

**필수 포함 섹션:**

```markdown
# E-VER SDK

## 설치
pnpm add @ssafy-mhk/e-ver

## 환경 설정
EVER_API_KEY=ever_live_...
EVER_API_URL=https://api.e-ver.co.kr/api/v1

## Quick Start
(EverCanvas + AvatarModel + GarmentModel 최소 예제)

## 컴포넌트 레퍼런스
(EverCanvas, AvatarModel, GarmentModel, CameraView)

## 훅 레퍼런스
(usePoseTracker, usePoseMapper, useBodyMeasurer, useEverGeneration)

## EverClient API
(listGarments, createGarment, uploadGarmentImage, generateGarment3D)

## 인증
(API Key 설정, 권한 종류, 브랜드 스코핑)
```

### 2.7 Docs `/docs/rest` (REST API 문서 수정)

```
파일: ever/frontend/app/(main)/docs/rest/page.tsx
변경: 가짜 엔드포인트 → 실제 엔드포인트
```

현재 문서화된 엔드포인트 (잘못됨):
- `POST /everfit/fittings` ← 존재하지 않음
- `DELETE /everfit/clothes` ← 존재하지 않음

교체 대상 (실제 API):

```
GET  /api/v1/garment/                    # 의류 목록
GET  /api/v1/garment/{id}                # 의류 상세
POST /api/v1/garment/                    # 의류 생성 (JWT vendor+)
POST /api/v1/garment/{id}/images         # 이미지 업로드 (JWT vendor+)
POST /api/v1/garment/{id}/generate-3d    # 3D 생성 (JWT vendor+)
GET  /api/v1/body-presets/               # 바디 프리셋
GET  /api/v1/brands                      # 브랜드 목록
POST /api/v1/sdk/validate                # API Key 검증
GET  /api/v1/sdk/public/garments         # SDK: 의류 목록 (API Key)
POST /api/v1/sdk/public/garments         # SDK: 의류 생성 (API Key)
```

---

## 3. SDK 독립 설치 명세

> **가장 중요한 섹션.** 외부 업체가 SDK를 설치하면 완벽하게 동작해야 한다.

### 3.1 업체의 SDK 사용 흐름

```
Step 1: E-VER 메인 사이트에서 준비
  업체 → e-ver.co.kr/team 방문
    → 페이지 내 로그인 모달로 로그인 (회원가입은 /signup)
    → 업체 등록 (브랜드명 입력)
    → API 키 발급 → 복사

Step 2: 업체 자체 사이트에 SDK 설치
  $ pnpm add @ssafy-mhk/e-ver

Step 3: 환경변수 설정
  .env:
  EVER_API_KEY=ever_live_AbCdEfGh...
  EVER_API_URL=https://api.e-ver.co.kr/api/v1

Step 4: 코드 작성
  import { EverCanvas, AvatarModel, GarmentModel, EverClient } from "@ssafy-mhk/e-ver";

  // API 클라이언트 (API Key 자동 인증)
  const client = new EverClient(process.env.EVER_API_URL, {
    apiKey: process.env.EVER_API_KEY,
  });

  // 의류 목록 조회 → 자사 브랜드만 반환
  const { items } = await client.listGarments();

  // 3D 시착 렌더링
  <EverCanvas>
    <AvatarModel url={avatarUrl} />
    <GarmentModel url={garmentUrl} />
  </EverCanvas>

Step 5: 서버 실행
  → 웹캠 포즈 추적 + 3D 의류 오버레이 동작
  → 모든 API 호출에 X-API-Key 헤더 자동 첨부
  → 해당 브랜드 의류만 조회/등록 가능
```

### 3.2 현재 SDK 제약 사항 및 수정 명세

| # | 제약 | 수정 파일 | 수정 내용 |
|---|------|----------|----------|
| 1 | EverClient에 API Key 옵션 없음 | `sdk/src/api/EverClient.ts` | `options.apiKey` 추가, `X-API-Key` 헤더, `credentials` 분기 |
| 2 | `listGarments()` 경로 고정 (`/garment/`) | `sdk/src/api/EverClient.ts` | apiKey 시 `/sdk/public/garments` 분기 |
| 3 | `createGarment()` 등 쓰기도 경로 분기 없음 | `sdk/src/api/EverClient.ts` | apiKey 시 `/sdk/public/garments` 분기 |
| 4 | `useEverGeneration`이 apiKey 미지원 | `sdk/src/hooks/useEverGeneration.ts` | `options?: EverClientOptions` 파라미터 추가 |
| 5 | `usePoseTracker` WASM URL 하드코딩 | `sdk/src/hooks/usePoseTracker.ts` | `options.wasmUrl`, `options.modelUrl` 커스터마이징 |
| 6 | Three.js가 번들에 포함 (~500KB) | `sdk/vite.config.ts` | `three`, `@react-three/*` external 추가 |
| 7 | peerDependencies 불완전 | `sdk/package.json` | `three`, `@react-three/*`, `@mediapipe` peer로 이동 |
| 8 | SDK 문서 미완성 (44줄) | `docs/sdk/content.md` | 완전한 가이드 작성 |
| 9 | REST API 문서 잘못된 엔드포인트 | `docs/rest/page.tsx` | 실제 엔드포인트로 교체 |
| 10 | README 패키지명 `ever` 오기재 | `sdk/README.md` | `@ssafy-mhk/e-ver`로 수정 |

#### 3.2.1 EverClient 확장

```typescript
// 파일: ever/sdk/src/api/EverClient.ts

export interface EverClientOptions {
  /** SDK API 키. 설정 시 X-API-Key 헤더 자동 첨부 */
  apiKey?: string;
}

export class EverClient {
  private readonly apiKey: string | undefined;

  constructor(baseUrl: string = "/api/v1", options?: EverClientOptions) {
    const normalizedBaseUrl = stripTrailingSlash(baseUrl);
    this.baseUrl = normalizedBaseUrl;
    this.apiOrigin = getApiOrigin(normalizedBaseUrl);
    this.apiKey = options?.apiKey;
  }

  // request()에서 API Key 헤더 자동 첨부
  private async request<T>(path, options?) {
    const headers = new Headers();
    if (this.apiKey) {
      headers.set("X-API-Key", this.apiKey);
    }
    // ...
    const response = await fetch(url, {
      credentials: this.apiKey ? "omit" : "include",
      // API Key 모드: 쿠키 불필요
      // 세션 모드: 쿠키 포함 (우리 메인 사이트)
    });
  }

  // 경로 분기: apiKey 여부에 따라 SDK Public API 사용
  async listGarments(params?) {
    const path = this.apiKey ? "sdk/public/garments" : "garment/";
    return this.request(path, { params });
  }

  async getGarment(garmentId: string) {
    const path = this.apiKey
      ? `sdk/public/garments/${garmentId}`
      : `garment/${garmentId}`;
    return this.request(path);
  }

  async createGarment(data: GarmentData) {
    const path = this.apiKey ? "sdk/public/garments" : "garment/";
    return this.request(path, { method: "POST", body: data });
  }

  async uploadGarmentImage(garmentId, photo, type) {
    const base = this.apiKey ? "sdk/public/garments" : "garment";
    return this.request(`${base}/${garmentId}/images`, { method: "POST", body: formData });
  }

  async generateGarment3D(garmentId, options?) {
    const base = this.apiKey ? "sdk/public/garments" : "garment";
    return this.request(`${base}/${garmentId}/generate-3d`, { method: "POST", body: options });
  }
}
```

#### 3.2.2 useEverGeneration 확장

```typescript
// 파일: ever/sdk/src/hooks/useEverGeneration.ts

// 변경 전
export function useEverGeneration(baseUrl?: string) {
  const client = useMemo(() => new EverClient(baseUrl), [baseUrl]);
}

// 변경 후
export function useEverGeneration(baseUrl?: string, options?: EverClientOptions) {
  const client = useMemo(
    () => new EverClient(baseUrl, options),
    [baseUrl, options?.apiKey],
  );
}
```

#### 3.2.3 usePoseTracker 커스터마이징

```typescript
// 파일: ever/sdk/src/hooks/usePoseTracker.ts

export interface PoseTrackerOptions {
  wasmUrl?: string;   // 기본: CDN
  modelUrl?: string;  // 기본: Google Cloud Storage
}

const DEFAULT_WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32/wasm";
const DEFAULT_MODEL = "https://storage.googleapis.com/mediapipe-models/...";

export function usePoseTracker(options?: PoseTrackerOptions) {
  const wasmUrl = options?.wasmUrl ?? DEFAULT_WASM;
  const modelUrl = options?.modelUrl ?? DEFAULT_MODEL;
  // ...
}
```

#### 3.2.4 빌드 최적화

```typescript
// 파일: ever/sdk/vite.config.ts
rollupOptions: {
  external: [
    "react", "react-dom", "react/jsx-runtime",
    "zustand", /^zustand\/.*$/,
    "three",                    // +추가
    /^@react-three\/.*$/,       // +추가
    "@mediapipe/tasks-vision",  // +추가
    "@pixiv/three-vrm",         // +추가
  ],
}

// 파일: ever/sdk/package.json
"peerDependencies": {
  "react": ">=18.0.0",
  "react-dom": ">=18.0.0",
  "three": ">=0.160.0",
  "@react-three/fiber": ">=9.0.0",
  "@react-three/drei": ">=10.0.0",
  "@mediapipe/tasks-vision": ">=0.10.0",
  "zustand": ">=4.0.0"
}
```

### 3.3 외부 설치 검증 시나리오

```
시나리오 1: 최소 설치 + 렌더링
  $ pnpm create next-app my-shop && cd my-shop
  $ pnpm add @ssafy-mhk/e-ver three @react-three/fiber @react-three/drei @mediapipe/tasks-vision zustand
  → EverCanvas + AvatarModel + GarmentModel 렌더링 성공

시나리오 2: API Key로 의류 조회
  const client = new EverClient(url, { apiKey: "ever_live_..." });
  const { items } = await client.listGarments();
  → 자사 브랜드 의류만 반환됨

시나리오 3: API Key로 의류 등록
  const garment = await client.createGarment({ name: "후드", category: "top" });
  await client.uploadGarmentImage(garment.id, blob, "front");
  → 의류 생성 + 파이프라인 시작

시나리오 4: 실시간 포즈 추적
  usePoseTracker() → MediaPipe 초기화 + 추적 동작
```

---

## 4. 백엔드 변경 명세

### 4.1 SDK Public API 의류 등록 엔드포인트 추가

```
파일: ever/backend/app/api/sdk_public.py
```

현재 SDK Public API는 **읽기만** 지원. 의류 생성/업로드를 추가:

```python
# 허용 권한 확장
# 파일: ever/backend/app/schemas/sdk.py
ALLOWED_SDK_PERMISSIONS = frozenset({
    "fit_evaluation",
    "body_measurement",
    "garment_catalog",
    "garment_manage",      # 추가
})

# 신규 엔드포인트
# 파일: ever/backend/app/api/sdk_public.py

@router.post("/garments", status_code=201)
async def sdk_create_garment(
    body: GarmentCreate,
    db: AsyncSession,
    config: Annotated[SdkConfig, Depends(require_sdk_permission("garment_manage"))],
) -> GarmentResponse:
    """API Key로 의류 생성. brand_id는 SdkConfig.brand_id로 자동 강제."""

@router.post("/garments/{garment_id}/images", status_code=201)
async def sdk_upload_garment_images(
    garment_id: uuid.UUID,
    db: AsyncSession,
    config: Annotated[SdkConfig, Depends(require_sdk_permission("garment_manage"))],
    image_type: str = Form(...),
    files: list[UploadFile] = File(...),
) -> list[GarmentImageResponse]:
    """API Key로 의류 이미지 업로드."""

@router.post("/garments/{garment_id}/generate-3d", status_code=202)
async def sdk_generate_3d(
    garment_id: uuid.UUID,
    body: Generate3DRequest,
    db: AsyncSession,
    config: Annotated[SdkConfig, Depends(require_sdk_permission("garment_manage"))],
) -> Generate3DAcceptedResponse:
    """API Key로 3D 생성 요청."""
```

### 4.2 SdkValidateResponse에 brand_name 추가

```
파일: ever/backend/app/schemas/sdk.py
```

```python
class SdkValidateResponse(BaseModel):
    valid: bool
    brand_id: uuid.UUID
    brand_name: str          # 추가
    client_name: str
    permissions: list[str]
    rate_limit: int
```

```
파일: ever/backend/app/api/sdk.py → validate_sdk_key()
→ SdkConfig.brand 관계 eager-load 후 brand.name 전달
→ selectinload(SdkConfig.brand) 추가
```

### 4.3 변경 불필요 확인

| 기능 | 상태 |
|------|------|
| JWT 인증 (auth.py) | 완비 |
| SDK 설정 CRUD (sdk.py) | 완비 |
| SDK Public API 읽기 (sdk_public.py) | 완비 |
| API Key 검증/레이트리밋 (sdk_auth.py) | 완비 |
| 브랜드 목록 공개 (brand.py) | 완비 |
| 의류 CRUD JWT (garment.py) | 완비 |
| vendor 온보딩 (user.py) | 완비 |

---

## 5. 데이터 흐름

### 5.1 업체 온보딩 전체 흐름

```
[E-VER 메인 사이트 - JWT 인증]

Step 1: TEAM에서 로그인
  업체 → /team
    → 페이지 내 [로그인] 버튼 클릭 → 모달 오픈
    → 이메일/비밀번호 또는 Google OAuth 로그인
    → JWT 토큰 획득
    → (회원가입 필요 시 모달에서 [회원가입 →] 클릭 → /signup 이동)

Step 2: 업체 등록
  업체 → /team (로그인 상태, role=user)
    → 업체 등록 폼에 브랜드 정보 입력
    → POST /api/v1/users/me/vendor-onboarding
    → role: user → vendor 승격, brand_id 할당

Step 3: API 키 발급
  업체 → /team (vendor 상태, API 키 관리 탭 활성)
    → [새 API 키 생성] 클릭
    → POST /api/v1/sdk/configs
    → API 키 1회 표시 → 복사하여 보관

Step 3-1: 의류 등록 (선택)
  업체 → /team/garments (의류 관리 탭)
    → [+ 의류 등록] 클릭 → /team/garments/new
    → 의류 정보 + 이미지 등록
    → 3D 파이프라인 자동 시작

─────────────────────────────────────────

[업체 자체 사이트 - SDK + API Key]

Step 4: SDK 설치 + 환경변수 설정
  $ pnpm add @ssafy-mhk/e-ver
  .env: EVER_API_KEY=ever_live_...

Step 5: 서비스 운영
  → EverClient(url, { apiKey }) 생성
  → 의류 조회: GET /api/v1/sdk/public/garments (자사 브랜드만)
  → 의류 등록: POST /api/v1/sdk/public/garments (garment_manage 권한)
  → 시착 렌더링: EverCanvas + AvatarModel + GarmentModel
```

### 5.2 일반 사용자 (게스트) 흐름

```
[E-VER 메인 사이트]

게스트 → / (서비스 소개 랜딩)
  → E-VER 서비스 개요, 핵심 기능, 도입 절차 안내
  → [Showcase 데모 체험 →] 클릭 → /showcase

게스트 → /showcase (SDK 데모)
  → 웹캠 활성화 → AR 시착 체험
  → 의류 검색/선택 → 3D 오버레이

게스트 → /panel (등록 업체 목록)
  → 등록된 업체 목록 조회

게스트 → /docs (SDK/REST 문서)
  → SDK 설치 가이드, REST API 레퍼런스 열람

[외부 업체 사이트]

소비자 → modernwear.co.kr (SDK로 구축)
  → 업체가 설치한 시착 페이지
  → 웹캠 + 해당 업체 의류 시착
```

---

## 6. 수정이 필요한 파일 목록

### 6.1 프론트엔드 수정 파일

| 파일 | 변경 내용 | 우선순위 |
|------|----------|---------|
| `app/(main)/page.tsx` | 빈 페이지 → 서비스 소개 랜딩 | P0 |
| `app/team/layout.tsx` | TopNavBar만 → docs처럼 하단 토글 네비 추가 | P0 |
| `app/team/page.tsx` | 빈 스텁 → 비로그인 모달 / user 업체등록 / vendor API 키 관리 | P0 |
| `app/(main)/panel/page.tsx` | 빈 스텁 → 등록 업체 목록 조회 (간소화) | P1 |
| `components/common/Sidebar.tsx` | LOGIN→DEMO, vendor시 TEAM→브랜드명 | P1 |
| `components/docs/sdk/content.md` | SDK 문서 완성 | P1 |
| `app/(main)/docs/rest/page.tsx` | 실제 API 엔드포인트로 교체 | P1 |

### 6.2 프론트엔드 신규 파일

| 파일 | 역할 | 우선순위 |
|------|------|---------|
| `app/team/usage/page.tsx` | 사용량 통계 서브 페이지 | P0 |
| `app/team/garments/page.tsx` | 의류 목록 서브 페이지 | P0 |
| `app/team/garments/new/page.tsx` | 의류 등록 폼 서브 페이지 | P0 |
| `components/team/TeamPortal.tsx` | TEAM 메인 컴포넌트 (상태별 UI) | P0 |
| `components/team/LoginModal.tsx` | 로그인 모달 (기존 LoginForm 간소화) | P0 |
| `components/team/VendorOnboardingForm.tsx` | 업체 등록 폼 | P0 |
| `components/team/ApiKeyManager.tsx` | API 키 목록/생성/관리 | P0 |
| `components/team/ApiKeyCreateDialog.tsx` | API 키 생성 다이얼로그 | P0 |
| `components/team/SdkInstallGuide.tsx` | SDK 설치 안내 | P1 |
| `components/team/UsageDashboard.tsx` | 사용량 차트/통계 | P1 |
| `components/team/GarmentCatalog.tsx` | 의류 카탈로그 (vendor) | P0 |
| `components/team/GarmentUploadForm.tsx` | 의류 등록 폼 | P0 |
| `components/panel/BrandList.tsx` | 업체 목록 (공개) | P1 |

### 6.3 프론트엔드 삭제/비활성화 파일

| 파일 | 변경 | 이유 |
|------|------|------|
| `app/login/page.tsx` | 삭제 또는 /team으로 리다이렉트 | 로그인은 TEAM 내부 모달로 통합 |

### 6.4 SDK 패키지 수정 파일

| 파일 | 변경 내용 | 우선순위 |
|------|----------|---------|
| `sdk/src/api/EverClient.ts` | apiKey 옵션, 경로 분기, credentials 분기 | P0 |
| `sdk/src/hooks/useEverGeneration.ts` | options 파라미터 추가 | P0 |
| `sdk/src/hooks/usePoseTracker.ts` | WASM URL 커스터마이징 | P1 |
| `sdk/vite.config.ts` | three.js 등 external 추가 | P1 |
| `sdk/package.json` | peerDependencies 확장 | P1 |
| `sdk/README.md` | 패키지명 수정, 가이드 보강 | P1 |

### 6.5 백엔드 수정 파일

| 파일 | 변경 내용 | 우선순위 |
|------|----------|---------|
| `backend/app/api/sdk_public.py` | 의류 생성/업로드/3D 엔드포인트 추가 | P0 |
| `backend/app/schemas/sdk.py` | garment_manage 권한 추가, brand_name 추가 | P0 |
| `backend/app/api/sdk.py` | validate 응답에 brand_name 포함 | P1 |

---

## 7. 구현 순서

### Phase 0: SDK 패키지 확장 (1일)

```
[P0-1] EverClient API Key 지원
  파일: sdk/src/api/EverClient.ts
  내용: apiKey 옵션, X-API-Key 헤더, 경로 분기, credentials 분기
  테스트: EverClient.test.ts 확장

[P0-2] useEverGeneration apiKey 전달
  파일: sdk/src/hooks/useEverGeneration.ts
  내용: options 파라미터 추가

[P0-3] 백엔드 SDK Public API 의류 등록
  파일: backend/app/api/sdk_public.py, backend/app/schemas/sdk.py
  내용: garment_manage 권한, 의류 생성/업로드/3D 엔드포인트
```

P0-1/P0-2와 P0-3은 병렬 수행 가능.

### Phase 1: TEAM 페이지 (2일)

```
[P1-1] TEAM 레이아웃 (docs 패턴)
  파일: app/team/layout.tsx
  내용: vendor일 때 하단 고정 토글 네비 (API 키 관리 / 사용량 / 의류 관리)
  참고: docs/layout.tsx의 하단 네비게이션과 동일 디자인 패턴

[P1-2] 로그인 모달
  파일: components/team/LoginModal.tsx
  내용: 기존 LoginForm 간소화 + 모달 래핑
  참고: /login 페이지의 보안 카드 등 불필요 요소 제거

[P1-3] TeamPortal (비로그인/user 상태)
  파일: app/team/page.tsx, components/team/TeamPortal.tsx
  내용: 비로그인→소개+로그인모달, user→업체 등록 폼

[P1-4] VendorOnboardingForm
  파일: components/team/VendorOnboardingForm.tsx
  내용: 업체 등록 폼 → POST /api/v1/users/me/vendor-onboarding

[P1-5] ApiKeyManager + ApiKeyCreateDialog
  파일: components/team/ApiKeyManager.tsx, ApiKeyCreateDialog.tsx
  내용: API 키 CRUD UI → /api/v1/sdk/configs 엔드포인트 연동
  보안: SHA-256 해싱 저장, 프리픽스 식별, 1회 표시, 감사 로그

[P1-6] SdkInstallGuide
  파일: components/team/SdkInstallGuide.tsx
  내용: SDK 설치/환경변수/Quick Start 안내

[P1-7] 사용량 통계 페이지
  파일: app/team/usage/page.tsx, components/team/UsageDashboard.tsx
  내용: API 호출 통계, 엔드포인트별 사용량

[P1-8] 의류 관리 (목록 + 등록)
  파일: app/team/garments/page.tsx, app/team/garments/new/page.tsx
  컴포넌트: GarmentCatalog.tsx, GarmentUploadForm.tsx
  내용: 자사 의류 목록, 의류 등록 폼, 파이프라인 상태 표시
```

### Phase 2: 기존 페이지 수정 (1일)

```
[P2-1] 메인 페이지 랜딩
  파일: app/(main)/page.tsx
  내용: 서비스 소개, 핵심 기능, 도입 절차, CTA 버튼

[P2-2] PANEL 페이지 (등록 업체 목록)
  파일: app/(main)/panel/page.tsx, components/panel/BrandList.tsx
  내용: GET /api/v1/brands로 업체 목록 표시 (조회만)

[P2-3] Sidebar 수정
  파일: components/common/Sidebar.tsx
  내용: LOGIN→DEMO 버튼 (/showcase), vendor시 TEAM→브랜드명

[P2-4] /login 정리
  파일: app/login/page.tsx
  내용: /team으로 리다이렉트 처리 (또는 삭제)

[P2-5] SdkValidateResponse brand_name 추가
  파일: backend schemas/sdk.py, api/sdk.py
```

### Phase 3: SDK 문서 + 빌드 최적화 (1일)

```
[P3-1] SDK 문서 (content.md) 완성
[P3-2] REST API 문서 수정
[P3-3] usePoseTracker WASM 커스터마이징
[P3-4] SDK 빌드 최적화 (external, peerDependencies)
[P3-5] SDK README 수정
```

### Phase 4: 테스트 + QA (2일)

```
[P4-1] TEAM 흐름 E2E: 게스트→로그인 모달→업체 등록→API 키 발급
[P4-2] TEAM 의류 관리: vendor→의류 목록→의류 등록→파이프라인
[P4-3] PANEL 흐름: 게스트→업체 목록 조회
[P4-4] SDK 외부 설치 시나리오 4개 통과
[P4-5] 기존 AR 시착 회귀 테스트 (showcase, fit-test)
[P4-6] 빌드/린트/타입 체크
```

---

## 8. ADR (Architecture Decision Records)

### ADR-001: 메인 사이트는 JWT, 외부 SDK는 API Key

**결정**: 우리 메인 사이트(`/`)는 기존 JWT 인증을 유지. API Key는 외부 업체가 SDK 설치 시에만 사용.

**근거**: 메인 사이트에서는 사용자가 로그인하여 다양한 역할(user/vendor/admin)로 동작. API Key는 외부 사이트에서 특정 브랜드로 스코핑된 접근만 필요.

### ADR-002: TEAM 페이지가 업체 포털 역할 (docs처럼 서브 페이지 분리)

**결정**: TEAM 페이지(`/team`)에서 로그인 모달, 업체 등록, API 키 발급, 사용량 조회, 의류 관리를 모두 처리. vendor 상태일 때 docs와 동일한 하단 토글 네비게이션으로 서브 페이지를 전환한다.

**근거**: 업체 관련 모든 작업을 한 곳에 집중시켜 UX를 단순화. docs 페이지의 검증된 레이아웃 패턴(하단 고정 토글 네비)을 재사용하여 일관된 사용자 경험을 제공. 별도의 의류 관리 페이지를 만들지 않고 TEAM 하위에 통합.

### ADR-003: Panel은 등록 업체 목록 조회만 (의류 관리 없음)

**결정**: Panel(`/panel`)은 등록된 업체 목록을 누구나 조회할 수 있는 공개 페이지. 의류 등록/관리 기능은 TEAM에서만 제공.

**근거**: PANEL의 역할을 "등록 업체 조회"로 단일화하여 페이지 책임을 명확히 분리. 의류 관리는 인증이 필요한 작업이므로 이미 인증 흐름이 있는 TEAM에 통합하는 것이 자연스러움.

### ADR-004: Showcase 변경 금지

**결정**: `/showcase` 라우트는 현재 상태 그대로 유지. 라우트 이동, 레이아웃 변경, 로그인 이동 등 일체 수정 없음. 웹캠 실시간 피팅 서비스가 여기에 위치.

### ADR-005: EverClient 하위 호환

**결정**: `options` 파라미터를 선택사항으로 추가. 기존 `new EverClient("/api/v1")` 호출은 변경 불필요.

### ADR-006: 로그인을 TEAM 내부 모달로 통합

**결정**: 별도의 `/login` 페이지를 제거하고, TEAM 페이지 내부에서 모달 형태로 로그인을 처리한다. 회원가입(`/signup`)은 별도 페이지로 유지.

**근거**: 게스트 사용자가 메인 URL에 접속하면 기본적으로 게스트이며, 업체 포털(TEAM)에 진입할 때 비로소 로그인이 필요. 별도 로그인 페이지로 이동하면 컨텍스트가 끊기므로, TEAM 내부 모달로 처리하여 흐름을 유지. 사이드바의 LOGIN 버튼은 DEMO 버튼(/showcase)으로 대체.

### ADR-007: 메인 페이지는 서비스 소개 랜딩

**결정**: 메인 페이지(`/`)는 AR 시착이 아닌 E-VER 서비스 소개 랜딩 페이지. AR 시착 데모는 `/showcase`에 위치.

**근거**: E-VER의 핵심 제품은 SDK. 메인 페이지는 SDK 도입을 유도하는 랜딩 역할을 해야 함. 실제 시착 체험은 showcase에서, 업체 등록은 TEAM에서 처리하여 역할을 명확히 분리.

---

## 9. 체크리스트

### 구현 완료 기준

- [ ] Phase 0: EverClient apiKey 옵션, 경로 분기, 테스트
- [ ] Phase 0: useEverGeneration apiKey 전달
- [ ] Phase 0: 백엔드 SDK Public 의류 생성/업로드/3D 엔드포인트
- [ ] Phase 0: garment_manage 권한 추가
- [ ] Phase 1: TEAM 레이아웃 — docs 패턴 하단 토글 네비
- [ ] Phase 1: TEAM 비로그인 → 소개 + 로그인 모달
- [ ] Phase 1: TEAM user → 업체 등록 폼
- [ ] Phase 1: TEAM vendor → API 키 관리 (기본 탭)
- [ ] Phase 1: API 키 생성/재생성/비활성화 동작 + 보안 표준 준수
- [ ] Phase 1: TEAM /usage → 사용량 통계
- [ ] Phase 1: TEAM /garments → 의류 목록 + 등록
- [ ] Phase 2: 메인 페이지 서비스 소개 랜딩
- [ ] Phase 2: PANEL → 등록 업체 목록 조회만
- [ ] Phase 2: Sidebar LOGIN→DEMO, vendor시 TEAM→브랜드명
- [ ] Phase 2: /login 정리 (리다이렉트 또는 삭제)
- [ ] Phase 2: SdkValidateResponse brand_name
- [ ] Phase 3: SDK 문서 완성 (content.md)
- [ ] Phase 3: REST API 문서 실제 엔드포인트
- [ ] Phase 3: usePoseTracker WASM 커스터마이징
- [ ] Phase 3: SDK 빌드 최적화 + peerDependencies
- [ ] Phase 3: README 패키지명 수정
- [ ] Phase 4: TEAM E2E (게스트→모달 로그인→등록→API키)
- [ ] Phase 4: TEAM 의류 관리 E2E (vendor→목록→등록)
- [ ] Phase 4: PANEL E2E (게스트→업체 목록)
- [ ] Phase 4: SDK 외부 설치 시나리오 4개 통과
- [ ] Phase 4: AR 시착 회귀 없음 (showcase, fit-test)
- [ ] Phase 4: 빌드 성공, 린트/타입 통과

### 품질 기준

- [ ] 모든 신규 컴포넌트: 200줄 이하
- [ ] 모든 코드 주석: 한국어
- [ ] TypeScript strict mode: any 타입 사용 금지
- [ ] API 응답 타입: 명시적 정의
- [ ] 에러 처리: 사용자 친화적 한국어 메시지
- [ ] 리소스 정리: useEffect cleanup 누락 없음
- [ ] API 키 보안: SHA-256 해싱, 1회 표시, 감사 로그

---

## 부록: 백엔드 API 엔드포인트 매핑

### 메인 사이트에서 사용 (JWT 인증)

| 엔드포인트 | 메서드 | 사용처 | 인증 |
|-----------|--------|--------|------|
| `/api/v1/auth/register` | POST | 회원가입 (/signup) | 없음 |
| `/api/v1/auth/login` | POST | 로그인 (TEAM 모달) | 없음 |
| `/api/v1/auth/refresh` | POST | 토큰 갱신 | 쿠키 |
| `/api/v1/auth/logout` | POST | 로그아웃 | 쿠키 |
| `/api/v1/auth/me` | GET | 사용자 정보 | JWT |
| `/api/v1/auth/google/authorize` | GET | OAuth 시작 | 없음 |
| `/api/v1/auth/google/callback` | POST | OAuth 완료 | 없음 |
| `/api/v1/auth/verify-email` | GET | 이메일 인증 | 없음 |
| `/api/v1/users/me/vendor-onboarding` | POST | 업체 등록 (TEAM) | JWT |
| `/api/v1/sdk/configs` | GET | API 키 목록 (TEAM) | JWT (vendor+) |
| `/api/v1/sdk/configs` | POST | API 키 생성 (TEAM) | JWT (vendor+) |
| `/api/v1/sdk/configs/{id}` | GET | API 키 조회 (TEAM) | JWT (vendor+) |
| `/api/v1/sdk/configs/{id}` | DELETE | API 키 비활성화 (TEAM) | JWT (vendor+) |
| `/api/v1/sdk/configs/{id}/regenerate-key` | POST | 키 재생성 (TEAM) | JWT (vendor+) |
| `/api/v1/garment/` | GET | 의류 목록 | 없음 |
| `/api/v1/garment/` | POST | 의류 생성 (TEAM /garments) | JWT (vendor+) |
| `/api/v1/garment/{id}` | GET | 의류 상세 | 없음 |
| `/api/v1/garment/{id}/images` | POST | 이미지 업로드 (TEAM) | JWT (vendor+) |
| `/api/v1/garment/{id}/generate-3d` | POST | 3D 생성 (TEAM) | JWT (vendor+) |
| `/api/v1/brands` | GET | 브랜드 목록 (PANEL) | 없음 |
| `/api/v1/body-presets/` | GET | 바디 프리셋 | 없음 |

### 외부 SDK에서 사용 (API Key 인증)

| 엔드포인트 | 메서드 | 권한 | 설명 |
|-----------|--------|------|------|
| `/api/v1/sdk/validate` | POST | - | API 키 검증 |
| `/api/v1/sdk/public/garments` | GET | garment_catalog | 의류 목록 (자사 브랜드) |
| `/api/v1/sdk/public/garments/{id}` | GET | garment_catalog | 의류 상세 |
| `/api/v1/sdk/public/garments/{id}/sizes` | GET | garment_catalog | 사이즈 차트 |
| `/api/v1/sdk/public/garments/{id}/variants` | GET | garment_catalog | 변형 목록 |
| `/api/v1/sdk/public/garments` | POST | garment_manage | 의류 생성 |
| `/api/v1/sdk/public/garments/{id}/images` | POST | garment_manage | 이미지 업로드 |
| `/api/v1/sdk/public/garments/{id}/generate-3d` | POST | garment_manage | 3D 생성 |
| `/api/v1/brands` | GET | - | 브랜드 목록 (공개) |
| `/api/v1/body-presets/` | GET | - | 바디 프리셋 (공개) |

---

> **이 문서는 E-VER 아키텍처 전환의 단일 진실 공급원(Single Source of Truth)이다.**
> **모든 구현은 이 문서의 명세를 따른다.**

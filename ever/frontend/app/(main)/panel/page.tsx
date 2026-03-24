"use client";

import Link from "next/link";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  getRoleDescription,
  getRoleLabel,
  hasAdminAccess,
  isAdmin,
} from "@/lib/auth/rbac";

interface CapabilityCard {
  title: string;
  description: string;
  endpoint: string;
  href: string;
  actionLabel: string;
}

const COMMON_CAPABILITIES: CapabilityCard[] = [
  {
    title: "내 세션 확인",
    description: "현재 로그인 정보와 이메일 인증 상태, 계정 활성 여부를 바로 확인합니다.",
    endpoint: "GET /api/v1/auth/me",
    href: "/docs/rest",
    actionLabel: "내 정보 보기",
  },
  {
    title: "바디 프로필 관리",
    description: "내 바디 프로필을 생성하고 조회하거나 수정하는 흐름을 확인합니다.",
    endpoint: "GET/POST/PUT /api/v1/users/me/body-profiles",
    href: "/docs/rest",
    actionLabel: "프로필 API 보기",
  },
  {
    title: "즐겨찾기 동기화",
    description: "의류 즐겨찾기 목록과 토글이 현재 로그인 세션과 연결됩니다.",
    endpoint: "GET/POST/DELETE /api/v1/favorites",
    href: "/",
    actionLabel: "메인으로 이동",
  },
];

const VENDOR_CAPABILITIES: CapabilityCard[] = [
  {
    title: "의류 등록",
    description: "전면/후면 이미지, 재질 혼용률, 실측 사이즈 차트를 한 화면에서 등록합니다.",
    endpoint: "POST /api/v1/garment -> /images -> /sizes",
    href: "/panel/garments",
    actionLabel: "등록 시작",
  },
  {
    title: "의류 운영",
    description: "브랜드 범위 안에서 의류 생성, 수정, 리깅, 파이프라인 상태 확인을 수행합니다.",
    endpoint: "POST/PUT /api/v1/garment/*",
    href: "/docs/rest",
    actionLabel: "운영 API 보기",
  },
  {
    title: "SDK 설정",
    description: "브랜드별 SDK 공개 키와 권한 구성을 운영자 권한으로 관리합니다.",
    endpoint: "GET/POST/PUT /api/v1/sdk/*",
    href: "/docs/sdk",
    actionLabel: "SDK 문서 보기",
  },
];

const USER_ONBOARDING_CAPABILITIES: CapabilityCard[] = [
  {
    title: "업체 등록 시작",
    description: "고유 업체명을 등록해 내 계정을 업체 운영 권한과 브랜드 스코프로 전환합니다.",
    endpoint: "POST /api/v1/users/me/vendor-onboarding",
    href: "/panel/garments",
    actionLabel: "업체 등록하기",
  },
];

const MANAGER_CAPABILITIES: CapabilityCard[] = [
  {
    title: "사용자 목록 조회",
    description: "매니저는 운영 감사 목적의 사용자 목록과 역할 필터를 조회할 수 있습니다.",
    endpoint: "GET /api/v1/users",
    href: "/docs/rest",
    actionLabel: "사용자 API 보기",
  },
];

const ADMIN_CAPABILITIES: CapabilityCard[] = [
  {
    title: "사용자 생성·수정",
    description: "관리자는 역할 부여, 비활성화, 업체 브랜드 범위 지정까지 수행할 수 있습니다.",
    endpoint: "POST/PUT /api/v1/users",
    href: "/docs/rest",
    actionLabel: "권한 관리 보기",
  },
  {
    title: "브랜드 관리",
    description: "브랜드 생성, 수정, 삭제 권한은 관리자에게만 열립니다.",
    endpoint: "POST/PUT/DELETE /api/v1/brands",
    href: "/docs/rest",
    actionLabel: "브랜드 API 보기",
  },
];

function resolvePanelHeadline(role: string): string {
  switch (role) {
    case "user":
      return "업체 등록부터 시작하면 됩니다";
    case "vendor":
      return "브랜드 운영 작업을 바로 이어갈 수 있습니다";
    case "manager":
      return "운영 점검과 사용자 조회를 함께 진행할 수 있습니다";
    case "admin":
      return "브랜드와 사용자 운영을 한곳에서 관리합니다";
    default:
      return "현재 세션에 맞는 작업만 보여드립니다";
  }
}

function resolvePanelSummary(role: string): string {
  switch (role) {
    case "user":
      return "지금 필요한 첫 단계는 업체명 등록입니다. 등록이 끝나면 현재 계정이 브랜드 운영 권한으로 전환되고 의류 등록 화면으로 이어집니다.";
    case "vendor":
      return "현재 계정에는 브랜드 스코프가 연결되어 있습니다. 의류 등록, 이미지 업로드, 사이즈 차트 관리처럼 실무에 필요한 화면만 바로 열 수 있게 구성했습니다.";
    case "manager":
      return "매니저 계정은 운영 점검에 필요한 조회 권한을 우선 보여줍니다. 실제 브랜드 등록 작업은 브랜드 스코프가 연결된 업체 운영 계정에서 진행하는 흐름이 자연스럽습니다.";
    case "admin":
      return "관리자 계정은 사용자 권한 부여, 브랜드 관리, 운영 문서 접근처럼 전역 관리 기능을 우선 제공합니다.";
    default:
      return "현재 세션과 역할에 맞는 작업만 추려서 보여줍니다.";
  }
}

function resolvePrimaryAction(user: NonNullable<ReturnType<typeof useAuth>["user"]>): {
  href: string;
  label: string;
  helper: string;
} {
  switch (user.role) {
    case "user":
      return {
        href: "/panel/garments",
        label: "업체 등록 시작",
        helper: "업체명 등록 후 운영 권한을 연결합니다.",
      };
    case "vendor":
      return {
        href: "/panel/garments",
        label: "의류 등록 허브 열기",
        helper: "의류 등록과 등록 이력을 한 흐름에서 확인합니다.",
      };
    case "manager":
      return {
        href: "/docs/rest",
        label: "운영 API 보기",
        helper: "권한 점검과 사용자 조회를 확인합니다.",
      };
    case "admin":
      return {
        href: "/docs/rest",
        label: "관리 API 보기",
        helper: "브랜드와 사용자 관리 엔드포인트를 확인합니다.",
      };
    default:
      return {
        href: "/panel",
        label: "패널 홈으로 이동",
        helper: "현재 역할에 맞는 작업 목록을 다시 확인합니다.",
      };
  }
}

function formatDate(value: string | null): string {
  if (!value) {
    return "기록 없음";
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("ko-KR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

export default function PanelPage() {
  const { isAuthenticated, isReady, logout, user } = useAuth();

  if (!isReady) {
    return (
      <main className="min-h-full bg-white px-10 py-10">
        <div className="mx-auto flex min-h-[70vh] max-w-6xl items-center justify-center rounded-2xl border border-gray-200 bg-white p-10 shadow-sm">
          <div className="text-center">
            <p className="text-sm font-semibold tracking-[0.28em] text-tertiary">
              패널 준비 중
            </p>
            <h1 className="mt-4 text-3xl font-black text-ink-black">
              권한 정보를 확인하고 있습니다
            </h1>
            <p className="mt-4 text-base leading-7 text-ink-black/70">
              로그인 정보와 역할별 접근 권한을 불러오는 중입니다.
            </p>
          </div>
        </div>
      </main>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <main className="min-h-full bg-white px-10 py-10">
        <div className="mx-auto flex min-h-[70vh] max-w-4xl items-center justify-center">
          <section className="w-full rounded-2xl border border-gray-200 bg-white p-8 shadow-sm md:p-12">
            <p className="text-sm font-semibold tracking-[0.28em] text-tertiary">
              로그인 필요
            </p>
            <h1 className="mt-4 text-3xl font-black text-ink-black md:text-4xl">
              패널 접근에는 로그인 세션이 필요합니다
            </h1>
            <p className="mt-4 text-base leading-7 text-ink-black/72">
              로그인 후 현재 역할에 맞는 작업만 보여주며, 업체 등록과 의류
              운영도 계정 권한에 따라 안전하게 분기됩니다.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/login?next=/panel"
                className="inline-flex rounded-2xl bg-primary px-6 py-4 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white"
              >
                로그인 후 패널 열기
              </Link>
              <Link
                href="/"
                className="inline-flex rounded-2xl border border-ink-black/12 bg-white px-6 py-4 text-base font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-eggshell-white"
              >
                홈으로 돌아가기
              </Link>
            </div>
          </section>
        </div>
      </main>
    );
  }

  const capabilityCards = [
    ...COMMON_CAPABILITIES,
    ...(user.role === "user" ? USER_ONBOARDING_CAPABILITIES : []),
    ...(user.role === "vendor" ? VENDOR_CAPABILITIES : []),
    ...(hasAdminAccess(user) ? MANAGER_CAPABILITIES : []),
    ...(isAdmin(user) ? ADMIN_CAPABILITIES : []),
  ];
  const primaryAction = resolvePrimaryAction(user);

  return (
    <main className="min-h-full bg-white px-10 py-10">
      <div className="mx-auto flex max-w-7xl flex-col gap-6">
        <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
          <div className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr]">
            <div>
              <p className="text-sm font-semibold tracking-[0.28em] text-tertiary">
                작업 시작
              </p>
              <h1 className="mt-4 text-3xl font-black text-ink-black md:text-4xl">
                {resolvePanelHeadline(user.role)}
              </h1>
              <p className="mt-4 max-w-3xl text-base leading-7 text-ink-black/72">
                {resolvePanelSummary(user.role)}
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  href={primaryAction.href}
                  className="inline-flex rounded-full bg-primary px-5 py-3 text-sm font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white"
                >
                  {primaryAction.label}
                </Link>
                <Link
                  href="/docs/rest"
                  className="inline-flex rounded-full border border-tertiary/28 bg-eggshell-white px-5 py-3 text-sm font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-primary"
                >
                  API 문서 보기
                </Link>
                <Link
                  href="/docs/sdk"
                  className="inline-flex rounded-full border border-tertiary/28 bg-eggshell-white px-5 py-3 text-sm font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-primary"
                >
                  SDK 문서 보기
                </Link>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="inline-flex rounded-full border border-ink-black/12 bg-white px-5 py-3 text-sm font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-eggshell-white"
                >
                  로그아웃
                </button>
              </div>
              <p className="mt-4 text-sm text-ink-black/58">
                추천 작업: {primaryAction.helper}
              </p>
            </div>

            <div className="rounded-2xl border border-gray-200 bg-ink-black p-6 text-white shadow-sm">
              <p className="text-xs font-semibold tracking-[0.28em] text-white/55">
                현재 계정
              </p>
              <h2 className="mt-3 text-2xl font-semibold">{user.nickname}</h2>
              <p className="mt-2 text-sm text-white/72">{user.email}</p>
              <div className="mt-5 flex flex-wrap gap-2">
                <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.22em] text-lime-200">
                  {getRoleLabel(user.role)}
                </span>
                <span className="rounded-full bg-white/10 px-3 py-1 text-xs text-white/78">
                  이메일 인증 {user.email_verified ? "완료" : "대기"}
                </span>
                <span className="rounded-full bg-white/10 px-3 py-1 text-xs text-white/78">
                  계정 {user.is_active ? "활성" : "비활성"}
                </span>
              </div>
              <p className="mt-5 text-sm leading-6 text-white/76">
                {getRoleDescription(user.role)}
              </p>
              <dl className="mt-6 grid gap-3 text-sm text-white/78">
                <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-3">
                  <dt>브랜드 스코프</dt>
                  <dd className="font-mono text-xs text-white">
                    {user.brand_id ?? "전역 접근"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-3">
                  <dt>마지막 로그인</dt>
                  <dd>{formatDate(user.last_login_at)}</dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt>계정 생성</dt>
                  <dd>{formatDate(user.created_at)}</dd>
                </div>
              </dl>
            </div>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {capabilityCards.map((card) => (
            <article
              key={card.title}
              className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm"
            >
              <p className="text-xs font-semibold tracking-[0.24em] text-tertiary">
                사용 가능한 작업
              </p>
              <h2 className="mt-3 text-2xl font-semibold text-ink-black">
                {card.title}
              </h2>
              <p className="mt-3 text-sm leading-6 text-ink-black/72">
                {card.description}
              </p>
              <div className="mt-5 rounded-2xl border border-secondary/60 bg-eggshell-white px-4 py-3">
                <p className="text-[11px] font-semibold tracking-[0.18em] text-tertiary">
                  연결 API
                </p>
                <p className="mt-2 font-mono text-xs text-ink-black/72">
                  {card.endpoint}
                </p>
              </div>
              <Link
                href={card.href}
                className="mt-5 inline-flex rounded-full border border-ink-black/12 bg-white px-4 py-2 text-sm font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-primary"
              >
                {card.actionLabel}
              </Link>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}

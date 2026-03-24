"use client";

import Link from "next/link";
import { useAuth } from "@/components/auth/AuthProvider";
import { getRoleLabel } from "@/lib/auth/rbac";

function resolvePrimaryLabel(role: string): string {
  if (role === "user") {
    return "업체 등록 이어가기";
  }

  if (role === "vendor") {
    return "의류 등록 이어가기";
  }

  return "패널로 돌아가기";
}

function resolveHeadline(role: string): string {
  if (role === "user") {
    return "업체명을 정하면 바로 등록을 시작할 수 있습니다";
  }

  if (role === "vendor") {
    return "이미 연결된 브랜드 계정으로 바로 등록하면 됩니다";
  }

  return "현재 권한에서 가능한 등록 흐름만 안내합니다";
}

function resolveSummary(role: string): string {
  if (role === "user") {
    return "업체명을 먼저 등록하면 현재 계정이 업체 운영 권한으로 전환되고, 같은 흐름에서 의류 등록 화면까지 자연스럽게 이어집니다.";
  }

  if (role === "vendor") {
    return "현재 계정은 이미 브랜드 스코프가 연결된 운영 계정입니다. 전면·후면 이미지, 재질 혼용률, 실측 사이즈를 바로 등록하면 됩니다.";
  }

  return "현재 등록 흐름은 일반 사용자와 업체 운영 계정을 기준으로 구성되어 있습니다.";
}

export default function PanelGarmentsEntryPage() {
  const { isAuthenticated, isReady, user } = useAuth();

  if (!isReady) {
    return (
      <main className="min-h-full bg-white px-10 py-10">
        <div className="mx-auto flex min-h-[70vh] max-w-5xl items-center justify-center rounded-2xl border border-gray-200 bg-white p-10 text-center shadow-sm">
          <div>
            <p className="text-sm font-semibold tracking-[0.28em] text-tertiary">
              등록 안내
            </p>
            <h1 className="mt-4 text-3xl font-black text-ink-black">
              등록 화면을 준비하고 있습니다
            </h1>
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
              등록 안내는 로그인 후 확인할 수 있습니다
            </h1>
            <p className="mt-4 text-base leading-7 text-ink-black/72">
              로그인 후 현재 계정 상태에 맞춰 업체 등록 또는 의류 등록 흐름으로
              안전하게 안내합니다.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/login?next=/panel/garments"
                className="inline-flex rounded-2xl bg-primary px-6 py-4 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white"
              >
                로그인 후 계속하기
              </Link>
              <Link
                href="/panel"
                className="inline-flex rounded-2xl border border-ink-black/12 bg-white px-6 py-4 text-base font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-eggshell-white"
              >
                패널로 돌아가기
              </Link>
            </div>
          </section>
        </div>
      </main>
    );
  }

  const canOpenRegistration = user.role === "user" || user.role === "vendor";
  const primaryHref = canOpenRegistration ? "/panel/garments/new" : "/panel";

  return (
    <main className="min-h-full bg-white px-10 py-10">
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
          <div className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr]">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/panel"
                  className="inline-flex rounded-full border border-tertiary/28 bg-eggshell-white px-4 py-2 text-sm font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-primary"
                >
                  패널로 돌아가기
                </Link>
                <span className="rounded-full border border-ink-black/12 bg-white px-4 py-2 text-xs font-semibold tracking-[0.22em] text-ink-black/55">
                  등록 흐름
                </span>
              </div>
              <p className="mt-6 text-sm font-semibold tracking-[0.28em] text-tertiary">
                의류 등록 허브
              </p>
              <h1 className="mt-4 text-3xl font-black text-ink-black md:text-4xl">
                {resolveHeadline(user.role)}
              </h1>
              <p className="mt-4 max-w-3xl text-base leading-7 text-ink-black/72">
                {resolveSummary(user.role)}
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  href={primaryHref}
                  className="inline-flex rounded-2xl bg-primary px-6 py-4 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white"
                >
                  {resolvePrimaryLabel(user.role)}
                </Link>
                <Link
                  href="/docs/rest"
                  className="inline-flex rounded-2xl border border-ink-black/12 bg-white px-6 py-4 text-base font-semibold text-ink-black transition-colors hover:border-tertiary hover:bg-eggshell-white"
                >
                  관련 API 보기
                </Link>
              </div>
            </div>

            <aside className="rounded-2xl border border-gray-200 bg-ink-black p-6 text-white shadow-sm">
              <p className="text-xs font-semibold tracking-[0.28em] text-white/55">
                현재 계정 상태
              </p>
              <h2 className="mt-3 text-2xl font-semibold">{user.nickname}</h2>
              <p className="mt-2 text-sm text-white/72">{user.email}</p>
              <dl className="mt-6 grid gap-3 text-sm text-white/78">
                <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-3">
                  <dt>현재 역할</dt>
                  <dd>{getRoleLabel(user.role)}</dd>
                </div>
                <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-3">
                  <dt>브랜드 스코프</dt>
                  <dd className="font-mono text-xs text-white">
                    {user.brand_id ?? "미연결"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt>다음 화면</dt>
                  <dd>{canOpenRegistration ? "등록 페이지" : "패널"}</dd>
                </div>
              </dl>
            </aside>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          <article className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
            <p className="text-xs font-semibold tracking-[0.24em] text-tertiary">
              1단계
            </p>
            <h2 className="mt-3 text-2xl font-semibold text-ink-black">
              업체 권한 연결
            </h2>
            <p className="mt-3 text-sm leading-6 text-ink-black/72">
              일반 사용자는 고유 업체명을 등록하면서 현재 계정을 업체 운영 권한과
              브랜드 스코프로 전환합니다.
            </p>
          </article>

          <article className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
            <p className="text-xs font-semibold tracking-[0.24em] text-tertiary">
              2단계
            </p>
            <h2 className="mt-3 text-2xl font-semibold text-ink-black">
              상품 정보 등록
            </h2>
            <p className="mt-3 text-sm leading-6 text-ink-black/72">
              전면 이미지, 후면 이미지, 재질 혼용률, 실측 사이즈 차트를 한
              번에 입력합니다.
            </p>
          </article>

          <article className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
            <p className="text-xs font-semibold tracking-[0.24em] text-tertiary">
              3단계
            </p>
            <h2 className="mt-3 text-2xl font-semibold text-ink-black">
              등록 상태 확인
            </h2>
            <p className="mt-3 text-sm leading-6 text-ink-black/72">
              업로드 이후 대표 이미지 반영과 3D 처리 진행 상황을 같은 화면에서
              확인합니다.
            </p>
          </article>
        </section>
      </div>
    </main>
  );
}

"use client";

import { useCallback, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { hasVendorAccess } from "@/lib/auth/rbac";
import LoginModal from "@/components/team/LoginModal";
import SignupModal from "@/components/team/SignupModal";
import ApiKeyManager from "@/components/team/ApiKeyManager";
import SdkInstallGuide from "@/components/team/SdkInstallGuide";

type ModalView = "none" | "login" | "signup";

/* ── 비로그인 상태: 서비스 소개 + 로그인 유도 ────────────────────── */
function GuestView({ onLogin }: { onLogin: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-8 px-6 py-20 text-center">
      <div className="space-y-3">
        <p className="text-sm font-semibold tracking-[0.28em] text-tertiary">
          E-VER FOR BUSINESS
        </p>
        <h1 className="text-4xl font-black leading-tight text-ink-black">
          가상 피팅 SDK를
          <br />
          내 쇼핑몰에 연동하세요
        </h1>
        <p className="mx-auto max-w-md text-base leading-7 text-ink-black/60">
          API 키 하나로 3D 가상 피팅을 내 서비스에 임베드할 수 있습니다.
          업체 등록 후 SDK를 발급받고, 의류를 관리하세요.
        </p>
      </div>

      <div className="flex flex-col items-center gap-4 sm:flex-row">
        <button
          type="button"
          onClick={onLogin}
          className="rounded-2xl bg-primary px-8 py-4 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white"
        >
          로그인 / 회원가입
        </button>
      </div>

      <div className="mt-4 grid max-w-2xl grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          {
            title: "SDK 연동",
            desc: "npm 패키지 하나로 React / Vanilla JS 즉시 연동",
          },
          {
            title: "의류 관리",
            desc: "3D 의류 에셋 업로드, 카테고리별 관리",
          },
          {
            title: "사용량 분석",
            desc: "월간 API 호출, 엔드포인트별 통계 대시보드",
          },
        ].map((item) => (
          <div
            key={item.title}
            className="rounded-2xl border border-secondary/70 bg-white/90 px-5 py-5 text-left"
          >
            <h3 className="text-sm font-bold text-ink-black">{item.title}</h3>
            <p className="mt-1 text-sm leading-6 text-ink-black/55">
              {item.desc}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ── 로그인(일반 user): 업체 등록 안내 ───────────────────────── */
function UserView({ userName }: { userName: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-6 px-6 py-20 text-center">
      <p className="text-sm font-semibold tracking-[0.28em] text-tertiary">
        VENDOR ONBOARDING
      </p>
      <h1 className="text-3xl font-black text-ink-black">
        안녕하세요, {userName}님
      </h1>
      <p className="max-w-md text-base leading-7 text-ink-black/60">
        아직 업체 등록이 되어 있지 않습니다.
        <br />
        업체 등록을 완료하면 API 키 발급과 의류 관리 기능을 사용할 수 있습니다.
      </p>

      <div className="w-full max-w-sm rounded-2xl border border-secondary/70 bg-eggshell-white/80 p-6 text-left">
        <h3 className="text-sm font-bold text-ink-black">
          업체 등록 절차
        </h3>
        <ol className="mt-3 list-inside list-decimal space-y-2 text-sm leading-6 text-ink-black/65">
          <li>브랜드명 및 사업자 정보 입력</li>
          <li>관리자 승인 대기 (1~2 영업일)</li>
          <li>승인 완료 후 API 키 발급 가능</li>
        </ol>
      </div>

      <button
        type="button"
        disabled
        className="rounded-2xl bg-secondary px-8 py-4 text-base font-bold text-ink-black/50 cursor-not-allowed"
      >
        업체 등록 (준비 중)
      </button>
    </div>
  );
}

/* ── vendor 이상: API 키 관리 + SDK 가이드 ──────────────────── */
function VendorView() {
  return (
    <div className="flex flex-col gap-6 px-6 py-12 pb-32">
      <ApiKeyManager />
      <SdkInstallGuide />
    </div>
  );
}

/* ── 페이지 루트 ─────────────────────────────────────────────── */
export default function TeamPage() {
  const { user, isAuthenticated, isReady } = useAuth();
  const [modal, setModal] = useState<ModalView>("none");
  const isVendor = hasVendorAccess(user);

  const openLogin = useCallback(() => setModal("login"), []);
  const openSignup = useCallback(() => setModal("signup"), []);
  const closeModal = useCallback(() => setModal("none"), []);

  if (!isReady) {
    return (
      <div className="flex items-center justify-center py-32">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-secondary border-t-primary" />
      </div>
    );
  }

  return (
    <>
      {!isAuthenticated && <GuestView onLogin={openLogin} />}
      {isAuthenticated && !isVendor && (
        <UserView userName={user?.name ?? "사용자"} />
      )}
      {isAuthenticated && isVendor && <VendorView />}

      <LoginModal
        open={modal === "login"}
        onClose={closeModal}
        onSwitchToSignup={openSignup}
      />
      <SignupModal
        open={modal === "signup"}
        onClose={closeModal}
        onSwitchToLogin={openLogin}
      />
    </>
  );
}

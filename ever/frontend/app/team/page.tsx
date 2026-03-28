"use client";

import { useCallback, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { hasVendorAccess } from "@/lib/auth/rbac";
import { onboardVendorAccount } from "@/lib/api/auth";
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
        <p className="text-base font-semibold tracking-[0.28em] text-tertiary">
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
            <h3 className="text-base font-bold text-ink-black">{item.title}</h3>
            <p className="mt-1 text-base leading-6 text-ink-black/55">
              {item.desc}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ── 로그인(일반 user): 업체 등록 ───────────────────────── */
function UserView({
  userName,
  accessToken,
  onSuccess,
}: {
  userName: string;
  accessToken: string | null;
  onSuccess: () => void;
}) {
  const [brandName, setBrandName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    const trimmed = brandName.trim();
    if (!trimmed || !accessToken) return;

    setLoading(true);
    setError(null);
    try {
      await onboardVendorAccount({ brand_name: trimmed }, accessToken);
      onSuccess();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "업체 등록에 실패했습니다.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center gap-6 px-6 py-20 text-center">
      <p className="text-base font-semibold tracking-[0.28em] text-tertiary">
        VENDOR ONBOARDING
      </p>
      <h1 className="text-3xl font-black text-ink-black">
        안녕하세요, {userName}님
      </h1>
      <p className="max-w-md text-base leading-7 text-ink-black/60">
        아직 업체 등록이 되어 있지 않습니다.
        <br />
        브랜드명을 입력하고 업체 등록을 완료하면 API 키 발급과 의류 관리 기능을
        사용할 수 있습니다.
      </p>

      <div className="w-full max-w-sm space-y-4">
        <div className="rounded-2xl border border-secondary/70 bg-eggshell-white/80 p-6 text-left">
          <label
            htmlFor="brand-name"
            className="text-base font-bold text-ink-black"
          >
            브랜드명
          </label>
          <input
            id="brand-name"
            type="text"
            value={brandName}
            onChange={(e) => setBrandName(e.target.value)}
            placeholder="예: My Fashion Brand"
            maxLength={100}
            className="mt-2 w-full rounded-xl border border-secondary bg-white px-4 py-3 text-base text-ink-black outline-none focus:border-primary focus:ring-1 focus:ring-primary"
          />
        </div>

        {error && (
          <p className="text-base text-red-600">{error}</p>
        )}

        <button
          type="button"
          disabled={!brandName.trim() || loading}
          onClick={handleSubmit}
          className="w-full rounded-2xl bg-primary px-8 py-4 text-base font-bold text-ink-black transition-colors hover:bg-tertiary hover:text-white disabled:cursor-not-allowed disabled:bg-secondary disabled:text-ink-black/50"
        >
          {loading ? "등록 중..." : "업체 등록"}
        </button>
      </div>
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
  const { user, accessToken, isAuthenticated, isReady, refresh } = useAuth();
  const [modal, setModal] = useState<ModalView>("none");
  const isVendor = hasVendorAccess(user);

  const openLogin = useCallback(() => setModal("login"), []);
  const openSignup = useCallback(() => setModal("signup"), []);
  const closeModal = useCallback(() => setModal("none"), []);
  const handleOnboardSuccess = useCallback(() => {
    void refresh();
  }, [refresh]);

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
        <UserView
          userName={user?.name ?? "사용자"}
          accessToken={accessToken}
          onSuccess={handleOnboardSuccess}
        />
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

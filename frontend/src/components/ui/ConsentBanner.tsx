'use client';

import React from 'react';

/** 게스트 모드 / 동의 정책 안내 배너.
 *
 * 게스트 사용자에게 신체 데이터가 저장되지 않음을 안내한다.
 * 향후 로그인 사용자에게는 동의 토글 UI로 확장 예정이다.
 */

interface ConsentBannerProps {
  /** 로그인 여부. 현재는 항상 false. */
  isLoggedIn: boolean;
  /** 동의 상태. 게스트는 항상 false. */
  hasConsent: boolean;
  /** 동의 변경 콜백. 향후 사용. */
  onConsentChange?: (consent: boolean) => void;
}

/** 정보 아이콘 (SVG 인라인). */
function InfoIcon(): React.ReactElement {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 20 20"
      fill="currentColor"
      className="h-4 w-4 shrink-0"
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a.75.75 0 000 1.5h.253a.25.25 0 01.244.304l-.459 2.066A1.75 1.75 0 0010.747 15H11a.75.75 0 000-1.5h-.253a.25.25 0 01-.244-.304l.459-2.066A1.75 1.75 0 009.253 9H9z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export function ConsentBanner({
  isLoggedIn,
  hasConsent,
  onConsentChange,
}: ConsentBannerProps): React.ReactElement {
  /* 게스트 모드: 데이터 비저장 안내 */
  if (!isLoggedIn) {
    return (
      <div className="flex items-center gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
        <InfoIcon />
        <span>게스트 모드 · 측정 데이터는 저장되지 않습니다</span>
      </div>
    );
  }

  /* 로그인 사용자: 동의 상태에 따라 분기 (향후 확장) */
  if (hasConsent) {
    return (
      <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
        <InfoIcon />
        <span>데이터 저장 동의 완료</span>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-2 rounded-xl bg-cyan-500/10 px-3 py-2 text-xs text-cyan-300">
      <div className="flex items-center gap-2">
        <InfoIcon />
        <span>신체 데이터 저장에 동의하시겠습니까?</span>
      </div>
      <button
        type="button"
        onClick={() => onConsentChange?.(true)}
        className="rounded-lg bg-cyan-400/20 px-2.5 py-1 text-[11px] font-medium text-cyan-200 transition hover:bg-cyan-400/30"
      >
        동의
      </button>
    </div>
  );
}

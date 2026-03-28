"use client";

interface GoogleAuthButtonProps {
  label: string;
  pendingLabel: string;
  isPending: boolean;
  disabled?: boolean;
  onClick: () => void;
}

function GoogleIcon() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 18 18"
      className="h-[18px] w-[18px] shrink-0"
    >
      <path
        fill="#4285F4"
        d="M17.64 9.2045c0-.6382-.0573-1.2518-.1636-1.8409H9v3.4818h4.8436c-.2086 1.125-.8427 2.0782-1.796 2.7164v2.2582h2.9087c1.7028-1.5673 2.6837-3.8773 2.6837-6.6155Z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.4673-.8059 5.9564-2.1791l-2.9087-2.2582c-.8059.54-1.8368.8591-3.0477.8591-2.3455 0-4.3282-1.5832-5.0373-3.7105H.9573v2.3318A8.9999 8.9999 0 0 0 9 18Z"
      />
      <path
        fill="#FBBC05"
        d="M3.9627 10.7113A5.4108 5.4108 0 0 1 3.6818 9c0-.5945.1023-1.1701.2809-1.7114V4.9568H.9573A9.0001 9.0001 0 0 0 0 9c0 1.4523.3477 2.8273.9573 4.0432l3.0054-2.3319Z"
      />
      <path
        fill="#EA4335"
        d="M9 3.5782c1.3214 0 2.5077.4541 3.4405 1.3459l2.5813-2.5814C13.4632.8918 11.4259 0 9 0A9.0001 9.0001 0 0 0 .9573 4.9568l3.0054 2.3318C4.6718 5.1614 6.6545 3.5782 9 3.5782Z"
      />
    </svg>
  );
}

export default function GoogleAuthButton({
  label,
  pendingLabel,
  isPending,
  disabled = false,
  onClick,
}: GoogleAuthButtonProps) {
  const isDisabled = disabled || isPending;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isDisabled}
      aria-busy={isPending || undefined}
      className="flex min-h-12 w-full items-center justify-center gap-3 rounded-full border border-[#747775] bg-white px-4 py-[13px] text-[14px] font-medium leading-5 text-[#1f1f1f] shadow-[0_1px_2px_rgba(60,64,67,0.08)] transition-[background-color,border-color,box-shadow] hover:border-[#5f6368] hover:bg-[#f8fafd] hover:shadow-[0_1px_3px_rgba(60,64,67,0.2)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a73e8] disabled:cursor-not-allowed disabled:border-[#c4c7c5] disabled:bg-[#f2f2f2] disabled:text-[rgba(31,31,31,0.38)] disabled:shadow-none"
    >
      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white">
        <GoogleIcon />
      </span>
      <span>{isPending ? pendingLabel : label}</span>
    </button>
  );
}

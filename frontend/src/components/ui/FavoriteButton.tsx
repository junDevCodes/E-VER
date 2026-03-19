'use client';

interface FavoriteButtonProps {
  isFavorite: boolean;
  isPending: boolean;
  onClick: () => void;
  label?: string;
  compact?: boolean;
  disabled?: boolean;
  disabledReason?: string | null;
}

export function FavoriteButton({
  isFavorite,
  isPending,
  onClick,
  label,
  compact = false,
  disabled = false,
  disabledReason = null,
}: FavoriteButtonProps): JSX.Element {
  return (
    <button
      aria-label={label ?? (isFavorite ? '즐겨찾기 제거' : '즐겨찾기 추가')}
      className={`inline-flex items-center justify-center rounded-full border transition ${
        compact
          ? 'h-10 w-10 border-white/12 bg-black/45 text-white backdrop-blur'
          : 'h-11 min-w-11 gap-2 border-white/12 bg-white/8 px-3 text-white'
      } ${
        isFavorite
          ? 'border-rose-300/40 bg-rose-400/18 text-rose-100'
          : 'hover:border-cyan-300/35 hover:bg-cyan-400/12'
      } disabled:cursor-not-allowed disabled:opacity-60`}
      disabled={isPending || disabled}
      onClick={onClick}
      title={disabledReason ?? label}
      type="button"
    >
      <svg
        aria-hidden="true"
        className="h-4 w-4"
        fill={isFavorite ? 'currentColor' : 'none'}
        viewBox="0 0 24 24"
      >
        <path
          d="M12 20.4c-.3 0-.6-.1-.9-.3C5.6 16.3 2 13.1 2 8.8 2 5.9 4.2 3.7 7 3.7c1.8 0 3.5.9 4.6 2.3 1.1-1.4 2.8-2.3 4.6-2.3 2.8 0 5 2.2 5 5.1 0 4.3-3.6 7.5-9.1 11.3-.2.2-.6.3-.9.3Z"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.6"
        />
      </svg>
      {!compact && label ? (
        <span className="text-xs font-medium">{label}</span>
      ) : null}
    </button>
  );
}

interface EndpointHeaderProps {
  method: string;
  path: string;
}

export default function EndpointHeader({ method, path }: EndpointHeaderProps) {
  return (
    <div className="flex items-center justify-between border-b border-ink-black/15 pb-4">
      <div className="flex items-center gap-5">
        <div className="bg-ink-black text-eggshell-white px-4 py-1.5 text-2xl font-bold rounded-sm">
          {method}
        </div>
        <div className="text-ink-black/70 text-3xl font-bold font-sans">
          {path}
        </div>
      </div>
      <button className="w-[58px] h-[58px] bg-ink-black text-eggshell-white rounded-full flex items-center justify-center hover:bg-ink-black/80 transition-colors shrink-0 outline-none">
        <svg className="w-[34px] h-[34px]" fill="currentColor" viewBox="0 0 24 24">
          <path d="M8 5v14l11-7z" />
        </svg>
      </button>
    </div>
  );
}

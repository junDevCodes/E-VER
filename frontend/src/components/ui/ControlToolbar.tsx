'use client';

interface ControlToolbarProps {
  onToggleSidebar: () => void;
  onOpenFavorites?: () => void;
  sidebarOpen: boolean;
  physicsEnabled: boolean;
  favoriteLabel?: string;
  measurePanelOpen?: boolean;
  measureStateLabel?: string;
  measureActive?: boolean;
  onMeasure?: () => void;
  onCapture?: () => void;
  onReset?: () => void;
  onPhysicsChange?: (enabled: boolean) => void;
}

export function ControlToolbar({
  onToggleSidebar,
  onOpenFavorites,
  sidebarOpen,
  physicsEnabled,
  favoriteLabel = '목록',
  measurePanelOpen = false,
  measureStateLabel,
  measureActive,
  onMeasure,
  onCapture,
  onReset,
  onPhysicsChange,
}: ControlToolbarProps) {
  const handleMeasure = (): void => {
    if (onMeasure) {
      onMeasure();
      return;
    }

    console.info('[UI] 측정 기능이 아직 연결되지 않았습니다.');
  };

  const handlePhysicsToggle = (): void => {
    onPhysicsChange?.(!physicsEnabled);
  };

  const handleCapture = (): void => {
    if (onCapture) {
      onCapture();
      return;
    }

    const canvas = document.querySelector('#ar-scene-root canvas');

    if (!(canvas instanceof HTMLCanvasElement)) {
      console.warn('[UI] 캡처할 캔버스를 찾지 못했습니다.');
      return;
    }

    try {
      const link = document.createElement('a');
      link.download = `ar-vton-${Date.now()}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } catch {
      console.warn('[UI] 스크린샷 캡처에 실패했습니다.');
    }
  };

  const handleReset = (): void => {
    if (onReset) {
      onReset();
      return;
    }

    window.location.reload();
  };

  return (
    <div className="absolute inset-x-0 bottom-0 z-20 px-4 pb-4 sm:px-6 sm:pb-6">
      <div className="mx-auto flex w-full max-w-3xl items-center justify-center gap-2 rounded-[2rem] border border-white/10 bg-black/40 px-3 py-3 backdrop-blur-xl shadow-[0_20px_45px_rgba(5,7,12,0.35)] sm:gap-3 sm:px-4">
        <ToolButton
          label="의류"
          testId="toolbar-toggle-garment"
          stateLabel={sidebarOpen ? '열림' : '닫힘'}
          active={sidebarOpen}
          onClick={onToggleSidebar}
        />
        {onOpenFavorites ? (
          <ToolButton
            label="즐겨찾기"
            testId="toolbar-open-favorites"
            stateLabel={favoriteLabel}
            onClick={onOpenFavorites}
          />
        ) : null}
        <ToolButton
          label="측정"
          testId="toolbar-toggle-measurement"
          stateLabel={measureStateLabel ?? (measurePanelOpen ? '준비' : '대기')}
          active={measureActive ?? measurePanelOpen}
          onClick={handleMeasure}
        />
        <ToolButton
          label="물리"
          testId="toolbar-toggle-physics"
          stateLabel={physicsEnabled ? '활성' : '비활성'}
          active={physicsEnabled}
          onClick={handlePhysicsToggle}
        />

        <button
          type="button"
          onClick={handleCapture}
          className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-4 border-white/20 bg-white shadow-[0_10px_30px_rgba(255,255,255,0.22)] transition-transform hover:scale-105"
          title="화면 캡처"
        >
          <span className="sr-only">화면 캡처</span>
          <span className="h-6 w-6 rounded-full border-2 border-slate-900 bg-slate-100" />
        </button>

        <ToolButton label="초기화" testId="toolbar-reset-physics" stateLabel="천" onClick={handleReset} />
      </div>
    </div>
  );
}

interface ToolButtonProps {
  label: string;
  testId: string;
  stateLabel: string;
  active?: boolean;
  onClick: () => void;
}

function ToolButton({
  label,
  testId,
  stateLabel,
  active = false,
  onClick,
}: ToolButtonProps) {
  return (
    <button
      data-testid={testId}
      type="button"
      onClick={onClick}
      className={`flex min-w-[4.75rem] flex-col items-center gap-1 rounded-2xl px-3 py-2 transition-colors sm:min-w-[5.5rem] ${
        active
          ? 'bg-cyan-400/85 text-slate-950'
          : 'bg-white/8 text-slate-200 hover:bg-white/12'
      }`}
    >
      <span className="font-mono text-[10px] uppercase tracking-[0.24em]">
        {label}
      </span>
      <span className="text-[11px] font-semibold uppercase tracking-[0.16em]">
        {stateLabel}
      </span>
    </button>
  );
}

// 필름 뭉치 (카세트) SVG 디자인 아이콘
export default function FilmRollIcon({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <svg
      viewBox="0 0 52 44"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={style}
    >
      {/* 상단/하단 스핀들 축 */}
      <rect x="23" y="0" width="8" height="4" fill="#111" />
      <rect x="23" y="40" width="8" height="4" fill="#111" />

      {/* 왼쪽 필름 입구 (Lip) */}
      <path d="M16 14 L4 14 L4 30 L16 30" fill="#111" />
      <path d="M14 16 L4 16 L4 28 L14 28" fill="#1A1A1A" />

      {/* 원통 바디 (카세트 본체) */}
      <rect x="16" y="4" width="24" height="36" rx="2" fill="#2C2825" />

      {/* 빈티지 종이 라벨 (UI 디자인 시스템의 베이지색 차용) */}
      <rect x="16" y="8" width="24" height="28" fill="#F0EBD8" />

      {/* 라벨 내부 디테일 (다크 브라운) */}
      <rect x="20" y="12" width="16" height="2" fill="#8B7355" />
      <rect x="20" y="16" width="10" height="2" fill="#8B7355" />
      <rect x="20" y="26" width="16" height="6" fill="#DCD5C3" />
      <rect x="28" y="26" width="8" height="6" fill="#8B7355" />

      {/* 3D 원통 쉐이딩/하이라이트 효과 */}
      <rect
        x="16"
        y="4"
        width="24"
        height="36"
        rx="2"
        fill="url(#cylinder-shading)"
        style={{ mixBlendMode: "multiply" }}
      />
      <rect x="16" y="4" width="4" height="36" fill="rgba(255,255,255,0.15)" />
      <rect x="36" y="4" width="2" height="36" fill="rgba(0,0,0,0.3)" />

      <defs>
        <linearGradient
          id="cylinder-shading"
          x1="16"
          y1="0"
          x2="40"
          y2="0"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#000" stopOpacity="0.6" />
          <stop offset="20%" stopColor="#000" stopOpacity="0" />
          <stop offset="80%" stopColor="#000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000" stopOpacity="0.8" />
        </linearGradient>
      </defs>
    </svg>
  );
}

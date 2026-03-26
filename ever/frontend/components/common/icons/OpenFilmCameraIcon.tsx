// 오픈된 필름 카메라 내부 (챔버와 스풀) SVG 디자인 아이콘
export default function OpenFilmCameraIcon({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <svg
      viewBox="0 0 120 80"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={style}
    >
      {/* 카메라 본체 베이스 */}
      <rect x="4" y="10" width="112" height="60" rx="4" fill="#2A2A2A" />
      {/* 텍스처 (다크 메탈/가죽) */}
      <rect x="4" y="10" width="112" height="60" rx="4" fill="#1E1A18" />

      {/* 카메라 내부 어두운 공간 */}
      <rect x="8" y="14" width="104" height="52" fill="#111" />

      {/* 좌측: 필름 뭉치 챔버 (저장 공간) */}
      <rect x="12" y="18" width="24" height="44" rx="2" fill="#0A0A0A" />
      {/* 챔버 하단 스핀들 고정부 */}
      <circle cx="24" cy="40" r="4" fill="#222" />
      <circle cx="24" cy="40" r="2" fill="#000" />

      {/* 중앙: 셔터 블라인드 / 렌즈 구멍 (가림막) */}
      <rect x="42" y="24" width="36" height="32" fill="#1A1A1A" />
      <rect x="44" y="26" width="32" height="28" fill="#050505" />
      {/* 상하 필름 레일 */}
      <rect x="42" y="20" width="36" height="2" fill="#333" />
      <rect x="42" y="58" width="36" height="2" fill="#333" />
      {/* 레일 나사못 디테일 */}
      <circle cx="45" cy="21" r="0.5" fill="#666" />
      <circle cx="75" cy="21" r="0.5" fill="#666" />
      <circle cx="45" cy="59" r="0.5" fill="#666" />
      <circle cx="75" cy="59" r="0.5" fill="#666" />

      {/* 우측: 테이크업 스풀 (필름 감개) 공간 */}
      <rect x="84" y="18" width="24" height="44" rx="2" fill="#151515" />
      {/* 테이크업 스풀 원통 */}
      <rect x="88" y="20" width="12" height="40" rx="1" fill="#2A2A2A" />
      <rect x="88" y="20" width="4" height="40" fill="#3D3D3D" />

      {/* 스풀 톱니 / 슬릿 디테일 */}
      <rect x="86" y="24" width="16" height="2" fill="#111" />
      <rect x="86" y="34" width="16" height="2" fill="#111" />
      <rect x="86" y="44" width="16" height="2" fill="#111" />
      <rect x="86" y="54" width="16" height="2" fill="#111" />

      {/* 상단 뷰파인더 옥외 부품 */}
      <rect x="48" y="4" width="24" height="6" rx="2" fill="#222" />
      <rect x="54" y="6" width="12" height="4" fill="#0A0A0A" />
    </svg>
  );
}

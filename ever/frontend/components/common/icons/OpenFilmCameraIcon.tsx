// 초고해상도 오픈-백(Open-Back) 빈티지 카메라 SVG 로딩 챔버 구현
export default function OpenFilmCameraIcon({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <svg
      viewBox="0 0 200 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={style}
    >
      {/* 카메라 외부 바디 */}
      <rect x="5" y="15" width="190" height="95" rx="8" fill="#222" />
      <rect x="5" y="15" width="190" height="25" rx="8" fill="url(#cameraSilverGradient)" /> 
      <rect x="5" y="90" width="190" height="20" rx="8" fill="url(#cameraSilverGradient)" /> 
      
      {/* 오픈된 내부 챔버 (필름이 들어갈 동공) */}
      <rect x="10" y="40" width="180" height="50" fill="#111" />
      
      {/* 좌측: 3D 필름통이 꽂힐 보관 챔버 (도킹 슬롯!) */}
      <rect x="15" y="42" width="40" height="46" rx="3" fill="#000" />
      <rect x="15" y="42" width="40" height="46" rx="3" stroke="#333" strokeWidth="1.5" />
      <circle cx="35" cy="85" r="6" fill="#222" /> 
      <circle cx="35" cy="85" r="3" fill="#000" />
      
      {/* 중앙: 셔터 커튼 (필름이 지나갈 레일) */}
      <rect x="65" y="42" width="70" height="46" fill="#151515" />
      <rect x="65" y="42" width="70" height="2" fill="#333" /> 
      <rect x="65" y="86" width="70" height="2" fill="#333" /> 
      <path d="M 75 44 L 75 84 M 85 44 L 85 84 M 95 44 L 95 84 M 105 44 L 105 84 M 115 44 L 115 84 M 125 44 L 125 84" stroke="#111" strokeWidth="2" />
      <rect x="70" y="48" width="60" height="34" fill="#0A0A0A" /> 
      
      {/* 우측: 테이크업 스풀 (필름을 감아들이는 톱니 봉) */}
      <rect x="145" y="42" width="40" height="46" rx="3" fill="#0A0A0A" />
      <rect x="145" y="42" width="40" height="46" rx="3" stroke="#222" strokeWidth="1" />
      <rect x="155" y="44" width="20" height="42" rx="2" fill="#2A2A2A" />
      <rect x="155" y="44" width="4" height="42" fill="#3D3D3D" /> 
      <rect x="150" y="50" width="30" height="2" fill="#111" />
      <rect x="150" y="60" width="30" height="2" fill="#111" />
      <rect x="150" y="70" width="30" height="2" fill="#111" />
      <rect x="150" y="80" width="30" height="2" fill="#111" />

      {/* 탑 플레이트 다이얼 디테일 */}
      <rect x="20" y="10" width="25" height="5" rx="1" fill="#888" /> 
      <rect x="150" y="10" width="30" height="5" rx="1" fill="#666" /> 
      <rect x="160" y="7" width="10" height="3" rx="1" fill="#F04A00" /> 
      
      {/* 뷰파인더 중앙 돌출부 */}
      <path d="M 80 15 L 90 5 L 110 5 L 120 15 Z" fill="url(#cameraSilverGradient)" />
      <rect x="90" y="10" width="20" height="5" fill="#111" /> 

      <defs>
        <linearGradient id="cameraSilverGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F2F2F2" />
          <stop offset="50%" stopColor="#CCCCCC" />
          <stop offset="100%" stopColor="#888888" />
        </linearGradient>
      </defs>
    </svg>
  );
}

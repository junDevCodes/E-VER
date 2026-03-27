const PROMO_VIDEO_URL =
  process.env.NEXT_PUBLIC_PROMO_VIDEO_URL ||
  "https://storage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4";

export default function Home() {
  return (
    <main className="h-full flex items-center justify-center p-8">
      {/* 홍보 영상 프레임 컨테이너 */}
      <div className="relative w-full max-w-5xl aspect-video bg-black rounded-2xl overflow-hidden shadow-2xl ring-1 ring-white/10">
        <video
          className="w-full h-full object-cover opacity-80"
          src={PROMO_VIDEO_URL}
          autoPlay
          muted
          loop
          playsInline
        />
        
        {/* 오버레이 효과 (재생 버튼/텍스트) */}
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/30 pointer-events-none">
          <div className="w-20 h-20 rounded-full border-2 border-white/80 flex items-center justify-center backdrop-blur-sm mb-6">
            <svg className="w-8 h-8 text-white ml-1" fill="currentColor" viewBox="0 0 24 24">
              <path d="M8 5v14l11-7z" />
            </svg>
          </div>
          <h1 className="text-white text-4xl font-bold tracking-widest font-pretendard">
            COMING SOON
          </h1>
          <p className="text-white/70 mt-4 text-lg font-pretendard">
            가상 피팅 서비스 홍보 영상이 들어갈 자리입니다.
          </p>
        </div>
      </div>
    </main>
  );
}

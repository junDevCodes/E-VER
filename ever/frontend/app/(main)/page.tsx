import WebcamBackground from "@/components/home/WebcamBackground";
import VirtualFittingScene from "@/components/home/VirtualFittingScene";
import ClothingList from "@/components/home/ClothingList";

export default function Home() {
  return (
    <div className="relative w-full h-full">
      {/* 1. 바닥에 깔리는 웹캠 연동 레이어 */}
      <WebcamBackground />
      
      {/* 2. 그 위에 떠있는 사람 모델 / 3D 가상 피팅 캔버스 */}
      <VirtualFittingScene />
      
      {/* 3. 우측에 배치되는 의류 버튼 리스트 UI */}
      <ClothingList />
    </div>
  );
}

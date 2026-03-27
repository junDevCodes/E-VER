"use client";

import React, { useEffect, useState } from "react";

interface Css3DFilmRollProps {
  className?: string;
  isHovered: boolean;
  isTransitioning?: boolean; // FLIP 등 트랜지션 중 고정 표출
  isRewinding?: boolean; // 카메라 내 필름 감김 회전 (추가 690도)
  isReversing?: boolean; // 복귀 시 역방향 와인딩 플래그
}

export default function Css3DFilmRoll({
  className = "",
  isHovered,
  isTransitioning = false,
  isRewinding = false,
  isReversing = false,
}: Css3DFilmRollProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true); // eslint-disable-line react-hooks/set-state-in-effect
  }, []);

  const count = 24;
  const radius = 36; // 원통 반지름 (48→36, 지름 96→72px 슬림화)

  const targetOpacity = mounted && (isHovered || isTransitioning) ? 1 : 0;
  // 단계별 회전: hover 690 → rewind 1380(+690 감김) → return -690(역회전)
  const rotationY = mounted && (isHovered || isTransitioning)
    ? (isReversing ? -690 : isRewinding ? 1380 : 690)
    : -30;

  const faces = Array.from({ length: count }).map((_, i) => {
    const angle = (i * 360) / count;
    // 파노라마 배경 위치 (면 넓이 10px * 순번)
    const bgPos = -(i * 10);

    return (
      <div
        key={i}
        className="absolute w-[10px] h-[120px] left-[40px] top-0"
        style={{
          transform: `rotateY(${angle}deg) translateZ(${radius}px)`,
          backfaceVisibility: "hidden",
          boxShadow: "inset 0 0 5px rgba(0,0,0,0.2)",
          opacity: targetOpacity,
          transition: "opacity 0.5s ease-in-out",
          backgroundColor: "#2C2825",
        }}
      >
        {/* 평면 필름(70px)과의 1:1 완벽 호환을 위해 통 전체를 덮지 않고 중앙 70px 영역에만 텍스처를 입힙니다. */}
        <div
          className="absolute w-full"
          style={{
            top: "25px", 
            height: "70px", 
            backgroundImage: "url('/images/film.png')",
            backgroundSize: "400px 100%",
            backgroundPosition: `${bgPos}px center`,
            opacity: targetOpacity,
            transition: "opacity 0.5s ease-in-out",
          }}
        />
      </div>
    );
  });

  return (
    <div
      className={`relative w-[90px] h-[120px] ${className}`}
      style={{
        transformStyle: "preserve-3d",
        transform: `rotateX(-10deg) rotateY(${rotationY}deg)`,
        transition: targetOpacity === 1
          ? "transform 0.8s cubic-bezier(0.2, 1, 0.4, 1)"
          : "none",
      }}
    >
      <div
        className="absolute w-[14px] h-[136px] bg-[#111] left-[38px] -top-[8px] rounded-[7px] z-0"
        style={{ opacity: targetOpacity, transition: "opacity 0.5s ease-out" }}
      />
      <div
        className="absolute w-[75px] h-[75px] bg-[#2a2a2a] border-[3px] border-[#111] rounded-full left-[8px] top-[23px] shadow-[inset_0_0_20px_black]"
        style={{ transform: "rotateX(90deg) translateZ(60px)", opacity: targetOpacity, transition: "opacity 0.5s ease-out" }}
      />
      <div
        className="absolute w-[75px] h-[75px] bg-[#2a2a2a] border-[3px] border-[#111] rounded-full left-[8px] top-[23px] shadow-[inset_0_0_20px_black]"
        style={{ transform: "rotateX(90deg) translateZ(-60px)", opacity: targetOpacity, transition: "opacity 0.5s ease-out" }}
      />
      {faces}
    </div>
  );
}

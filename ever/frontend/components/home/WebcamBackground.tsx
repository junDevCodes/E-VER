"use client";

import { useEffect, useRef, useState } from "react";

interface WebcamBackgroundProps {
  /** 외부에서 관리하는 videoRef (vision pipeline 연동 시) */
  videoRef?: React.RefObject<HTMLVideoElement | null>;
  /** true이면 외부에서 카메라 스트림을 관리 — 자체 getUserMedia 호출 안 함 */
  isManaged?: boolean;
  /** 외부 관리 모드에서 카메라 ON/OFF 상태 */
  isCameraOn?: boolean;
  /** 외부 관리 모드에서 토글 콜백 */
  onToggle?: () => void;
}

export default function WebcamBackground({
  videoRef: externalVideoRef,
  isManaged = false,
  isCameraOn: externalCameraOn,
  onToggle,
}: WebcamBackgroundProps) {
  const internalVideoRef = useRef<HTMLVideoElement>(null);
  const [internalCameraOn, setInternalCameraOn] = useState(true);
  const streamRef = useRef<MediaStream | null>(null);

  // 외부 관리 모드 vs 자체 관리 모드 결정
  const videoRef = externalVideoRef || internalVideoRef;
  const isCameraOn = isManaged ? (externalCameraOn ?? true) : internalCameraOn;

  // 자체 관리 모드: 기존 getUserMedia 로직
  useEffect(() => {
    if (isManaged) return; // 외부 관리 시 스킵

    async function setupCamera() {
      if (!isCameraOn) {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((track) => track.stop());
          streamRef.current = null;
        }
        if (internalVideoRef.current) {
          internalVideoRef.current.srcObject = null;
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
          audio: false,
        });
        streamRef.current = stream;

        if (internalVideoRef.current) {
          internalVideoRef.current.srcObject = stream;
        }
      } catch (err) {
        console.error("Error accessing webcam:", err);
        setInternalCameraOn(false);
      }
    }

    setupCamera();

    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, [isManaged, isCameraOn]);

  const handleToggle = () => {
    if (isManaged && onToggle) {
      onToggle();
    } else {
      setInternalCameraOn((prev) => !prev);
    }
  };

  return (
    <>
      <div className="absolute inset-0 w-full h-full -z-10 bg-black">
        <video
          ref={videoRef as React.RefObject<HTMLVideoElement>}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover transform scale-x-[-1] transition-opacity duration-300 ${isCameraOn ? "opacity-100" : "opacity-0"}`}
        />
        {!isCameraOn && (
          <div className="absolute inset-0 flex items-center justify-center text-white/50 font-pretendard text-2xl">
            Camera is turned off
          </div>
        )}
      </div>

      <button
        onClick={handleToggle}
        className="absolute bottom-8 right-8 z-30 bg-white/10 hover:bg-white/20 backdrop-blur-md text-white font-pretendard py-3 px-6 rounded-full border border-white/20 shadow-lg transition-all"
      >
        {isCameraOn ? "Turn Camera Off" : "Turn Camera On"}
      </button>
    </>
  );
}

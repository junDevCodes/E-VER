"use client";

import { useEffect, useRef, useState } from "react";

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return "카메라를 사용할 수 없습니다.";
}

export default function WebcamBackground() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [isCameraOn, setIsCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function setupCamera() {
      if (!isCameraOn) {
        setCameraError(null);

        if (streamRef.current) {
          streamRef.current.getTracks().forEach((track) => track.stop());
          streamRef.current = null;
        }

        if (videoRef.current) {
          videoRef.current.srcObject = null;
        }

        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        setCameraError(null);

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch (error) {
        if (!cancelled) {
          setCameraError(getErrorMessage(error));
          setIsCameraOn(false);
        }
      }
    }

    void setupCamera();

    return () => {
      cancelled = true;

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, [isCameraOn]);

  return (
    <>
      <div className="absolute inset-0 -z-10 overflow-hidden bg-[#05080d]">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(34,197,94,0.18),transparent_32%),radial-gradient(circle_at_bottom_right,rgba(56,189,248,0.18),transparent_28%),linear-gradient(180deg,#081019_0%,#04070b_100%)]" />
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`absolute inset-0 h-full w-full object-cover opacity-0 transition duration-500 ${isCameraOn ? "opacity-45" : ""}`}
          style={{ transform: "scaleX(-1)" }}
        />
        <div className="absolute inset-0 bg-[linear-gradient(115deg,rgba(3,7,18,0.72),rgba(3,7,18,0.24)_32%,rgba(3,7,18,0.82))]" />
      </div>

      <div className="absolute bottom-6 left-6 z-30 flex max-w-sm flex-col gap-3 rounded-[24px] border border-white/12 bg-slate-950/70 px-5 py-4 text-white shadow-xl shadow-black/35 backdrop-blur-xl">
        <p className="text-xs uppercase tracking-[0.3em] text-emerald-200/65">
          Live Backdrop
        </p>
        <p className="text-base leading-6 text-white/72">
          카메라는 배경 레이어로만 사용합니다. 아바타와 의류 3D 모델은 우측과
          좌측 패널에서 백엔드 API로 받아옵니다.
        </p>

        {cameraError ? (
          <p className="text-xs leading-5 text-amber-100/80">{cameraError}</p>
        ) : null}

        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => setIsCameraOn((current) => !current)}
            className="rounded-full border border-white/12 bg-white/8 px-4 py-2 text-base font-medium text-white transition hover:bg-white/14"
          >
            {isCameraOn ? "카메라 끄기" : "카메라 켜기"}
          </button>
        </div>
      </div>
    </>
  );
}

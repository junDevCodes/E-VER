"use client";

import { useEffect, useRef, useState } from "react";

export default function WebcamBackground() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isCameraOn, setIsCameraOn] = useState(true);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    async function setupCamera() {
      if (!isCameraOn) {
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
          video: { facingMode: "user" },
          audio: false,
        });
        streamRef.current = stream;
        
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch (err) {
        console.error("Error accessing webcam:", err);
        setIsCameraOn(false); // Turn off toggle if permission denied or error
      }
    }

    setupCamera();

    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, [isCameraOn]);

  return (
    <>
      <div className="absolute inset-0 w-full h-full -z-10 bg-black">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover transform scale-x-[-1] transition-opacity duration-300 ${isCameraOn ? 'opacity-100' : 'opacity-0'}`}
        />
        {!isCameraOn && (
          <div className="absolute inset-0 flex items-center justify-center text-white/50 font-pretendard text-2xl">
            Camera is turned off
          </div>
        )}
      </div>

      {/* Camera Toggle Button */}
      <button
        onClick={() => setIsCameraOn(!isCameraOn)}
        className="absolute bottom-8 right-8 z-30 bg-white/10 hover:bg-white/20 backdrop-blur-md text-white font-pretendard py-3 px-6 rounded-full border border-white/20 shadow-lg transition-all"
      >
        {isCameraOn ? "Turn Camera Off" : "Turn Camera On"}
      </button>
    </>
  );
}

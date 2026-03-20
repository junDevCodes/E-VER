"use client";

import { useEffect, useRef, useState } from "react";
import { useEverGeneration, useEverStore } from "@ssafy-mhk/e-ver";

export default function WebcamBackground() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isCameraOn, setIsCameraOn] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  
  const { generateAvatar, status, error } = useEverGeneration();
  const { setActiveAvatarUrl } = useEverStore();

  const handleCapture = async () => {
    if (!videoRef.current || !isCameraOn) return;

    // 1. Capture frame from video to Blob
    const canvas = document.createElement("canvas");
    canvas.width = videoRef.current.videoWidth;
    canvas.height = videoRef.current.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    // Draw mirrored if the video is mirrored
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(videoRef.current, 0, 0);
    
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      try {
        const url = await generateAvatar(blob);
        setActiveAvatarUrl(url);
      } catch (err) {
        console.error("Avatar generation failed:", err);
      }
    }, "image/png");
  };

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
          className={`w-full h-full object-cover transform scale-x-[-1] transition-opacity duration-300 ${isCameraOn ? "opacity-100" : "opacity-0"}`}
        />
        {!isCameraOn && (
          <div className="absolute inset-0 flex items-center justify-center text-white/50 font-pretendard text-2xl">
            Camera is turned off
          </div>
        )}
      </div>

      {/* Camera Toggle Button */}
      <div className="absolute bottom-8 right-8 z-30 flex flex-col items-end gap-3">
        {status !== "idle" && (
          <div className="bg-black/60 backdrop-blur-md text-white px-4 py-2 rounded-lg text-sm mb-2">
            {status === "processing" ? "Generating Avatar... ⏳" : 
             status === "ready" ? "Avatar Ready! ✨" : 
             status === "error" ? `Error: ${error} ❌` : ""}
          </div>
        )}
        
        <div className="flex gap-4">
          {isCameraOn && (
            <button
              onClick={handleCapture}
              disabled={status === "processing"}
              className="bg-primary hover:bg-primary/80 text-white font-pretendard py-3 px-8 rounded-full shadow-xl transition-all disabled:opacity-50"
            >
              Generate My Avatar
            </button>
          )}
          
          <button
            onClick={() => setIsCameraOn(!isCameraOn)}
            className="bg-white/10 hover:bg-white/20 backdrop-blur-md text-white font-pretendard py-3 px-6 rounded-full border border-white/20 shadow-lg transition-all"
          >
            {isCameraOn ? "Turn Camera Off" : "Turn Camera On"}
          </button>
        </div>
      </div>
    </>
  );
}

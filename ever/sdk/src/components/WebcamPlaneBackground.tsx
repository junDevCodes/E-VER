"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";

import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

interface WebcamPlaneBackgroundProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  webcamReady: boolean;
}

interface VideoSize {
  width: number;
  height: number;
}

const TEXTURE_UPDATE_INTERVAL = 1;

function createVideoTexture(video: HTMLVideoElement): THREE.VideoTexture {
  const texture = new THREE.VideoTexture(video);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function getCoverPlaneSize(
  viewportWidth: number,
  viewportHeight: number,
  videoSize: VideoSize | null,
): [number, number] {
  if (!videoSize || videoSize.width === 0 || videoSize.height === 0) {
    return [viewportWidth, viewportHeight];
  }

  const viewportAspect = viewportWidth / viewportHeight;
  const videoAspect = videoSize.width / videoSize.height;

  if (viewportAspect > videoAspect) {
    return [viewportWidth, viewportWidth / videoAspect];
  }

  return [viewportHeight * videoAspect, viewportHeight];
}

export function WebcamPlaneBackground({
  videoRef,
  webcamReady,
}: WebcamPlaneBackgroundProps) {
  const { viewport } = useThree();
  const [texture, setTexture] = useState<THREE.VideoTexture | null>(null);
  const [videoSize, setVideoSize] = useState<VideoSize | null>(null);
  const textureRef = useRef<THREE.VideoTexture | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textureUpdateCounterRef = useRef(0);

  useEffect(() => {
    const video = videoRef.current;

    if (!webcamReady || !video) {
      if (retryTimerRef.current !== null) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }

      textureUpdateCounterRef.current = 0;
      return;
    }

    let cancelled = false;

    const tryCreateTexture = (): void => {
      if (cancelled || textureRef.current) {
        return;
      }

      if (video.videoWidth === 0 || video.videoHeight === 0) {
        retryTimerRef.current = setTimeout(tryCreateTexture, 100);
        return;
      }

      const nextTexture = createVideoTexture(video);
      textureRef.current = nextTexture;
      textureUpdateCounterRef.current = 0;
      setVideoSize({ width: video.videoWidth, height: video.videoHeight });
      setTexture(nextTexture);
    };

    if (
      video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
      video.videoWidth > 0 &&
      video.videoHeight > 0
    ) {
      tryCreateTexture();
    } else {
      video.addEventListener("loadeddata", tryCreateTexture);
      video.addEventListener("loadedmetadata", tryCreateTexture);
      video.addEventListener("playing", tryCreateTexture);
      retryTimerRef.current = setTimeout(tryCreateTexture, 200);
    }

    return () => {
      cancelled = true;

      if (retryTimerRef.current !== null) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }

      video.removeEventListener("loadeddata", tryCreateTexture);
      video.removeEventListener("loadedmetadata", tryCreateTexture);
      video.removeEventListener("playing", tryCreateTexture);

      if (textureRef.current) {
        textureRef.current.dispose();
        textureRef.current = null;
      }

      textureUpdateCounterRef.current = 0;
      setTexture(null);
      setVideoSize(null);
    };
  }, [videoRef, webcamReady]);

  useFrame(() => {
    if (!textureRef.current || !textureRef.current.image) {
      return;
    }

    textureUpdateCounterRef.current =
      (textureUpdateCounterRef.current + 1) % TEXTURE_UPDATE_INTERVAL;

    if (textureUpdateCounterRef.current !== 0) {
      return;
    }

    textureRef.current.needsUpdate = true;
  });

  const [planeWidth, planeHeight] = useMemo(
    () => getCoverPlaneSize(viewport.width, viewport.height, videoSize),
    [videoSize, viewport.height, viewport.width],
  );

  if (!webcamReady || !texture) {
    return null;
  }

  return (
    <mesh position={[0, 0, -20]} renderOrder={-1} scale={[-1, 1, 1]}>
      <planeGeometry args={[planeWidth, planeHeight]} />
      <meshBasicMaterial
        map={texture}
        depthTest={false}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}

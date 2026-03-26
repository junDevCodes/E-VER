'use client';

import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useAppStore } from '@/lib/ar/store';

interface WebcamBackgroundProps {
  videoRef: RefObject<HTMLVideoElement | null>;
}

interface VideoSize {
  width: number;
  height: number;
}

// 의류(useFrame 60fps)와 동기화하기 위해 매 프레임 텍스처를 갱신한다.
// 2로 설정하면 웹캠 30fps vs 의류 60fps로 어긋나 부자연스러움이 생긴다.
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

export function WebcamBackground({ videoRef }: WebcamBackgroundProps) {
  const { viewport } = useThree();
  const webcamReady = useAppStore((state) => state.webcamReady);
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
        // 비디오 크기가 아직 준비되지 않으면 100ms 후 재시도
        retryTimerRef.current = setTimeout(tryCreateTexture, 100);
        return;
      }

      const newTexture = createVideoTexture(video);
      textureRef.current = newTexture;
      textureUpdateCounterRef.current = 0;
      setVideoSize({ width: video.videoWidth, height: video.videoHeight });
      setTexture(newTexture);
      console.info(
        `[웹캠 배경] 비디오 텍스처 생성 완료: ${video.videoWidth}x${video.videoHeight}`,
      );
    };

    // 비디오가 이미 데이터를 가지고 있으면 즉시 생성
    if (
      video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
      video.videoWidth > 0 &&
      video.videoHeight > 0
    ) {
      tryCreateTexture();
    } else {
      // 이벤트 리스너 + 폴링 동시 사용으로 확실하게 감지
      video.addEventListener('loadeddata', tryCreateTexture);
      video.addEventListener('loadedmetadata', tryCreateTexture);
      video.addEventListener('playing', tryCreateTexture);
      retryTimerRef.current = setTimeout(tryCreateTexture, 200);
    }

    return () => {
      cancelled = true;
      if (retryTimerRef.current !== null) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      video.removeEventListener('loadeddata', tryCreateTexture);
      video.removeEventListener('loadedmetadata', tryCreateTexture);
      video.removeEventListener('playing', tryCreateTexture);

      if (textureRef.current) {
        textureRef.current.dispose();
        textureRef.current = null;
      }

      textureUpdateCounterRef.current = 0;
      setTexture(null);
      setVideoSize(null);
    };
  }, [videoRef, webcamReady]);

  // 비디오 텍스처 갱신을 절반으로 줄여 GPU 부하를 낮춘다.
  useFrame(() => {
    if (textureRef.current && textureRef.current.image) {
      textureUpdateCounterRef.current =
        (textureUpdateCounterRef.current + 1) % TEXTURE_UPDATE_INTERVAL;

      if (textureUpdateCounterRef.current !== 0) {
        return;
      }

      textureRef.current.needsUpdate = true;
    }
  });

  const [planeWidth, planeHeight] = useMemo(
    () => getCoverPlaneSize(viewport.width, viewport.height, videoSize),
    [videoSize, viewport.height, viewport.width],
  );

  // 텍스처가 준비되기 전에는 렌더링하지 않음 (흰색 플레인 방지)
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

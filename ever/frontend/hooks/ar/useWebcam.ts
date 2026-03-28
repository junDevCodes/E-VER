'use client';

import { useWebcam as useSdkWebcam } from '@ssafy-mhk/e-ver';

import { useAppStore } from '@/lib/ar/store';
import { isE2EMockMode } from '@/lib/ar/testing/e2e';

interface UseWebcamOptions {
  width?: number;
  height?: number;
  facingMode?: 'user' | 'environment';
  enabled?: boolean;
}

function getLocalizedWebcamError(message: string | null): string | null {
  switch (message) {
    case 'Camera permission was denied.':
      return '카메라 권한이 거부되었습니다.';
    case 'No available camera was found.':
      return '사용 가능한 카메라를 찾을 수 없습니다.';
    case 'The camera is already in use by another app.':
      return '카메라가 이미 다른 앱에서 사용 중입니다.';
    case 'The requested camera settings are not supported.':
      return '요청한 카메라 설정을 지원하지 않습니다.';
    case 'This browser does not support camera access.':
      return '이 브라우저는 카메라 접근을 지원하지 않습니다.';
    case 'Failed to start the camera.':
      return '카메라를 시작하지 못했습니다.';
    default:
      return message;
  }
}

export function useWebcam(options: UseWebcamOptions = {}) {
  const setWebcamReady = useAppStore((state) => state.setWebcamReady);
  const setWebcamError = useAppStore((state) => state.setWebcamError);

  return useSdkWebcam({
    ...options,
    mockMode: isE2EMockMode(),
    onReadyChange: setWebcamReady,
    onErrorChange: (message) => {
      setWebcamError(getLocalizedWebcamError(message));
    },
  });
}

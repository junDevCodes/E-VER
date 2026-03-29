'use client';

// 바디 프리셋 GLB를 투명 충돌 메쉬로 로드한다.
// 평소에는 보이지 않으며, 디버그 모드에서만 반투명으로 표시된다.

import { useEffect, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { useAppStore } from '@/lib/ar/store';
import { landmarkToThreePosition } from '@/lib/ar/pose/coordinateTransform';

/** 디버그 반투명 머티리얼 색상 */
const DEBUG_BODY_COLOR = 0x00ccff;
const DEBUG_BODY_OPACITY = 0.25;

interface BodyPresetOverlayProps {
  /** 프리셋 GLB URL (예: /assets/body-presets/male-m-balanced-balanced.glb) */
  url: string;
  /** MediaPipe 랜드마크 (포지셔닝용) */
  landmarks: NormalizedLandmark[] | null;
}

/** 디버그 반투명 머티리얼을 생성한다. */
function createDebugMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: DEBUG_BODY_COLOR,
    transparent: true,
    opacity: DEBUG_BODY_OPACITY,
    depthWrite: false,
    side: THREE.DoubleSide,
    wireframe: false,
  });
}

export function BodyPresetOverlay({
  url,
  landmarks,
}: BodyPresetOverlayProps) {
  const { viewport } = useThree();
  const viewportWidth = viewport.width;
  const viewportHeight = viewport.height;
  const debugMode = useAppStore((state) => state.debugMode);
  const groupRef = useRef<THREE.Group>(null);
  const { scene } = useGLTF(url, '/draco/');

  // 씬 복제 + 디버그 머티리얼 적용
  const clonedScene = useMemo(() => {
    const clone = scene.clone(true);
    const debugMat = createDebugMaterial();

    clone.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.material = debugMat;
        child.castShadow = false;
        child.receiveShadow = false;
        // 충돌 감지용 레이어 (렌더링 레이어와 분리 가능)
        child.renderOrder = -1;
      }
    });

    return clone;
  }, [scene]);

  // 디버그 모드에 따라 가시성 전환
  useEffect(() => {
    if (!groupRef.current) return;
    groupRef.current.visible = debugMode;
  }, [debugMode]);

  // 매 프레임 랜드마크 기반 위치/스케일 동기화
  useFrame(() => {
    if (!groupRef.current || !landmarks || landmarks.length < 33) return;

    // 엉덩이 중심 (landmark 23, 24) 기반 위치 결정
    const leftHip = landmarks[23];
    const rightHip = landmarks[24];
    if (!leftHip || !rightHip) return;

    const hipCenter = landmarkToThreePosition(
      {
        x: (leftHip.x + rightHip.x) / 2,
        y: (leftHip.y + rightHip.y) / 2,
        z: ((leftHip.z ?? 0) + (rightHip.z ?? 0)) / 2,
        visibility: 1,
      },
      viewportWidth,
      viewportHeight,
      true,
    );

    // 어깨 너비 기반 스케일 추정
    const leftShoulder = landmarks[11];
    const rightShoulder = landmarks[12];
    if (!leftShoulder || !rightShoulder) return;

    const shoulderLeft = landmarkToThreePosition(
      leftShoulder,
      viewportWidth,
      viewportHeight,
      true,
    );
    const shoulderRight = landmarkToThreePosition(
      rightShoulder,
      viewportWidth,
      viewportHeight,
      true,
    );

    const shoulderWidthPx = shoulderLeft.distanceTo(shoulderRight);
    // GLB의 어깨 너비 기본값은 약 0.4m (MHR M 사이즈 기준)
    const targetScale = shoulderWidthPx / 0.4;
    const clampedScale = Math.max(0.3, Math.min(targetScale, 5.0));

    groupRef.current.position.set(hipCenter.x, hipCenter.y, hipCenter.z - 0.5);
    groupRef.current.scale.setScalar(clampedScale);
  });

  return (
    <group ref={groupRef} visible={debugMode}>
      <primitive object={clonedScene} />
    </group>
  );
}

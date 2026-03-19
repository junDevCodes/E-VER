# STEP 3 - TASK 1: Pose-Driven 의류 애니메이션

## 메타정보
| 항목 | 값 |
|------|------|
| Task ID | STEP3_TASK1 |
| 선행 작업 | STEP2_TASK1 + STEP2_TASK2 + STEP2_TASK4 전체 완료 |
| 병렬 그룹 | STEP 3 (단독) |
| 작업 디렉토리 | `C:/Users/SSAFY/Desktop/project_ssafy/S14P21M104/frontend` |

## 프로젝트 컨텍스트
STEP 2에서 구축한 3개 모듈을 통합하는 핵심 STEP이다:
- STEP2_TASK1의 R3F 씬 + GLB 모델 + 웹캠 배경
- STEP2_TASK2의 리깅된 GLB (SkinnedMesh)
- STEP2_TASK4의 MediaPipe Pose + Kalidokit 포즈 데이터

이 세 모듈을 연결하여 "사용자가 움직이면 3D 의류도 따라 움직이는" 핵심 기능을 구현한다.

## 작업 목표
1. 리깅된 GLB를 SkinnedMesh로 로드하고 본 구조 파악
2. MediaPipe 랜드마크 좌표 → Three.js 월드 좌표 변환
3. 포즈 리그(PoseRig) → 의류 본(Bone) 회전 매핑
4. 실시간 위치/스케일/회전 동기화
5. 스무딩 보간으로 자연스러운 움직임
6. ARScene 통합 (웹캠 + 포즈 + 의류)

## 상세 작업 지시

### 1. 좌표계 변환 유틸리티

`frontend/src/lib/pose/coordinateTransform.ts`:

MediaPipe와 Three.js의 좌표계가 다르므로 변환이 필요하다:
- **MediaPipe**: x (0→1, 좌→우), y (0→1, 상→하), z (깊이, 카메라 방향 음수)
- **Three.js OrthographicCamera**: x (좌→우), y (하→상), z (카메라 방향)

```typescript
/**
 * MediaPipe ↔ Three.js 좌표계 변환.
 */
import * as THREE from 'three';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

/**
 * MediaPipe 정규화 좌표를 Three.js OrthographicCamera 좌표로 변환.
 * @param landmark - MediaPipe 랜드마크 (0-1 정규화)
 * @param viewportWidth - R3F viewport 너비
 * @param viewportHeight - R3F viewport 높이
 */
export function landmarkToThreePosition(
  landmark: NormalizedLandmark,
  viewportWidth: number,
  viewportHeight: number
): THREE.Vector3 {
  // MediaPipe (0-1) → Three.js 좌표
  // x: 0→1을 -width/2→+width/2로 (좌우 반전: 거울 모드)
  const x = -(landmark.x - 0.5) * viewportWidth;
  // y: 0→1을 +height/2→-height/2로 (상하 반전)
  const y = -(landmark.y - 0.5) * viewportHeight;
  // z: MediaPipe의 z는 깊이 (작을수록 카메라에 가까움)
  const z = -(landmark.z ?? 0) * viewportWidth * 0.5;

  return new THREE.Vector3(x, y, z);
}

/**
 * 두 랜드마크의 중간점을 Three.js 좌표로 반환.
 */
export function midpointToThree(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
  viewportWidth: number,
  viewportHeight: number
): THREE.Vector3 {
  const mid: NormalizedLandmark = {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    z: ((a.z ?? 0) + (b.z ?? 0)) / 2,
    visibility: Math.min(a.visibility ?? 0, b.visibility ?? 0),
  };
  return landmarkToThreePosition(mid, viewportWidth, viewportHeight);
}

/**
 * 두 랜드마크 간 거리를 viewport 단위로 반환.
 */
export function landmarkDistance(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
  viewportWidth: number
): number {
  const dx = (a.x - b.x) * viewportWidth;
  const dy = (a.y - b.y) * viewportWidth; // 비율 유지를 위해 width 사용
  return Math.sqrt(dx * dx + dy * dy);
}
```

### 2. 본 매핑 정의

`frontend/src/lib/pose/boneMapping.ts`:

리깅된 GLB의 본 이름과 Kalidokit PoseRig 필드를 매핑한다. Blender 리깅 스크립트(STEP2_TASK2)에서 정의한 18개 본 이름을 기준으로 한다.

```typescript
/**
 * GLB 본 이름 ↔ PoseRig 필드 매핑.
 *
 * Blender 리깅 스크립트의 본 이름 (STEP2_TASK2):
 * Hips, Spine, Chest, Neck, Head,
 * LeftShoulder, LeftUpperArm, LeftLowerArm, LeftHand,
 * RightShoulder, RightUpperArm, RightLowerArm, RightHand,
 * LeftUpperLeg, LeftLowerLeg, LeftFoot,
 * RightUpperLeg, RightLowerLeg, RightFoot
 */
import type { PoseRig, JointRotation } from '@/types/pose';

interface BoneMappingEntry {
  /** PoseRig에서 회전값을 가져올 키 */
  rigKey: keyof PoseRig | null;
  /** 축 보정 (Blender Z-up → Three.js Y-up 변환 등) */
  axisCorrection?: {
    swapYZ?: boolean;
    invertX?: boolean;
    invertY?: boolean;
    invertZ?: boolean;
  };
  /** 회전 스케일 팩터 (움직임 범위 제한) */
  rotationScale?: number;
}

export const BONE_MAPPING: Record<string, BoneMappingEntry> = {
  'Hips':          { rigKey: 'hips', rotationScale: 0.5 },
  'Spine':         { rigKey: 'spine', rotationScale: 0.7 },
  'Chest':         { rigKey: 'chest', rotationScale: 0.5 },
  'Neck':          { rigKey: null },  // 의류에서는 목 회전 불필요
  'Head':          { rigKey: null },

  'LeftShoulder':  { rigKey: null, rotationScale: 0.3 },
  'LeftUpperArm':  { rigKey: 'leftUpperArm', rotationScale: 1.0 },
  'LeftLowerArm':  { rigKey: 'leftLowerArm', rotationScale: 1.0 },
  'LeftHand':      { rigKey: null },

  'RightShoulder': { rigKey: null, rotationScale: 0.3 },
  'RightUpperArm': { rigKey: 'rightUpperArm', rotationScale: 1.0 },
  'RightLowerArm': { rigKey: 'rightLowerArm', rotationScale: 1.0 },
  'RightHand':     { rigKey: null },

  'LeftUpperLeg':  { rigKey: 'leftUpperLeg', rotationScale: 0.8 },
  'LeftLowerLeg':  { rigKey: 'leftLowerLeg', rotationScale: 0.8 },
  'LeftFoot':      { rigKey: null },

  'RightUpperLeg': { rigKey: 'rightUpperLeg', rotationScale: 0.8 },
  'RightLowerLeg': { rigKey: 'rightLowerLeg', rotationScale: 0.8 },
  'RightFoot':     { rigKey: null },
};

/**
 * PoseRig에서 특정 본의 회전값을 추출한다.
 */
export function getBoneRotation(
  boneName: string,
  poseRig: PoseRig
): JointRotation | null {
  const mapping = BONE_MAPPING[boneName];
  if (!mapping || !mapping.rigKey) return null;

  const rigValue = poseRig[mapping.rigKey];
  if (!rigValue) return null;

  // 'hips'는 rotation 서브 필드
  let rotation: JointRotation;
  if (mapping.rigKey === 'hips' && 'rotation' in rigValue) {
    rotation = (rigValue as any).rotation;
  } else {
    rotation = rigValue as JointRotation;
  }

  // 스케일 적용
  const scale = mapping.rotationScale ?? 1.0;
  return {
    x: rotation.x * scale,
    y: rotation.y * scale,
    z: rotation.z * scale,
  };
}
```

### 3. AnimatedGarment 컴포넌트

`frontend/src/components/scene/AnimatedGarment.tsx`:

기존 GarmentModel을 대체하여 포즈 기반 실시간 변형을 수행한다.

```typescript
/**
 * 포즈 기반 실시간 변형 의류 컴포넌트.
 * SkinnedMesh의 본을 MediaPipe 포즈에 동기화한다.
 */
'use client';

import { useRef, useEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useAppStore } from '@/lib/store';
import { LANDMARK } from '@/types/pose';
import type { PoseRig } from '@/types/pose';
import { midpointToThree, landmarkDistance } from '@/lib/pose/coordinateTransform';
import { getBoneRotation, BONE_MAPPING } from '@/lib/pose/boneMapping';
import { lerpRotation } from '@/lib/pose/smoothing';

interface AnimatedGarmentProps {
  url: string;
  poseRig: PoseRig | null;
  /** 리깅된 모델의 기준 어깨 너비 (Three.js 단위, 수동 측정 또는 자동 계산) */
  refShoulderWidth?: number;
}

export function AnimatedGarment({ url, poseRig, refShoulderWidth }: AnimatedGarmentProps) {
  const groupRef = useRef<THREE.Group>(null);
  const skinnedMeshRef = useRef<THREE.SkinnedMesh | null>(null);
  const bonesRef = useRef<Map<string, THREE.Bone>>(new Map());
  const prevRotationsRef = useRef<Map<string, THREE.Euler>>(new Map());

  const { scene } = useGLTF(url);
  const { viewport } = useThree();
  const landmarks = useAppStore((s) => s.landmarks);
  const setGarmentLoaded = useAppStore((s) => s.setGarmentLoaded);

  // GLB에서 SkinnedMesh와 본 구조 추출
  const clonedScene = useMemo(() => {
    const clone = scene.clone();

    clone.traverse((child) => {
      if (child instanceof THREE.SkinnedMesh) {
        skinnedMeshRef.current = child;
        (child.material as THREE.Material).side = THREE.DoubleSide;

        // 본 맵 구축
        child.skeleton.bones.forEach((bone) => {
          bonesRef.current.set(bone.name, bone);
        });

        console.log(`[AnimatedGarment] SkinnedMesh found: ${child.skeleton.bones.length} bones`);
        console.log('[AnimatedGarment] Bone names:', child.skeleton.bones.map((b) => b.name));
      }
    });

    // SkinnedMesh가 없으면 일반 Mesh에서 fallback
    if (!skinnedMeshRef.current) {
      console.warn('[AnimatedGarment] No SkinnedMesh found, using position/rotation only');
    }

    setGarmentLoaded(true);
    return clone;
  }, [scene, setGarmentLoaded]);

  // 기준 어깨 너비 자동 계산
  const computedRefWidth = useMemo(() => {
    if (refShoulderWidth) return refShoulderWidth;
    if (!skinnedMeshRef.current) return 1;

    const bbox = new THREE.Box3().setFromObject(skinnedMeshRef.current);
    const size = bbox.getSize(new THREE.Vector3());
    return size.x; // 모델의 X축 너비를 기준으로
  }, [refShoulderWidth]);

  // 매 프레임 포즈 동기화
  useFrame(() => {
    if (!groupRef.current || !landmarks || landmarks.length < 33) return;

    const lShoulder = landmarks[LANDMARK.LEFT_SHOULDER];
    const rShoulder = landmarks[LANDMARK.RIGHT_SHOULDER];
    const lHip = landmarks[LANDMARK.LEFT_HIP];
    const rHip = landmarks[LANDMARK.RIGHT_HIP];

    // 1. 위치: 어깨-엉덩이 중간점 (상의 기준)
    const torsoCenter = midpointToThree(
      { x: (lShoulder.x + rShoulder.x) / 2, y: (lShoulder.y + rShoulder.y) / 2, z: (lShoulder.z ?? 0 + (rShoulder.z ?? 0)) / 2, visibility: 1 },
      { x: (lHip.x + rHip.x) / 2, y: (lHip.y + rHip.y) / 2, z: ((lHip.z ?? 0) + (rHip.z ?? 0)) / 2, visibility: 1 },
      viewport.width,
      viewport.height
    );

    // 위치 스무딩
    groupRef.current.position.lerp(torsoCenter, 0.5);

    // 2. 스케일: 사용자 어깨 너비 / 모델 기준 너비
    const userShoulderWidth = landmarkDistance(lShoulder, rShoulder, viewport.width);
    const scaleRatio = userShoulderWidth / computedRefWidth;

    const targetScale = Math.max(0.1, Math.min(5, scaleRatio));
    const currentScale = groupRef.current.scale.x;
    const smoothedScale = currentScale + 0.3 * (targetScale - currentScale);
    groupRef.current.scale.setScalar(smoothedScale);

    // 3. 전체 회전: 어깨 기울기 기반
    const shoulderAngle = Math.atan2(
      -(lShoulder.y - rShoulder.y),
      (lShoulder.x - rShoulder.x)
    );
    groupRef.current.rotation.z = groupRef.current.rotation.z + 0.3 * (shoulderAngle - groupRef.current.rotation.z);

    // 4. 본 회전 (SkinnedMesh인 경우)
    if (poseRig && bonesRef.current.size > 0) {
      for (const [boneName, bone] of bonesRef.current) {
        const rotation = getBoneRotation(boneName, poseRig);
        if (!rotation) continue;

        // 이전 프레임과 보간
        const prevEuler = prevRotationsRef.current.get(boneName);
        const targetEuler = new THREE.Euler(rotation.x, rotation.y, rotation.z);

        if (prevEuler) {
          bone.rotation.x = prevEuler.x + 0.4 * (targetEuler.x - prevEuler.x);
          bone.rotation.y = prevEuler.y + 0.4 * (targetEuler.y - prevEuler.y);
          bone.rotation.z = prevEuler.z + 0.4 * (targetEuler.z - prevEuler.z);
        } else {
          bone.rotation.copy(targetEuler);
        }

        prevRotationsRef.current.set(boneName, bone.rotation.clone());
      }
    }
  });

  return (
    <group ref={groupRef}>
      <primitive object={clonedScene} />
    </group>
  );
}
```

### 4. ARScene 업데이트

`frontend/src/components/scene/ARScene.tsx`를 수정하여 AnimatedGarment와 PoseTracker를 통합한다:

```typescript
'use client';

import { Canvas } from '@react-three/fiber';
import { OrthographicCamera, Stats } from '@react-three/drei';
import { Suspense } from 'react';
import { WebcamBackground } from './WebcamBackground';
import { AnimatedGarment } from './AnimatedGarment';
import { PoseDebugOverlay } from '../pose/PoseDebugOverlay';
import { useWebcam } from '@/hooks/useWebcam';
import { usePoseTracker } from '@/hooks/usePoseTracker';
import { useAppStore } from '@/lib/store';

export function ARScene() {
  const { videoRef } = useWebcam({ width: 1280, height: 720 });
  const debugMode = useAppStore((s) => s.debugMode);
  const garmentUrl = useAppStore((s) => s.garmentUrl);

  const {
    landmarks,
    worldLandmarks,
    poseRig,
    confidence,
    fps,
    isTracking,
    drawLandmarks,
  } = usePoseTracker(videoRef, {
    enabled: true,
    modelComplexity: 'lite',
  });

  // 리깅된 GLB가 있으면 우선 사용, 없으면 원본
  const modelUrl = '/models/sample_garment_rigged.glb';
  // fallback: garmentUrl (원본 GLB)

  return (
    <div className="relative w-full h-full">
      <Canvas
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance',
        }}
        style={{ width: '100%', height: '100%' }}
      >
        <OrthographicCamera makeDefault position={[0, 0, 100]} zoom={1} near={0.1} far={1000} />

        <ambientLight intensity={0.6} />
        <directionalLight position={[5, 5, 5]} intensity={0.8} />
        <directionalLight position={[-3, 3, 2]} intensity={0.3} />

        <WebcamBackground videoRef={videoRef} />

        <Suspense fallback={null}>
          <AnimatedGarment
            url={modelUrl}
            poseRig={poseRig}
          />
        </Suspense>

        {debugMode && <Stats />}
      </Canvas>

      {/* 포즈 디버그 오버레이 (Canvas 2D, Three.js 밖) */}
      <PoseDebugOverlay
        drawLandmarks={drawLandmarks}
        visible={debugMode}
        fps={fps}
        confidence={confidence}
        isTracking={isTracking}
      />

      {/* 상태 표시 */}
      <div className="absolute top-4 left-4 flex gap-2 z-10">
        <span className={`px-2 py-1 rounded text-xs font-mono ${
          isTracking ? 'bg-green-600' : 'bg-red-600'
        } text-white`}>
          POSE {isTracking ? 'ON' : 'OFF'}
        </span>
        <span className="px-2 py-1 rounded text-xs font-mono bg-blue-600 text-white">
          {fps} FPS
        </span>
      </div>
    </div>
  );
}
```

### 5. 모델 로드 에러 처리

리깅된 GLB(`sample_garment_rigged.glb`)가 없을 경우 원본 GLB로 폴백하는 로직을 page.tsx 또는 ARScene에 추가:

```typescript
// ARScene 내부 또는 page.tsx에서
import { useState, useEffect } from 'react';

function useModelUrl(preferredUrl: string, fallbackUrl: string): string {
  const [url, setUrl] = useState(preferredUrl);

  useEffect(() => {
    // HEAD 요청으로 파일 존재 확인
    fetch(preferredUrl, { method: 'HEAD' })
      .then((res) => {
        if (!res.ok) {
          console.warn(`[useModelUrl] ${preferredUrl} not found, using fallback`);
          setUrl(fallbackUrl);
        }
      })
      .catch(() => {
        setUrl(fallbackUrl);
      });
  }, [preferredUrl, fallbackUrl]);

  return url;
}
```

### 6. 디버그 본 시각화 (선택사항)

의류 본 구조를 시각적으로 확인할 수 있는 헬퍼 컴포넌트. leva GUI에 토글 추가:

```typescript
// frontend/src/components/scene/BoneHelper.tsx
'use client';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';

interface BoneHelperProps {
  skeleton: THREE.Skeleton | null;
  visible: boolean;
}

export function BoneHelper({ skeleton, visible }: BoneHelperProps) {
  const helperRef = useRef<THREE.SkeletonHelper | null>(null);

  useEffect(() => {
    if (!skeleton || !visible) return;

    // SkeletonHelper는 루트 본의 부모가 씬에 추가되어야 함
    // 여기서는 간단히 본 위치를 구체로 표시
    return () => {
      // cleanup
    };
  }, [skeleton, visible]);

  return null; // 실제 구현은 필요에 따라 확장
}
```

## 생성/수정 파일 목록

```
frontend/src/
├── lib/pose/
│   ├── coordinateTransform.ts   (신규)
│   └── boneMapping.ts           (신규)
├── components/scene/
│   ├── AnimatedGarment.tsx      (신규)
│   ├── ARScene.tsx              (수정 - 포즈 통합)
│   └── BoneHelper.tsx           (신규, 선택)
└── hooks/
    (기존 usePoseTracker.ts, useWebcam.ts 활용)
```

## 검증 체크리스트

- [ ] 브라우저에서 웹캠 활성화 후 포즈 추적 동작 (랜드마크 감지)
- [ ] 3D 의류 모델이 사용자 상체 위치에 앵커링됨
- [ ] 사용자 움직임에 따라 의류 위치가 실시간 추적됨
- [ ] 어깨 너비에 따라 의류 스케일이 자동 조정됨
- [ ] 어깨 기울임에 따라 의류 전체 회전이 동기화됨
- [ ] (리깅된 GLB인 경우) 팔 움직임에 의류 소매가 반응함
- [ ] (리깅된 GLB 없는 경우) 원본 GLB로 위치/스케일 추적만 동작
- [ ] Debug 모드에서 포즈 랜드마크 오버레이 표시됨
- [ ] FPS가 20 이상 유지됨
- [ ] 의류 움직임이 부드러움 (급격한 점프 없음)

## 주의사항
- 좌표 변환이 이 STEP의 핵심 난이도이다. MediaPipe의 좌우 반전(거울 모드), Y축 방향, 깊이 스케일을 정확히 맞춰야 한다. 초기에는 콘솔에 좌표값을 로깅하여 디버깅한다.
- `scene.clone()`으로 복제 시 SkinnedMesh의 skeleton이 올바르게 복제되지 않을 수 있다. `THREE.SkeletonUtils.clone()` 사용을 고려한다 (`three/examples/jsm/utils/SkeletonUtils`).
- Kalidokit의 출력은 라디안이 아닐 수 있다. Kalidokit 버전에 따라 다르므로 출력 값의 범위를 확인하고 필요시 변환한다.
- `computedRefWidth`는 모델마다 다르다. leva GUI에서 수동 조정 가능하게 하면 디버깅이 쉽다.
- 리깅된 GLB가 없는 경우 본 회전은 건너뛰고 위치/스케일/전체 회전만 적용한다. 이것만으로도 기본적인 AR 오버레이는 동작한다.

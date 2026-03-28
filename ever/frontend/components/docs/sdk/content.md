# E-VER SDK

`@ssafy-mhk/e-ver`는 React 기반 가상 피팅 SDK입니다. 렌더링 컴포넌트, 상태 스토어, MediaPipe 포즈 추적 훅, 백엔드 연동용 `EverClient`를 제공합니다.

## Installation

```sh
npm install @ssafy-mhk/e-ver
```

```sh
pnpm add @ssafy-mhk/e-ver
```

```sh
yarn add @ssafy-mhk/e-ver
```

### Peer Dependencies

아래 패키지가 프로젝트에 설치되어 있어야 합니다:

```json
{
  "react": ">=16.8.0",
  "react-dom": ">=16.8.0",
  "three": ">=0.150.0",
  "@react-three/fiber": ">=8.0.0",
  "@react-three/drei": ">=9.0.0",
  "@mediapipe/tasks-vision": ">=0.10.0",
  "zustand": ">=4.0.0"
}
```

---

# EverClient

백엔드 API와 통신하는 핵심 클라이언트입니다. 쿠키 인증과 API Key 인증을 모두 지원합니다.

## Constructor

```typescript
const client = new EverClient();

const publicClient = new EverClient({
  apiKey: "ever_live_xxxxxxxx",
});
```

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `config` | `string \| { baseUrl?: string; apiKey?: string }` | `"http://localhost:8000/api/v1"` | API 서버 URL 또는 설정 객체 |

## Methods

### listBodyPresets

```typescript
const presets = await client.listBodyPresets("female");
```

### matchBodyPreset

```typescript
const preset = await client.matchBodyPreset({
  gender: "female",
  height_cm: 165,
  chest_cm: 88,
  waist_cm: 68,
});
```

### listGarments

```typescript
const result = await client.listGarments({
  category: "top",
  search: "맨투맨",
  page: 1,
  size: 20,
});
```

### getGarment

```typescript
const garment = await client.getGarment("garment-uuid");
```

### getPipelineStatus

```typescript
const status = await client.getPipelineStatus("garment-uuid");
```

### createGarment

```typescript
const garment = await client.createGarment({
  name: "오버핏 맨투맨",
  category: "top",
  description: "편안한 오버핏 디자인",
  material: "cotton",
  price: 39000,
});
```

### uploadGarmentImage

```typescript
await client.uploadGarmentImage(garment.id, frontBlob, "front");
await client.uploadGarmentImage(garment.id, backBlob, "back");
```

### generateGarment3D

```typescript
await client.generateGarment3D(garment.id, {
  include_measurements: true,
  target_fit_types: ["regular", "slim"],
});
```

### waitForGarmentModel

```typescript
const resolvedGarment = await client.waitForGarmentModel(garment.id, {
  intervalMs: 2000,
  timeoutMs: 120000,
});
```

### resolveAssetUrl

```typescript
const url = client.resolveAssetUrl("/uploads/garment/front.png");
```

---

# Hooks

## useEverGeneration

의류 등록 → 이미지 업로드 → 3D 생성 전체 플로우를 관리하는 훅입니다.

```typescript
import { useEverGeneration } from "@ssafy-mhk/e-ver";

function GarmentUploader() {
  const { status, resultUrl, error, createGarment, reset } =
    useEverGeneration({
      apiKey: process.env.NEXT_PUBLIC_EVER_API_KEY,
    });

  const handleUpload = async () => {
    const modelUrl = await createGarment(
      { name: "니트", category: "top" },
      frontImageBlob,
      backImageBlob,
    );
    console.log("3D 모델 URL:", modelUrl);
  };

  return (
    <div>
      <p>Status: {status}</p>
      {resultUrl ? <p>Model: {resultUrl}</p> : null}
      {error ? <p>{error}</p> : null}
      <button onClick={handleUpload} disabled={status !== "idle"}>
        업로드
      </button>
      <button onClick={reset}>초기화</button>
    </div>
  );
}
```

### Returns

| Property | Type | Description |
|----------|------|-------------|
| `status` | `GenerationStatus` | `"idle"` \| `"uploading"` \| `"processing"` \| `"ready"` \| `"error"` |
| `resultUrl` | `string \| null` | 생성된 3D 모델 URL |
| `error` | `string \| null` | 에러 메시지 |
| `generateAvatar` | `(input?) => Promise<string>` | 체형 프리셋 기반 아바타 모델 URL 조회 |
| `createGarment` | `(data, front, back?, dims?) => Promise<string>` | 의류 생성 전체 플로우 |
| `reset` | `() => void` | 상태 초기화 |

---

## useEverStore

SDK 내부 상태를 읽고 갱신하는 Zustand 스토어입니다.

```typescript
import { useEverStore } from "@ssafy-mhk/e-ver";

function Controls() {
  const setWebcamActive = useEverStore((state) => state.setWebcamActive);
  const setActiveGarmentUrl = useEverStore(
    (state) => state.setActiveGarmentUrl,
  );

  return (
    <>
      <button onClick={() => setWebcamActive(true)}>웹캠 시작</button>
      <button onClick={() => setActiveGarmentUrl("/models/top.glb")}>
        의류 변경
      </button>
    </>
  );
}
```

### Store Fields

| Field | Type | Description |
|-------|------|-------------|
| `isWebcamActive` | `boolean` | 웹캠 활성화 여부 |
| `activeGarmentUrl` | `string \| null` | 현재 선택된 의류 모델 URL |
| `landmarks` | `PoseLandmark[] \| null` | 현재 포즈 랜드마크 |
| `worldLandmarks` | `PoseLandmark[] \| null` | 현재 월드 랜드마크 |
| `fitResult` | `{ type; suitability } \| null` | 측정/평가 결과 |

---

## usePoseTracker

MediaPipe Pose Landmarker를 초기화하고 비디오 프레임에서 랜드마크를 추출합니다.

```typescript
import { useRef } from "react";
import { usePoseTracker } from "@ssafy-mhk/e-ver";

function PoseView() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const { isTrackerReady } = usePoseTracker(videoRef);

  return (
    <div>
      <video ref={videoRef} autoPlay playsInline />
      {!isTrackerReady && <p>포즈 트래커 로딩 중...</p>}
    </div>
  );
}
```

랜드마크 데이터는 `useEverStore`를 통해 공유됩니다.

---

## useBodyMeasurer

포즈 기반 측정/핏 평가 훅입니다.

```typescript
import { useBodyMeasurer, useEverStore } from "@ssafy-mhk/e-ver";

function FitResult() {
  const { dimensions } = useBodyMeasurer();
  const fitResult = useEverStore((state) => state.fitResult);

  if (!dimensions) return <p>측정 대기 중...</p>;

  return (
    <div>
      <p>어깨: {dimensions.shoulder}cm</p>
      <p>가슴: {dimensions.chest}cm</p>
      <p>허리: {dimensions.waist}cm</p>
      <p>핏 타입: {fitResult?.type}</p>
    </div>
  );
}
```

현재 SDK 버전의 `useBodyMeasurer`는 데모용 기본 측정 루프를 제공합니다. 실서비스 수준의 실루엣 기반 측정은 소비 앱에서 별도 보강이 필요합니다.

---

## usePoseMapper

포즈 랜드마크를 3D 본 회전에 적용하는 매퍼를 제공합니다.

```typescript
import * as THREE from "three";
import { useEverStore, usePoseMapper } from "@ssafy-mhk/e-ver";

function AvatarController() {
  const { mapPoseToBones } = usePoseMapper();
  const landmarks = useEverStore((state) => state.landmarks);
  const targetBones: Record<string, THREE.Bone> = {};

  if (landmarks) {
    mapPoseToBones(landmarks, targetBones);
  }
}
```

---

## Rendering Components

SDK는 R3F 기반 렌더링 컴포넌트도 함께 제공합니다.

```typescript
import { useState } from "react";
import type * as THREE from "three";
import {
  AvatarModel,
  EverCanvas,
  EverProvider,
  GarmentModel,
  useEverStore,
} from "@ssafy-mhk/e-ver";

function VirtualFittingScene() {
  const [avatarBones, setAvatarBones] =
    useState<Record<string, THREE.Bone> | null>(null);
  const activeGarmentUrl = useEverStore((state) => state.activeGarmentUrl);

  return (
    <EverProvider>
      <EverCanvas showEnvironment>
        <AvatarModel
          url="/models/avatar.glb"
          onBonesReady={(bones) => setAvatarBones(bones)}
        />
        {activeGarmentUrl && avatarBones ? (
          <GarmentModel
            url={activeGarmentUrl}
            targetAvatarBones={avatarBones}
          />
        ) : null}
      </EverCanvas>
    </EverProvider>
  );
}
```

---

# Types

## GarmentCategory

```typescript
type GarmentCategory = "top" | "bottom" | "dress" | "outer" | "accessory";
```

## GarmentAssetStatus

```typescript
type GarmentAssetStatus =
  | "uploaded"
  | "trellis_pending"
  | "trellis_complete"
  | "rigging_pending"
  | "rigging_in_progress"
  | "rigging_complete"
  | "rigging_failed"
  | "rigging_fallback"
  | "ready";
```

## GenerationStatus

```typescript
type GenerationStatus = "idle" | "uploading" | "processing" | "ready" | "error";
```

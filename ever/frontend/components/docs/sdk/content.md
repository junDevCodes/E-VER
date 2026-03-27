# E-VER SDK

React 기반 가상 피팅 SDK입니다. 웹캠 포즈 트래킹, 신체 측정, 의류 3D 모델 생성을 통합 제공합니다.

## Installation

```sh
npm install @ever/sdk
```

```sh
pnpm add @ever/sdk
```

```sh
yarn add @ever/sdk
```

### Peer Dependencies

아래 패키지가 프로젝트에 설치되어 있어야 합니다:

```json
{
  "react": ">=18.0.0",
  "three": ">=0.160.0",
  "@react-three/fiber": ">=8.0.0",
  "@react-three/drei": ">=9.0.0",
  "@mediapipe/tasks-vision": ">=0.10.0"
}
```

---

# EverClient

백엔드 API와 통신하는 핵심 클라이언트 클래스입니다.

## Constructor

```typescript
const client = new EverClient(baseUrl?: string);
```

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `baseUrl` | `string` | `"/api/v1"` | API 서버 기본 URL |

## Methods

### listGarments

의류 목록을 페이징 조회합니다.

```typescript
const result = await client.listGarments({
  category: "top",
  search: "맨투맨",
  page: 1,
  size: 20,
});
// result.items: GarmentSummary[]
// result.total: number
```

| Parameter | Type | Description |
|-----------|------|-------------|
| `category` | `string?` | 카테고리 필터 (`top`, `bottom`, `dress`, `outer`, `accessory`) |
| `search` | `string?` | 검색 키워드 |
| `page` | `number?` | 페이지 번호 (1부터) |
| `size` | `number?` | 페이지 크기 |

### getGarment

의류 상세 정보를 조회합니다.

```typescript
const garment = await client.getGarment("garment-uuid");
// garment.images: GarmentImage[]
// garment.sizes: GarmentSize[]
// garment.variants: GarmentVariant[]
```

### createGarment

새 의류를 등록합니다.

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

의류 이미지를 업로드합니다.

```typescript
await client.uploadGarmentImage(garmentId, frontBlob, "front");
await client.uploadGarmentImage(garmentId, backBlob, "back");
```

| Parameter | Type | Description |
|-----------|------|-------------|
| `garmentId` | `string` | 의류 ID |
| `photo` | `Blob` | 이미지 파일 |
| `type` | `"front" \| "back"` | 이미지 유형 |

### generateGarment3D

의류 3D 모델 생성을 요청합니다.

```typescript
const response = await client.generateGarment3D(garmentId, {
  include_measurements: true,
  target_fit_types: ["regular", "slim"],
});
// response.asset_status: GarmentAssetStatus
// response.status_url: string
```

### waitForGarmentModel

3D 모델 생성 완료까지 폴링합니다.

```typescript
const garment = await client.waitForGarmentModel(garmentId, {
  intervalMs: 2000,   // 폴링 간격 (기본: 2초)
  timeoutMs: 120000,  // 타임아웃 (기본: 2분)
});
```

### matchBodyPreset

신체 정보에 맞는 체형 프리셋을 매칭합니다.

```typescript
const preset = await client.matchBodyPreset({
  gender: "female",
  height_cm: 165,
  chest_cm: 88,
  waist_cm: 68,
});
// preset.model_url: string | null
```

### resolveAssetUrl

상대 경로 에셋 URL을 절대 경로로 변환합니다.

```typescript
const url = client.resolveAssetUrl("/uploads/garment/front.png");
// → "https://api.example.com/uploads/garment/front.png"
```

---

# Hooks

## useEverGeneration

의류 등록 → 이미지 업로드 → 3D 생성 전체 플로우를 관리하는 훅입니다.

```typescript
import { useEverGeneration } from "@ever/sdk";

function GarmentUploader() {
  const { status, resultUrl, error, generateAvatar, createGarment, reset } =
    useEverGeneration("/api/v1");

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
      {error && <p className="text-red-500">{error}</p>}
      <button onClick={handleUpload} disabled={status !== "idle"}>
        업로드
      </button>
    </div>
  );
}
```

### Parameters

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `baseUrl` | `string?` | `"/api/v1"` | API 서버 URL |

### Returns

| Property | Type | Description |
|----------|------|-------------|
| `status` | `GenerationStatus` | `"idle"` \| `"uploading"` \| `"processing"` \| `"ready"` \| `"error"` |
| `resultUrl` | `string \| null` | 생성된 3D 모델 URL |
| `error` | `string \| null` | 에러 메시지 |
| `generateAvatar` | `(input?) => Promise<string>` | 체형 프리셋 매칭 |
| `createGarment` | `(data, front, back?, dims?) => Promise<string>` | 의류 생성 전체 플로우 |
| `reset` | `() => void` | 상태 초기화 |

---

## usePoseTracker

MediaPipe Pose Landmarker를 초기화하고 웹캠에서 실시간 골격 랜드마크를 추출합니다.

```typescript
import { usePoseTracker } from "@ever/sdk";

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

### Parameters

| Parameter | Type | Description |
|-----------|------|-------------|
| `videoRef` | `RefObject<HTMLVideoElement>` | 웹캠 비디오 엘리먼트 참조 |

### Returns

| Property | Type | Description |
|----------|------|-------------|
| `isTrackerReady` | `boolean` | MediaPipe 모델 초기화 완료 여부 |

랜드마크 데이터는 `useEverStore`를 통해 전역 상태로 공유됩니다.

---

## useBodyMeasurer

포즈 랜드마크 기반으로 신체 치수를 측정하고 의류 적합도를 평가합니다.

```typescript
import { useBodyMeasurer } from "@ever/sdk";

function FitResult() {
  const { dimensions } = useBodyMeasurer();

  if (!dimensions) return <p>측정 대기 중...</p>;

  return (
    <ul>
      <li>어깨: {dimensions.shoulder}cm</li>
      <li>가슴: {dimensions.chest}cm</li>
      <li>허리: {dimensions.waist}cm</li>
    </ul>
  );
}
```

### Returns

| Property | Type | Description |
|----------|------|-------------|
| `dimensions` | `{ shoulder, chest, waist } \| null` | 측정된 신체 치수 (cm) |

적합도 결과는 `useEverStore`의 `fitResult`로 자동 업데이트됩니다.

---

## usePoseMapper

포즈 랜드마크를 3D 본(bone) 회전값으로 매핑합니다.

```typescript
import { usePoseMapper } from "@ever/sdk";

function AvatarController() {
  const { boneRotations } = usePoseMapper();
  // boneRotations를 3D 아바타에 적용
}
```

---

# Quick Start

## 기본 사용 예제

```typescript
import { EverClient } from "@ever/sdk";

const client = new EverClient("https://api.ever.example.com/api/v1");

// 1. 의류 목록 조회
const { items } = await client.listGarments({ category: "top" });
console.log(`${items.length}개의 상의 발견`);

// 2. 의류 상세 조회
const garment = await client.getGarment(items[0].id);
console.log(garment.name, garment.sizes);
```

## 의류 등록 + 3D 생성

```typescript
import { useEverGeneration } from "@ever/sdk";

function RegisterAndGenerate() {
  const { status, createGarment, error } = useEverGeneration();

  const handleSubmit = async (
    frontFile: File,
    backFile: File,
  ) => {
    try {
      const modelUrl = await createGarment(
        {
          name: "캐주얼 셔츠",
          category: "top",
          material: "polyester",
          price: 29000,
        },
        frontFile,
        backFile,
      );
      alert(`3D 모델 생성 완료: ${modelUrl}`);
    } catch (err) {
      console.error("생성 실패:", err);
    }
  };

  return <p>{status}</p>;
}
```

## 실시간 포즈 트래킹 + 피팅

```typescript
import { useRef } from "react";
import {
  usePoseTracker,
  useBodyMeasurer,
  useEverStore,
} from "@ever/sdk";

function LiveFitting() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const { isTrackerReady } = usePoseTracker(videoRef);
  const { dimensions } = useBodyMeasurer();
  const fitResult = useEverStore((s) => s.fitResult);

  return (
    <div>
      <video ref={videoRef} autoPlay playsInline />
      {isTrackerReady && dimensions && (
        <div>
          <p>어깨: {dimensions.shoulder}cm</p>
          <p>적합도: {fitResult?.suitability}%</p>
          <p>핏 타입: {fitResult?.type}</p>
        </div>
      )}
    </div>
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

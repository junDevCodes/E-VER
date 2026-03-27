# `@ssafy-mhk/e-ver` - Virtual Fitting React SDK

S14P21M104 가상 피팅(WebAR) 프로젝트를 위한 공식 프론트엔드 React SDK입니다.
복잡한 Three.js 카메라 및 조명 설정, MediaPipe AI 바디 트래킹 연동, SkinnedMesh 기반 의류 렌더링 로직을 추상화하여, **단순한 React 컴포넌트와 Hook**으로 증강현실(AR) 가상 피팅 기능을 빠르게 구현할 수 있도록 지원합니다.

## 개발 스택 (Technology Stack)

- **Framework**: React / Next.js 호환
- **3D & AR Rendering**: Three.js, React Three Fiber (R3F), Drei, three-vrm
- **AI Tracking**: MediaPipe Pose Landmarker (Lite)
- **State Management**: Zustand
- **API Client**: EverClient (cookie 또는 API Key 인증)

---

## 설치 방법 (Installation)

### 배포된 패키지 설치

```bash
pnpm add @ssafy-mhk/e-ver
```

### Peer Dependencies

아래 패키지들은 소비 앱에서 직접 설치해야 합니다:

```bash
pnpm add react react-dom three @react-three/fiber @react-three/drei @mediapipe/tasks-vision
```

_(의존성 설치가 잘 되었는지 꼭 `package.json` 코드를 확인하세요.)_

### 이 레포에서 `frontend`로 로컬 검증할 경우

`/ever/frontend`에서 아래 명령어를 실행하면 `/ever/sdk`를 빌드하고 tarball로 패키징한 뒤 현재 프론트엔드에 설치합니다.

```bash
pnpm run sdk:use-tarball
```

검증 후 퍼블리시된 버전으로 되돌릴 때는 아래 명령어를 사용합니다.

```bash
pnpm run sdk:use-version -- 1.0.3
```

---

## API Key 인증 모드

서버 사이드 또는 외부 앱에서 SDK를 사용할 때는 API Key 인증을 사용합니다:

```tsx
import { EverClient } from "@ssafy-mhk/e-ver";

// API Key 모드 — /sdk/public/* 경로로 자동 분기
const client = new EverClient({
  baseUrl: "https://api.example.com/api/v1",
  apiKey: "your-api-key",
});

// 기존 쿠키 인증 모드 (하위 호환)
const legacyClient = new EverClient("https://api.example.com/api/v1");
```

`useEverGeneration` 훅도 동일하게 옵션을 지원합니다:

```tsx
const { generateAvatar, createGarment } = useEverGeneration({
  baseUrl: "https://api.example.com/api/v1",
  apiKey: "your-api-key",
});
```

---

## 코어로직 한눈에 보기 (SDK 핵심 요소)

SDK는 크게 **State(상태 관리)**, **Renderer(렌더링 UI)**, **Tracker(추적/측정 Hook)** 이렇게 3가지 핵심 축으로 구성됩니다.

| 분류         | 모듈명            | 역할                                                                                 |
| ------------ | ----------------- | ------------------------------------------------------------------------------------ |
| **State**    | `useEverStore`    | 웹캠 활성화 여부, 렌더링 중인 옷/아바타 주소, 최종 핏 결과(체형 측정) 관리           |
| **Renderer** | `EverCanvas`      | AR/3D 환경에 최적화된 조명과 카메라 세팅을 내장한 R3F 캔버스 래퍼                    |
| **Renderer** | `AvatarModel`     | 사용자의 AI 기반 생성 3D 아바타(GLB)를 로딩하고, 뼈대(Bone) 구조를 추출              |
| **Renderer** | `GarmentModel`    | 사용자가 선택한 옷(GLB)을 로딩하고, 옷의 SkinnedMesh를 대상 아바타에 입힘            |
| **Tracker**  | `usePoseTracker`  | 브라우저 내에서 MediaPipe를 가동시켜 실시간 30-60Hz 웹캠 추적                        |
| **Tracker**  | `usePoseMapper`   | 웹캠에서 얻은 2D/3D 점(Landmarks)을 필수 13본(Bone)의 회전값(Quaternion)으로 변환    |
| **Tracker**  | `useBodyMeasurer` | AR 카메라 상에서 사용자 실루엣 기반 사이즈(어깨, 가슴, 허리)를 연산하여 옷의 핏 평가 |

---

## 📖 사용 가이드 (Usage Guide)

아래는 Next.js(App Router) 환경에서 가상 피팅 서비스를 구축하는 기본 예제 코드입니다.

### Step 1. Zustand로 글로벌 상태 세팅하기

우선, 애플리케이션 외부 버튼 조작을 위해 스토어를 호출할 수 있습니다.

```tsx
// app/fitting/page.tsx
"use client";

import { useEverStore } from "@ssafy-mhk/e-ver";

export default function FittingControls() {
  const { setWebcamActive, setActiveGarmentUrl, fitResult } = useEverStore();

  return (
    <div className="absolute top-4 left-4 z-10 flex flex-col gap-2">
      <button onClick={() => setWebcamActive(true)}>웹캠 가동 시작 🎥</button>
      <button onClick={() => setActiveGarmentUrl("/path/to/clothes.glb")}>
        새로운 옷 입어보기 👕
      </button>

      {fitResult && (
        <div className="bg-white/80 p-2 rounded">
          핏 타입: {fitResult.type} (적합도 {fitResult.suitability}%)
        </div>
      )}
    </div>
  );
}
```

### Step 2. 3D AR 캔버스 및 모델 구축하기

SDK에서 제공하는 `EverCanvas`, `AvatarModel`, `GarmentModel`을 활용하여 화면을 그립니다.

```tsx
// components/VirtualFittingScene.tsx
"use client";

import { useState } from "react";
import {
  EverCanvas,
  AvatarModel,
  GarmentModel,
  useEverStore,
} from "@ssafy-mhk/e-ver";

export default function VirtualFittingScene() {
  const [avatarBones, setAvatarBones] = useState<Record<string, THREE.Bone>>();
  const { activeGarmentUrl } = useEverStore();

  // 내 계정의 3D 아바타 파일 경로
  const AVATAR_URL = "/models/my-avatar.glb";

  return (
    <div className="w-full h-screen bg-transparent relative">
      {/* 1. 기본 AR 조명이 세팅된 캔버스 호출 */}
      <EverCanvas showEnvironment={true}>
        {/* 2. 사용자의 베이스 아바타 불러오기 */}
        <AvatarModel
          url={AVATAR_URL}
          onBonesReady={(bones) => setAvatarBones(bones)}
        />

        {/* 3. 활성화된 옷이 있다면 아바타 위에 덧입히기 */}
        {activeGarmentUrl && avatarBones && (
          <GarmentModel
            url={activeGarmentUrl}
            targetAvatarBones={avatarBones}
          />
        )}
      </EverCanvas>
    </div>
  );
}
```

### Step 3. AI 바디 트래킹 연동하기

웹캠 화면과 R3F 화면을 겹쳐주려면 `<video>` 태그를 `usePoseTracker`에 넘겨 연결해 주어야 합니다.

```tsx
// components/ArCameraView.tsx
"use client";

import { useRef } from "react";
import { usePoseTracker, useEverStore } from "@ssafy-mhk/e-ver";

export default function ArCameraView() {
  const videoRef = useRef<HTMLVideoElement>(null);

  // SDK 내부의 로직을 통해 실시간으로 프레임을 MediaPipe에 전송
  const { isTrackerReady } = usePoseTracker(videoRef);
  const { isWebcamActive } = useEverStore();

  return (
    <div className="absolute inset-0 z-0">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="w-full h-full object-cover"
        style={{ display: isWebcamActive ? "block" : "none" }}
      />
      {/* Tracker가 로딩 중일 때 로딩 오버레이 표시 가능 */}
      {!isTrackerReady && isWebcamActive && <p>AI 모델 로딩 중...</p>}
    </div>
  );
}
```

---

## 🙋‍♂️ Q&A (추가 기능 문의)

**Q. 옷 핏 평가는 어떻게 동작하나요?**  
-> 내부에 구축된 `useBodyMeasurer` 훅이 약 1초 단위(1Hz)로 캔버스의 실루엣을 통해 [어깨, 가슴, 허리] 사이즈를 분석하여 `useEverStore`의 `fitResult`에 자동 업데이트합니다.

**Q. 물리 엔진(Rapier.js)이 적용되어 있나요?**  
-> 현재 MVP 스코프에서 무거운 런타임 물리 물리엔진은 제외되었으며, 대신 **SkinnedMesh 본 바인딩(P0)**과 **Normal Map 애니메이션(P1)**을 통하여 주름과 디테일을 시뮬레이션합니다.

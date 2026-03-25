# `@ssafy-mhk/e-ver` SDK Usage Guide 👗

## 1. Overview

`@ssafy-mhk/e-ver` is a high-level React SDK designed for building **Virtual Try-On (VTON)** experiences in WebAR. It abstracts the complexities of Three.js rendering and MediaPipe AI tracking into simple, declarative React components.

## 2. Motivation

The original SDK required developers to manually wire up video streams, coordinate 3D bone mappings, and manage complex lifecycles. This led to "prop drilling" and brittle code.

**The Refactored SDK Philosophy:**

- **Zero-Boilerplate Tracking**: No more manual `videoRef` passing.
- **Automatic Synchronization**: Avatars and Garments communicate automatically via a shared context.
- **Declarative Power**: Focus on _what_ to render, not _how_ to rig it.

## 3. Installation

Ensure you are using **Node 24+** and **pnpm**.

### Published package

If you are consuming the SDK as a normal dependency, install the published package:

```bash
# In your frontend project
pnpm add @ssafy-mhk/e-ver
```

### Local workspace development

If you are developing inside this monorepo and want your frontend app to use the local SDK source, link the local package explicitly:

```bash
# In ever/frontend
pnpm add @ssafy-mhk/e-ver@link:../sdk
```

## 4. Quick Start

Building a virtual fitting room is now as simple as nesting three components:

```tsx
import {
  EverCanvas,
  CameraView,
  AvatarModel,
  GarmentModel,
} from "@ssafy-mhk/e-ver";

export default function FittingRoom() {
  return (
    <div style={{ width: "100vw", height: "100vh" }}>
      {/* 1. Context-aware Canvas */}
      <EverCanvas>
        {/* 2. Plug-and-play Camera & AI Tracking */}
        <CameraView />

        {/* 3. Automatic Bone Registration */}
        <AvatarModel url="/models/user-avatar.glb" />

        {/* 4. Automatic Bone Synchronization */}
        <GarmentModel url="/models/summer-shirt.glb" />
      </EverCanvas>
    </div>
  );
}
```

## 5. Core Concepts

### `EverProvider` (Implicit)

When you use `EverCanvas`, it automatically wraps everything in an `EverProvider`. This context stores:

- The webcam video stream.
- The real-time AI skeletal landmarks.
- The bone structure of the active avatar.

### `CameraView`

Renders the webcam feed and starts the MediaPipe tracking loop. It finds the nearest `EverProvider` and registers itself.

### `GarmentModel`

Automatically matches its internal skeleton to the `AvatarModel` currently loaded in the scene. No manual mapping required for standard VRM/GLB formats.

---

_Happy Fitting! 🚀_

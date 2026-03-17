---
name: MediaPipe Vision Processing
description: Guidelines for implementing cross-platform computer vision tasks using MediaPipe.
---

# MediaPipe Skills and Guidelines

When integrating `@mediapipe/tasks-vision` for tasks like full-body detection, pose estimation, or hand tracking:

## 1. Model Loading and Initialization
- Be aware that MediaPipe model initialization is asynchronous and can take time.
- Implement a singleton pattern or utilize a dedicated Zustand store (`stores/vision/`) to initialize and maintain the `VisionTask` instances rather than initializing per-component.

## 2. Web Workers
- For intensive frame-by-frame processing over a webcam feed, you MUST offload MediaPipe processing to a Web Worker.
- Do not block the main thread. Transfer the `OffscreenCanvas` or `ImageData` buffers to the worker to keep the UI and the 3D Canvas running at 60fps.

## 3. WebGL Compatibility
- Running both MediaPipe (which may use WebGL backend) and Three.js simultaneously can cause context loss or performance degradation on lower-end devices. Configure MediaPipe to explicitly use the `CPU` delegate if WebGL conflicts arise, or ensure they share contexts correctly if attempting tight optimization.

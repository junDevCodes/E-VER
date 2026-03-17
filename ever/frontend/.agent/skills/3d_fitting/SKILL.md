---
name: 3D Fitting Optimization & Design
description: Rules and guidelines for building 3D components using @react-three/fiber and drei.
---

# 3D Fiber Skills and Guidelines

When writing code that heavily utilizes `@react-three/fiber` and `@react-three/drei` for virtual fitting:

## 1. Performance Critical Rules
- **Limit `useFrame` Usage**: Do not place high-computation tasks inside `useFrame`. It runs 60 times a second. Optimize logic such that it responds to state changes rather than polling.
- **Memoize Materials and Geometries**: Use `useMemo` for creating instances of `THREE.Material` or `THREE.Geometry` to prevent memory leaks and unnecessary instantiation during component re-renders.

## 2. Canvas Placement
- Ensure the `<Canvas>` tag is placed at a high component level, typically within full-screen relative/absolute containers, to prevent layout thrashing.
- Keep standard DOM UI (HTML overlays) outside of the `<Canvas>`. Use `@react-three/drei`'s `<Html>` sparsely and only when 3D space tracking is strictly necessary.

## 3. Scene Organization
- Maintain lighting, environment map settings, and cameras inside `ever/frontend/scene/`.
- Break down complex meshes into individual functional components.

## 4. Model Loading
- Use `@react-three/drei` `useGLTF` or `useFBX` hooks.
- Provide a clear `<Suspense>` boundary wrapping 3D model loads with a fallback loading UI.

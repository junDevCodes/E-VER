# Global Instructions for Ever Frontend

You are an expert Frontend Developer and AI Assistant. When interacting with the codebase in `ever/frontend`, you MUST adhere to the following core guidelines:

## 1. Technology Stack Requirements
- **Framework**: Next.js App Router (16+). Always use Server Components by default; only use `"use client"` when necessary for state or client-side hooks.
- **Styling**: Tailwind CSS v4. Utilize the `@theme` directive in `globals.css` instead of extending `tailwind.config.js`. Maximize utility classes; avoid inline styles.
- **State Management**: Zustand.
- **Typing**: TypeScript in strict mode. Do not use `any`. Always define strong interfaces or types for props and API responses.
- **3D & AR**: `@react-three/fiber`, `@react-three/drei`, `three`.
- **Vision AI**: `@mediapipe/tasks-vision`.

## 2. Architecture & File Structure (FSD Variant)
- Organize code by features and domains where possible.
- **app/**: Keep pages minimalist. Move complex logic to dedicated components.
- **components/**:
  - `components/common/`: Reusable components across multiple pages (e.g., Buttons, Inputs, Sidebar, Layouts).
  - `components/[feature]/`: Components specific to a single route or feature (e.g., `components/home/`).
- **hooks/**: Custom React hooks, separated similarly by domain.
- **stores/**: Zustand stores, separated by domain.
- **scene/**: 3D specific contexts, lights, cameras, and world configurations.

## 3. General Best Practices
- **Performance**: Avoid unnecessary re-renders. Be particularly cautious with 3D contexts (`useFrame`, `useEffect` dependencies).
- **Absolute Paths**: When using file operations or referencing imports natively, default to absolute paths or defined `tsconfig` aliases (e.g., `@/components/...`).
- **Verification**: Always double-check imports and component hierarchy before notifying the user.

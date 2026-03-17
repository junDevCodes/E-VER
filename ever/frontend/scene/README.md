## 폴더 구조

```
📂 scene/
├── Experience.tsx         # Canvas 내부의 실질적인 Root 컴포넌트
├── 📂 components/         # 3D 씬을 구성하는 작은 단위의 컴포넌트들
│   ├── 📂 environment/    # Lights, Sky, Floor, Backdrop 등
│   └── 📂 effects/        # Postprocessing (Bloom, Noise 등)
├── 📂 models/             # GLTF/FBX 모델을 React 컴포넌트화한 파일들
│   ├── Avatar.tsx         # <primitive /> 또는 JSX로 변환된 아바타
│   └── Clothing.tsx       # 의류 3D 모델
├── 📂 hooks/              # R3F 전용 커스텀 훅 (useFrame, useThree 활용)
│   └── useFollowCursor.ts
├── 📂 shaders/            # 커스텀 셰이더 (Raw GLSL 또는 ShaderMaterial)
│   ├── 📂 materials/      # 커스텀 셰이더를 적용한 Material 컴포넌트
│   └── waterShader.ts
└── 📂 utils/              # 3D 계산 관련 순수 함수
```

---
description: 가상 피팅 프로젝트(WebAR) 핵심 문맥 강제 주입
---
이 Workflow는 S14P21M104 가상 피팅 WebAR 프로젝트의 도메인 지식을 Agent에게 즉시 각인시키기 위해 사용됩니다.

1. **다음의 프로젝트 핵심 요약 지식을 즉시 읽고 숙지해 줘:**
   - 이 프로젝트는 **v2.2 WebAR** 기반 가상 의류 시착 애플리케이션이다. 
   - **프론트엔드 스택**: Next.js 15 (App Router), TypeScript, Tailwind CSS, Zustand, TanStack Query.
   - **3D/AR 렌더링 엔진**: Three.js (r172), react-three-fiber (R3F), three-vrm을 사용한다.
   - **AI 바디 트래킹 & 렌더링 파이프라인**: 
     - 웹캠을 통해 `MediaPipe Pose Landmarker (Lite)`가 실시간(30-60Hz)으로 작동한다. 
     - 자체 제작한 `PoseMapper`를 이용해 13본 기준으로 쿼터니언을 변환하고 VRM 본에 리깅한다. 
     - 의류는 `SkinnedMesh 본 바인딩(P0)`과 `Normal Map Animation(P1)`만 사용하여 덧입히며 무거운 런타임 물리 물리 엔진(Rapier.js)은 MVP에서 제외되었다.
   - **측정 및 체형 핏 평가 (1Hz)**: `PersonTracker`로 실루엣을 추출하고, `Body Measurer`가 신체 치수를 계산한 뒤 의류 치수와 비교하여 핏 타입(slim/regular/oversize) 및 적합성(%)을 측정한다.
   - **백엔드 스택**: FastAPI (Python 3.11), PostgreSQL 16, Redis 7 (JWT 적용).
   - **외부/오프라인 AI 파이프라인 (Colab GPU + Gradio)**:
     - `flux2-tpose`: FLUX.2 Klein + Qwen2.5-VL 기반 정면 T-Pose 자동 정규화.
     - `TRELLIS.2`: T-Pose를 3D GLB 메쉬 에셋으로 생성.
     - `SAM 3D Body`: 전신 사진을 리깅된 개인화 3D 아바타(GLB)로 변환.
     - `FLUX.2 VTON`: VTON LoRA + SiCo 팽창 기반 사이즈 2D 이미지 가상시착.

2. **작업 지침 (매우 중요)**: 당신은 이제 위스택 기반의 시니어 개발자다. 3D 리깅이나 측정 시스템을 개발할 때 위 도메인 규칙을 결코 벗어나서는 안 되며, R3F와 Next.js 15 통합 환경에 완벽히 들어맞는 코드를 짜야 한다.

3. 지식을 성공적으로 습득했다면, 사용자에게 다음과 같이 짧고 경쾌하게 대답해 줘:
   > **"🚀 가상 피팅 프로젝트(S14P21M104 / WebAR) 도메인 세팅이 순식간에 완료되었습니다! 어떤 모듈이나 컴포넌트를 개발할까요?"**

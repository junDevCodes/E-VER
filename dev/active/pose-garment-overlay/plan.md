# 3D Mesh AR VTON — Pose-Aware Garment Overlay

## Goal

Canvas 2D 기반 고정 위치 의류 오버레이를 **3D 메쉬 기반 AR 가상 시착 시스템**으로 전환.
**옷 사진만 업로드하면 자동으로 3D 변환 → AR 오버레이** 되어야 함.

## Approach (확정)

**DM-VTON 등 이미지 생성 VTON 모델 사용 안 함** — 순수 3D 메쉬 렌더링 방식.

### 전체 파이프라인
```
옷 사진(2D) → [Python 백엔드: 2D→3D + 텍스처 + 자동리깅]
                    ↓
              리깅된 GLB 반환
                    ↓
         [프론트엔드: MediaPipe → Kalidokit → VRM 본 드라이빙]
                    ↓
         [의류 SkinnedMesh 바인딩 + NormalMap 주름 + 부분 천 물리]
                    ↓
              웹캠 위 3D AR 오버레이 (Three.js + R3F)
```

### 구현 범위: P0 + P1 + P0.5 전부
- **P0**: MediaPipe → Kalidokit → VRM 아바타 → 의류 SkinnedMesh 본 바인딩
- **P1**: Normal Map Animation (관절 각도 기반 주름 노멀맵 블렌딩)
- **P0.5**: three-simplecloth (치맛단/소매 부분 천 물리, WebGPU)

## Key Decisions

| 결정 | 선택 | 근거 |
|------|------|------|
| 3D 렌더링 | Three.js + R3F | React 통합, TECH_STACK.md 기존 결정 |
| 포즈 추정 | MediaPipe Pose Heavy | 브라우저 네이티브, 33 키포인트 |
| 본 매핑 | Kalidokit | MediaPipe→VRM 직접 호환, MIT |
| 아바타 | three-vrm (VRM) | Kalidokit 네이티브 호환 |
| 2D→3D 변환 | Python 백엔드 (Design2Cloth 1순위) | CVPR 2024, CD 0.12, 의류 특화 최고 품질. 폴백: TripoSR |
| 텍스처 | Fabric Diffusion (오프라인) | MIT, PBR 추출, SIGGRAPH Asia 2024 |
| 자동 리깅 | KD-Tree bone weight transfer | VRM 바디 메쉬→의류 가중치 복사 |
| 천 물리 | three-simplecloth | Three.js 네이티브, WebGPU, 2026.02 최신 |
| 상태관리 | Zustand | 경량, 3D 씬 연동 용이 |

## Out of Scope

- 이미지 기반 VTON 모델 (DM-VTON, CatVTON 등)
- 전신 런타임 물리 시뮬레이션 (WebGPU XPBD 전체)
- VAT 프리베이크 (P2)
- 멀티 의류 레이어링
- Gaussian Splatting 렌더링

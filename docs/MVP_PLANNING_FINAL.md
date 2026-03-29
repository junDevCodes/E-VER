# MVP 기획 확정본

> 문서 목적: 현재까지 확정된 핵심 기획 결정을 한 곳에 압축 정리한 운영 기준 문서
> 기준 일자: 2026-03-27
> 적용 범위: WebAR 실시간 3D 가상 피팅 MVP
> 파이프라인: 외부 VTON → Trellis.2 → UniRig → Masking AI → WebAR 오버레이

---

## 1. 제품 목표

- 목표는 사용자가 실시간 웹캠 영상 위에서 옷을 입은 것처럼 보이는 3D AR 가상 피팅 경험이다.
- 외부 VTON 서비스가 생성한 전신 착장 이미지를 3D 메시로 변환하고, 자동 리깅 + 마스킹을 거쳐 WebAR에 오버레이한다.
- 품질 목표는 고사양 데스크톱의 공식 범위 안에서 거의 실사급에 근접한 라이브 피팅을 우선 달성하는 것이다.
- 모바일은 동일 품질을 강제하지 않고, 설득력 있는 실시간 피팅과 graceful fallback을 목표로 한다.

---

## 2. 공식 품질 범위

### 2.1 near-photoreal 공식 보장 범위

- 디바이스: 고사양 데스크톱/노트북
- 인원: 단일 사용자
- 시점: 정면 ~ 3-쿼터 (약 0~35도)
- 거리: 1.5~2.5m (권장 1.8~2.2m)
- 조명: 실내 정면광 또는 약한 측면광, 강한 역광 제외
- 의류: 캐주얼 상의 및 캐주얼 상의+하의
- 동작: 정지, 팔 벌림, 팔 올림, 가벼운 torso twist, 한 발 전진, 경량 squat

### 2.2 비보장 범위

- 긴 코트/레이어드 재킷
- 원피스/스커트
- 강한 광택/반투명/얇은 소재
- 완전 측면/후면 뷰
- 점프, 달리기, 깊은 스쿼트, 앉기
- 손/가방/머리카락에 의한 심한 가림

---

## 3. 서비스 흐름

### 3.1 핵심 파이프라인

```
1. 사용자가 의류를 선택한다
2. 외부 VTON 서비스가 사용자 사진 + 선택 의류로 착장 전신 이미지를 생성한다
3. 착장 이미지가 백엔드 API로 전달된다
4. Trellis.2가 착장 이미지 → 3D GLB 메시를 생성한다
5. UniRig가 정적 GLB → 리깅된 GLB (스켈레톤 바인딩)를 수행한다
6. Masking AI가 상의 의류 외 모든 부분을 투명화한다
7. 최종 마스킹된 리깅 GLB를 WebAR 프론트엔드에 서빙한다
8. 프론트엔드가 MediaPipe 포즈 트래킹으로 웹캠 위에 오버레이한다
```

### 3.2 VTON 입력 계약

- 외부 VTON 서비스가 제공하는 착장 전신 이미지를 `vton_fullbody` 내부 이미지 타입으로 저장한다.
- 공개 카탈로그 이미지(front/back 등)와 분리하여 관리한다.
- VTON 이미지가 없는 경우 front 이미지를 폴백으로 사용할 수 있다.

### 3.3 파이프라인 상태 머신

```
uploaded → trellis_pending → trellis_complete → rigging_pending →
rigging_in_progress → rigging_complete → ready
                                ↓ (실패 시)
                          rigging_failed → (재시도 예산 내 자동 복구)
```

### 3.4 WebAR 렌더링

- MediaPipe Pose Landmarker (33 키포인트, 30-60fps)로 사용자 포즈를 추적한다.
- UniRig 52-joint 스켈레톤을 MediaPipe 키포인트에 매핑한다.
- 마스킹된 GLB를 Three.js로 실시간 렌더링하여 웹캠 영상 위에 합성한다.

---

## 4. 기술 스택 요약

| 계층 | 기술 |
|------|------|
| 프론트엔드 | Next.js + React + Three.js + MediaPipe |
| 백엔드 | FastAPI + PostgreSQL + Redis |
| 3D 생성 | Trellis.2 (Colab FastAPI+ngrok, Gradio fallback deprecated) |
| 자동 리깅 | UniRig (Colab FastAPI+ngrok, Gradio fallback deprecated) |
| 의류 마스킹 | Masking AI (FastAPI+ngrok 우선) |
| 외부 VTON | 외부 API (착장 전신 이미지 제공) |
| 인프라 | Docker Compose + Nginx + Jenkins + Prometheus/Grafana |

---

## 5. 검증 단계

### 5.1 Stage A: 상의 단독

- 우선 의류:
  - 남성 반팔 티셔츠
  - 남성 맨투맨/후드
  - 남성 캐주얼 셔츠
  - 여성 캐주얼 티셔츠
  - 여성 캐주얼 셔츠/맨투맨
- 목적:
  - 파이프라인 전 단계 안정성 검증 (Trellis → UniRig → Masking)
  - 마스킹 품질 검증 (상의 외 영역 투명화 정확도)
  - WebAR 오버레이 정합 검증 (어깨/목/밑단)
- 데스크톱 합격 기준 요약:
  - 평균 FPS >= 50
  - P95 FPS >= 45
  - 정지 지터 <= 5px @ 720p
  - 어깨/목/밑단 정합 <= 2cm equivalent
  - 관통 < 2% frames
  - 내부 사실성 평가 평균 >= 4.0/5

### 5.2 Stage B: 상의+하의 동시

- 우선 조합:
  - 남성 티셔츠 + 스트레이트 팬츠
  - 남성 맨투맨/후드 + 조거/와이드 팬츠
  - 여성 티셔츠 + 스트레이트 팬츠
- 목적:
  - 상하의 동시 마스킹 품질 검증
  - 2벌 동시 파이프라인 성능 검증
- 데스크톱 합격 기준 요약:
  - 평균 FPS >= 45
  - P95 FPS >= 40
  - 허리선/밑단 정합 <= 3cm equivalent
  - 상하의 간섭/관통 < 3% frames
  - 내부 사실성 평가 평균 >= 3.8/5

---

## 6. 협업 경계

### 6.1 프론트엔드

- 책임 범위: MediaPipe 포즈 트래킹, Three.js AR 렌더링, 웹캠 합성, UI/UX

### 6.2 백엔드

- 책임 범위: VTON 이미지 수신/저장, 파이프라인 오케스트레이션 (Trellis → UniRig → Masking), 에셋 서빙, 세션 관리

### 6.3 AI/GPU (Colab)

- 책임 범위: Trellis.2 노트북 운영, UniRig 노트북 운영, Masking AI 노트북 운영

---

## 7. 핵심 비범위

- 모든 기기에서 동일한 near-photoreal 보장
- 디지털 트윈 수준의 완전 body reconstruction
- 런타임 cloth physics 기반 범용 드레이프
- 완전한 self-occlusion
- coat/dress/skirt 중심 초기 검증
- 서버 측 신체 측정 및 사이즈 추천 (MVP에서 제외)
- 개인화 avatar 생성 (외부 VTON으로 대체). body_presets는 택소노미 프리셋(성별/체형 분류)으로 활용 가능

---

## 8. 한 줄 기준

이 MVP는 `외부 VTON 착장 이미지 → AI 3D 파이프라인 → 마스킹된 리깅 GLB → WebAR 실시간 오버레이`로, 고사양 데스크톱의 캐주얼 상의/상하의 범위에서 거의 실사급에 근접한 라이브 피팅을 우선 달성한다.

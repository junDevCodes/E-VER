# RigAnything 의류 자동 리깅 적용 가능성 조사

## 배경

우리 프로젝트는 **AR 가상 피팅(Virtual Try-On)** 프로토타입이다. 사용자가 GLB 의류 메시를 업로드하면 자동으로 리깅(스켈레톤 + 스키닝 웨이트)하여, 웹캠 포즈 추적과 연동해 실시간으로 의류를 변형/렌더링한다.

현재 **브라우저 내 자체 리깅 파이프라인**(rig_test.html)을 개발 중인데, 의류 특유의 난점(armpit 경계, 넓은 가먼트 vs 좁은 가먼트 상충, 소매 아래면 세그먼테이션 등)으로 범용성 한계에 부딪히고 있다.

**RigAnything** (https://github.com/Isabella98Liu/RigAnything) 을 서버사이드 리깅 엔진으로 대체하거나 보완할 수 있는지 조사가 필요하다.

---

## RigAnything 기본 정보 (사전 조사 완료)

- **논문**: ACM TOG Vol.44 No.4 (2025), arXiv:2502.09615
- **방식**: Autoregressive Transformer + Diffusion으로 joint 위치 예측, BFS 순서로 skeleton hierarchy 생성, skinning weight 추론
- **학습 데이터**: RigNet + Objaverse 데이터셋 (end-to-end 학습)
- **입력**: GLB 또는 OBJ (OBJ는 내부에서 GLB 변환)
- **출력**: 리깅된 GLB + .npz (joint positions, skinning weights)
- **속도**: 메시당 수 초 (few seconds per shape)
- **환경**: Python 3.11, PyTorch + CUDA, bpy(Blender Python API), open3d, pymeshlab
- **사전학습 체크포인트**: HuggingFace `Isabellaliu/RigAnything`
- **특징**: Template-free — 사전 정의된 스켈레톤 없이 메시 형태에서 자동으로 뼈대 생성

---

## 조사 요청 사항

### 1. 의류 메시 호환성 (최우선)

RigAnything은 캐릭터(humanoid, quadruped, 동물 등)용으로 학습되었다. **의류 메시(상의, 후드티, 바람막이 등)**에 적용 가능한가?

확인할 것:
- 학습 데이터(RigNet + Objaverse)에 의류/가먼트가 포함되어 있는가?
- 열린 메시(open mesh: 소매 끝, 목, 밑단이 뚫린 형태)를 처리할 수 있는가? 의류는 closed volume이 아니다.
- template-free라 하지만, 의류처럼 **몸체가 없는 단독 메시**에서도 정상적으로 skeleton을 생성하는가?
- 의류에 대해 어떤 형태의 skeleton이 생성되는가? (인체형? 임의 형태?)

### 2. 스켈레톤 호환성

우리 시스템은 **18-bone 인체 스켈레톤**(hips, spine, chest, neck, head, L/R upper/lower arm, L/R upper/lower leg)에 맞춰 포즈를 적용한다.

확인할 것:
- RigAnything이 생성하는 skeleton의 bone 개수와 hierarchy 구조는?
- 우리의 18-bone 스켈레톤에 매핑(retarget) 가능한가?
- skeleton hierarchy가 일관적인가? (같은 유형 메시에 대해 비슷한 구조 생성?)
- 아니면 skinning weights만 추출하고, skeleton은 우리 것을 쓰는 혼합 방식이 가능한가?

### 3. 출력 포맷과 통합

확인할 것:
- .npz에 담기는 데이터 구조 (joint positions, parent indices, skinning weights matrix 등)
- 출력 GLB의 skinning 구조 (glTF skin, joints, inverseBindMatrices 등)
- Three.js SkinnedMesh로 직접 로드 가능한가?
- weights가 vertex별 top-K 형태인가, dense matrix인가?

### 4. 우리 파이프라인과의 비교

현재 자체 파이프라인(rig_test.html, 브라우저 JS):
- **장점**: 서버 불필요, 즉시 실행, 우리 스켈레톤에 맞춤
- **단점**: armpit 경계 문제, 다양한 의류 형태 범용성 부족, 수동 튜닝 필요

RigAnything 서버사이드 도입 시:
- **예상 장점**: 학습 기반이라 범용성 높을 수 있음, template-free
- **예상 단점**: 서버 의존, 의류 특화 아님, 스켈레톤 매핑 필요

**어떤 시나리오에서 RigAnything이 자체 리깅보다 우위인가?** 구체적으로 평가해줘.

### 5. 대안 비교

RigAnything 외에 의류 리깅에 더 적합한 도구가 있는지도 같이 조사:
- **UniRig** (https://github.com/VAST-AI-Research/UniRig) — 이전에 검토 시작했음
- **RigNet** — RigAnything의 학습 데이터 원본
- **Neural Blend Shapes** 또는 다른 garment deformation 특화 모델
- 혹시 **의류 전용** 자동 리깅 모델이 존재하는가?

---

## 원하는 결론 형태

1. **Go / No-Go 판단**: 의류 메시에 RigAnything 적용이 현실적인가?
2. **통합 방안**: Go라면, 우리 18-bone 시스템과 어떻게 통합하는 게 최선인가?
3. **하이브리드 가능성**: 자체 세그먼테이션 + RigAnything skinning weights 같은 혼합 가능한가?
4. **추천 순위**: RigAnything vs UniRig vs 자체 리깅 유지, 우리 상황에서 최선은?

---

## 우리 시스템 컨텍스트 (참고용)

```
- 입력: GLB 의류 메시 (상의 위주, 후드티/바람막이/티셔츠 등)
- 스켈레톤: 18-bone humanoid (identity rest pose)
- Skinning: vertex별 top-4 bone weights
- 세그먼테이션: TORSO / LEFT_SLEEVE / RIGHT_SLEEVE / HOOD 4-label
- 렌더링: Three.js SkinnedMesh, 실시간 포즈 적용
- 추론: 서버사이드 A100 GPU (리깅 결과만 브라우저로 전달)
- 브라우저: 리깅 결과를 JSON으로 받아 SkinnedMesh 구성
```

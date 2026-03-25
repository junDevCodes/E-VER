# V2 Sprint 체크리스트: Trellis Cloth Draping

기준일: 2026-03-25
브랜치: feat/garment-draping

---

## Phase 0: 입력물 준비

### D-00: 환경 확인

- [ ] trellis2_output.glb 존재 (272K verts, open mesh)
- [ ] rigged_avatar.glb 존재 (19K verts, 126 bones)
- [ ] Blender 버전 확인 (Cloth Sim 동작)
- [ ] validate_glb.py 동작 확인

---

## Phase 1: 전처리

### D-01: Decimate

- [ ] Decimate ratio 설정 (목표 5K~8K)
- [ ] UV 보존 옵션 활성화
- [ ] 결과 정점 수 5K~8K 범위
- [ ] 맨투맨 실루엣 유지 확인

### D-02: 토폴로지 정리

- [ ] Merge by Distance 실행
- [ ] Non-manifold 처리 (구멍 채우기 또는 의도적 경계 확인)
- [ ] 노멀 재계산 (Recalculate Outside)
- [ ] Loose 요소 삭제
- [ ] **(필수)** 목/밑단/소매 구멍 임시 Fill (경계 엣지 = 0 확인)
- [ ] 임시 Fill 후 경계 엣지 = 0 (완전 닫힌 메쉬)

### D-03: 바디 위 배치

- [ ] 아바타 어깨 높이 확인
- [ ] 의류를 어깨 +25cm 위에 배치
- [ ] 스케일 대략 정렬
- [ ] Apply All Transforms
- [ ] 관통 없음 확인 (정면/측면)

### D-04: Pin 설정

- [ ] pin_group Vertex Group 생성
- [ ] 좌표 기반 선택: Z > (어깨높이 - 5cm)
- [ ] 경계 엣지 버텍스 제외
- [ ] 좌우 대칭 확인
- [ ] 할당 수 50~200개 범위

---

## Phase 2: Cloth Simulation

### D-05: Cloth + Collision 설정

- [ ] body_mesh에 Collision modifier 추가
- [ ] 의류에 Cloth modifier 추가
- [ ] 물성 파라미터 설정 (D2 기준)
- [ ] Pin Group 연결
- [ ] 시뮬 프레임 범위 설정 (1~80)

### D-06: 시뮬 실행

- [ ] 시뮬 실행 (Bake) — GUI Alt+P 우선
- [ ] bbox 변화율 < 1%/frame (연속 5프레임) 안정화 확인
- [ ] 관통 vertex = 0 (signed distance 검사)
- [ ] 어깨 폭 원본 대비 ±20% 이내
- [ ] 전체 높이 40~80cm 범위
- [ ] 소매가 팔 감싸기 (시각 확인)
- [ ] 밑단 높이 자연스러움 (시각 확인)
- [ ] (실패 시) 폴백 조치 기록

### D-07: 결과 확정

- [ ] 최적 프레임 선택
- [ ] Cloth modifier Apply
- [ ] (선택) Smooth Vertices
- [ ] (선택) 임시 Fill 구멍 재오픈

---

## Phase 3: 리깅 + Export

### D-08: Data Transfer

- [ ] Data Transfer modifier 또는 auto_rig_weight_transfer.py 사용
- [ ] Nearest Face Interpolated 매핑
- [ ] Apply
- [ ] cleanup threshold = 0.001 (0.01 아님)
- [ ] validate_result() 재사용 — 필수 본 16개 즉시 확인
- [ ] 미가중 버텍스 = 0

### D-09: Armature + Weight 보정

- [ ] Armature Deform 연결 (Keep existing)
- [ ] 미세 가중치 정리 (threshold 0.01)
- [ ] 정규화 (합 = 1.0)
- [ ] 겨드랑이 보정
- [ ] 목 보정
- [ ] 소매 끝 보정
- [ ] 밑단 보정

### D-10: 5포즈 QA

- [ ] T-pose: 어깨선/겨드랑이 정상
- [ ] A-pose: 어깨 seam 유지
- [ ] 팔꿈치 90°: 소매 뒤집힘 없음
- [ ] 팔 올림 90°: 겨드랑이 찢어짐 없음
- [ ] 상체 twist 20°: 목/밑단 안정

### D-11: GLB Export

- [ ] Armature + 의류만 선택 export
- [ ] Export Skins: ON
- [ ] Include All Bone Influences: ON
- [ ] Animations: OFF
- [ ] validate_glb.py 8/8 PASS
- [ ] 파일 크기 < 2MB
- [ ] public/models/ 배치

---

## Phase 4: 런타임 검증

### D-12: 브라우저 검증

- [ ] TryOnScene에서 로드 성공
- [ ] 프리셋 9종 포즈 추종
- [ ] 관통/찢어짐 없음
- [ ] 30fps 이상
- [ ] Trellis 패턴/텍스처 유지

---

## Phase 4: 런타임 Spring 물리 연결

### D-12: fabricMapping.ts

- [ ] FabricPhysicsParams → ClothParams 변환 함수 작성
- [ ] cotton_jersey/silk/denim 프리셋 내장
- [ ] stiffness 순서 보존 확인 (cotton < denim)
- [ ] damping 순서 보존 확인 (silk < wool)

### D-13: 자유 영역 지정

- [ ] collectPinnedIndices(garmentMesh) 호출
- [ ] ClothSimulation.initFromGeometry() 호출
- [ ] pinned 비율 10~20% 확인
- [ ] 소매 끝/밑단 vertex가 free 상태

### D-14: PoseDriver + Spring 통합

- [ ] createCapsulesFromSkeleton() → 바디 충돌체
- [ ] ClothSimulation 인스턴스 생성 (fabricMapping 적용)
- [ ] PoseDriver useFrame에 clothSim.step(delta) 추가
- [ ] writeToGeometry()로 메쉬 반영
- [ ] 소매 끝 중력 처짐 확인
- [ ] 밑단 출렁임 확인
- [ ] 30fps 유지

### D-15: 원단별 차이

- [ ] cotton_jersey(기본) 동작 확인
- [ ] silk 프리셋 → 더 부드러운 흔들림
- [ ] denim_light 프리셋 → 더 뻣뻣함
- [ ] 시각적 차이 구분 가능

---

## Phase 5: 통합 검증

### D-16: 브라우저 E2E

- [ ] garment_L_drape.glb 로드 성공
- [ ] 프리셋 9종 포즈 추종 (LBS)
- [ ] 소매/밑단 2차 모션 (Spring)
- [ ] 관통 없음 (캡슐 충돌)
- [ ] 30fps 이상
- [ ] Trellis 패턴/텍스처 유지
- [ ] 원단 프리셋 교체 시 차이

---

## 완료 게이트

- [ ] validate_glb.py 8/8 PASS
- [ ] 5포즈 QA 통과
- [ ] 브라우저 rebind + 포즈 추종 (LBS)
- [ ] 소매/밑단 Spring 물리 동작
- [ ] 원단별 시각 차이 확인
- [ ] 30fps 이상
- [ ] Trellis 디자인 유지

# Gate Alpha Phase 1: GA-1 점검 체크리스트

## GA-1: /fit-test AR 기초 환경

### 카메라 + 비전 통합

- [ ] /fit-test 페이지에서 카메라 피드가 정상 동작한다.
- [ ] videoRef가 MediaPipe Pose 입력과 Three.js VideoTexture 배경으로 공유된다.
- [ ] MediaPipe Pose 랜드마크가 디버그 오버레이에서 확인 가능하다.
- [ ] QualityGate 5-check가 매 프레임 평가되어 verdict가 갱신된다.
- [ ] BodyMeasurement 결과가 상태로 관리되어 디버그 오버레이에서 확인 가능하다.

### AR 오버레이 구성

- [ ] Three.js Canvas `alpha: true` 설정이 적용되어 Scene 배경이 투명이다.
- [ ] VideoTexture 배경 quad가 전체 화면을 채우며 카메라 피드를 표시한다.
- [ ] Stage/OrbitControls가 제거되고 AR 전용 카메라/조명이 설정되었다.
- [ ] 카메라 비율이 비디오 해상도와 일치한다.

### 디버그 오버레이

- [ ] 접힌 상태에서 FPS, gate verdict, grade, confidence가 한 줄로 표시된다.
- [ ] 펼친 상태에서 전체 디버그 정보 (5-check, 18+α 필드)가 표시된다.
- [ ] 토글 버튼으로 접기/펼치기가 동작한다.

### 빌드 + 테스트

- [ ] `pnpm build` 통과.
- [ ] 기존 501건 테스트 회귀 없음.

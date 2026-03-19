# Blender 헤드리스 최적화/리깅 요구사항

## 필수 조건

- Blender 4.0 이상이 필요하다.
- 입력 GLB는 `assets/glb/` 아래에 두는 것을 기본 경로로 사용한다.
- 결과 GLB는 `assets/rigged/` 아래에 저장한다.

## 단일 파일 실행

```bash
blender --background --python optimize_and_rig.py -- --input input.glb --output output.glb --target-faces 3000
```

예시:

```bash
blender --background --python optimize_and_rig.py -- --input ../../../assets/glb/sample_garment.glb --output ../../../assets/rigged/sample_garment.glb --target-faces 3000
```

## 배치 실행

`backend/scripts/blender` 디렉터리에서 다음 명령으로 `assets/glb/*.glb` 전체를 처리한다.

```bash
python batch_optimize.py
```

## 스크립트 동작

1. GLB를 임포트한다.
2. 모든 메시를 하나로 병합한다.
3. 로우폴리 리메쉬를 적용한다 (QuadriFlow 우선, 실패 시 Decimate 폴백).
4. VRM 호환 계층 본을 생성한다.
5. Automatic Weights를 시도하고 실패 시 높이 기반 수동 웨이트를 적용한다.
6. Draco 압축을 적용한 GLB로 내보낸다.

## 확인 포인트

- 로그는 모두 한국어로 출력된다.
- 출력 파일은 Draco 압축과 skin 정보를 포함한다.
- Three.js에서 `SkinnedMesh`와 `skeleton.bones.length >= 11`를 확인한다.

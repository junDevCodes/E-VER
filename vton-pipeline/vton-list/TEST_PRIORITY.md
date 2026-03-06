# VTON 테스트 우선순위

- 작성일: 2026-03-06
- 기준: Colab에서 `person.jpg`, `garment.jpg` 2장으로 가장 빨리 성공/실패를 판단할 수 있는 순서
- 원칙: `이미지 단일 추론 -> 인페인팅 -> 비디오 -> 보조 계열 -> 3D`

## 먼저 볼 것

### P0 바로 테스트

1. `CatVTON`
   - 경로: `.\이미지 VTON (디퓨전 - DiT)\CatVTON\CatVTON_colab.ipynb`
   - 이유: 이미지 VTON 대표 베이스라인으로 스모크 테스트에 가장 적합
2. `IDM-VTON`
   - 경로: `.\인페인팅\IDM-VTON\IDM-VTON_colab.ipynb`
   - 이유: 인페인팅 계열 대표 모델이라 입력/출력 파이프라인 검증에 좋음
3. `OOTDiffusion`
   - 경로: `.\인페인팅\OOTDiffusion\OOTDiffusion_colab.ipynb`
   - 이유: IDM-VTON과 비교하기 좋은 대중적인 확산 기반 계열
4. `TryOnDiffusion`
   - 경로: `.\이미지 VTON (디퓨전 - DiT)\TryOnDiffusion\TryOnDiffusion_colab.ipynb`
   - 이유: 디퓨전 기반 이미지 VTON의 기본 비교군으로 적합
5. `VITON-DiT`
   - 경로: `.\비디오 VTON\VITON-DiT\VITON-DiT_colab.ipynb`
   - 이유: 비디오 계열 대표 모델로 영상 파이프라인 첫 확인용
6. `DPIDM`
   - 경로: `.\비디오 VTON\DPIDM\DPIDM_colab.ipynb`
   - 이유: 비디오 계열에서 비교군 하나를 더 확보하기 좋음

### P1 다음 테스트

1. `OutfitAnyone`
   - 경로: `.\이미지 VTON (디퓨전 - DiT)\OutfitAnyone\OutfitAnyone_colab.ipynb`
2. `Leffa`
   - 경로: `.\이미지 VTON (디퓨전 - DiT)\Leffa\Leffa_colab.ipynb`
3. `StableVITON`
   - 경로: `.\이미지 VTON (디퓨전 - DiT)\StableVITON\StableVITON_colab.ipynb`
4. `PFDM`
   - 경로: `.\마스크프리\PFDM\PFDM_colab.ipynb`
5. `Street TryOn`
   - 경로: `.\마스크프리\Street TryOn\Street TryOn_colab.ipynb`
6. `WarpDiffusion`
   - 경로: `.\워핑 - 플로우\WarpDiffusion\WarpDiffusion_colab.ipynb`
7. `One Model For All`
   - 경로: `.\통합 Try-On - Try-Off\One Model For All\One Model For All_colab.ipynb`

### P2 마지막 테스트

- `3D VTON` 전부
  - 이유: 입력 요구사항과 의존성이 더 복잡할 가능성이 높아서 마지막에 보는 편이 효율적
- 나머지 `비디오 VTON` 전체
- 나머지 `이미지 VTON (디퓨전 - DiT)` 전체
- 나머지 `인페인팅`, `마스크프리`, `워핑 - 플로우`, `통합 Try-On - Try-Off`

## 카테고리별 권장 순서

1. `이미지 VTON (디퓨전 - DiT)` 23개
2. `인페인팅` 7개
3. `비디오 VTON` 16개
4. `마스크프리` 5개
5. `워핑 - 플로우` 7개
6. `통합 Try-On - Try-Off` 2개
7. `3D VTON` 7개

## 모델당 최소 체크리스트

1. GitHub 저장소 자동 선택이 맞는지 확인
2. 설치 셀에서 의존성 오류가 없는지 확인
3. 입력 이미지 2장이 정상 복사되는지 확인
4. 추론 결과 파일이 `outputs` 아래에 생성되는지 확인
5. 의상 보존, 인체 왜곡, 손/팔 경계, 얼굴 손상 여부를 빠르게 확인

## 참고

- 디렉토리명은 Windows 경로 호환을 위해 `/`와 `\`를 ` - `로 바꿔 생성됨
- 이전 잘못 생성된 구조는 루트 백업 디렉토리 `vton_backup_20260306`에 보관됨


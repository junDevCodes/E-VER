# Track C: Blender 수동 리깅 가이드

Blender 처음 사용자를 위한 의류 MHR 리깅 단계별 가이드.

---

## 0. Blender 설치 및 초기 설정

### 설치
1. https://www.blender.org/download/ → Blender 4.x LTS 다운로드
2. 설치 후 실행

### 기본 조작 (꼭 먼저 익히기)
| 조작 | 키 |
|---|---|
| 화면 회전 | 마우스 가운데 버튼 드래그 |
| 화면 이동 | Shift + 가운데 버튼 드래그 |
| 줌 | 스크롤 |
| 오브젝트 선택 | 좌클릭 |
| 전체 선택 | A |
| 선택 해제 | Alt + A |
| 삭제 | X 또는 Delete |
| 되돌리기 | Ctrl + Z |
| 다시 실행 | Ctrl + Shift + Z |
| 검색 | F3 (기능 검색) |

### 인터페이스 구성
```
┌─────────────────────────────────────────────┐
│ 메뉴바 (File / Edit / ...)                   │
├───────┬─────────────────────────┬───────────┤
│       │                         │ Properties│
│ Outliner│    3D Viewport         │  Panel    │
│ (우상)│    (중앙)               │  (우측)   │
│       │                         │           │
├───────┴─────────────────────────┴───────────┤
│ Timeline (하단)                              │
└─────────────────────────────────────────────┘
```

---

## 1. 파일 준비

### 필요 파일
- `rigged_avatar.glb` — MHR 126본 아바타 (이미 있음: `ever/frontend/public/models/`)
- `trellis2_output.glb` — 리깅할 정적 의류 메시 (이미 있음)

### 작업 폴더
```
Desktop/blender-rigging/
  ├── rigged_avatar.glb
  ├── trellis2_output.glb
  └── output/          ← 결과물 저장
```

---

## 2. 아바타 임포트

1. Blender 실행 → 기본 큐브가 있으면 선택 후 `X`로 삭제
2. **File > Import > glTF 2.0 (.glb/.gltf)**
3. `rigged_avatar.glb` 선택 → **Import glTF 2.0** 클릭
4. 화면에 아바타가 나타남

### 확인 사항
- **Outliner** (우상단 패널)에서 구조 확인:
  ```
  ▼ Armature        ← 스켈레톤 (126본)
    ▼ Armature       ← 본 데이터
    ▶ body_mesh      ← 아바타 메시
  ```
- Armature를 클릭하면 Properties > Object Data (뼈 아이콘)에서 본 목록 확인 가능

---

## 3. 의류 메시 임포트

1. **File > Import > glTF 2.0 (.glb/.gltf)**
2. `trellis2_output.glb` 선택 → Import
3. 의류 메시가 추가됨

### 위치 확인
- 의류가 아바타 몸 위에 올바르게 겹쳐야 함
- 위치가 어긋나면:
  1. 의류 메시 선택 (좌클릭)
  2. `G` (Grab/이동) → `Z` (Z축) → 마우스로 조정 → 좌클릭 확정
  3. 또는 Properties > Object > Location 에서 수치 직접 입력

### 스케일 확인
- 아바타 높이 ~1.73m, 의류는 몸통 부분만이므로 더 작음
- 스케일이 다르면: 의류 선택 → `S` (Scale) → 조정
- **중요**: 조정 후 `Ctrl + A` → **Apply > All Transforms** (변환 적용)

---

## 4. Weight Transfer (핵심 단계)

### 4-1. 의류에 빈 Vertex Groups 생성

1. **아바타 body mesh** 선택 (Outliner에서 클릭)
2. `Shift` + **의류 메시** 클릭 (둘 다 선택, 의류가 Active)
3. Properties > Object Data (녹색 삼각형 아이콘) 확인

### 4-2. Data Transfer Modifier 추가

1. **의류 메시만** 선택 (좌클릭)
2. Properties > **Modifiers** (스패너 아이콘) > **Add Modifier** > **Data Transfer**
3. 설정:
   - **Source**: 아바타 body mesh (드롭다운에서 선택)
   - **☑ Vertex Data** 체크
   - **☑ Vertex Groups** 체크
   - Mapping: **Nearest Face Interpolated** (= POLYINTERP_NEAREST)
4. **Generate Data Layers** 클릭 (소스의 vertex group 이름이 의류에 복사됨)

### 4-3. Modifier 적용

1. Data Transfer modifier 우측 **▼** 드롭다운 > **Apply**
2. 의류 메시에 vertex groups가 생성됨
3. Properties > Object Data > **Vertex Groups** 에서 확인
   - `root`, `c_spine0`, `l_uparm` 등 MHR 본 이름이 보여야 함

### 확인 방법
의류 메시 선택 → **Ctrl + Tab** (Weight Paint 모드) →
좌측 Vertex Groups 목록에서 본 이름 클릭 →
빨간색(1.0) ~ 파란색(0.0) 가중치 히트맵 확인

---

## 5. Armature 연결

### 5-1. 의류를 Armature의 자식으로 설정

1. **의류 메시** 선택
2. `Shift` + **Armature** 선택 (Armature가 Active)
3. `Ctrl + P` → **Armature Deform** (⚠ "With Automatic Weights" 아님!)
   - "Armature Deform"만 선택 — 이미 Transfer한 가중치를 사용하기 위해

### 5-2. 확인

Outliner 구조가 이렇게 되어야 함:
```
▼ Armature
  ▼ Armature
  ▶ body_mesh
  ▶ garment_mesh    ← 의류가 Armature 하위로 들어옴
```

---

## 6. 포즈 테스트 (리깅 확인)

### 6-1. Pose Mode 진입
1. **Armature** 선택
2. **Ctrl + Tab** 또는 좌상단 모드 드롭다운 → **Pose Mode**
3. 본이 보임 (기본 A-pose)

### 6-2. 본 회전 테스트
1. `l_uparm` 본 클릭 (왼쪽 상완)
2. `R` (Rotate) → `X` (X축 기준) → 마우스 위로 → 좌클릭
3. 팔이 올라가면서 **의류 소매도 같이 올라가는지** 확인!

### 테스트 체크리스트
| 동작 | 본 | 확인 |
|---|---|---|
| 팔 올림 | l_uparm, r_uparm | 소매가 따라오는가 |
| 팔꿈치 굽힘 | l_lowarm, r_lowarm | 소매 끝이 자연스러운가 |
| 허리 구부림 | c_spine0 | 밑단이 따라오는가 |
| 고개 돌림 | c_neck, c_head | 칼라가 따라오는가 |

### 6-3. Pose 리셋
- `A` (전체 본 선택) → `Alt + R` (회전 리셋) → `Alt + G` (위치 리셋)
- 또는 메뉴: **Pose > Clear Transform > All**

---

## 7. 가중치 수동 보정 (문제 발견 시)

### 7-1. Weight Paint 모드 진입
1. **의류 메시** 선택
2. **Ctrl + Tab** → **Weight Paint** 모드
3. 메시가 가중치 히트맵으로 표시됨

### 7-2. 본 선택 + 페인팅
1. 좌측 **Vertex Groups** 목록에서 보정할 본 클릭 (예: `l_uparm`)
2. 히트맵: 빨강=1.0(완전 영향), 파랑=0.0(영향 없음)
3. 브러시 설정:
   - **Weight**: 1.0 (빨강 칠하기) 또는 0.0 (파랑 칠하기)
   - **Radius**: 브러시 크기 (F키로 조정)
   - **Strength**: 0.2~0.5 (점진적으로 칠하기)
4. 메시 위에 드래그하여 가중치 페인팅

### 7-3. 흔한 문제와 해결

| 문제 | 원인 | 해결 |
|---|---|---|
| 겨드랑이가 찢어짐 | `l_uparm`과 `c_spine3` 가중치 급변 | 경계에서 양쪽 본 가중치를 0.3~0.7로 부드럽게 블렌딩 |
| 소매 끝이 몸통을 관통 | `l_lowarm` 가중치가 몸통까지 퍼짐 | 몸통 영역의 `l_lowarm` 가중치를 0으로 칠하기 |
| 밑단이 다리에 끌려감 | `l_upleg` 가중치가 밑단에 퍼짐 | 밑단의 `l_upleg`을 줄이고 `c_spine0`를 올리기 |
| 칼라가 어깨에 끌려감 | `l_clavicle` 가중치 과다 | 칼라의 `l_clavicle`을 줄이고 `c_neck`을 올리기 |

### 7-4. 유용한 도구
| 도구 | 위치 | 설명 |
|---|---|---|
| **Smooth** | Weights 메뉴 > Smooth | 선택 영역 가중치 부드럽게 |
| **Normalize All** | Weights > Normalize All | 모든 vertex의 가중치 합=1.0 보장 |
| **Clean** | Weights > Clean | 미세 가중치 제거 (Limit 설정) |
| **Mirror** | Weights > Mirror | 좌우 대칭 복사 (l_↔r_ 자동) |

---

## 8. GLB 내보내기

### 8-1. 내보내기 전 준비
1. **Object Mode**로 돌아가기 (Ctrl + Tab)
2. 아바타 body mesh 숨기기: Outliner에서 눈 아이콘(👁) 클릭하여 비활성화
   - 또는: body mesh 선택 → `H` (Hide)
3. **Armature** + **의류 메시** 만 선택 (아바타 메시 제외!)

### 8-2. 내보내기
1. **File > Export > glTF 2.0 (.glb/.gltf)**
2. 우측 설정:
   - **Format**: glTF Binary (.glb)
   - **☑ Selected Objects** 체크 (선택한 것만!)
   - **Include**:
     - ☑ Export Selected Objects
   - **Mesh**:
     - ☑ Apply Modifiers
   - **Skinning**:
     - ☑ Export Skins ← **반드시 체크!**
     - ☑ Include All Bone Influences
   - **Animation**:
     - ☐ Export Animations (해제)
3. 파일명: `garment_manual.glb` → **Export glTF 2.0**

---

## 9. 결과 확인 (/fit-test)

1. 내보낸 `garment_manual.glb`를 복사:
   ```
   cp garment_manual.glb ever/frontend/public/models/trellis2_output.glb
   ```
   (기존 파일 덮어쓰기 — 코드가 이 경로를 참조)

2. 프론트엔드 실행:
   ```
   cd ever/frontend
   pnpm dev
   ```

3. 브라우저에서 `http://localhost:3000/fit-test` 접속

4. **DebugFab** (우하단 접기 버튼) 클릭 → **Status** 탭:
   - Avatar: ready
   - **Garment: ready** ← 이게 나와야 함
   - Bones: 숫자가 0보다 큰지
   - **Armature: VALID** ← 이게 핵심!

5. 몸을 움직여서 의류가 따라오는지 확인

---

## 10. 문제 해결 (FAQ)

### Q: Import 시 아무것도 안 보여요
- Outliner에서 오브젝트 있는지 확인
- 있으면 선택 후 `Numpad .` (선택 오브젝트로 카메라 이동)
- 매우 작게 보이면 스케일 문제 — `S` → `100` → Enter

### Q: Weight Transfer 후 Vertex Groups가 비어있어요
- Data Transfer modifier에서 Source가 올바른 아바타 메시인지 확인
- **Generate Data Layers** 버튼을 눌렀는지 확인
- 의류와 아바타가 겹쳐있는지 확인 (거리가 멀면 전이 안됨)

### Q: Pose Mode에서 의류가 안 움직여요
- Outliner에서 의류가 Armature 하위에 있는지 확인
- 의류의 Modifiers에 Armature modifier가 있는지 확인
- Armature modifier의 Object가 올바른 Armature인지 확인

### Q: /fit-test에서 Armature: INVALID
- 내보내기 시 **Export Skins** 체크했는지 확인
- Armature + 의류 메시 **둘 다** 선택하고 내보냈는지 확인
- 필수 본 10개가 vertex groups에 있는지 확인:
  `root, c_spine0, l_uparm, l_lowarm, r_uparm, r_lowarm, l_upleg, l_lowleg, r_upleg, r_lowleg`

### Q: 의류가 이상하게 찢어져요
- Weight Paint 모드에서 문제 본의 가중치 확인
- 급격한 가중치 전환이 있으면 Smooth 도구 사용
- Section 7 "가중치 수동 보정" 참조

---

## 요약: 최소 작업 플로우

```
1. Blender 열기
2. 기본 큐브 삭제 (X)
3. Import > rigged_avatar.glb
4. Import > trellis2_output.glb
5. 의류 선택 → Modifiers > Data Transfer → Source: 아바타 → Apply
6. 의류 선택 + Shift + Armature 선택 → Ctrl+P → Armature Deform
7. Pose Mode에서 테스트
8. 문제 있으면 Weight Paint로 보정
9. Export > GLB (Skins 체크!)
10. public/models/에 복사 → pnpm dev → /fit-test 확인
```

전체 소요시간: 처음이면 ~1시간, 익숙해지면 ~20분

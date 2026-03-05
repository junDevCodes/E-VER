# 웹 브라우저 기반 AR 가상 피팅을 위한 3D 의류 메시 리깅·실시간 포즈 추적 리서치

## 프로젝트 요구사항과 핵심 제약 정리

현재 파이프라인은 2D 의류 사진 → 3D 의류 메시(GLB, 약 200K faces) 생성까지는 자동화되어 있으나, 최종 GLB가 **단일 메시·본/스켈레톤 없음**인 상태라 “사람 포즈에 맞춘 3D 변형”이 가장 큰 병목이다. 브라우저에서 실시간으로 이를 구현하려면, (1) 변형 가능한 표현(스켈레톤 스키닝/모프/케이지 등)으로 의류를 재구성하고, (2) 웹캠 포즈 추정 결과를 해당 표현의 **제어 신호(본 회전/모프 가중치/케이지 컨트롤 포인트)**로 변환해야 한다. citeturn6search0turn7search6

또한 MediaPipe PoseLandmarker는 **이미지(2D) 좌표계 랜드마크 + 3D world 좌표계 랜드마크**를 제공하는 것을 문서에서 명시한다. citeturn7search6 다만 “3D world”는 절대적인 월드 좌표가 아니라, BlazePose 계열이 산출하는 **루트(hip) 중심 3D 카메라 좌표계** 성격이 강하다는 점이 논문에서 확인된다(“root-centered 3D camera coordinate system”). citeturn7search10 즉, 이 값만으로 3D 씬 카메라를 완전히 복원하기는 어렵고(특히 스케일·FOV), 실무에서는 **스케일 보정 + 카메라 근사 + 스무딩**으로 “보이는” 정합을 맞추는 방식이 주류다. citeturn7search6turn7search10

브라우저 렌더링 성능 측면에서는, three.js의 스키닝은 보통 GPU에서 수행되며 Skeleton은 boneMatrices를 boneTexture로 만들어 셰이더에서 사용한다는 구조가 문서에 명시되어 있다. citeturn6search22turn6search0 따라서 “본 개수·본 데이터 업로드·정점 수(특히 스키닝 정점)”가 프레임 타임을 직접 압박한다는 전제를 깔고 파이프라인을 설계해야 한다. citeturn6search4turn6search18

## 자동 리깅과 리깅 없는 대안의 현실적 결론

### 의류 전용 자동 리깅 오픈소스는 희소하고, “의류 단독 스켈레톤 예측”은 성공 확률이 낮다

학계/오픈소스의 “범용 오토 리깅”은 대체로 **캐릭터(몸 전체)**를 입력으로 받아 관절 위치와 본 토폴로지를 예측한다. 대표적으로 RigNet는 “articulated character”를 대상으로 skeleton과 skin weights를 예측하는 엔드투엔드 방법을 제시하고, 코드가 공개되어 있다. citeturn11view0turn16search8 GitHub 기준 별(Star) 약 1.5k이며 citeturn12view0, 커밋 히스토리 상 최근 커밋이 2024-11-04로 확인된다. citeturn23view0

하지만 질문의 입력은 “의류 메시 단독”이고, 의류는 (a) 인체처럼 팔다리/관절이 명시적이지 않고, (b) 생성 메시 품질이 일정치 않으며, (c) 옷 종류에 따라 토폴로지가 극단적으로 달라져, **관절 위치/본 토폴로지를 ‘의류만 보고’ 안정적으로 추정하기 매우 어렵다**는 게 실무적 결론이다(연구 목적이 “의류 리깅”인 오픈소스가 많지 않은 이유이기도 하다). RigNet 같은 모델을 의류에 바로 적용하면, “팔/다리”가 없는 셔츠가 “몸통만 있는 캐릭터”로 해석되거나, 스커트가 단일 관절에만 귀속되는 등 비정상 리깅이 발생할 확률이 높다(오픈 이슈에서도 옷 파트 스키닝 품질 관련 논의가 존재). citeturn15search12turn23view0

### 가장 자동화하기 쉬운 해법은 “사람 표준 스켈레톤에 의류를 붙이는 방식”이다

의류 리깅을 **‘의류 단독 리깅’ 문제로 두지 않고**, “표준 인체 스켈레톤(본 구조 고정)”에 의류를 **스킨드 메시로 바인딩**하는 문제로 바꾸면 자동화 난이도가 급격히 내려간다. 이 접근은 의류 변형 연구에서도 반복적으로 등장한다. 예를 들어 TailorNet는 “garment template이 SMPL body template의 submesh라고 가정하면 SMPL의 skinning weights를 가져올 수 있다”는 식으로, 의류가 인체 템플릿과 정렬되어 있을 때 **가중치 전이(weight transfer)**가 가능하다는 점을 문서에서 직접 언급한다. citeturn18search9turn16search9

현업 도구 문서에서도 동일한 패턴이 확인된다. 예컨대 entity["company","ZEPETO","avatar platform"]의 스튜디오 가이드는 “아이템이 아바타 스켈레톤을 따라 움직이려면 rigging(바인딩 + weight)이 필요”하며, Blender에서 **마스크(템플릿) 오브젝트의 weights를 transfer weights로 아이템에 복사**하는 워크플로우를 상세히 안내한다. citeturn8search2turn8search5 이 방식은 “템플릿 바디(혹은 템플릿 의류/마스크)”가 존재할 때 가장 자동화가 쉽다.

Blender 자체도 Data Transfer Modifier로 외부 메시에서 “vertex groups(=스킨 웨이트)” 등을 복사할 수 있음을 공식 매뉴얼이 설명한다. citeturn6search28turn6search12 즉, **Blender bpy 스크립팅으로 ‘템플릿 바디 → 의류’ 웨이트 전이**를 자동화하는 것은 기술적으로 타당하다.

### 리깅 없이 변형시키는 대안: 케이지/FFD는 “완전 자동화”에 유리하지만 품질·의류 종류 일반화가 관건

리깅(본+스킨 웨이트) 없이도 메시를 변형하는 대표 계열은 **케이지 기반 변형(cage-based deformation)**과 **자유형 변형(FFD, lattice)**이다. FFD의 고전적 정의와 수학적 기반은 Sederberg & Parry(1986)로 널리 인용되며, 이 논문의 PDF가 공개되어 있다. citeturn10search3 또한 케이지 기반 변형은 2024년 survey까지 정리되어 있어, “오프라인에서 좌표(가중치)를 prebake 후 런타임에 컨트롤 포인트만 움직이는” 전형적 워크플로우(3단계: 케이지 생성→좌표 계산→조작)가 널리 쓰임을 확인할 수 있다. citeturn10search13

브라우저 관점에서 장점은 (1) 스켈레톤·본 제한에서 상대적으로 자유롭고, (2) “케이지 컨트롤 포인트 수”가 작으면 런타임 연산이 가벼워질 수 있다는 점이다. 실제로 JS로 FFD를 구현한 예제 레포도 존재한다(Star 42). citeturn10search33 다만 의류는 “팔이 올라가면 어깨·겨드랑이·가슴 주변 주름/부피 변화” 같은 고주파 변형이 중요한데, 케이지/FFD는 기본적으로 저주파 변형에 강해 **주름 품질을 유지하려면 보정(morph/PSD)이나 시뮬레이션을 추가**해야 한다. citeturn10search13

### 런타임 자동 리깅은 가능하지만, 웹 단독 실행 목표라면 “오프라인 전처리 중심”이 현실적이다

런타임 자동 리깅(스켈레톤 생성 + 웨이트 예측)을 웹에서 하려면, (a) 모델 추론(대개 GPU), (b) 메시 전처리/특징 추출(복셀화·그래프화 등), (c) 결과를 glTF 스키닝으로 재구성하는 파이프라인이 필요하다. RigNet 같은 연구 코드는 존재하지만(별 1.5k, 최근 커밋 2024-11-04) citeturn12view0turn23view0, “브라우저에서 즉시 사용 가능한 WASM/WebGPU 패키지 형태”로 제공되는 경우는 드물고, 입력이 의류 단독일 때의 안정성도 낮다. 따라서 “사용자 업로드 → 자동 처리 끝”이라는 목표는 **오프라인(서버 또는 배치)에서 리깅/웰드/디시메이션/압축까지 끝내고, 런타임은 포즈 드라이빙과 렌더링에 집중**하는 구성이 가장 성공 확률이 높다. citeturn6search0turn6search7turn7search6

## 포즈 기반 의류 변형: 랜드마크→본 회전→스키닝, 그리고 물리·학습 기반 옵션

### MediaPipe PoseLandmarker의 출력 특성: 2D + 3D(world)이며 3D는 루트 중심 카메라 좌표계 성격

PoseLandmarker는 “image coordinates + 3D world coordinates”를 출력한다고 문서가 밝힌다. citeturn7search6 BlazePose GHUM Holistic 논문은 이 3D 랜드마크가 “root-centered 3D camera coordinate system”임을 명시한다. citeturn7search10 이는 곧 다음을 의미한다.

- 절대적 스케일/카메라 내·외부 파라미터가 완전하게 제공된다고 보기 어렵다. citeturn7search6turn7search10  
- 하지만 **본 회전(각도) 추정에는 충분히 유용**하다(관절 간 벡터 방향은 스케일에 덜 민감). citeturn7search10

### 랜드마크를 본 회전으로 바꾸는 표준적 방법: “부모-자식 관절 벡터” 기반 로컬 프레임 구성

VRM/아바타 제어 분야에서 널리 쓰이는 entity["company","Kalidokit","pose kinematics library"]은 MediaPipe/TFJS 계열 랜드마크를 받아 “간단한 Euler rotations”을 산출하는 kinematics solver임을 레포가 설명한다. citeturn7search0turn30view0 이는 “랜드마크→본 회전” 변환이 특정 스켈레톤 포맷(VRM)에 종속될 수 있음을 보여준다. citeturn7search5turn30view0 질문 맥락(커스텀 의류 메시)에 맞추려면, Kalidokit의 핵심 아이디어(세그먼트 벡터→관절 회전)를 가져와 **자체 본 계층(간단한 torso+팔+다리)**로 매핑하는 편이 낫다. citeturn6search0turn7search6

실무적으로는 다음 계산이 많이 쓰인다.

- 각 본(bone)에 대해 “rest pose 방향 벡터”와 “현재 프레임 관절 벡터”를 만들고  
- from-to quaternion(또는 matrix)을 계산해 bone.localRotation에 적용  
- twist(비틀림) 방향은 추가 랜드마크(예: 어깨-팔꿈치-손목 평면의 법선)를 사용해 보정  
- 프레임 간 지터는 EMA/OneEuro 같은 필터로 스무딩  

이 접근이 통하는 이유는 PoseLandmarker 3D가 “root-centered 3D camera coordinate system”이라도, **관절 간 상대 방향**은 비교적 일관되기 때문이다. citeturn7search10turn7search6

### three.js에서 SkinnedMesh 기반 포즈 드리븐 변형의 표준 구성요소

three.js 문서에서 SkinnedMesh는 “Skeleton을 갖고 skin indices/weights가 필요”하며, 보통 GLTFLoader 같은 로더로 임포트한다고 설명한다. citeturn6search0 Skeleton 문서에는 boneMatrices와 boneTexture가 명시되어 있어 GPU 스키닝 파이프라인의 전형을 확인할 수 있다. citeturn6search22 또한 GLTFLoader는 glTF의 여러 확장(KHR/EXT meshopt, Draco, BasisU 등)을 지원한다고 명시한다. citeturn6search5

결국 런타임에서 해야 할 일은 단순화된다.

- “리깅된 GLB(스켈레톤+스킨 웨이트 포함)”를 로드한다. citeturn6search0turn6search5  
- 매 프레임, PoseLandmarker 결과를 본 회전(Quaternion/Euler)로 변환해서 bone transforms를 업데이트한다. citeturn7search6turn7search10  
- three.js가 boneTexture 갱신 및 스키닝 셰이더 처리(GPU)를 수행하게 한다. citeturn6search22turn6search18  

### 실시간 의류 물리 시뮬레이션: “고해상도 의류 메시 직접 시뮬”은 어렵고, 저해상도 시뮬+후처리가 정석

브라우저에서 cloth physics를 직접 돌리는 예시는 존재한다. XPBD 기반 3D/웹 구현 레포(three.js용 XPBD, WebGPU XPBD cloth simulator)가 있으며 각 레포가 XPBD 논문을 기반으로 한다고 명시한다. citeturn11view6turn11view7turn16search15 다만 이 접근을 “200K faces 의류 메시”에 그대로 적용하는 것은 연산량(제약조건 수, 충돌, self-collision) 때문에 30fps 목표에서 현실성이 낮다. XPBD 자체는 빠른 편이지만, 고해상도 메시까지 풀 스케일로 적용하는 것이 아니라 **시뮬레이션 메시를 크게 다운샘플**하는 것이 일반적이다. citeturn16search15turn11view7

따라서 프로토타입에 적합한 현실적 조합은 다음 중 하나다.

- 스키닝(본 변형)으로 “큰 형태”를 맞춘 뒤, 저해상도 cloth(수천 정점)로 “2차 흔들림”만 얹는다. citeturn6search0turn11view6  
- 혹은 완전 시뮬레이션 대신 PSD/모프(자세 보정 쉐이프키)로 주름을 근사한다(다음 절). citeturn11view4turn11view3  

### 학습 기반 의류 변형 모델: SMPL 정렬이 핵심이며, “브라우저 단독”보다는 오프라인/서버가 유리

의류 변형을 “pose→정점 변위”로 학습하는 대표적 오픈소스는 TailorNet(별 428, 최근 커밋 2021-11-30)이다. citeturn12view2turn24view0 TailorNet 논문은 pose/shape/style의 함수로 3D 의류 변형을 예측하는 모델을 제시한다. citeturn16search9turn11view1 다만 TailorNet 문서에서 garment template이 SMPL과 정렬되어 skinning weights를 가져오는 가정(혹은 skirt처럼 예외 처리)을 언급하는 만큼, “임의 생성 의류 메시”를 바로 넣기 어렵고, **의류를 SMPL 기반 템플릿 공간으로 재정렬/리토폴로지**하는 전처리가 필요해진다. citeturn18search9turn11view1

또 다른 계열로 DeePSD(별 39, 최근 커밋 2022-10-06)는 “deep skinning + pose space deformation”을 통해 자동 의류 애니메이션을 목표로 하며, 전처리 단계에서 body proximity 기반의 weights prior를 만드는 등 “바디-의류 관계”를 강하게 사용한다. citeturn11view3turn24view1 PBNS(별 115, 브랜치 업데이트 2023-02-16)는 “rigged garments의 PSD basis를 deep learning으로 얻는” 방법을 제시한다. citeturn11view4turn31view0 또한 충돌(garment-body interpenetration)까지 포함한 생성 모델인 vto-garment-collisions(별 136, 최근 커밋 2022-06-08)은 “collision-free garment configurations”를 직접 출력하는 방향을 제시한다. citeturn11view5turn27view0

이런 모델들은 “브라우저 단독 실시간”보다는, 질문에 제시된 서버(entity["company","NVIDIA","gpu company"] RTX 4050급)에서 추론하고, 클라이언트는 렌더링에 집중하는 구성이 더 안전하다. (특히 모델이 SMPL/대규모 텐서 연산을 요구하는 경우) citeturn11view1turn11view3turn11view5

## 브라우저 실시간 렌더링과 성능: 200K faces를 “그대로” 들고 가지 않는 설계

### 200K faces 스키닝의 병목은 “정점 수 + 본 데이터 업로드 + 셰이더 비용”으로 나타난다

three.js에서 스키닝은 Skeleton의 boneTexture/행렬을 통해 GPU에서 수행되는 것이 일반적이며, boneTexture가 매 프레임 업로드되는 방식/규모가 성능에 영향을 줄 수 있음이 커뮤니티 논의에서도 언급된다. citeturn6search22turn6search4turn6search18 이때 200K faces는 (인덱싱/공유 정점 여부에 따라 다르지만) 보통 수십만 정점급이 될 가능성이 높고, 여기에 skinIndex/skinWeight 속성이 추가된다. SkinnedMesh가 “skin indices와 weights를 geometry buffer attributes로 요구”한다는 점은 문서에 명시되어 있어, 단순 메시 대비 메모리/대역폭 부담이 커짐을 알 수 있다. citeturn6search0

결론적으로, 목표가 30fps라면 “한 벌의 옷이라도” 다음 중 하나가 필요할 가능성이 높다.

- **디시메이션/LOD로 정점 수를 먼저 줄이기**  
- **시뮬레이션/보정은 저해상도 메시에서만** 수행하고, 고해상도는 렌더 전용으로 두기  
- 가능하면 WebGPU를 활용하거나(지원 디바이스 한정), 최소한 glTF 최적화/압축으로 로딩·메모리를 줄이기 citeturn6search7turn6search5  

### glTF/GLB 최적화는 “전송 크기”뿐 아니라 “렌더링 비용”에도 직접 영향

gltfpack은 glTF를 “다운로드 크기 감소 + 로딩 및 렌더링 속도 개선”을 위해 최적화하며, 메시 단순화, 정점/애니메이션 리샘플링·양자화 등도 수행한다고 설명한다. citeturn6search7 또한 -c 옵션으로 meshoptimizer 기반 EXT_meshopt_compression을 출력할 수 있고, three.js는 r122+에서 이를 지원(단 MeshoptDecoder 설정 필요)한다고 문서에서 안내한다. citeturn6search7turn6search3turn6search5

실무적으로는 “리깅된 의류 GLB”를 만들었다면 다음이 전형적인 파이프라인이다.

- (오프라인) 리깅/웨이트/본 수 정리 → glTF export  
- (오프라인) gltfpack(또는 glTF-Transform)로 **메시 단순화 + meshopt/quantization + 애니메이션/모프 데이터 최적화**  
- (런타임) GLTFLoader로 로드(Draco/meshopt/BasisU 지원 설정) citeturn6search7turn6search31turn6search5  

### “본 웨이트 품질”을 자동화하려면: 템플릿 웨이트 전이가 가장 강력한 베이스라인

자동 웨이트 페인팅(heat weighting 등)은 메시 품질·자기 교차·스케일 등에서 실패하기 쉽고, 대량 자동화에서 예외 처리가 폭증한다는 경험적 문제가 있다(커뮤니티에서도 Bone Heat Weighting 오류가 흔히 논의됨). citeturn6search25turn6search33 반면, Blender Data Transfer는 vertex group을 포함한 여러 데이터를 소스 메시에서 타깃 메시로 복사하는 기능을 공식적으로 제공하므로, “템플릿(바디/마스크) → 의류” 전이 기반 자동화가 더 예측 가능하다. citeturn6search28turn8search5

또한 의류 웨이트는 “정점당 최대 영향 본 수”를 제한해야 GPU 친화적이다. ZEPETO 가이드는 Blender에서 Limit Total을 4로 두는 예시를 제시하고, 업로드 시 본 수 제한(예: 100) 때문에 사용하지 않는 본을 삭제하는 워크플로우까지 안내한다. citeturn8search2turn8search5 (이는 일반적으로 glTF 스키닝이 JOINTS_0/WEIGHTS_0 기준 4 influence 패턴을 많이 쓰는 것과도 맞물린다.) citeturn6search0

## 웹캠 AR 오버레이: 카메라 매칭·깊이·오클루전의 타협점

### 카메라 캘리브레이션 없이 “정확한 3D 오버레이”는 어렵고, 대신 “시각적 정합”을 목표로 해야 한다

PoseLandmarker는 2D 이미지 좌표와 3D world 좌표를 제공하지만 citeturn7search6, BlazePose 계열의 3D는 root-centered 카메라 좌표계로 설명된다. citeturn7search10 즉, (a) 웹캠의 실제 FOV/초점거리, (b) 절대 스케일, (c) 카메라 위치/자세가 완전하게 주어지지 않는 상황이 흔하다. citeturn7search6turn7search10

따라서 브라우저 기반 VTO에서 현실적인 카메라 매칭 전략은 보통 다음 중 하나다.

- **2.5D 전략**: 카메라는 고정(혹은 약한 퍼스펙티브)으로 두고, 의류를 “상체 평면+깊이 약간”으로 배치해 시각적 정합만 맞춘다. citeturn7search6  
- **근사 PnP 전략(부분 캘리브레이션)**: 평균 신체 치수(예: 어깨 폭)로 스케일을 보정하고, 2D-3D 대응점으로 solvePnP에 준하는 최적화를 돌려 카메라를 근사한다(정확도보다 안정성이 목표). citeturn7search10turn7search6  

### 깊이 추정과 오클루전: “세그멘테이션 마스크”가 가장 비용 대비 효과가 크다

실시간 오클루전에서 가장 흔한 저비용 해법은 “인체/팔 마스크로 의류를 가리기”다. MediaPipe Pose 자체가 “33 landmark + background segmentation mask”를 제공하는 솔루션이라고 설명한다. citeturn7search2 더 나아가 MediaPipe Image Segmenter는 사람 관련 다중 클래스(머리카락·얼굴·피부·의류·액세서리) 모델을 제공한다고 안내한다. citeturn9search3 즉, (1) 팔/손 영역 마스크를 얻고, (2) 의류 렌더링 결과를 마스크로 컷아웃하면, “팔이 몸통 앞에 올 때 의류가 뒤로 가려지는” 기본 오클루전이 가능해진다. citeturn9search3turn7search2

깊이 기반 오클루전(진짜 depth ordering)을 원하면 MiDaS나 Depth Anything 계열이 후보가 된다. Depth Anything V2 레포는 모델 계열과 업데이트를 제공한다. citeturn9search0 MiDaS 레포는 ONNX 지원 및 “light-weight model” 언급 등 배포 관련 정보를 제공한다. citeturn9search1 그리고 브라우저에서 이런 모델을 돌리려면 ONNX Runtime Web의 WebGPU Execution Provider가 “더 compute intensive 모델에 GPU를 활용”하기 위한 수단임을 공식 문서가 설명한다. citeturn9search22 실제로 Depth Anything을 브라우저에서 ONNX로 실행하는 데모 레포도 존재한다(별 30, 최근 커밋 2025-03-14). citeturn11view8turn28view2

정리하면, 프로토타입 단계에서의 추천 우선순위는 다음과 같다.

1) **세그멘테이션 기반 오클루전(가볍고 안정적)** citeturn9search3turn7search2  
2) “필요할 때만” depth 모델을 추가(품질↑, 비용↑) citeturn9search0turn9search22turn11view8  

## 오픈소스·논문·상용 솔루션 맵과 추천 파이프라인

### 바로 활용 가능한 오픈소스/레퍼런스 후보 요약

아래는 질문의 키워드 조합(garment deformation/virtual try-on/pose-driven/three.js/mediapipe 등)에서, **현재 파이프라인에 ‘직접’ 연결 가능성이 높은 것** 위주로 추린 목록이다. (별/업데이트는 entity["company","GitHub","code hosting platform"] 페이지 기준)

| 용도 | 프로젝트/레포 | Stars | 최근 업데이트 | 입력/출력 및 전제 | 브라우저 실행성 | 코멘트 |
|---|---:|---:|---:|---|---|---|
| 범용 오토리깅(연구) | RigNet | 1.5k citeturn12view0 | 2024-11-04 citeturn23view0 | 메시→스켈레톤+스킨 웨이트 예측(articulated character) citeturn16search8 | 웹 직접 실행보단 오프라인/서버 적합 | 의류 단독 입력에는 불안정 가능성 큼 citeturn15search12turn16search8 |
| 학습 기반 의류 변형 | TailorNet | 428 citeturn12view2 | 2021-11-30 citeturn24view0 | pose/shape/style→의류 변형; SMPL 정렬 가정 언급 citeturn16search9turn18search9 | 웹 직접보단 서버/오프라인 | “생성 의류 메시”를 템플릿 공간으로 맞추는 전처리 필요 citeturn18search9turn11view1 |
| 학습 기반 스키닝+PSD | DeePSD | 39 citeturn11view3 | 2022-10-06 citeturn24view1 | deep skinning + PSD, SMPL 파일 경로 전제 citeturn11view3 | 서버/오프라인 적합 | “바디 근접 기반 prior” 등 바디-의류 관계 사용 citeturn11view3 |
| 학습 기반 PSD basis | PBNS | 115 citeturn12view6 | 2023-02-16 citeturn31view0 | rigged garment의 PSD를 학습 citeturn11view4 | 서버/오프라인 적합 | “리깅된 의류”가 입력 전제. 즉 리깅 파이프라인 선행 필요 citeturn11view4turn6search0 |
| 충돌 처리 포함 VTO(연구) | vto-garment-collisions | 136 citeturn12view8 | 2022-06-08 citeturn27view0 | collision-free garment output 주장 citeturn11view5 | 서버/오프라인 적합 | 관통(interpenetration) 문제를 모델링 단계에서 줄이는 방향 citeturn11view5 |
| 데이터셋(오프라인) | CLOTH3D | 10 citeturn12view4 | 2022-12-17 citeturn32view1 | 3D clothed human sequences + generative model citeturn11view2 | 직접 웹 실행 대상 아님 | 학습/평가용(자체 모델 학습 시) citeturn11view2 |
| 웹 물리(three.js) | THREE-XPBD | 49 citeturn12view10 | 2023-11-26 citeturn28view0 | XPBD 기반 물리 데모/구현 citeturn11view6 | 브라우저 가능 | 고해상도 의류에 직접 적용보단 저해상도 2차 모션용 citeturn16search15turn11view6 |
| 웹 물리(WebGPU) | webgpu_cloth_simulator | 66 citeturn12view12 | 2022-12-20 citeturn28view1 | WebGPU + XPBD cloth simulator citeturn11view7 | WebGPU 지원 브라우저 | WebGPU 채택 시 유망하나, 제품 호환성/디바이스 편차 고려 citeturn11view7turn9search22 |
| 깊이 추정(브라우저) | DepthAnything-on-Browser | 30 citeturn12view14 | 2025-03-14 citeturn28view2 | Depth Anything/ONNX 브라우저 실행 데모 citeturn11view8 | 브라우저 가능(ONNX) | 오클루전/깊이 기반 합성에서 후보 citeturn11view8turn9search22 |
| 케이지/FFD(JS) | free-form-deformation | 42 citeturn10search33 | (레포 페이지 기준) | Sederberg & Parry FFD 구현 citeturn10search33turn10search3 | 브라우저 가능 | 리깅 없이 저주파 변형 구현 가능. 의류 주름은 추가 기법 필요 citeturn10search13turn10search33 |

### 상용·SaaS 관점에서 얻을 수 있는 것: “템플릿 기반 리깅 워크플로우”와 “시뮬레이션 API”가 핵심

상용 영역은 “의류 단독 오토리깅 API”보다는, **(a) 아바타/표준 리그를 제공하거나 (b) 시뮬레이션 엔진을 API/서비스로 제공**하는 쪽이 강하다.

- entity["company","Ready Player Me","avatar platform"]는 REST API 문서에서 **3D 아바타를 GLB로 제공**하며, GLB에 “skeleton” 정보가 포함된다는 점을 설명한다. citeturn8search0turn8search1 (즉, “표준 리그 에코시스템”을 제공하는 사례다.)
- ZEPETO는 앞서 언급한 것처럼 “템플릿(마스크) 웨이트 전이” 중심의 의류 바인딩 워크플로우를 공개 문서로 제공한다. citeturn8search2turn8search5
- entity["company","Browzwear","3d fashion software"]는 3D 오브젝트/텍스처 포맷 지원과 export 설정 관련 문서를 제공하며, “Include Avatar” 등의 옵션이 존재함을 안내한다. citeturn8search3turn8search6
- entity["company","CLO Virtual Fashion","3d fashion software company"]는 API/SDK 가이드를 제공해 플러그인 개발이 가능함을 설명하고 citeturn5search2turn5search18, e-commerce를 위한 CLO-SET fitting 서비스(beta)를 언급한다. citeturn5search26

요약하면, 상용/플랫폼은 “완성된 의류 리깅 엔진을 API로 호출”하기보다는, **표준 리그·자산 파이프라인·시뮬레이션 생태계**를 제공하는 형태가 많고, 질문의 “의류 사진 업로드만으로 끝까지 자동화” 목표에는 오히려 “템플릿 기반 오프라인 리깅 + 웹 런타임 제어”가 더 잘 맞는다. citeturn8search2turn6search28turn6search0

### 권장 파이프라인 아키텍처 제안

아래 3개는 질문의 환경(브라우저 15–30fps, 서버 RTX4050 6GB, 자동화 우선)을 전제로, 구현 성공 확률이 높은 순서로 제안한다.

#### 파이프라인 A: 템플릿 스켈레톤 + 웨이트 전이(오프라인) → three.js SkinnedMesh(런타임)

오프라인(서버/배치)
- 의류 메시 정리(노멀/자기교차 최소화) + 디시메이션(목표: 렌더용 20k–60k faces 수준으로 1차 다운)  
- 표준 스켈레톤(사람 리그)을 준비하고, 의류를 “rest pose 바디/마스크”에 정렬  
- Blender에서 Data Transfer로 템플릿 바디(또는 마스크)의 vertex groups(=웨이트)를 의류로 복사 citeturn6search28turn8search5  
- GLB export(스켈레톤+스킨 웨이트 포함) → gltfpack으로 메시 단순화/압축(meshopt, quantization 등) citeturn6search7turn6search5  

런타임(브라우저)
- PoseLandmarker로 2D/3D 랜드마크 획득 citeturn7search6turn7search10  
- 랜드마크→본 회전 변환(세그먼트 벡터 기반 + 스무딩) citeturn7search10turn7search0  
- three.js SkinnedMesh에 bone transform 업데이트 → GPU 스키닝 citeturn6search0turn6search22  
- 오클루전은 우선 세그멘테이션(팔/인체) 마스크로 처리 citeturn9search3turn7search2  

예상 처리 시간(대략)
- 오프라인: 디시메이션+웨이트 전이+압축까지 “수십 초~수 분”(의류 품질/해상도에 따라 변동)  
- 런타임: 포즈 추정이 15–30fps로 나온다는 전제에서, 스키닝/렌더가 이를 따라갈 수 있도록 **정점 수를 충분히 줄여야** 함 citeturn6search0turn6search7  

장점
- 자동화가 가장 쉽고, three.js 표준 스키닝 경로를 그대로 사용 citeturn6search0turn6search22  
- “의류 단독 오토리깅” 불확실성을 회피(표준 리그 고정) citeturn18search9turn8search5  

단점
- “의류가 인체에 맞게 정렬되는 단계(피팅/스케일링)”가 품질을 좌우  
- 주름/부피 보정은 추가 기법(저해상도 물리 또는 PSD/모프)이 필요 citeturn11view6turn11view4  

구현 복잡도: **중** (Blender 자동화+웹 스키닝 연결)

#### 파이프라인 B: 케이지/FFD 기반 변형(오프라인 prebake) → 런타임 케이지 제어(리깅 없음)

오프라인
- 의류를 감싸는 저해상도 케이지(또는 FFD lattice)를 생성  
- 케이지 좌표(가중치)를 의류 고해상도 정점에 대해 prebake(일회성) citeturn10search13turn10search3  

런타임
- PoseLandmarker 랜드마크에서 “케이지 컨트롤 포인트”에 대응하는 소수 포인트를 추출하고 이동  
- 케이지 좌표로 의류 정점 변형(버텍스 셰이더 또는 CPU/Worker) citeturn10search33turn10search13  

예상 처리 시간(대략)
- 오프라인: 케이지 생성/좌표 prebake “수 초~수 분”(정점 수에 비례) citeturn10search13  
- 런타임: 컨트롤 포인트 수를 작게 유지하면 상대적으로 가벼움 citeturn10search33  

장점
- 본/스킨 웨이트 없이도 변형 가능 → 리깅 파이프라인 단축 citeturn10search3turn10search33  
- “의류 종류 다양성(토폴로지 변화)”에 대해 스켈레톤 방식보다 덜 취약할 수 있음 citeturn10search13  

단점
- 관절 주변의 자연스러운 접힘/주름 표현이 어렵고, 추가 보정이 필요 citeturn10search13  
- ‘팔이 올라가면 셔츠가 끌려올라가는’ 등 인체-의류 상호작용을 근사하기가 까다로움 citeturn10search13turn7search10  

구현 복잡도: **중~상** (prebake/쉐이더/오클루전 결합까지 고려 시)

#### 파이프라인 C: 서버 실시간(또는 준실시간) 학습 기반 변형 → 클라이언트는 렌더링 중심

오프라인
- 의류 메시를 SMPL/바디 템플릿 공간에 정렬(전처리)  
- TailorNet/DeePSD 계열 모델을 사용하거나, 기존 공개 모델을 재활용할 수 있게 입력 포맷을 맞춤 citeturn18search9turn11view3turn16search9  

런타임
- 클라이언트: PoseLandmarker → 포즈 파라미터(또는 bone rotations) 전송 citeturn7search6turn7search10  
- 서버: 모델이 “변형된 정점(또는 delta)” 추론 → 압축 전송  
- 클라이언트: 변형 적용 후 렌더링  

장점
- 시각 품질(주름/충돌 억제)을 모델이 직접 학습해 줄 여지가 큼 citeturn11view5turn16search9  
- 브라우저 성능 한계를 서버로 넘김 citeturn9search22turn11view1  

단점
- 네트워크 지연/대역폭 + 서버 비용이 실시간 UX를 좌우  
- “생성 의류 메시를 템플릿 공간으로 맞추는 전처리”가 가장 큰 난제 citeturn18search9turn11view1  

구현 복잡도: **상** (전처리·모델·전송 최적화까지 포함)

---

위 3개 중 “프로토타입 성공 확률”만 놓고 보면, **A(템플릿 스켈레톤+웨이트 전이) → 필요 시 저해상도 물리/PSD 추가**가 가장 실현 가능성이 높다. 이는 세 가지 이유 때문이다: (1) three.js 표준 스키닝 경로를 그대로 쓰고 citeturn6search0turn6search22, (2) Blender Data Transfer로 웨이트 자동화를 스크립팅하기 쉽고 citeturn6search28turn8search5, (3) 오클루전은 MediaPipe 세그멘테이션/세그멘터로 단계적으로 확장 가능하기 때문이다. citeturn7search2turn9search3
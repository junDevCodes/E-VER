# 인체 모델 기반 Skinning Weight Transfer 파이프라인 조사

## 요구사항과 핵심 설계 원칙

본 과제(AR 가상 피팅, 상의 중심)의 “자동 리깅”은 **의류 메시 내부에 새로운 스켈레톤을 생성**하는 문제가 아니라, **이미 정의된 인체 스켈레톤(귀사의 18-bone humanoid)에 의류를 바인딩하기 위한 skin weight 전송(transfer)** 문제로 재정의하는 것이 합리적입니다. 실제 프로덕션 파이프라인에서도 “rigged body → garment”로 **스키닝 가중치를 복사/전송**하여 의류 리깅을 자동화하려는 맥락이 대표적입니다. citeturn12view0turn9view0turn0search7

이때 품질 이슈가 가장 잘 드러나는 구간이 말씀하신 **armpit(겨드랑이), 어깨, 목-어깨 전환부**인데, 단순 “closest-point/closest-vertex” 방식은 이 경계에서 **서로 다른 본 집합(팔 vs 몸통)**에 묶인 정점이 얇은 에지로 연결되며 “늘어짐(stretch) + 찢김처럼 보이는 crease”가 나타나 수동 클린업이 필요하다는 점이 이미 보고되어 있습니다. citeturn8view2turn12view0

따라서 서버사이드 파이프라인 설계는 아래 3가지를 최우선으로 두는 것이 구조적으로 유리합니다.

- **(정렬)** 의류-인체 템플릿이 “대략적으로라도 같은 좌표계/스케일/포즈”에 있어야 함 (많은 방법이 이를 전제). citeturn9view0turn7search2  
- **(전송)** 경계부에서의 “잘못된 대응점(match)”을 줄이거나, 남은 영역을 **최적화/확산(inpainting)**으로 부드럽게 채우는 메커니즘 필요. citeturn12view1turn8view2  
- **(출력 규격)** glTF/GLB 스키닝 규격(특히 JOINTS/WEIGHTS, inverseBindMatrices) 및 Three.js 로더 호환을 엄격히 만족. citeturn29view1turn30view0turn15search4  

## 인체 템플릿 모델 선택

### SMPL / SMPL-X의 “호환성”과 “라이선스”를 분리해서 봐야 하는 이유

SMPL 계열은 사실상 “파라메트릭 인체 템플릿(메시 + 스켈레톤 + LBS weight + blendshape)”의 표준처럼 널리 쓰이며, 문헌에서도 **SMPL은 24-joint skeleton과 6890-vertex 템플릿, 그리고 24개 조인트에 대한 blend weights 행렬을 가진다**고 요약됩니다. citeturn18view0turn19view1  
또한 SMPL joint id ↔ joint name 매핑과 kinematic tree 예시는 공개 자료에 포함되어 있어, **24-joint를 18-bone으로 “리타게팅(축소)”**하는 기술적 경로는 분명 존재합니다. citeturn12view2turn12view3

하지만 **상업적 사용 관점**에서는 반드시 라이선스를 따로 검증해야 합니다.

- (중요) **SMPL-Model 라이선스(모델/소프트웨어)**는 “비상업적 연구/교육/비상업적 아트 프로젝트”만 허용하며, **상업적 사용은 금지**로 명시돼 있습니다. citeturn1view1  
- **SMPL-X** 역시 “비상업적 목적”만 허용하고, 상업적/감시/군사 등 목적을 금지합니다. citeturn1view2  
- 반면 **SMPL-Body(바디/포맷/산출물로 안내되는 항목)**는 **CC BY 4.0**로 안내되어, 조건(저작자표시 등)을 지키면 **영리 이용 자체는 가능**한 라이선스입니다. citeturn1view0turn20search14turn20search3  
- 다만 SMPL-Body 라이선스 페이지에는 **관련 특허**가 언급되며 citeturn1view0, CC BY 4.0 법전은 **특허권은 라이선스되지 않는다**고 명시합니다. 즉, “저작권” 관점의 허용과 별개로 특허/권리 리스크는 법무 검토가 필요할 수 있습니다. citeturn20search11  

정리하면, **기술적으로는 SMPL 기반 템플릿을 사용할 수 있으나**, 제품/서비스 형태의 프로토타입이라면 *“모델/코드 접근(등록 필요) + 비상업 제한 + 특허 언급”*이 얽혀 **리스크가 불확실**해집니다. citeturn1view1turn1view2turn1view0

### 24-joint(SMPL) → 귀사 18-bone으로의 실무적 매핑 전략

공개된 SMPL joint naming(0~23)은 아래와 같습니다: Pelvis, L/R_Hip, Spine1/2/3, L/R_Knee, L/R_Ankle, L/R_Foot, Neck, L/R_Collar, Head, L/R_Shoulder, L/R_Elbow, L/R_Wrist, L/R_Hand. citeturn12view2turn12view3

귀사 스켈레톤(hips, spine, chest, neck, head, L/R shoulder, L/R upper/lower arm, L/R upper/lower leg)에 맞추는 실무적 축소는 보통 다음처럼 “가까운 관절을 대표로 선택/병합”합니다.

- hips ← Pelvis  
- spine / chest ← Spine1~Spine3 중 2개를 선택(예: spine=Spine1, chest=Spine3)  
- neck ← Neck, head ← Head  
- shoulder(클라비클 성격) ← L/R_Collar  
- upper_arm ← L/R_Shoulder, lower_arm ← L/R_Elbow  
- upper_leg ← L/R_Hip, lower_leg ← L/R_Knee  

이렇게 하면 SMPL의 **손/손목/발/발목**은 무시하거나, (만약 귀사 스켈레톤에 추가 본이 있다면) 확장 매핑합니다. 위 매핑은 “인체 관절 정의의 일관성”이 데이터셋마다 다를 수 있다는 SMPL 측 코멘트와도 맞물려, 프로젝트 내부 기준(귀사 18-bone 정의)을 먼저 고정하고 매핑을 튜닝하는 접근이 일반적입니다. citeturn10view0turn12view2turn12view3

### 템플릿은 SMPL보다 “커스텀 심플 바디”가 더 ‘파이프라인 친화적’인 이유

귀사 파이프라인 관점에서 템플릿 인체 모델은 “정확한 인체 과학”보다 **의류 웨이트 전송의 기준 좌표계 + ‘일관된 스켈레톤/IBMs’ 제공**이 핵심입니다. glTF 스키닝은 skin.joints 순서와 inverseBindMatrices의 대응, JOINTS_0/WEIGHTS_0 포맷, weight 합 조건 등 규격 만족이 절대적이기 때문에, **처음부터 귀사 18-bone을 가진 단순 인체 메시를 직접 제작/리깅**해 두면 이후 단계가 단순해집니다. citeturn30view0turn29view1turn15search4

커스텀 템플릿의 장점은 다음 세 가지로 요약됩니다.

- **호환성 최소 리스크**: 스켈레톤 구조가 귀사와 1:1 → “joint 축소/병합” 같은 변환 로직이 제거됨.  
- **라이선스 리스크 최소**: 템플릿 메시와 웨이트를 자체 제작하면, SMPL 류의 비상업/특허 등 불확실성을 회피. citeturn1view1turn1view2turn1view0turn20search11  
- **품질 제어 용이**: armpit/어깨에서 “어떤 본 조합을 허용할지”, “경계 스무딩을 어디에 더 적용할지”를 템플릿 단계에서부터 예상하고 설계 가능(특히 귀사처럼 세그먼테이션이 이미 있는 경우). citeturn8view2turn23view0  

image_group{"layout":"carousel","aspect_ratio":"16:9","query":["SMPL body model T-pose mesh","rigged human body template T-pose skinned mesh","Blender rigged mannequin 18 bone T pose","skinning weights visualization armpit garment"],"num_per_query":1}

### 체형 다양성은 “초기 1개 + 필요시 2~3개”가 현실적

SMPL 계열은 betas(체형 파라미터)를 샘플링할 때 보통 **βᵢ를 [-2, 2] 범위에서** 뽑으면 대략 **훈련 인구의 ~95%가 커버되는 형태 분포**라는 안내가 있습니다. citeturn32view0  
이런 “체형 다양성”은 VTO 관점에서 중요하지만, 귀사 프로토타입의 **핵심 병목은 body-shape가 아니라 armpit/경계부 웨이트 품질과 범용성**으로 보입니다(현재 문제점 정의상). 따라서 템플릿 전략은 아래가 가장 비용 대비 효과가 큽니다.

- 1차: **중립 체형 1개**(unisex mannequin)로 전송 품질과 glTF 출력 안정화에 집중  
- 2차: 실제 업로드 의류가 “오버핏/슬림핏” 등 스케일 편차가 크다면 **S/M/L에 해당하는 2~3개 템플릿** 추가(단순 스케일/둘레 변화)  
- 3차: 사용자 체형 추정까지 갈 때 SMPL 같은 파라메트릭 모델을 고려 (단, 라이선스/특허 포함 재검토) citeturn1view0turn1view1turn32view0  

### 포즈 정렬: “둘 다 T-pose가 최선”이며, A-pose 입력은 전처리가 필요

많은 weight transfer 방법은 **source(인체)와 target(의류)이 정렬(aligned)되어 있음**을 입력 가정으로 둡니다. citeturn9view0turn3view1  
따라서 이상적인 운영 기준은:

- **인체 템플릿: T-pose bind pose 고정**
- **의류 메시: T-pose(또는 템플릿과 동일 포즈) 권장**

의류가 A-pose로 들어오는 경우는 흔하며, 이때의 현실적 옵션은 셋입니다.

- (저비용) **업로드 가이드/검증**: “T-pose 권장” 컨벤션을 문서화하고, A-pose 감지 시 경고/자동 보정 옵션 제공  
- (중비용) **세그먼테이션 기반 팔 리포즈**: LEFT/RIGHT_SLEEVE 영역을 “팔 본 축” 기준으로 T-pose로 근사 회전시키는 전처리(정확한 스킨은 아니어도 ‘대략적 정렬’에 도움) — 이후 weight transfer 수행  
- (고비용) **비강체 정합(ICP/등록) + 변형**: 점군 등록(ICP)은 “거친 초기 정렬 + 근소 변환 추정”에 강점이 있으나, 옷의 A-pose↔T-pose는 본질적으로 비강체라 추가 모델링이 필요합니다. citeturn7search2turn9view0  

프로토타입 단계에서는 “세그먼테이션 기반 팔 리포즈(근사) + transfer 강건화”가 구현 난이도 대비 효과가 가장 큽니다(특히 sleeves가 주 문제이므로).

## Weight Transfer 알고리즘 비교

### Proximity 기반 전송

가장 흔한 베이스라인은, target 정점에서 source 바디 표면의 **closest point**를 찾고, 그 점이 속한 source 삼각형의 **barycentric interpolation**으로 웨이트를 가져오는 방식입니다. RSWT 논문도 “closest point 매칭”을 베이스라인으로 두고, 거리/법선 각도 임계값으로 “좋은 매칭(S_match)”만 직접 복사한다는 식으로 정리합니다. citeturn9view0turn3view1turn3view2

구현적으로는 두 갈래가 있습니다.

- **KNN(KDTree) 기반**: source 바디 *버텍스*를 KDTree로 인덱싱하고, target 버텍스의 kNN을 찾아 **거리 가중 평균(IDW)**으로 웨이트를 보간  
  - entity["organization","SciPy","python scientific library"]의 cKDTree는 “빠른 최근접 탐색”을 위한 자료구조이며, query API가 문서화돼 있어 서버사이드 구현이 쉽습니다. citeturn7search4turn7search0  
- **closest point on triangle 기반**: source 바디 *삼각형 표면*에 대한 최근접점을 찾고(= triangle id), barycentric으로 해당 triangle의 3정점 웨이트를 보간  
  - entity["organization","trimesh","python geometry library"]는 `trimesh.proximity.closest_point(mesh, points)`로 “각 점에 대한 가장 가까운 삼각형 표면점/거리/triangle id”를 제공해 구현의 난이도를 낮춥니다. citeturn28search0  

품질은 일반적으로 “triangle closest point”가 KNN-vertex보다 낫지만, 어떤 방식이든 **armpit/어깨 경계에서 ‘서로 다른 본 집합’이 날카롭게 갈리는 문제**가 발생할 수 있고, RSWT는 이를 closest-point 방식의 대표적인 단점으로 명시합니다. citeturn8view2turn12view0

### entity["book","Robust Skin Weights Transfer via Weight Inpainting","siggraph asia 2023"]

RSWT는 의류 리깅(바디에서 웨이트 전송) 상황에서 “closest-point만으로는 비스킨타이트 의류에서 오작동하고 수동 페인팅이 필요”하다는 문제의식으로 시작하며, **2단계 파이프라인**을 제안합니다. citeturn12view0turn3view0

- 1단계: 거리/법선 임계값으로 “정답을 신뢰할 수 있는 정점 집합(S_match)”만 **직접 복사**  
- 2단계: 나머지 정점 집합(S_nomatch)은 **Dirichlet + Laplacian 에너지 최소화(제약 포함)**로 “weight inpainting”하여 매끈한 웨이트장을 복원 citeturn12view1turn3view3turn3view4  

핵심 수식은, cotangent Laplacian(강성 행렬)과 lumped mass matrix를 이용해  
`Q = -L + L M^{-1} L` 형태의 quadratic을 풀고, (1) 파티션 오브 유니티(합=1), (2) 비음수, (3) S_match 정점 고정 같은 제약을 둡니다. citeturn12view1turn3view3  
또한 실무 구현에서 비음수 제약을 엄격 QP로 풀지 않고, 결과가 약간 음수인 경우 **clamp 후 재정규화**로 처리했다는 실용적 팁도 포함되어 있습니다. citeturn12view1turn12view1  

의류 메시 조건에 대해, RSWT는 입력을 “정점/삼각형 인덱스의 표면 메시”로 정의하고(테트라 메시는 쓰지 않음), 멀티레이어 의류에서 안쪽 면 법선이 뒤집혀 매칭이 실패할 수 있어 **flipped normal 재시도**를 옵션으로 둡니다. 이는 “의류가 watertight일 필요가 낮고, 얇은 옷/겹침에도 실전적인 보완책”을 가진 설계로 해석할 수 있습니다. citeturn3view1turn3view2  

오픈소스 구현 측면에서는, 저자 측에서 entity["organization","GitHub","code hosting platform"]에 **샘플 코드**를 공개했고(파이썬 바인딩 entity["organization","libigl","geometry processing library"] 의존), 추가로 Blender 애드온 형태의 3rd-party 구현도 존재합니다. citeturn17view0turn17view1  
이 점은 “논문만 있고 재구현 부담이 큰가?”라는 우려를 크게 낮춥니다.

처리 시간은 논문에 “fast”라고만 기술되고 정량이 명확히 제시되진 않지만, 구현이 **Cholesky로 sparse 선형계**를 푸는 형태이며, 본(bone)마다 solve를 반복하되 어떤 본은 영향을 주는 정점이 없으면 스킵할 수 있다고 설명합니다. 따라서 귀사처럼 bone 수가 작고(18 내외), 상의 메시 버텍스 수가 수만 단위라면 “1초 내외”를 목표로 최적화 여지가 있습니다(정확한 시간은 메시 해상도/구현체에 따라 실측 필요). citeturn3view4turn12view1  

### Heat Diffusion 계열

Heat diffusion/voxel 기반 가중치 생성은 전통적으로 “스켈레톤이 메시 내부(혹은 볼륨 근처)에 있고, 확산이 메시 토폴로지를 따라 부드럽게 퍼진다”는 직관을 사용합니다. 관련 구현물로는 Blender 애드온(예: Surface/Voxel Heat Diffuse Skinning)이 있고, 공개 저장소는 “Blender built-in bone heat weighting이 실패하는 케이스를 보완”한다고 설명합니다. citeturn6view0turn6view2  

다만 귀사 문제(의류는 바디 밖의 얇은 표면, 겹침/분리 컴포넌트 가능)에서는 다음 리스크가 큽니다.

- (겹침/교차) Blender 자동 웨이트(heat 기반)는 **겹치거나 교차하는 지오메트리**에서 실패/불안정할 수 있다는 보고가 있습니다. 의류는 바디와 겹쳐지는 경우가 많아 구조적으로 취약합니다. citeturn5search17turn6view2  
- (만능성) RSWT 또한 “메시에 스켈레톤을 바인딩하는 자동 방법은 의류 문제에 직접 적용되기 어렵고, 애니메이션 중 바디-의류 interpenetration을 유발할 수 있다”고 지적합니다. citeturn9view0  
- (파이프라인 비용) Blender를 headless로 띄워 애드온을 호출하는 자동화는 가능하지만, 외부 프로세스 오케스트레이션/환경 재현성/버전 이슈(Blender+애드온+의존 바이너리)가 늘어납니다. citeturn26view2turn4search2turn6view0  

따라서 heat diffusion은 “Quick Win”보다는, RSWT/세그 제약이 기대만큼 안 나올 때의 **후순위 대안**으로 두는 편이 안전합니다.

### Laplacian smoothing 후처리

Laplacian smoothing은 “이미 전송된 웨이트”를 메쉬 그래프 위에서 부드럽게 만드는 대표적 후처리입니다. RSWT는 자체 최적화 이후에도, 필요하면 S_nomatch 영역에 **몇 번의 Laplacian smoothing을 추가로 적용하면 특히 armpit/crotch에 도움이 된다**고 명시합니다. citeturn3view4turn12view1  

즉, 귀사 상황에서는 smoothing이 단독 해결책이라기보다:

- (1) proximity 전송 결과의 경계 노이즈 완화  
- (2) 세그먼테이션 제약으로 “허용 본 집합”을 줄인 뒤 남는 계단 현상 완화  

의 “저비용 품질 상승 장치”로 설계하는 게 타당합니다. (구체 iteration/효과는 메시 밀도에 따라 실측이 필요)

### entity["book","DeePSD: Automatic Deep Skinning And Pose Space Deformation for 3D Garment Animation","iccv 2021"]

DeePSD는 “의류 템플릿 메시(표준 포즈)를 입력으로 받아” LBS weight(W)와 PSD(보정 블렌드쉐이프 계열)를 예측해 **표준 그래픽 엔진 포맷(블렌드 웨이트+블렌드 쉐이프 매트릭스)**으로 출력하는 접근입니다. citeturn19view1turn18view0  
이 방식은 런타임 성능을 염두에 두고 설계되며, 논문은 inference가 ms 단위로 가능하다고 보고합니다. citeturn19view2turn18view0

그러나 귀사 프로토타입에 즉시 도입하기에는 “학습 데이터”가 가장 큰 허들입니다.

- DeePSD는 (설명상) SMPL 위에 올린 의류의 PBS(물리 시뮬레이션) 기반 데이터를 사용하고, supervised + unsupervised(물리 일관성) 학습을 결합합니다. citeturn19view1turn19view0  
- 즉 귀사가 원하는 상의(후드티/바람막이/티셔츠/자켓 등)로 **충분히 다양한 PBS 데이터셋을 구축**해야 하고, 이는 “프로토타입 단계”에서 엔지니어링 오버헤드가 큽니다. citeturn19view0turn19view1  

결론적으로 DeePSD는 “장기적으로 최고 품질” 방향이 될 수는 있어도, 현재 요청하신 “서버에서 GLB 업로드 → 1초 내 처리” 목표에는 **전형적으로 과투자**가 될 가능성이 높습니다.

## 서버사이드 Python 파이프라인 설계

### 전체 플로우

권장되는 서버 파이프라인 골격은 아래처럼 “glTF 스펙 준수”를 중심에 둡니다.

GLB 업로드 → 메시(정점/삼각형/노말) 파싱 → 인체 템플릿 로드(메시+스켈레톤+weights) → 정렬(스케일/위치/포즈 근사) → weight transfer(알고리즘 선택) → top-4 선택 & 정규화 → inverseBindMatrices 계산/검증 → GLB 재패키징 → 클라이언트 전송 citeturn29view1turn30view0turn15search4  

특히 glTF는 “정점당 영향 본 수가 JOINTS_0/WEIGHTS_0의 VEC4로 제한(세트당 4개)”이며, float weights의 합이 1에 가깝도록 권장/요구 조건이 명시돼 있습니다. 따라서 귀사의 “vertex별 top-4 bone weights” 요구는 glTF 규격과 정합적입니다. citeturn29view1turn23view0

### GLB 파싱/생성 라이브러리 선택

요구사항은 “geometry 연산(최근접점/정합)”과 “glTF 바이너리 구조 편집(skin/joints/IBMs/accessor/bufferView)”이 동시에 필요합니다. 실무적으로는 역할 분리가 좋습니다.

- **glTF 구조 편집(포맷 레벨)**: entity["organization","pygltflib","python gltf library"]  
  - PyPI 문서에 따르면 glTF v2 전체 스펙(애니메이션 포함)을 읽고/쓰기 지원을 표방합니다. citeturn13search1turn7search15  
- **geometry 처리(최근접점/거리/ICP 등)**:  
  - entity["organization","Open3D","3d data processing library"]는 ICP 정합 튜토리얼이 있고 citeturn7search2, triangle mesh에 대한 거리/closest-point 질의는 RaycastingScene 기반으로 제공됩니다(가속 구조 포함). citeturn28search2turn28search10  
  - entity["organization","trimesh","python geometry library"]는 triangle mesh에 대한 closest point 질의 API를 제공합니다. citeturn28search0  
- 대안으로 entity["organization","gltflib","python gltf library"]는 “저수준 glTF 작업(리소스 변환 등)을 돕지만, 실제 geometry 데이터 관리는 사용자가 책임”이라는 철학을 명시합니다. citeturn13search4  

따라서 추천 조합은:

- **pygltflib + (trimesh 또는 Open3D)**: 포맷과 기하를 분리  
- RSWT 도입 시에는 entity["organization","libigl","geometry processing library"] Python 바인딩이 사실상 필수(저자 샘플 코드 의존). citeturn17view0turn31search1  

### 인체 템플릿–의류 정렬

RSWT를 포함한 다수 접근은 “두 메시가 aligned” 가정이 있으므로 citeturn3view1, 정렬은 품질에 직접 영향을 줍니다. 귀사 시스템 컨텍스트(상의 위주, 4-label 세그 있음)에서는 아래 순서가 현실적입니다.

1. **스케일/센터 정렬(cheap)**  
   - 바디 템플릿과 의류의 bounding box(diagonal 또는 height)를 맞추는 1차 스케일링  
   - torso 영역(세그) 중심을 바디 흉곽 중심에 맞추는 1차 translation  
2. **어깨 폭 기반 정렬(세그 활용)**  
   - LEFT/RIGHT_SLEEVE centroid(혹은 상단 edge band)의 좌우 거리로 “어깨 폭” 추정 → 바디의 L/R shoulder 간격에 맞춰 미세 스케일 보정  
3. **ICP 미세 정합(optional)**  
   - point-to-point ICP는 초기 정렬이 있어야 잘 수렴하며, 출력은 “더 촘촘한 rigid transform”입니다. citeturn7search2turn7search6  

A-pose 의류를 자동으로 “정확히” T-pose로 바꾸는 것은 비강체 문제이므로, 프로토타입에서는 위 정렬 + transfer 강건화(세그 제약/RSWT)에 투자하는 편이 비용 대비 낫습니다. citeturn9view0turn12view0  

### top-4 선택 & 정규화 구현 포인트

glTF 스펙은 (세트당) JOINTS_n/WEIGHTS_n이 **VEC4**여야 하고, float weights는 합이 1에 가깝도록 권장하며, quantized 타입이면 합 조건이 더 엄격합니다. citeturn29view1turn30view1  
따라서 서버 구현은 다음을 보장해야 합니다.

- (1) 각 정점에 대해 weight 상위 4개 본만 남김  
- (2) 남은 weight를 **재정규화(sum=1)**  
- (3) weight=0인 조인트 인덱스는 0으로 두는 것을 권장(불필요 값 제거) citeturn29view1turn30view2  

Blender exporter 또한 “4개 초과 influence를 허용” 옵션을 제공하지만, “많은 뷰어에서 모델이 잘못 보일 수 있다”는 경고가 있으므로, 귀사처럼 Three.js 호환이 중요한 경우 **4개 고정**이 안전합니다. citeturn23view0  

### inverseBindMatrices 계산과 GLB 구조

glTF 스펙은 다음을 명시합니다.

- `skin.joints` 배열의 **순서가 inverseBindMatrices accessor 요소 순서와 반드시 일치**해야 함 citeturn30view0  
- `inverseBindMatrices` accessor는 float MAT4이며, 행렬의 4번째 row는 `[0,0,0,1]`이어야 함 citeturn30view0  
- joint hierarchy는 node hierarchy 자체이고, skin.joints로 지정된 node들이 joint가 됨 citeturn30view2  
- “skinned mesh node의 transform은 무시되어야 하고, joint transform만 적용”된다고 명시 citeturn30view2  

실무 계산은 원칙적으로:

- bind pose(=T-pose)에서 각 joint의 **global transform Gᵢ**를 만들고  
- **IBMᵢ = inverse(Gᵢ)** 로 저장  
- (Bind Shape Matrix가 있는 파이프라인이라면) 스펙 노트처럼 mesh 데이터나 IBM에 미리 곱해 처리 citeturn30view0turn30view2  

Three.js는 SkinnedMesh가 “skin indices/weights buffer attribute”를 필요로 하고, GLTFLoader 같은 로더가 보통 이를 생성한다고 문서화되어 있습니다. citeturn15search4turn0search2  

### 처리 시간 목표(1초/메시)의 현실성

정량 벤치마크는 구현/메시 크기에 따라 달라 실측이 필요하지만, 아키텍처 관점에서:

- KDTree/KNN(Scipy) 기반 전송은 “최근접 탐색 자료구조” 기반이라 상대적으로 가볍고 citeturn7search4turn7search0,  
- RSWT는 sparse 선형계 풀이(Cholesky)로, 본마다 풀되 스킵 가능한 케이스가 있다는 점이 성능 최적화 포인트입니다. citeturn3view4turn12view1  

프로토타입 목표(“상의 위주 + 18본 + top-4”)에서는 “Proximity(closest triangle) → 세그 제약 → smoothing”까지는 1초 내 가능성이 높고, RSWT는 메시 해상도가 높을수록 1초 내 달성 여부가 달라질 가능성이 큽니다(다만 코드/레퍼런스가 있어 최적화 루프를 돌릴 수 있다는 점이 장점). citeturn17view0turn12view1  

## 세그먼테이션 연동 제약 설계

귀사는 이미 TORSO / LEFT_SLEEVE / RIGHT_SLEEVE / HOOD 4-label 세그가 있으므로, 이를 “후처리 장식”이 아니라 **전송 단계의 제약조건**으로 쓰는 것이 가장 큰 레버리지입니다.

### “검색 공간 제한”과 “영향 본 집합 제한”의 이중 제약

가장 효과적인 결합은 두 가지를 동시에 거는 것입니다.

- **(A) 검색 공간 제한**:  
  - LEFT_SLEEVE 정점은 “바디의 왼팔/왼어깨 주변 삼각형”만 후보로 closest point를 찾도록 제한  
  - RIGHT_SLEEVE도 동일  
  - HOOD는 head/neck 주변만  
  - torso는 상체(Spine/Chest/Neck) 위주  
- **(B) 영향 본 집합 제한(influence mask)**:  
  - 전송된 weight 벡터에서 “허용된 본”만 남기고 나머지는 0 → 재정규화  
  - 이는 Blender exporter의 “4개 초과 influence” 이슈를 회피하면서도(=top-4 유지), 경계에서 불필요한 본이 끼어드는 것을 차단합니다. citeturn23view0turn29view1  

RSWT 자체도 “user-painted mask로 S_match/S_nomatch를 수정해 collar 같은 영역을 강제로 inpainting하게 함”으로써 아티스트 제약을 허용합니다. 즉, 귀사의 세그먼테이션은 사실상 “자동 생성된 mask”로 RSWT의 artist-control 철학을 그대로 자동화할 수 있습니다. citeturn12view1turn8view0  

### armpit 경계 아티팩트를 줄이는 구체적 기법

RSWT가 지적한 대표 아티팩트는 “armpit 정점이 torso bones와 arm bones로 갈라져, 팔을 올릴 때 서로 다른 본에 묶인 정점 사이 에지가 늘어나 수동 클린업이 필요”한 현상입니다. citeturn8view2turn12view0  
이를 세그 기반으로 줄이는 설계는 다음처럼 구체화할 수 있습니다.

- **경계 밴드(transition band)**를 만든다:  
  - LEFT_SLEEVE와 TORSO의 접경을 따라 “N-ring(예: 2~4 ring)”의 정점 집합을 추출  
  - 이 밴드에서는 본 제한을 완화하여 torso 본과 arm 본을 **동시에 허용**  
- 밴드 밖은 강하게 제한한다:  
  - 순수 LEFT_SLEEVE 내부는 (L_Collar/L_Shoulder/L_Elbow 등) 왼팔 계열만  
  - 순수 TORSO 내부는 (Pelvis/Spine/Chest/Neck + L/R_Collar 정도)만  
- 마지막에 Laplacian smoothing(또는 RSWT)로 밴드 내부의 “연속 falloff”를 만든다. citeturn3view4turn12view1  

이 구조는 “hard constraint(영향 본 마스크)”와 “soft smoothness(스무딩/최적화)”를 결합하므로, 범용성(다양한 상의 형태)과 armpit 품질을 동시에 노릴 수 있습니다.

### HOOD 특수 처리

HOOD는 보통 head/neck에 바인딩하지만, 목 부근과 후드 끝단은 움직임이 다르게 느껴질 수 있습니다. RSWT 논문도 collar가 jaw/neck에 과하게 따라가 “원치 않는 변형”이 생기며, 실무에서는 corrective bones를 쓰기도 한다고 언급합니다. citeturn8view2turn8view0  

귀사 18-bone에 corrective bone이 없다면, HOOD는 다음이 현실적입니다.

- HOOD 내부는 **neck + head**만 허용하고(필요시 chest에 소량 허용),  
- “후드 끝단”이 head 회전에 너무 강하게 끌려가면, RSWT의 아이디어처럼 해당 영역을 “직접 복사(S_match)”에서 제외하고 inpainting/스무딩으로 더 완만하게 만들도록 마스크를 조정합니다. citeturn8view0turn12view1  

## 권장 결론과 구현 로드맵

### 인체 템플릿 추천 결론

최우선(“지금 당장 프로토타입을 안정화”) 기준으로는 **커스텀 심플 바디 메시 + 귀사 18-bone 수동 리깅**이 최선입니다.

- glTF 스키닝은 inverseBindMatrices, joints 순서, JOINTS_0/WEIGHTS_0 규격 준수 등 “포맷 정합”이 매우 중요하며 citeturn30view0turn29view1,  
- SMPL/SMPL-X는 기술적 활용 가능성은 높지만, 모델/소프트웨어 라이선스가 비상업 제한이고 citeturn1view1turn1view2, SMPL-Body의 CC BY 4.0 안내와 특허 언급을 함께 고려하면 상업적 제품화 단계에서 불확실성이 남습니다. citeturn1view0turn20search11turn20search14  

즉, **template을 “자체 IP”로 만들면 이후 모든 단계가 단순해지고 리스크가 줄어듭니다.**

### 알고리즘 추천 결론

귀사 조건(프로토타입, A100 서버지만 목표는 메시당 1초, 상의 위주, 세그 보유)을 기준으로 단계별 추천은 아래입니다.

- **Quick Win(최소 기능, 가장 빠른 안정화)**:  
  - *closest-triangle 기반 proximity transfer* (trimesh 또는 Open3D 활용) citeturn28search0turn28search10  
  - + **세그먼테이션 기반 검색/본 제한(이중 제약)** citeturn29view1turn23view0  
  - + **경계 밴드 Laplacian smoothing**(특히 armpit) citeturn3view4turn12view1  

- **품질 향상 1단계(가장 확실한 개선)**:  
  - RSWT(Weight Inpainting) 도입  
  - 이유: armpit/loose clothing에서 closest-point의 구조적 한계를 논문이 직접 겨냥하고, 구현 코드까지 존재 citeturn12view0turn17view0turn8view2  
  - 그리고 RSWT는 mask 수정(artist-control)을 제공하므로, 귀사의 4-label 세그를 곧바로 통합하는 길이 열려 있음 citeturn8view0turn12view1  

- **Heat diffusion/voxel**은 후순위: 의류-바디 겹침/교차에서 실패 가능성이 크고, Blender 기반 자동화 비용이 증가 citeturn5search17turn26view2turn6view0  

- **DeePSD**는 연구/장기 로드맵: 학습 데이터(PBS) 구축 부담이 크므로 프로토타입 단계 도입 가치는 낮음 citeturn19view1turn19view0  

### Quick Win 파이프라인 구현 스펙

- 인체 템플릿: 커스텀 바디 GLB 1개(귀사 18-bone, T-pose, top-4 weights, IBMs 포함)  
- 전송: trimesh `closest_point`로 triangle 매칭 후 barycentric weight 복사(또는 SciPy KDTree kNN) citeturn28search0turn7search4  
- 제약: 세그별 “허용 본 집합” 마스크 + 경계 밴드만 예외 허용 citeturn23view0turn29view1  
- 후처리: 경계 밴드/겨드랑이 주변만 Laplacian smoothing(5~N회, 실측 튜닝) citeturn3view4turn12view1  
- GLB 출력: JOINTS_0/WEIGHTS_0는 VEC4, weight 합은 1 근사, skin.joints 순서 = IBM 순서 보장 citeturn29view1turn30view0  

### 품질 향상 로드맵

- 단계 A: Quick Win 안정화(포맷/정렬/제약)  
- 단계 B: RSWT 통합  
  - 저자 샘플 코드가 libigl Python 바인딩 의존임이 명시되어 있으므로, 서버 환경에 libigl 설치/배포를 정리 citeturn17view0turn31search1  
  - 세그를 RSWT의 S_match/S_nomatch 마스크에 직접 투영(예: armpit band를 의도적으로 S_nomatch로 보내 inpainting 유도) citeturn8view0turn12view1  
- 단계 C: Morph target/PSD(선택)  
  - glTF는 morph targets를 Mesh primitive의 `targets`로 담고, 애니메이션은 node transform과 morph weight(WEIGHTS)만 타게팅 가능 citeturn14search11turn15search13turn15search3  
  - Three.js는 morphTargetInfluences를 지원하며, morphed/skinned geometry에 대해 computeMorphedAttributes 같은 유틸도 제공 citeturn14search0turn15search2turn15search4  
  - Blender exporter는 shape keys(=morph targets)와 skinning 애니메이션을 지원한다고 문서화되어 있음 citeturn23view0  
  - 다만 Blender는 shape key를 sparse accessor로 내보내지 않아 “영향 없는 정점도 0을 포함한 전체 배열”로 커질 수 있다는 지적이 있어, morph target 20~50개는 파일 크기/전송 비용을 악화시킬 수 있음 citeturn22search2turn14search11  

따라서 프로토타입 단계에서는 morph target은 “정말 필요한 관절 몇 개(예: 팔 들어올림/어깨)에서만 소수의 corrective”로 제한하고, 먼저 RSWT+세그 제약으로 armpit을 해결한 뒤 도입하는 편이 비용 대비 효율이 높습니다. citeturn8view2turn12view1turn23view0  

### 구현 순서와 예상 소요

아래는 “프로토타입 팀 기준의 러프한 엔지니어링 추정치(실측 기반 조정 필요)”입니다. (정량 근거는 프로젝트 구현/인력 숙련도에 크게 좌우되므로 참고용)

- 템플릿 인체(GLB) 제작/검증(귀사 18-bone, IBMs 포함): 0.5~2일 citeturn30view0turn29view1  
- glb 파싱/재패키징(스킨/액세서/버퍼/어트리뷰트 포함) 구축: 1~3일 citeturn13search1turn30view0  
- Quick Win 전송(closest triangle + 세그 제약 + top-4 정규화): 2~5일 citeturn28search0turn29view1turn23view0  
- 경계 스무딩/품질 튜닝(특히 armpit band): 1~3일 citeturn3view4turn12view1  
- RSWT 통합(libigl 포함) + 세그 마스크 결합: 2~6일 citeturn17view0turn12view1turn8view0  
- Morph target(Blender shape keys 기반) 자동 생성/내보내기/런타임 블렌딩: 1~2주(파일 크기/운영 복잡도 포함) citeturn23view0turn14search11turn15search2turn22search2  

(엔터프라이즈 레벨 정량 벤치/품질 지표는 이후 별도 실험 설계가 필요하지만, 위 로드맵 자체는 현재 공개 레퍼런스와 glTF/Blender/Three.js 규격 제약과 잘 부합합니다.) citeturn12view1turn30view0turn23view0turn15search4
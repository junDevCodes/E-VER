# 상용 수준 자연스러움의 AR VTON 기술 리서치

AR 기반(혹은 AR 경험을 포함한) 가상 피팅(Virtual Try-On, VTO/VTON)은 구현 방식이 크게 두 계열로 갈립니다. 하나는 **라이브 카메라 피드 위에 3D 의류를 실시간 렌더링·합성**하는 계열(AR 미러/모바일 AR)이고, 다른 하나는 **사용자 사진 1장과 상품 이미지를 입력으로 “입은 것처럼 보이는” 합성 이미지를 생성**하는 계열(생성형 VTO)입니다. Zero10·Kivisense는 전자에 가까운 구성을 공개적으로 언급하고, Google의 쇼핑 “Try-On”은 “커스텀 이미지 생성 모델”을 통해 사용자 사진에 의류를 입힌 결과를 생성한다고 설명합니다. citeturn6view0turn6view2turn4view1turn22view2

또한 Zeekit/Walmart 쪽은 “사람 이미지를 수천 개 세그먼트로 매핑하고 의류도 유사하게 처리한 뒤 동등 점들을 매핑해 최종 시뮬레이션을 만든다”는 표현을 사용합니다. 이는 전통적인 의미의 **고해상도 대응점(dense correspondence) 기반 2D 워핑/변형 + 합성** 계열을 강하게 시사합니다. citeturn21view0

이 리서치는 “상용 수준 자연스러움(photorealistic, worn-like)”을 만드는 핵심을 **파이프라인(추정→분할→변형/렌더→합성→시간 안정화)** 관점에서 분해하고, 각 단계에서 무엇이 ‘스티커처럼 붙인 느낌’을 없애는지에 초점을 둡니다. (이미지 기반 VTON 설문도 자연스러움의 핵심 난제로 “적절한 굴곡·음영·조명/그림자”와 “인물 영역 보존”을 명시합니다.) citeturn13view1turn13view0

## 상용 AR 피팅의 핵심 기술 스택과 파이프라인

상용 AR 가상 피팅이 “사진 위에 의류 PNG를 얹어놓은 느낌”이 아니라 “내가 실제로 입은 듯한 느낌”을 주려면, 최소한 다음 네 축이 동시에 맞아야 합니다: (1) 인체 기하(포즈·체형) 추정, (2) 인체/의류/오클루전(가림) 분할, (3) 의류 변형(워핑 또는 3D 시뮬레이션)과 물리/재질 표현, (4) 카메라 영상과의 광학적 일치(조명·그림자·색·노이즈) 및 합성 품질. citeturn13view1turn13view0turn14search1turn8search7

실제로 Zero10은 자사 AR 의류 트라이온 기술 구성 요소로 **3D 바디 트래킹, 실시간 멀티클래스 세그멘테이션, 클로스 시뮬레이션**을 명시합니다. 또한 클로스 시뮬레이션이 실시간에선 계산 집약적이라고도 언급합니다. citeturn6view0

Kivisense는 AR 의류 트라이온에서 **(1) 인체 특징점 검출·추적, (2) 3D 렌더링 엔진 최적화, (3) “물리 엔진”으로 착용 동작을 시뮬레이션**하는 구성을 강조합니다(모바일 기기에서 계산 비용을 줄이는 최적화 포함). citeturn6view2

Walmart는 Zeekit 기술을 “실시간 이미지 처리로 인물 이미지를 수천 세그먼트로 매핑하고, 의류도 동일하게 처리해 동등 점들을 매핑해 최종 시뮬레이션을 만든다”고 설명합니다. 이는 (A) 인물·의류를 매우 촘촘하게 대응시키는 변형/워핑 단계와 (B) 그 결과를 자연스럽게 합성하는 단계가 상용 파이프라인의 핵심임을 보여줍니다. citeturn21view0

Google의 쇼핑 Try-On은 “사진 1장 업로드”로 수십억 의류에 대해 결과를 보여주며, “인체와 의류의 뉘앙스(재질이 접히고 늘어나고 몸에 드레이프되는 방식)를 이해하는 커스텀 이미지 생성 모델”을 사용한다고 설명합니다. 동시에 Help 문서는 결과가 “근사치”이며 체형·의류 디테일 오류가 있을 수 있고 “실제 핏을 보장하지 않는다”고 명시합니다. citeturn4view1turn22view2turn22view0

상용 수준 파이프라인을 “실시간 AR(3D)”과 “생성형/이미지 기반(2D)”로 나눠 정리하면 다음과 같은 전형 패턴이 드러납니다.

**실시간 AR(3D) 계열(예: Zero10, Kivisense가 공개적으로 언급하는 구성)**
- 입력: RGB(대부분 전면/후면 카메라) 스트림  
- 인체 추정: 2D/3D 포즈 랜드마크(33점 등) + (가능하다면) 체형 스케일/깊이 보정  
- 분할: 사람/배경 + (가능하면) 헤어·피부·의류 등 멀티클래스, 혹은 손/팔 등 전경 오클루더 마스크  
- 의류 모델: 3D 의류 자산(메시·스킨·PBR 재질) + 물성(탄성·굽힘 등)  
- 시뮬레이션: 신체 움직임에 따른 의류 변형(실시간 cloth 물리)  
- 렌더링: 카메라 배경 위에 PBR 조명/그림자/반사 적용(플랫폼 조명 추정 활용 가능)  
- 합성: 오클루전 처리(손/머리카락이 의류 위로 올라오게), 경계 블렌딩, 색/노이즈 매칭  
(이때, 실시간 클로스는 안정성과 속도를 중시하는 접근이 일반적이며, PBD/XPBD류의 위치 기반 동역학은 “실시간 cloth 시뮬레이터” 구현 사례로 오래전부터 널리 쓰이는 축입니다.) citeturn6view0turn6view2turn7search8turn7search9turn14search1

**이미지 기반/생성형(2D) 계열(예: Zeekit·Google Try-On, 학계 VITON류)**
- 입력: 사용자 사진(또는 영상 프레임) + 상품 의류 이미지(정면 제품컷)  
- 인체 표현: 포즈/파싱(semantic layout) + “clothing-agnostic” 표현(원래 옷 정보 제거)  
- 의류 정렬: TPS/flow 기반 워핑(명시적) 또는 diffusion/attention 기반 implicit 정렬  
- 합성/생성: GAN/UNet/DiT/확산모델로 최종 이미지 생성  
- 후처리: 경계·색감·질감·노이즈·그림자·시간 일관성 보정  
(이미지 기반 VTO 설문은 VITON 계열이 “의류-비의류 분리, 워핑, 합성”의 기본 골격을 만들었고, 난제로 굴곡·음영과 비의류 영역 보존을 강조합니다.) citeturn13view1turn3search4turn19view0turn4view1

image_group{"layout":"carousel","aspect_ratio":"16:9","query":["ZERO10 AR clothing try-on mirror","Walmart Zeekit Be Your Own Model virtual try-on","Kivisense AR clothing try-on demo","Google Shopping virtual try-on upload photo"],"num_per_query":1}

## 신체 세그멘테이션 기반 합성

상용 AR 합성에서 “입혀진 것처럼 보임”을 만드는 가장 즉각적인 장치는 **오클루전(가림)과 레이어링(layering)** 입니다. 사용자의 손·팔·머리카락이 상체 전면을 가로지르는데 의류가 항상 가장 위 레이어로 보이면, 사람은 즉시 “스티커”로 인지합니다. 반대로 손/머리카락이 의류 위로 자연스럽게 올라오고, 목선·소매에서 피부가 논리적으로 이어지면 착용감이 급격히 상승합니다. 마스크 기반 VTO가 복잡 포즈·오클루전에 취약하고, 부정확 마스크가 머리/손 재생 오류·마스크 누수 같은 아티팩트를 만든다는 최근 연구들의 문제의식도 같은 축에 있습니다. citeturn20view1turn20view0turn13view0

### 레이어 삽입을 위한 마스크 요구사항

상체 의류(티셔츠·재킷 등) 기준으로, 실시간 합성에 이상적인 마스크는 최소 3종으로 쪼개집니다.

- **전경 오클루더 마스크**: 손/팔/머리카락/얼굴/목 등 “의류보다 앞에 와야 하는” 픽셀  
- **의류 적용 영역 마스크**: torso 중심(가슴·배·어깨 부근)에서 의류가 들어갈 영역  
- **배경/비적용 영역 마스크**: 나머지(배경, 바지 영역, 기존 옷이 유지될 영역 등)

MediaPipe 계열은 출력 마스크를 `CATEGORY_MASK`(정수 라벨) 또는 `CONFIDENCE_MASK`(카테고리별 confidence)로 제공할 수 있어, **confidence를 그대로 alpha로 사용해 부드러운 경계 합성**을 구성할 수 있습니다. citeturn17view0turn16view0

### 접근법 비교: MediaPipe, BodyPix, SAM2, DeepLabV3

**MediaPipe Selfie Segmentation(이진)**
- 장점: 매우 경량(수백 KB) 모델이 실시간 사용을 목표로 설계되었고, 사람/배경 2클래스 마스크를 빠르게 제공합니다. citeturn16view0  
- 한계: 모델 카드가 “픽셀 퍼펙트 마스크가 아닐 수 있고”, “손가락 같은 얇은 특징이 누락될 수 있다”고 명시합니다. 즉, 손/손가락 오클루전이 중요한 의류 착용 합성에선 그대로 쓰기 어렵습니다. citeturn16view0

**MediaPipe Selfie Multiclass(멀티클래스)**
- 카테고리 예: background, hair, body-skin, face-skin, clothes, accessories(others). citeturn17view0  
- 성능: Google AI Edge 문서의 Pixel 6 벤치마크에서 GPU 기준 평균 지연이 약 71ms로 제시됩니다. 이는 단순 환산 시 약 14fps 수준이며(1000/71≈14), 30fps 실시간 웹캠 합성엔 빡빡하지만 “가벼운 후처리 + 프레임 스킵/업데이트 전략”과 결합하면 실사용 경계의 영역입니다. citeturn17view0

**BodyPix(인체 파트 세그멘테이션)**
- 강점: 24개 신체 부위(예: 손, 팔, torso 등) 수준으로 **body-part 분해**가 가능하다는 점이 핵심입니다. citeturn15view0  
- 속도: TensorFlow 블로그는 기본 설정에서 2018 15인치 MacBook Pro에서 25fps, iPhone X에서 21fps로 “추정+렌더”가 가능하다고 밝힙니다. 웹캠 프레임레이트 범위를 현실적으로 타겟팅할 때 매우 실용적인 기준점입니다. citeturn15view0

**SAM2**
- entity["company","Meta","facebook parent company"]의 SAM2는 “이미지·비디오에서 프롬프트 가능한(promptable) 세그멘테이션”을 목표로 하며, “스트리밍 메모리를 갖는 단순 트랜스포머 구조로 실시간 비디오 처리를 지원”한다고 깃허브 리드미에 명시합니다. citeturn25view1  
- 다만 실무 관점에서 SAM2는 **고정 라벨(왼손/오른손/팔/몸통…)을 매 프레임 즉시 산출하는 ‘파트 파서’라기보다**, 객체/영역을 프롬프트로 지정한 뒤 추적·전파하는 성격이 강합니다. 따라서 “상체 의류 착용”처럼 손·팔·머리·목선을 동시에 안정적으로 분리해야 하는 경우엔, (a) 초기 프롬프트 설계, (b) 다객체 추적 관리, (c) 라벨 정합성 유지가 추가 부담입니다. (이 평가는 SAM2의 설계 목표/인터페이스 설명에 근거한 적용상 추론입니다.) citeturn25view1

**DeepLabV3**
- DeepLabV3는 atrous spatial pyramid pooling(ASPP)로 장거리 문맥을 포착하는 일반 목적 세그멘테이션 계열로 널리 알려져 있고, MediaPipe Image Segmenter 문서도 DeepLab-v3가 “일반 목적”이며 ASPP를 사용한다고 설명합니다. citeturn17view0turn26view0  
- Pixel 6 벤치마크에서 DeepLab-V3 평균 지연은 CPU 약 124ms, GPU 약 103ms로 제시되어(대략 8–10fps), “웹캠 30fps 합성”의 기본 하드웨어 전제에선 단독 실시간 사용이 쉽지 않습니다. citeturn17view0

### 마스크를 이용해 “입혀진” 착시를 만드는 합성 방식

상용 앱들은 대체로 (1) **의류 레이어**를 만들고(3D 렌더 또는 2D 워핑), (2) **전경 오클루더를 최상단**에 올리며, (3) 경계부는 confidence/알파로 부드럽게 블렌딩합니다. MediaPipe는 confidence mask 출력 옵션을 공식 지원하고, Selfie Segmentation은 [0,1] 마스크를 출력하는 형태를 명시합니다. citeturn17view0turn16view0

마스크 기반 VTO가 “마스크가 인물의 공간 정보(깊이/연속성)를 파괴해 아티팩트를 낳는다”는 지적도 중요한데, 이는 단순 합성 품질뿐 아니라 **오클루전 경계가 흔들릴 때(팔이 흔들릴 때) 발생하는 ‘가장자리 떨림’** 문제로 직결됩니다. citeturn20view0

## 3D 없이 가능한 2D 워핑 기반 가상 피팅

결론부터 말하면, **3D 렌더링 없이도 “포토리얼한 한 장의 결과”**는 충분히 가능합니다. 실제로 학계의 image-based VTON은 오랜 기간 “의류 이미지를 인체 포즈에 맞게 워핑한 후, 생성 모델로 자연스럽게 융합”하는 접근을 발전시켜 왔습니다. 다만 **라이브 비디오(10fps+)**로 가면 “시간 일관성”과 “연산 예산”이 핵심 병목이 됩니다. citeturn13view1turn19view0turn12search0

### 전통적 2D VTON의 기본 골격: 워핑 → 레이아웃 → 합성

CP-VTON은 “완전 학습형 이미지 기반 VTO 파이프라인”으로서 기하 매칭(의류 정렬)과 try-on 생성 모듈을 포함하는 대표적 구조를 제시했습니다. 이 계열은 흔히 **GMM(기하 매칭/TPS류)로 의류를 정렬**한 뒤 생성기에서 디테일을 복원합니다. citeturn3search4turn3search15

HR-VITON은 고해상도(1024×768)에서 문제가 되는 **‘워핑 결과와 세그멘테이션 맵의 불일치(misalignment)’**와, 몸 파트가 의류를 가릴 때 발생하는 **‘pixel-squeezing’** 문제를 지적하며, 이를 해결하기 위해 워핑과 세그멘테이션 생성을 통합한 “try-on condition generator”를 제안합니다(정보 교환으로 정렬 불일치 제거). citeturn19view0

VITON-HD 역시 고해상도 try-on을 목표로 하며, VTON-HD 계열이 “세그멘테이션 생성–의류 변형–합성” 모듈로 나뉜다는 요약이 다른 논문(비교/분석 문맥)에서 인용될 정도로 표준적 구조로 자리잡았습니다. citeturn3search32turn2search32

### TPS 워핑 vs Flow 워핑

- TPS(Thin Plate Spline) 계열은 옷의 큰 형태를 포즈에 맞게 맞추는 데 직관적이지만, 심한 팔 교차·가림에서 디테일 보존이 어렵습니다. HR-VITON이 “워핑–레이아웃 생성이 분리되면 불일치가 발생한다”고 지적하는 배경도 여기에 있습니다. citeturn19view0  
- Flow(appearance flow) 계열은 픽셀 단위 변형장으로 더 유연하지만, “flow 추정 오류 → 아티팩트”라는 형태로 실패가 나타나기 쉽습니다. 글로벌/스타일 기반 appearance flow가 기존 로컬 flow 방식보다 큰 불일치·가림에 강하다고 주장하는 연구도 있습니다. citeturn3search2turn3search25

### 확산모델 기반 VTON이 주는 것과 비용

최근 VTON은 확산모델을 활용해 질감·텍스트·로고 보존과 사실감을 끌어올리는 흐름이 강합니다(예: mask-free/DiT 기반 등). citeturn20view1turn20view0  
다만 확산모델은 본질적으로 “반복적 샘플링(다단계 역과정)”이 필요해, 일반적으로 연산 비용이 큽니다. DDIM이 DDPM의 “많은 단계의 마코프 체인 시뮬레이션”을 더 빠르게 만드는 방식으로 제안되었다는 점 자체가, 확산 샘플링이 속도 병목임을 분명히 보여줍니다. citeturn18search3turn18search0

이를 줄이기 위한 흐름으로 Latent Consistency Model(LCM)은 “반복 샘플링이 느리다”는 점을 명확히 문제로 제시하고, 적은 단계로의 추론을 목표로 합니다. 비디오에서도 VideoLCM이 4-step 샘플링 가능성을 언급합니다. citeturn18search2turn18search14

그럼에도 “라이브 비디오 10fps+ 단일 GPU” 목표는 **(A) 프레임당 100ms 이내 end-to-end**, **(B) 고해상도(>720p)에서의 안정적 디테일 보존**, **(C) 시간 일관성**을 동시에 만족해야 하므로, 현재 공개된 확산 기반 VTON을 그대로 적용하면 대부분 어렵습니다(이 평가는 연구들이 ‘속도 가속’ 자체를 주요 기여로 내세우는 점에 근거한 적용상 추론입니다). citeturn18search2turn12search0turn12search2

다만 “모바일 온디바이스 확산 기반 VTO”를 목표로 한 연구가 ‘모델 압축·모바일 제약’을 핵심 과제로 언급하고 있어, 중저해상도·저스텝/증류 조합의 실용화 여지는 분명히 존재합니다. citeturn10view3

## 실시간 비디오 가상 피팅의 시간 일관성

비디오 기반 VTO에서 품질을 망치는 가장 큰 요소 중 하나는 **프레임 간 불일치(깜빡임·경계 떨림·의류 “swimming”)**입니다. 비디오 VTO 연구들은 “프레임별로 이미지 VTO를 적용하면 notable inter-frame inconsistencies가 생긴다”는 점을 반복해서 전제합니다. citeturn10view1turn12search0turn10view2

이 문제는 크게 두 원인에서 옵니다.

- **추정값의 프레임 노이즈**: 포즈 랜드마크·세그멘테이션 마스크가 프레임별로 미세하게 흔들리면, 의류 경계/주름이 따라 흔들립니다. BlazePose는 이를 완화하기 위해 “비디오에서는 detector를 첫 프레임에만 실행하고, 이후 프레임은 이전 프레임 키포인트로 ROI를 유도하는 detector–tracker 파이프라인”을 사용한다고 설명합니다. 즉, 상용 수준에서는 **‘매 프레임 완전 재탐색’ 대신 추적 기반 업데이트**가 기본입니다. citeturn24view0  
- **합성/생성의 프레임 독립 처리**: 프레임마다 독립적으로 생성하면 질감·색·주름이 흔들립니다. 그래서 최신 비디오 VTO는 optical flow, temporal attention, keyframe, 캐싱 등 “시간적 연결장치”를 파이프라인에 넣습니다. citeturn12search2turn10view1turn12search0

### Optical flow 가이드 워핑과 추적

ClothFormer는 비디오 VTO를 다루면서, 과거 프레임의 합성 결과를 optical flow로 워핑해 다음 프레임을 만들거나(flow-based propagation), 워핑 자체를 시간적으로 매끄럽게 만드는 모듈을 사용한 선행 흐름을 정리합니다. citeturn12search2  
또한 ClothFormer 구현 설명은 TPS 워핑과 appearance-flow 워핑을 결합하고, ridge regression과 optical flow correction을 활용한 tracking 모듈로 시간적으로 일관된 워핑 의류 시퀀스를 만든다고 밝힙니다. citeturn12search6turn12search2

이 계열은 상용 AR에서 특히 강력합니다. 왜냐하면 “의류가 매 프레임 새로 생성”되는 것이 아니라, **(1) 포즈/특징점(저비용) 업데이트 → (2) 동일 의류 자산을 워핑/시뮬레이션 → (3) 렌더** 형태로 진행되기 때문입니다. Kivisense가 ‘인체 특징점 추적’과 ‘물리 엔진으로 동작 동기화’를 강조하는 것도 같은 맥락입니다. citeturn6view2

### 확산 비디오 VTO의 시간 모듈과 캐싱

SwiftTry(AAAI 2025로도 소개되나 공개 접근 제약이 있어 arXiv 버전을 기준)는 비디오 VTO를 “conditional video inpainting”으로 재정의하고, image diffusion에 temporal attention을 넣어 시간적 일관성을 강화합니다. 그리고 중복 프레임 처리 비용을 낮추기 위해 **ShiftCaching**을 제안해 “temporal consistency를 유지하면서 redundant computation을 줄인다”고 설명합니다. 이는 질문에서 말한 “매 프레임 재추론을 피하는” 전략을 연구 수준에서 명시적으로 구현한 사례입니다. citeturn12search0turn12search3

CVPR 2025의 DPIDM(“Dynamic Pose Interaction Diffusion Models”)은 비디오 VTO에서 핵심 요소를 (a) 프레임 내 human–garment pose 정렬(coverage·wrinkle 등)과 (b) 장기 포즈 동역학으로 규정하고, 포즈 어댑터·계층 attention·연속 프레임 regularized attention loss를 통해 시간 일관성을 높인다고 설명합니다(성과 지표 개선 수치도 제시). citeturn10view1turn12search28

### 세그멘테이션/매팅의 시간 메모리

경계 떨림은 세그멘테이션만으로는 해결이 어려운 경우가 많아 **비디오 매팅**이 경계 품질을 크게 올립니다. RVM(“Robust High-Resolution Video Matting with Temporal Guidance”)은 “프레임별 독립 처리” 대신 recurrent 구조로 temporal 정보를 활용해 flicker를 줄이고, HD 104fps·4K 76fps 처리 성능을 주장합니다. 즉, **‘경계(알파) 전용 temporal 네트워크’**를 별도로 두는 것이 실시간 합성에 실질적인 레버가 될 수 있습니다. citeturn26view0

## 가상 의류가 입혀진 것처럼 보이는 시각적 단서

문헌과 상용 구현 힌트를 종합하면, “worn vs floating”을 가르는 시각 단서는 다섯 가지로 정리되며 서로 강하게 얽혀 있습니다. (아래 항목의 중요도 평가는 연구들이 반복해서 지적하는 실패 양상과 AR 렌더링에서의 ‘시각적 일관성’ 요구를 근거로 한 **실무적 추론**입니다.) citeturn13view1turn13view0turn14search1turn20view1

첫째, **신체 윤곽·포즈에 맞는 변형(컨투어·주름)** 입니다. 이미지 기반 VTO 설문은 “의류가 신체 윤곽에 맞게 굽히고 음영이 자연스러워야 한다”를 핵심 난제로 명시합니다. HR-VITON도 고해상도에서 misalignment/occlusion이 주는 아티팩트를 전면 문제로 다룹니다. citeturn13view1turn19view0

둘째, **오클루전의 정확성(피부/머리카락/손이 의류 위로 올라오는지)** 입니다. 마스크 부정확이 머리·손 아티팩트를 만든다는 지적이 반복되고, 이는 사용자의 ‘스티커 감지’에 직결됩니다. citeturn20view1turn20view0turn16view0

셋째, **조명·그림자 일치** 입니다. ARCore는 “환경 HDR” 조명 추정이 방향광, 그림자, 스페큘러, 반사 등 현실감을 위한 신호를 제공한다고 설명합니다. 또한 AR 렌더링 연구는 “visual coherence를 위해 조명·기하·센서 노이즈 같은 속성을 맞춰야 한다”고 명시합니다. 즉, 의류가 장면 조명 체계에 들어가야 “떠 보이지” 않습니다. citeturn14search1turn14search9turn14search24

넷째, **의류 경계의 블렌딩(목선·소매·밑단)** 입니다. 경계가 딱 잘린 듯 보이면 즉시 합성 티가 납니다. 반대로 알파가 장면에 맞게 자연스럽게 떨어지면 착용감이 상승합니다(이는 비디오 매팅이 ‘알파를 예측해 합성’하는 문제로 정의되는 것과 직접 연결됩니다). citeturn26view0turn8search2

다섯째, **질감·텍스트·로고 보존과 장면 스타일 일치** 입니다. VTO 설문은 로고/텍스처 유지가 어렵다는 문제를, mask-free/DiT VTO는 텍스트·세부 질감 렌더링의 어려움을 강조합니다. 질감이 흐려지거나 원단 특성이 사라지면 “가짜 옷”처럼 보이기 쉽습니다. citeturn13view0turn20view1

실무적으로는 “오클루전(둘째) + 기하 정렬/변형(첫째)”이 실패할 때 가장 즉각적으로 합성 티가 나고, 그 다음이 “조명/그림자(셋째)와 경계(넷째)”로 체감 품질을 끌어올리는 단계인 경우가 많습니다(추론). citeturn19view0turn14search1turn20view1

## SMPL 없이 경량 체형 적합

“SMPL 없이도 상용 AR 피팅이 가능하냐”는 질문은 사실 두 문제로 분리됩니다.

- **(A) 시각적으로 그럴듯한 착용 합성(placement)**: 대략적 체형/스케일이면 충분할 수 있음  
- **(B) 사이즈/핏 추천(측정)**: 절대 치수(가슴둘레·허리둘레 등) 정확도가 요구됨

Google의 Try-On 도움말이 “이 기능은 시각화이며 실제 핏을 보장하지 않는다”고 명시하는 것은, (A) 중심 기능일 수 있음을 시사합니다. citeturn22view0turn4view1

### 2D 랜드마크만으로 가능한 것과 어려운 것

최소 구성에서 2D 포즈 랜드마크로 가능한 것은 **상대적 비율/길이(어깨폭의 픽셀 길이, 상체 길이 등)** 입니다. 하지만 절대 치수로 바꾸려면 스케일(카메라-사람 거리, 카메라 내·외부 파라미터, 혹은 사용자의 키 입력 등)이 필요합니다. citeturn9search0turn24view0

2026년 arXiv의 단안(모노큘러) 신체 측정 실증 연구는 “어깨폭·몸통 높이·다리 길이 같은 선형 치수는 정면 포즈 랜드마크로 계산”할 수 있으나, **둘레(허리/가슴)** 같은 것은 추가 정보가 필요해 “측면 캡처 + 실루엣 마스크”를 결합하는 방식을 사용합니다. 이는 2D 랜드마크 단독으로 (B)를 만족시키기 어려움을 간접적으로 보여줍니다. citeturn9search0turn9search20

### 모바일 앱이 “측정 없이” 근사하는 실전 방식

첫 번째는 **아바타/모델 선택 기반의 근사**입니다. Walmart는 “Choose My Model”에서 키 5’2”–6’0”, XS–XXXL 범위의 다수 모델 중 사용자가 자기와 유사한 모델을 선택해 의류가 어떻게 보일지 확인한다고 설명합니다. 이는 SMPL 같은 정교한 체형 추정 없이도 “그럴듯한 시각화”를 제공하는 제품 전략입니다. citeturn21view1

두 번째는 **실루엣 기반 2-view(정면+측면) 또는 다뷰 재구성**입니다. 스마트폰 기반 신체 치수 측정 연구는 “추가 기준 물체 없이” 두 장의 실루엣에서 측정 지점을 잡고 3D 재구성을 수행하는 접근을 제안합니다. 이는 단안 1-view의 한계를 피해가는 전형적 방향입니다. citeturn9search6turn9search22

세 번째는 **플랫폼 제공 3D 포즈/shape 파라미터 활용**입니다. MediaPipe 계열은 3D 포즈를 위해 GHUM 기반 파이프라인을 사용한다고 설명합니다(이는 SMPL 자체는 아니지만 “통계적 인체 모델 기반”이라는 점에서 정교화 방향입니다). citeturn7search34turn9search7turn9search15

정리하면, “SMPL 없이”도 (A) 시각적 착용 합성은 충분히 가능하지만, (B) 정확한 사이징/치수 추정은 단안 2D 랜드마크만으로는 한계가 커서 실루엣·측면·스케일 캘리브레이션·통계 모델 중 하나를 추가하는 것이 연구·제품 모두에서 반복되는 패턴입니다. citeturn9search0turn9search6turn21view1

## 하이브리드 접근: 3D 렌더에 2D 후처리 결합

실시간 AR(3D)에서 흔히 부딪히는 문제는 “3D 의류는 정확히 추적되고 잘 렌더됐는데도, 최종 카메라 합성에서 **조명/색/노이즈**가 달라서 ‘CG 티’가 나는” 상황입니다. AR 렌더링 문헌은 이를 “visual coherence(시각적 일관성)” 문제로 부르며 조명·기하·센서 노이즈 매칭을 언급합니다. citeturn14search24

### 조명·그림자 신호를 얻는 방법

ARCore는 Environmental HDR 모드가 메인 라이트 방향·강도와 ambient spherical harmonics를 제공하며, 이를 그림자/반사/하이라이트에 활용할 수 있다고 설명합니다. citeturn14search1turn14search9  
가림(occlusion) 측면에서는 ARCore Depth API가 깊이 맵을 제공해 “현실감을 추가”한다고 설명하며, 깊이 맵 기반으로 가상 객체가 실제 물체 뒤에 가려지게 만들 수 있습니다(의류 VTO에선 ‘사람 신체’ depth/occlusion이 더 직접적이지만, 환경 가림까지 확장하려면 depth가 유효합니다). citeturn14search0turn14search4

### 2D 후처리로 “합성 티”를 지우는 기술군

3D 렌더 결과를 카메라 피드에 붙일 때의 핵심은 “경계와 색감”입니다. 전통적인 CG 합성에서 Poisson image editing은 영역을 목적지에 “seamless”하게 섞기 위한 대표적 기법으로 소개됩니다. citeturn8search2turn8search6  
딥러닝 기반으로는 Deep Image Harmonization이 “전경/배경의 외관을 호환되게 조정해 현실적인 합성”을 목표로 하는 end-to-end 접근을 제안합니다. citeturn8search7turn8search18

따라서 하이브리드 파이프라인의 실무형 형태는 다음처럼 구성되는 경우가 많습니다(구체 구현은 제품마다 다르나, 기술 블록은 공통).

1) 빠른 3D overlay(의류 메시+기본 PBR) 생성  
2) 조명 추정 신호(메인 라이트·ambient SH 등)로 1차 일치  
3) 2D 후처리(색/톤/그레인/경계 알파 보정) 또는 학습된 harmonization 네트워크로 최종 합성  
(이 구조적 필요성은 ARCore가 조명 추정의 목적을 “자연스러운 shading/shadow/reflection”으로 설명하는 점과, harmonization/Poisson 계열이 ‘부자연스러운 경계·색 차’를 합성의 핵심 문제로 보는 점에서 뒷받침됩니다.) citeturn14search1turn8search7turn8search2

## 의류 경계의 자연스러운 처리

상용 AR VTON에서 경계(목선/소매/밑단)가 어색해지는 이유는 크게 세 가지입니다.

- **마스크 분해능·정확도 부족**: 손가락·머리카락처럼 얇은 구조가 누락되거나(이진 세그멘테이션의 한계), 경계가 몇 픽셀씩 흔들림. citeturn16view0  
- **마스크 기반 파이프라인의 정보 손실**: 마스크로 인물 영역을 지우는 과정에서 공간/연속성이 깨져, 복잡 장면에서 아티팩트가 커짐. citeturn20view0  
- **시간적 불안정**: 프레임마다 경계가 달라져 “edge shimmer” 발생. citeturn26view0

### 알파 매팅과 경계 전용 시간 안정화

비디오 매팅은 문제를 명시적으로 \(I = \alpha F + (1-\alpha)B\)로 두고 알파를 추정합니다. RVM은 recurrent 구조로 temporal 정보를 활용해 flicker를 줄이고, 실시간 고해상도 속도를 주장합니다. “의류-피부 경계”는 본질적으로 알파 문제에 가깝기 때문에, **세그멘테이션 마스크 → 매팅 알파로의 업그레이드**가 경계 품질을 크게 바꿀 수 있습니다. citeturn26view0

MODNet은 “trimap 없이 실시간 인물 매팅”을 목표로 하는 계열로, trimap-free portrait matting의 실시간성을 강조하는 연구 흐름 속에 위치합니다. citeturn8search8turn8search19

### 마스크 의존을 줄이려는 VTON의 방향

최근 mask-free VTON은 “부정확 마스크가 머리/손 재생 오류와 마스크 누수 아티팩트를 만든다”는 문제를 직접 지적하며, 마스크 의존을 줄여 spatial·lighting 정보를 더 활용하려는 방향을 취합니다. citeturn20view1turn20view0  
BooW-VTON도 in-the-wild(복잡 배경·오클루전)에서 mask 기반 방법이 아티팩트를 만든다는 점을 명시하고, mask-free가 원본 인물 이미지의 공간·조명 정보를 더 활용할 수 있다고 주장합니다. citeturn20view0

### 상용 구현에서 자주 쓰이는 “경계 자연화” 블록

상용 앱이 구체 내부를 공개하지 않더라도, 공개 문헌과 SDK가 제공하는 출력 형태를 기준으로 “경계 자연화”는 대체로 다음 블록의 조합으로 수렴합니다.

- **confidence mask를 알파로 사용 + 에지 주변만 feathering(국소 블렌드)**: MediaPipe가 confidence mask 출력을 제공하는 구조가 이를 직접 지원합니다. citeturn17view0  
- **경계 전용 업샘플/가이드 필터/매팅 네트워크**: RVM이 고해상도 업샘플과 temporal coherence를 동시에 다루는 예입니다. citeturn26view0  
- **색/톤 harmonization**: 경계에서 가장 티 나는 “피부-의류 색/조명 불일치”를 줄이기 위해 harmonization 혹은 Poisson 계열 기법을 결합합니다. citeturn8search7turn8search2

요약하면, 상용 수준 자연스러움은 단일 모델 성능만으로 달성되기보다, **(1) 포즈·추적(프레임 안정화), (2) 파트 수준 분할/오클루전, (3) 의류 변형(2D 워핑 또는 3D 물리), (4) 조명·경계·색의 합성 후처리**가 “동시에” 맞물릴 때 가장 안정적으로 나옵니다. Zero10과 Kivisense가 각각 3D 트래킹·멀티클래스 세그멘테이션·클로스/피직스·3D 렌더를 구성 요소로 언급하고, Google Try-On이 “의류의 접힘/늘어남/드레이프” 같은 뉘앙스를 이해하는 생성 모델을 강조하는 것도, 최종 자연스러움이 단일 단계가 아니라 “파이프라인 전체의 일관성” 문제임을 반영합니다. citeturn6view0turn6view2turn4view1turn13view1
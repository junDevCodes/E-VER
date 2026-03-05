# **웹 기반 3D AR 가상 피팅: 메시 리깅, 키네마틱 리타겟팅 및 실시간 렌더링 아키텍처 연구**

## **1\. 서론 및 시스템 제약 조건 분석**

본 연구는 단일 2D 이미지 기반의 의류를 3D로 변환하여 웹 브라우저 환경에서 30fps 이상의 실시간 AR 가상 피팅(Virtual Try-On)을 구현하기 위한 파이프라인 아키텍처를 분석한다. 현재 제시된 시스템은 Hunyuan3D-2mini-Turbo 모델을 활용하여 약 20만 개(200K)의 폴리곤 면(Faces)을 가진 단일 GLB 메시를 생성하며, 이 메시는 스켈레톤(Skeleton)이나 본(Bone) 계층 구조가 전혀 없는 정적(Static) 형태이다.

서버 하드웨어는 6GB VRAM을 탑재한 RTX 4050 랩탑과 Python 3.10 기반으로 구성되어 있으며, 클라이언트는 WebGL2 및 WebGPU를 지원하는 표준 Chrome 브라우저이다. 이러한 제약 환경에서 200K 폴리곤의 정적 메시를 실시간으로 변형시키고 웹캠 영상 위에 물리적으로 자연스럽게 합성하는 작업은 컴퓨터 비전, 연산 기하학, 그리고 실시간 그래픽스 렌더링의 심도 있는 최적화를 요구한다. 본 보고서는 자동 리깅(Auto-Rigging) 프로토콜, 포즈 기반 의류 변형(Pose-Driven Deformation) 알고리즘, 실시간 렌더링 한계 극복 방안, 그리고 공간적 오클루전(Occlusion) 처리 기법을 종합적으로 평가하고 최적의 파이프라인을 제안한다.

## **2\. 문제 1: 3D 의류 메시의 자동 리깅(Auto-Rigging) 및 위상 최적화**

Hunyuan3D로 생성된 메시는 토폴로지(Topology)가 불규칙하며 관절 부위의 에지 루프(Edge Loop)가 최적화되어 있지 않은 AI 생성 기하학의 전형적인 한계를 지닌다. 이 메시를 인체의 움직임에 맞추어 변형시키기 위해서는 스켈레톤 생성과 스킨 웨이트(Skin Weight) 할당이 필수적이다.

### **2.1. 폴리곤 데시메이션(Decimation) 및 UV 텍스처 보존 연산**

본과 웨이트를 계산하기 전, 20만 개의 면을 가진 메시는 실시간 웹 렌더링 예산을 초과하므로 폴리곤 수의 획기적인 감축이 선행되어야 한다. 일반적인 Blender의 Decimate 모디파이어(Planar Dissolve 등)를 Python bpy 스크립트로 자동화할 경우, 기하학적 형태는 유지할 수 있으나 표면에 매핑된 PBR 텍스처의 UV 좌표가 심각하게 왜곡되거나 파괴되는 치명적인 문제가 발생한다.1

텍스처 왜곡 없이 폴리곤을 감축하기 위한 수학적 대안으로 이차 오차 측정(Quadric Error Metrics, QEM) 기반의 에지 콜랩스(Edge Collapse) 알고리즘이 요구된다. Python 환경에서는 PyMeshLab 라이브러리의 simplification\_quadric\_edge\_collapse\_decimation\_with\_texture 필터가 이를 수행할 수 있다.3 이 알고리즘은 각 정점 주변의 텍스처 좌표(UV) 구배(Gradient)를 평가하여, 기하학적 형태와 UV 매핑의 변형에 페널티 가중치(extratcoordw)를 부여한다.5 서버 측 전처리(Offline) 단계에서 이 스크립트를 적용하여 200K 메시를 15K\~20K 수준으로 감축하면 6GB VRAM 환경에서도 병목 없이 텍스처를 보존하며 연산할 수 있다.

### **2.2. 범용 자동 리깅 솔루션의 한계**

Mixamo나 AccuRIG와 같은 상용 및 범용 자동 리깅 도구들은 A-포즈나 T-포즈를 취한 '인간형(Humanoid)' 토폴로지를 전제로 설계되었다.6 휴리스틱 기반의 템플릿 매칭 알고리즘을 사용하기 때문에, 팔과 몸통이 분리되어 있지 않거나 추상적인 형태를 띠는 헐렁한 의류(치마, 코트 등) 메시에 적용할 경우 관절 위치 추정에 실패하거나 심각한 기하학적 왜곡을 초래한다. 따라서 의류 단일 메시에는 범용 캐릭터 리깅 툴을 직접적으로 적용하는 것이 불가능하다.

### **2.3. 생성형 AI 기반 템플릿 프리(Template-Free) 자동 리깅**

과거의 데이터 기반 리깅 모델인 RigNet은 Graph Neural Network (GNN)의 EdgeConv 레이어를 사용하여 메시 표면의 의미론적(Semantic) 특징을 추출하고 스켈레톤을 예측했다.7 그러나 GNN 구조의 한계로 인해 정점 수가 5,000개를 초과하는 메시에서는 메모리 폭발 현상이 발생하며, AI가 생성한 불규칙한 토폴로지를 처리하는 데 심각한 취약점을 보였다.9

최근(2025년 기준) 공개된 **UniRig**와 **RigAnything**과 같은 자기회귀(Autoregressive) 기반 트랜스포머 모델은 이러한 한계를 근본적으로 해결한다.

* **UniRig:** 인체, 동물, 기하학적 객체를 가리지 않고 단일 프레임워크 내에서 토폴로지적으로 유효한 스켈레톤 트리를 생성한다. 스켈레톤 트리 토큰화(Skeleton Tree Tokenization) 기법과 본-정점 교차 주의(Bone-Point Cross Attention) 메커니즘을 통해 매우 정밀한 스킨 웨이트를 예측한다.11  
* **RigAnything:** 고정된 템플릿 없이 확산 모델(Diffusion)을 결합하여 다음 관절의 위치를 확률적으로 샘플링하며, 추론(Inference) 속도가 형태당 2초 미만으로 매우 빠르다.13

**적용 방안 (Offline vs Runtime):**

이러한 딥러닝 모델들은 브라우저 클라이언트 단에서 WebAssembly로 실시간 구동하는 것이 현재 연산 자원상 불가능하다. 따라서 서버의 RTX 4050 (6GB VRAM)을 활용해 **사전 처리(Offline)** 단계에서 수행되어야 한다. 사용자가 이미지를 업로드하면 메시는 생성 및 데시메이션을 거친 직후, Python 백엔드에서 UniRig 혹은 RigAnything을 통해 자동 리깅되어 스켈레톤 및 skinIndices, skinWeights 속성이 포함된 최종 GLB로 클라이언트에 전달되어야 한다.

### **2.4. 리깅을 배제한 대안적 메시 변형 기법**

스켈레톤 리깅을 피하기 위한 대안으로 블렌드 셰이프(Blend Shapes/Morph Targets)나 케이지/래티스 변형(Cage/Lattice Deformation)이 존재한다. 케이지 변형의 경우, 고해상도 의류 메시를 감싸는 저해상도 제어 망(Cage)을 생성하고, 조화 좌표(Harmonic Coordinates)나 질량 중심 좌표계(Barycentric Coordinates)를 이용해 케이지 정점의 이동이 내부 메시 정점 보간으로 이어지도록 하는 수학적 기법이다.15 Three.js 환경에서 이를 구현하려면 사용자 정의 버텍스 셰이더(Vertex Shader)에 복잡한 가중치 보간 로직을 주입해야 하며, MediaPipe의 포즈 랜드마크를 케이지의 제어점에 일대일로 매핑하는 규칙을 수동으로 정의해야 한다. 이는 LBS (Linear Blend Skinning)보다 런타임 구현의 복잡도를 기하급수적으로 높이므로 프로토타입 단계에서는 권장되지 않는다.

## **3\. 문제 2: 포즈 기반 의류 변형 (Pose-Driven Garment Deformation)**

서버에서 리깅이 완료된 3D 의류(SkinnedMesh)가 브라우저에 로드되면, 웹캠을 통해 추출된 MediaPipe의 33개 랜드마크(World Landmarks)를 기반으로 Three.js의 본(Bone) 객체 회전을 실시간으로 제어해야 한다.

### **3.1. 3D 랜드마크 벡터의 뼈대 회전 변환 (Kinematic Retargeting)**

컴퓨터 비전 모델(MediaPipe)과 3D 그래픽스 엔진(Three.js) 간의 가장 큰 기술적 충돌은 좌표계의 기저(Basis) 차이에서 발생한다. MediaPipe의 pose\_world\_landmarks는 골반 중앙을 원점으로 하는 글로벌 절대 좌표(World Space)를 제공한다.17 반면, Three.js의 스켈레톤 계층 구조에서 각 본(Bone)의 rotation 속성은 부모 본에 대한 **로컬 공간(Local Space)** 기준으로 정의된다.19 부모 본(예: 어깨)이 회전하면 자식 본(예: 팔꿈치)의 월드 축도 통째로 틀어지기 때문에, 랜드마크의 절대 각도를 그대로 본에 대입하면 관절이 꼬이고 메시가 뒤집히는 짐벌 락(Gimbal Lock) 및 오일러 각도 왜곡 현상이 발생한다.19

정확한 리타겟팅(Retargeting)을 위한 수학적 파이프라인은 다음과 같다.

1. **목향 벡터(Directional Vector) 추출:** MediaPipe 랜드마크 데이터를 이용해 대상 뼈대(예: 아래팔)가 향해야 할 월드 공간 상의 방향 벡터 ![][image1]).19  
2. **공간 변환 (Space Conversion):** 이 벡터를 조작하고자 하는 본의 부모 노드(Parent Bone)의 로컬 공간으로 변환해야 한다. Three.js의 parentBone.worldToLocal(vector) 메서드를 사용하거나, 벡터에 부모 본의 월드 매트릭스의 역행렬(Inverse World Matrix)을 곱하여 로컬 벡터 $\\vec{v}\_{local}$을 구한다.19  
3. **바인드 포즈(Bind Pose) 보상:** 모델의 뼈대는 T-포즈 혹은 A-포즈 형태의 초기 '바인드 포즈'를 가진다. 뼈대의 기본 방향 벡터 ![][image2], ![][image3]) 함수를 사용하여 기본 축에서 목표 벡터로 향하는 최소 회전 쿼터니언을 계산한다.19  
4. 이러한 역기구학(IK) 또는 순방향 기구학(FK) 기반의 회전 연산은 계층 구조의 최상단(Root)부터 말단(Extremities)으로 매 프레임 순차적으로 업데이트되어야 한다.

### **3.2. 의류 물리 시뮬레이션 및 실시간 렌더링**

단순한 선형 블렌드 스키닝(LBS)은 관절 꺾임 부위에서 부피 손실(Candy Wrapper 효과)을 유발하며 직물의 펄럭임(Secondary Motion)을 표현하지 못한다. 실시간 의류 시뮬레이션을 위해 세 가지 접근법을 고려할 수 있다.

#### **가. CPU 기반 물리 엔진 (Cannon.js / Ammo.js)**

기존의 JavaScript 기반 물리 엔진들은 단단한 강체(Rigid Body) 충돌에는 유리하지만, 수천 개의 정점과 에지(Spring)로 구성된 의류(Soft Body)를 CPU 메인 스레드에서 연산하는 것은 프레임 드롭을 즉각적으로 유발한다. 200K는 고사하고 데시메이션 된 15K의 정점도 실시간 30fps 내에 제약 조건(Constraints)을 풀기 불가능하다.

#### **나. GPU 기반 XPBD Compute Shader (Three.js WebGPU)**

가장 진보되고 현실적인 대안은 확장 위치 기반 역학(Extended Position-Based Dynamics, XPBD)을 GPU 연산 셰이더(Compute Shader)로 오프로드하는 것이다. XPBD 알고리즘은 PBD의 고질적 문제인 시뮬레이션 타임스텝과 강성(Stiffness) 간의 의존성을 분리하여 현실적인 직물 물성을 보장한다.21 최신 Three.js의 TSL (Three.js Shading Language) 환경에서는 WebGL 대신 **WebGPU**를 타겟으로 하여, 의류 메시의 모든 정점과 에지를 Instanced Array 형태의 GPU 버퍼로 로드할 수 있다.24 연산 셰이더는 병렬 스레드를 통해 정점 간의 거리(스프링) 복원력, 중력, 바람, 그리고 인체 모델(안보이는 구체 형태의 충돌체)과의 충돌을 마이크로초 단위로 계산한다. 이때, 메시의 목이나 어깨 부위 정점은 '고정 가중치(Pinned Weight=1.0)'를 주어 리깅된 SkinnedMesh의 움직임을 따르게 하고, 소매나 밑단 부위는 '시뮬레이션 가중치(Weight=0.0)'를 주어 XPBD 물리 엔진에 전적으로 구동되게 융합하는 하이브리드 방식이 권장된다.24

#### **다. 학습 기반 신경망 의류 시뮬레이션 (Neural Cloth Simulation)**

물리 연산을 우회하기 위해 딥러닝 기반의 의류 시뮬레이션 모델인 GAPS나 DeepDraper를 활용할 수 있다.

* **DeepDraper:** 기하학적 손실과 다중 뷰 인지 손실(Multi-view Perceptual Loss)을 결합하여 인체 포즈와 표준 신체 치수를 기반으로 옷의 주름을 예측하는 다층 퍼셉트론(MLP) 아키텍처이다.25  
* **GAPS (Geometry-Aware, Physics-Based, Self-Supervised):** 헐렁한 의류가 인체 내부로 파고드는 침투(Penetration) 현상을 방지하기 위해 충돌 인지 기하학적 제약을 도입한 모델이다.18

그러나 이러한 신경망 모델은 주로 파라메트릭 인체 모델인 SMPL을 입력값으로 요구하며 18, 프론트엔드(Three.js) 내에서 실시간 구동이 불가능하다. 매 프레임의 관절 데이터를 서버(FastAPI)로 스트리밍하여 6GB VRAM GPU에서 추론을 돌리고, 업데이트된 정점 좌표를 다시 클라이언트로 반환하는 왕복 지연 시간(Round-Trip Latency)은 30fps 타겟을 심각하게 저해하므로 실시간 애플리케이션에는 부적합하다.

## **4\. 문제 3: 실시간 렌더링 및 성능 최적화**

웹 환경에서 30fps를 지속적으로 유지하려면 클라이언트 디바이스의 하드웨어 가속 구조를 정확히 이해해야 한다.

### **4.1. GPU 스키닝(Skinning)과 본(Bone) 수의 한계 파훼법**

일반적인 WebGL 1.0 환경에서 SkinnedMesh 렌더링은 정점 셰이더(Vertex Shader)의 uniform 변수를 통해 본 매트릭스를 전달받는다. 그러나 모바일 및 구형 그래픽 카드에서는 uniform 벡터의 할당 개수 제한(예: 256 vectors)으로 인해 지원 가능한 최대 본의 개수가 50\~60개 이하로 극도로 제한된다.28 자동 리깅된 모델이 이 제한을 초과하면 Three.js는 강제로 CPU 스키닝 폴백(Fallback) 모드로 전환하며 연산량이 폭증하게 된다.28

이를 해결하기 위해 최신 Three.js 환경(WebGL2 지원 시)에서는 본 매트릭스 데이터를 텍스처 형태(boneTexture)로 부호화(Encoding)하여 GPU 메모리에 업로드한다.28 정점 셰이더는 texelFetch 명령어를 통해 부동소수점(Float) 텍스처에서 피부 변형을 위한 역행렬 데이터를 픽셀 단위로 병렬 조회한다.29 따라서 파이프라인 구성 시 브라우저가 명시적으로 WebGL2 또는 WebGPU 컨텍스트를 사용하도록 설정하고, SkinnedMesh 객체가 데이터 텍스처 기반의 스키닝을 활용하는지 검증하는 것이 필수적이다.

### **4.2. LOD(Level of Detail) 및 오토 웨이트 페인팅의 한계**

200K 메시는 GPU 스키닝 연산 과정에서 매 프레임 정점 하나당 최대 4개의 본 가중치 보간 연산(LBS)을 거친다. 성능 한계를 극복하기 위해서는 15K 수준으로의 사전 데시메이션이 절대적이다. 한편, 스킨 웨이트 페인팅 과정에서 관절이 부자연스럽게 찌그러지는 현상(Candy Wrapper)은 선형 블렌딩 자체의 한계이며, 최신의 UniRig 모델이 할당하는 정교한 가중치 교차 주의 메커니즘이 기존의 단순 거리 기반 할당 기법(Heat Diffusion)보다 훨씬 매끄러운 굽힘 결과를 보장한다.11 추가적인 사실감을 원한다면 듀얼 쿼터니언 스키닝(Dual Quaternion Skinning) 커스텀 셰이더를 도입하여 볼륨 유지력을 향상시킬 수 있다.

## **5\. 문제 4: AR 오버레이 통합 및 공간 처리**

가상 피팅의 몰입감은 3D 공간의 카메라와 현실의 웹캠 뷰를 일치시키고, 신체 부위가 옷을 가리는 현상을 논리적으로 구현하는 것에 달려 있다.

### **5.1. 투영 매트릭스(Projection Matrix) 및 카메라 매칭**

사용자의 체형이나 웹캠과의 거리에 맞추어 Three.js의 PerspectiveCamera를 실시간으로 동기화하려면 FOV(Field of View)와 6자유도(6-DoF) 추정이 필요하다. 체스보드를 이용한 고전적 카메라 캘리브레이션 없이 이를 구현하려면 OpenCV의 solvePnP (Perspective-n-Point) 알고리즘을 도입해야 한다. MediaPipe FaceMesh에서 도출되는 고정된 얼굴 랜드마크(예: 양 눈 꼬리, 코끝, 턱 등 6개 점)의 2D 스크린 좌표와 인체 비율에 기반한 가상 3D 랜드마크 좌표를 solvePnP 함수에 입력하면, 현실 세계 웹캠의 이동(Translation) 벡터와 회전(Rotation) 매트릭스를 수학적으로 도출할 수 있다.30 이를 Three.js 카메라 객체의 월드 변환 좌표에 실시간 반영함으로써 가상의 의류 모델이 사용자 움직임의 원근감을 정확히 추종하게 된다.

### **5.2. 세그멘테이션 마스크 기반 실시간 오클루전(Occlusion) 처리**

AR 피팅 시, 사용자의 팔이 몸통 앞으로 넘어올 때 3D 의류가 팔을 뚫고 렌더링되는 시각적 오류가 발생한다. 웹캠 환경에서는 MiDaS, DepthAnything 등 심층 신경망(DNN) 기반의 단안 깊이 추정(Monocular Depth Estimation) 모델을 고려해 볼 수 있으나, 이러한 밀집(Dense) 심도 맵을 프레임마다 서버에서 생성하거나 클라이언트 단에서 무거운 WebGL 추론을 돌리는 것은 30fps 유지를 불가능하게 만든다.

깊이 버퍼(Z-buffer)가 없는 웹캠 환경에서 오클루전을 구현하는 실시간 표준 해법은 MediaPipe Image Segmenter를 활용한 **스텐실 버퍼(Stencil Buffer) 마스킹** 연산이다.31

1. **배경 및 전경 분리:** MediaPipe를 통해 사람 신체의 픽셀 단위 이진 마스크(Binary Mask) 데이터를 도출한다.31 팔과 상체를 정밀하게 나누는 커스텀 세그멘테이션이 이상적이나, 불가피할 경우 전신 마스크 데이터를 활용할 수 있다.  
2. **스텐실 버퍼 기록:** Three.js 렌더링 파이프라인에서 눈에 보이지 않는 평면(Plane)을 카메라와 의류 사이에 배치한다. 세그멘테이션 마스크 텍스처를 이 평면에 적용하고, 사람의 팔(또는 신체 전경)이 있는 픽셀 영역에 대해 색상 버퍼 쓰기는 비활성화한 채 WebGL의 stencilOp(gl.KEEP, gl.REPLACE, gl.REPLACE)를 사용해 스텐실 버퍼에만 특정 값(예: 1)을 기록한다.32  
3. **마스킹 렌더링 차단:** 3D 의류(SkinnedMesh)의 메테리얼에 스텐실 테스트 속성(stencilFunc: NOTEQUAL, stencilRef: 1)을 활성화한다.32 결과적으로 GPU는 신체가 존재하는 픽셀 위치에서는 의류의 렌더링을 하드웨어 레벨에서 폐기(Discard)하게 되며, 완벽한 오클루전 착시가 연출된다.

## **6\. 오픈소스, 상용 SaaS 현황 및 리서치 분석**

프로젝트의 개발 효율성과 아키텍처 선택을 위해 지시된 주요 논문과 프로젝트, 그리고 업계 선도 기업들의 기술 스택을 정량적, 정성적으로 분석하였다.

### **6.1. 오픈소스 프로젝트 및 논문 평가**

| 모델명 및 관련 링크 | Github Stars / 최근 업데이트 | 입력 / 출력 포맷 | 실시간 (Inference) / 브라우저 구동 여부 | 개발 언어 및 활용 방안 |
| :---- | :---- | :---- | :---- | :---- |
| **RigAnything** (SIGGRAPH 2025\) 13 | \~100 / 2025.02 | 입력: GLB/OBJ 출력: Rigged GLB | \~2초 (서버 오프라인 전처리). 브라우저(WASM) 구동 불가 (무거움) | Python (PyTorch). 템플릿 제약이 없어 추상적인 AI 의류 생성물의 자동 리깅에 최적화된 현존 최고 성능 모델. |
| **UniRig** (SIGGRAPH 2025\) 11 | \~1,400 / 2025.04 | 입력: GLB/OBJ 출력: 스켈레톤, 스킨 가중치 | 서버 측 오프라인 처리 요구. 브라우저 단독 실행 불가 | Python. 자기회귀 모델 기반. 방대한 데이터셋 학습으로 위상학적 비정형 메시에 압도적인 리깅 안정성 제공. |
| **GAPS (Neural Draping)** (3DV 2024\) 27 | \~22 / 2024.03 | 입력: SMPL 텐서, 메시 출력: 변형 메시 | 추론 지연 발생. 브라우저 불가 (무거운 Tensorflow/PyTorch) | Python. 의류와 인체 충돌을 막는 수학적 제약식 내장. 실시간 웹 AR에는 부적합. |
| **DeepDraper** (ICCV 2021\) 25 | (비공개 / 폐기) | 입력: 인체 치수, SMPL 출력: 3D 변위 | 모델 최적화 시 초당 다수 프레임 가능하나, WebGL 이식이 난해함 | Python (PyTorch3D 의존성). 다중 뷰 손실을 통한 극사실적 주름 표현 탁월. |

### **6.2. 상용 / SaaS 솔루션의 기술 스택 분석**

**Ready Player Me (RPM):** 글로벌 1위 크로스 게임 아바타 플랫폼인 RPM은 극단적인 클라이언트 성능 최적화 철학을 채택하고 있다. 임의의 형태를 갖는 3D 메시를 동적으로 리깅하지 않고, Unity 및 Unreal Engine과 호환되는 **고정된 Mixamo 기반 Bipedal 스켈레톤 템플릿**을 강제한다.37 생성된 아바타의 다양한 의류와 메시는 드로우 콜(Draw Call)을 줄이기 위해 하나의 거대한 메테리얼로 병합하는 텍스처 아틀라싱(Texture Atlassing) 시스템을 백엔드에서 거친 후 클라이언트에 GLB로 스트리밍된다.38 최적화 면에서는 완벽하나, Hunyuan3D와 같이 예측 불가능한 기하학적 형태를 배출하는 AI 의류의 파이프라인에 이식하기에는 폐쇄적인 구조이다.

**AccuRIG (Reallusion):** 데스크톱 애플리케이션 위주의 고성능 자동 리깅 툴이다. A포즈, T포즈 등 다양한 비율의 인체 및 휴머노이드 메시의 관절을 고도의 휴리스틱 매칭으로 정밀하게 찾아내 스키닝을 자동화한다.6 상용 API 호출을 통해 파이프라인 통합이 가능하지만 40, 근본적으로 '인체' 토폴로지를 요구하기 때문에 속이 빈 단일 셔츠 메시 등에 적용할 경우 실패율이 높고 클라우드 왕복 레이턴시가 발생한다.

**Zepeto / CLO3D:** Zepeto는 Maya 기반의 표준화된 커스텀 뼈대(Bone)와 가이드라인을 제공하여 수동 웨이트 페인팅에 전적으로 의존한다. CLO3D 및 Browzwear는 패션 산업의 정점 솔루션으로, LBS 기반의 게임용 렌더링이 아닌 의류 도안 기반의 물리적 텐션 시뮬레이션을 사용한다.21 수십만 단위의 고밀도 폴리곤을 시뮬레이션한 후, 엔진 이식을 위해 로우폴리로 리토폴로지(Retopology)하고 ノー멀 맵(Normal Map)을 굽는(Bake) 오프라인 렌더링 스택을 사용하므로 실시간 AR 지향 프로토타입에는 적합하지 않다.

## **7\. 실현 가능한 파이프라인 아키텍처 제안**

주어진 제약 조건(RTX 4050 6GB 서버, WebGL 클라이언트 환경, 30fps 구동, AI 생성 메시)을 모두 만족하기 위해 설계된 세 가지 파이프라인 아키텍처를 제안한다.

### **파이프라인 A: 비동기 뉴럴 리깅 및 키네마틱 리타겟팅 파이프라인 (가장 권장됨)**

실시간성 30fps를 확보하기 위해 가장 무거운 연산을 Python 백엔드(전처리)로 넘기고 클라이언트(Runtime)는 선형 대수학(수학적 행렬 연산)과 GPU 하드웨어 가속만을 처리하도록 분리한 구조이다.

* **Offline 단계 (Python 3.10 / Server):**  
  1. Hunyuan3D로 생성된 원본 메시에 대해 **PyMeshLab** Python 스크립트를 호출. QEM (Quadric Edge Collapse) 알고리즘으로 PBR UV를 보존하며 15K 폴리곤으로 데시메이션 수행.  
  2. 경량화된 메시를 **RigAnything** (또는 UniRig) 추론 엔진에 통과시켜 스켈레톤 트리와 LBS 피부 가중치 데이터를 생성하여 최종 GLB 파일에 병합하여 클라이언트에 전송. (예상 소요 시간: 약 3\~5초)  
* **Runtime 단계 (React Three Fiber / Client):**  
  1. GLB를 SkinnedMesh 객체로 로드 (WebGL2 boneTexture 자동 적용 확인).  
  2. **MediaPipe PoseLandmarker**로 웹캠 피드에서 실시간 랜드마크 추출.  
  3. 커스텀 JS 함수를 통해 랜드마크(World) 방향 벡터를 부모 본의 행렬 역산(Inverse)을 통해 로컬 벡터로 변환하고 Quaternion.setFromUnitVectors로 관절을 30fps로 동적 회전.  
  4. MediaPipe Segmentation Mask와 WebGL Stencil Buffer를 활용해 실시간 팔 오클루전 적용.  
* **장단점 및 복잡도:**  
  * **장점:** 서버 부하가 전처리 시에만 발생하며, 브라우저 렌더링 성능이 가장 우수하여 완벽한 30fps 달성 가능.  
  * **단점:** 옷의 물리적 펄럭임이나 자연스러운 주름 변화 등 부차적인 물리 효과 부재.  
  * **구현 복잡도:** 중상 (스켈레톤 키네마틱 수학 연산 구현 난이도 존재).

### **파이프라인 B: 실시간 WebGPU XPBD 물리 시뮬레이션 파이프라인 (물리 사실성 특화)**

스켈레톤 리깅 과정을 전면 배제하고 최신 브라우저 표준인 WebGPU의 컴퓨트 셰이더(Compute Shader) 성능을 극대화하여 옷을 '물리적 천' 자체로 렌더링하는 기법이다.

* **Offline 단계 (Server):**  
  1. PyMeshLab 데시메이션 (15K\~20K).  
  2. 간단한 높이 기반 휴리스틱(Height-heuristic) 알고리즘으로 의류 메시의 윗부분(어깨)은 1.0, 아랫부분은 0.0의 버텍스 웨이트 마스크(Vertex Paint Factor)를 적용하여 저장.  
* **Runtime 단계 (Three.js WebGPU / Client):**  
  1. MediaPipe는 전체 포즈가 아닌 어깨와 몸통의 좌표만을 추적.  
  2. Three.js에서 눈에 보이지 않는 3D 충돌 구체(Collision Spheres)들을 몸통 좌표에 위치시킴.  
  3. TSL 기반 **XPBD Compute Shader**가 초당 수천 번의 병렬 연산을 수행. 1.0의 웨이트를 가진 어깨 정점은 MediaPipe 좌표를 강제 추종(Pinned)하고, 나머지 0.0 정점들은 중력과 스프링 장력, 인체 구체와의 충돌을 계산하며 실시간으로 펄럭임.  
* **장단점 및 복잡도:**  
  * **장점:** 인공지능이 생성한 기괴한 메시 형태에서도 리깅 실패 위험이 제로이며, 옷의 펄럭임이 극도로 사실적.  
  * **단점:** WebGPU가 지원되지 않는 하위 브라우저(예: 구형 모바일 기기) 구동 불가, 모바일 배터리 발열 증가.  
  * **구현 복잡도:** 극상 (Three.js WebGPU 및 연산 셰이더 프로그래밍, 물리 역학 지식 요구).

### **파이프라인 C: 백엔드 스트리밍 방식의 신경망 렌더링 대행 파이프라인**

클라이언트의 렌더링 부하를 줄이기 위해 서버의 6GB VRAM 자원을 지속적으로 혹사하는 방식이다.

* **Offline 단계 (Server):** 메시 최적화 (데시메이션).  
* **Runtime 단계 (Hybrid):**  
  1. 클라이언트는 웹캠의 MediaPipe 포즈 좌표 스트림만을 WebSocket으로 30fps로 서버에 지속 전송.  
  2. FastAPI 서버 내부에서 **DeepDraper**와 같은 인퍼런스 엔진이 실시간으로 메시 변형(Morph Target)이나 정점 오프셋(Vertex Offsets)을 연산하여 다시 클라이언트로 브로드캐스트.  
  3. 클라이언트의 Three.js는 BufferGeometry.attributes.position 버퍼만 단순히 갱신하여 그리기 수행.  
* **장단점 및 복잡도:**  
  * **장점:** 복잡한 브라우저 단의 로직 개발 없이 딥러닝 논문의 기술력을 그대로 사용 가능. 의류와 인체 충돌 제어를 가장 수학적으로 완벽하게 방어 가능.  
  * **단점:** 네트워크 레이턴시가 발생하므로 30fps 보장이 물리적으로 불투명함. 6GB VRAM 환경에서 다수 접속자 처리 불가.  
  * **구현 복잡도:** 중 (서버 인프라 비용만 높음).

## **8\. 결론**

사용자 이미지를 기반으로 확산 모델(Hunyuan3D)이 생성한 200K 고해상도 비정형 단일 메시를 웹 환경에서 실시간 30fps로 렌더링 및 가상 피팅하기 위한 최적의 접근법은 명확하다. 단순히 Three.js 렌더링에 데이터를 주입하는 것을 넘어서, 서버 측 사전 연산과 브라우저 측 GPU 자원 가속 간의 정교한 분배가 필요하다.

결과적으로, 서버 백엔드에서는 PyMeshLab의 QEM 알고리즘을 활용하여 텍스처 맵을 보존하면서 폴리곤 수를 15,000개 수준으로 제한해야 한다. 이어 범용 템플릿의 한계에 부딪히지 않는 최신 템플릿 프리 자기회귀(Autoregressive) 생성 모델인 RigAnything을 도입하여 자동 스켈레톤 생성 및 스키닝 웨이트 계산을 오프라인으로 3\~5초 내에 끝마치는 것이 6GB VRAM 제약을 우회하는 현실적 타협점이다.

클라이언트 런타임에서는 생성된 GLB의 SkinnedMesh 계층 구조를 역산하여 MediaPipe의 절대 좌표 공간(World Space)을 국소 공간(Local Space)의 방향 벡터 및 사원수(Quaternion) 회전으로 변환하는 리타겟팅 수학이 요구된다. 또한 AR 몰입도를 극대화하기 위한 심도 인지는 무거운 깊이 추정 신경망을 대체하여 MediaPipe Image Segmenter의 이진화 데이터와 WebGL Stencil Buffer 마스킹 명령을 결합함으로써, 연산 부하 없이 완벽한 팔 오클루전 처리가 가능할 것으로 분석된다. 해당 파이프라인(A 제안)은 30fps의 구동 요건과 사용자 편의를 위한 완전 자동화 요건을 모두 가장 안정적으로 충족시키는 아키텍처로 판단된다.

#### **참고 자료**

1. How to decimate mesh model while maintaining the texture? : r/photogrammetry \- Reddit, 3월 5, 2026에 액세스, [https://www.reddit.com/r/photogrammetry/comments/1eqjtwd/how\_to\_decimate\_mesh\_model\_while\_maintaining\_the/](https://www.reddit.com/r/photogrammetry/comments/1eqjtwd/how_to_decimate_mesh_model_while_maintaining_the/)  
2. How to automate this process (SVG to mesh \> planar decimation \> solidify \> collapse decimation) to 300 files? \- Blender Stack Exchange, 3월 5, 2026에 액세스, [https://blender.stackexchange.com/questions/95686/how-to-automate-this-process-svg-to-mesh-planar-decimation-solidify-colla](https://blender.stackexchange.com/questions/95686/how-to-automate-this-process-svg-to-mesh-planar-decimation-solidify-colla)  
3. Steps to create textured mesh from point cloud using Meshlab · GitHub, 3월 5, 2026에 액세스, [https://gist.github.com/shubhamwagh/0dc3b8173f662d39d4bf6f53d0f4d66b?permalink\_comment\_id=4857059](https://gist.github.com/shubhamwagh/0dc3b8173f662d39d4bf6f53d0f4d66b?permalink_comment_id=4857059)  
4. List of Filters — PyMeshLab documentation \- Read the Docs, 3월 5, 2026에 액세스, [https://pymeshlab.readthedocs.io/en/0.1.8/filter\_list.html](https://pymeshlab.readthedocs.io/en/0.1.8/filter_list.html)  
5. MeshLabServer \- Simplification : Quadric Edge Collapse Decimation (WITH TEXTURE) Failure \- Stack Overflow, 3월 5, 2026에 액세스, [https://stackoverflow.com/questions/60169729/meshlabserver-simplification-quadric-edge-collapse-decimation-with-texture](https://stackoverflow.com/questions/60169729/meshlabserver-simplification-quadric-edge-collapse-decimation-with-texture)  
6. Free Auto Rig for any 3D Character | AccuRIG \- ActorCore \- Reallusion, 3월 5, 2026에 액세스, [https://actorcore.reallusion.com/auto-rig](https://actorcore.reallusion.com/auto-rig)  
7. RigNet: Neural Rigging for Articulated Characters \- Zhan Xu, 3월 5, 2026에 액세스, [https://zhan-xu.github.io/rig-net/](https://zhan-xu.github.io/rig-net/)  
8. RigNet: Neural Rigging for Articulated Characters \- Yang Zhou, 3월 5, 2026에 액세스, [https://yzhou359.github.io/images/rignet.pdf](https://yzhou359.github.io/images/rignet.pdf)  
9. HumanRig: Learning Automatic Rigging for Humanoid Character in a Large Scale Dataset, 3월 5, 2026에 액세스, [https://cvpr.thecvf.com/virtual/2025/poster/33466](https://cvpr.thecvf.com/virtual/2025/poster/33466)  
10. HumanRig: Learning Automatic Rigging for Humanoid Character in a Large Scale Dataset, 3월 5, 2026에 액세스, [https://arxiv.org/html/2412.02317v1](https://arxiv.org/html/2412.02317v1)  
11. Diverse Skeleton Rigging with Unirig, 3월 5, 2026에 액세스, [https://zjp-shadow.github.io/works/UniRig/](https://zjp-shadow.github.io/works/UniRig/)  
12. VAST-AI-Research/UniRig: \[SIGGRAPH 2025\] One Model to Rig Them All \- GitHub, 3월 5, 2026에 액세스, [https://github.com/VAST-AI-Research/UniRig](https://github.com/VAST-AI-Research/UniRig)  
13. RigAnything: Template-Free Autoregressive Rigging for Diverse 3D Assets | Request PDF, 3월 5, 2026에 액세스, [https://www.researchgate.net/publication/394036203\_RigAnything\_Template-Free\_Autoregressive\_Rigging\_for\_Diverse\_3D\_Assets](https://www.researchgate.net/publication/394036203_RigAnything_Template-Free_Autoregressive_Rigging_for_Diverse_3D_Assets)  
14. RigAnything: Template-Free Autoregressive Rigging for Diverse 3D Assets \- arXiv, 3월 5, 2026에 액세스, [https://arxiv.org/html/2502.09615v1](https://arxiv.org/html/2502.09615v1)  
15. A Survey on Cage‐based Deformation of 3D Models, 3월 5, 2026에 액세스, [https://www.inf.usi.ch/hormann/papers/Stroter.2024.ASO.pdf](https://www.inf.usi.ch/hormann/papers/Stroter.2024.ASO.pdf)  
16. Three.js \+ trueform: Real-time mesh booleans, registration, slicer, and more \- Showcase, 3월 5, 2026에 액세스, [https://discourse.threejs.org/t/three-js-trueform-real-time-mesh-booleans-registration-slicer-and-more/89686](https://discourse.threejs.org/t/three-js-trueform-real-time-mesh-booleans-registration-slicer-and-more/89686)  
17. Pose landmark detection guide | Google AI Edge, 3월 5, 2026에 액세스, [https://ai.google.dev/edge/mediapipe/solutions/vision/pose\_landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker)  
18. GAPS: Geometry-Aware, Physics-Based, Self-Supervised Neural Garment Draping \- arXiv, 3월 5, 2026에 액세스, [https://arxiv.org/html/2312.01490v2](https://arxiv.org/html/2312.01490v2)  
19. How to retarget 3D pose landmarks (points in 3d space) onto a rigged humanoid model in Three.js? \- Stack Overflow, 3월 5, 2026에 액세스, [https://stackoverflow.com/questions/79329474/how-to-retarget-3d-pose-landmarks-points-in-3d-space-onto-a-rigged-humanoid-mo](https://stackoverflow.com/questions/79329474/how-to-retarget-3d-pose-landmarks-points-in-3d-space-onto-a-rigged-humanoid-mo)  
20. Vector3 rotation influenced by parent of parent \- Questions \- three.js forum, 3월 5, 2026에 액세스, [https://discourse.threejs.org/t/vector3-rotation-influenced-by-parent-of-parent/66389](https://discourse.threejs.org/t/vector3-rotation-influenced-by-parent-of-parent/66389)  
21. Chaos Cloth Demystified \- A zero to hero guide to Chaos Cloth \- Epic Games Developers, 3월 5, 2026에 액세스, [https://dev.epicgames.com/community/learning/tutorials/MZeq/unreal-engine-fortnite-chaos-cloth-demystified-a-zero-to-hero-guide-to-chaos-cloth](https://dev.epicgames.com/community/learning/tutorials/MZeq/unreal-engine-fortnite-chaos-cloth-demystified-a-zero-to-hero-guide-to-chaos-cloth)  
22. Miles Macklin, 3월 5, 2026에 액세스, [http://mmacklin.com/](http://mmacklin.com/)  
23. ccincotti3/webgpu\_cloth\_simulator: WebGPU XPBD Cloth Simulator Project to accompany guides on www.carmencincotti.com \- GitHub, 3월 5, 2026에 액세스, [https://github.com/ccincotti3/webgpu\_cloth\_simulator](https://github.com/ccincotti3/webgpu_cloth_simulator)  
24. Simple Cloth Simulation with Three.Js and Compute Shaders on skeletal animated meshes | by Bandinopla | Feb, 2026 | Medium, 3월 5, 2026에 액세스, [https://medium.com/@pablobandinopla/simple-cloth-simulation-with-three-js-and-compute-shaders-on-skeletal-animated-meshes-acb679a70d9f](https://medium.com/@pablobandinopla/simple-cloth-simulation-with-three-js-and-compute-shaders-on-skeletal-animated-meshes-acb679a70d9f)  
25. DeepDraper: Fast and Accurate 3D Garment Draping over a 3D ..., 3월 5, 2026에 액세스, [https://montrealrobotics.ca/diff3d/assets/pdf/papers/00.pdf](https://montrealrobotics.ca/diff3d/assets/pdf/papers/00.pdf)  
26. DeepDraper: Fast and Accurate 3D Garment Draping Over a 3D Human Body \- CVF Open Access, 3월 5, 2026에 액세스, [https://openaccess.thecvf.com/content/ICCV2021W/Diff3D/papers/Tiwari\_DeepDraper\_Fast\_and\_Accurate\_3D\_Garment\_Draping\_Over\_a\_3D\_ICCVW\_2021\_paper.pdf](https://openaccess.thecvf.com/content/ICCV2021W/Diff3D/papers/Tiwari_DeepDraper_Fast_and_Accurate_3D_Garment_Draping_Over_a_3D_ICCVW_2021_paper.pdf)  
27. This repo is official implementation of GAPS: Geometry-Aware, Physics-Based, Self-Supervised Neural Garment Draping, 3DV 2024 \- GitHub, 3월 5, 2026에 액세스, [https://github.com/Simonhfls/GAPS](https://github.com/Simonhfls/GAPS)  
28. Is GPU skinning depreciated? \- Questions \- three.js forum, 3월 5, 2026에 액세스, [https://discourse.threejs.org/t/is-gpu-skinning-depreciated/86826](https://discourse.threejs.org/t/is-gpu-skinning-depreciated/86826)  
29. WebGL2 Skinning, 3월 5, 2026에 액세스, [https://webgl2fundamentals.org/webgl/lessons/webgl-skinning.html](https://webgl2fundamentals.org/webgl/lessons/webgl-skinning.html)  
30. Head Pose Estimation with MediaPipe and OpenCV in Javascript | by Susanne Thierfelder, 3월 5, 2026에 액세스, [https://medium.com/@susanne.thierfelder/head-pose-estimation-with-mediapipe-and-opencv-in-javascript-c87980df3acb](https://medium.com/@susanne.thierfelder/head-pose-estimation-with-mediapipe-and-opencv-in-javascript-c87980df3acb)  
31. Real-Time Virtual Background in the Browser (MediaPipe Selfie ..., 3월 5, 2026에 액세스, [https://medium.com/call-center-studio/real-time-virtual-background-in-the-browser-mediapipe-selfie-segmentation-canvas-c79f19fb7af4](https://medium.com/call-center-studio/real-time-virtual-background-in-the-browser-mediapipe-selfie-segmentation-canvas-c79f19fb7af4)  
32. Three.js usage with stencil buffer \- webgl \- Stack Overflow, 3월 5, 2026에 액세스, [https://stackoverflow.com/questions/35023275/three-js-usage-with-stencil-buffer](https://stackoverflow.com/questions/35023275/three-js-usage-with-stencil-buffer)  
33. mediapipe/docs/solutions/pose.md at master \- GitHub, 3월 5, 2026에 액세스, [https://github.com/google-ai-edge/mediapipe/blob/master/docs/solutions/pose.md](https://github.com/google-ai-edge/mediapipe/blob/master/docs/solutions/pose.md)  
34. Image segmentation guide | Google AI Edge, 3월 5, 2026에 액세스, [https://ai.google.dev/edge/mediapipe/solutions/vision/image\_segmenter](https://ai.google.dev/edge/mediapipe/solutions/vision/image_segmenter)  
35. RigAnything: Template‑Free Autoregressive Rigging for Diverse 3D Assets (SIGGRAPH TOG 2025\) \- GitHub, 3월 5, 2026에 액세스, [https://github.com/Isabella98Liu/RigAnything](https://github.com/Isabella98Liu/RigAnything)  
36. GAPS: Geometry-Aware, Physics-Based, Self-Supervised Neural Garment Draping, 3월 5, 2026에 액세스, [https://ieeexplore.ieee.org/document/10550778/](https://ieeexplore.ieee.org/document/10550778/)  
37. How Ready Player Me works, 3월 5, 2026에 액세스, [https://docs.readyplayer.me/ready-player-me/what-is-ready-player-me](https://docs.readyplayer.me/ready-player-me/what-is-ready-player-me)  
38. Full-body avatars \- Ready Player Me, 3월 5, 2026에 액세스, [https://docs.readyplayer.me/ready-player-me/api-reference/avatars/full-body-avatars](https://docs.readyplayer.me/ready-player-me/api-reference/avatars/full-body-avatars)  
39. Fullbody Outfits | Ready Player Me, 3월 5, 2026에 액세스, [https://docs.readyplayer.me/ready-player-me/customizing-guides/create-custom-assets/create-custom-outfits](https://docs.readyplayer.me/ready-player-me/customizing-guides/create-custom-assets/create-custom-outfits)  
40. AccuRig API? \- Reallusion Forum, 3월 5, 2026에 액세스, [https://forum.reallusion.com/541705/AccuRig-API](https://forum.reallusion.com/541705/AccuRig-API)

[image1]: <data:image/png;base64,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>

[image2]: <data:image/png;base64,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>

[image3]: <data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACcAAAAXCAYAAACI2VaYAAABr0lEQVR4Xu2UPyiFURjGX2EQ+Zfyd5LJKiaDQbKwWFgsBgaTkpjuYpGJTWQSykjJdMuilFIsSiGllJRiUXge7zn3e7/jclM3N/U99et+7/Oe+37nnO89RyRRokSJEiXKpT4wBiqNN+soqKrAPXgHF84rcTEpqG7c76PEJxPGf65a0A/KRCdybnKd4MU9p0Tzd5ls/nQkWnsnTHilwCvoNt4kODbxG1gycT7F2r2h6ZUWnUiN8fbAvIm5ukET50sV4Ao0B35GfPF44O2Lfm6Kf0yLFvIqBQPgEDQan6K/AeYCfwGMgDpQ7DwueCYzIoueJD65FdGXe/HPdte6wLpEY27BpnvmQfI+F80FTYh+OqoFXIJ6F6flh12jeDD81cEiDfH057bbXeM4XjdeD6IvHJbsjc3xvkW4yKkgl1PVoAc0BT7Fw2IVFmTMHl2Vr+1RLvGG5yTtwQtr/0rcIV4hLL7ovOcoLW3gQHRneZo7TI4XPL/KtUR9yQufNVmrVXSn+fztac0lTmZZol4aBbtgG0z7QVCR6N24Bs5Au/O3wCk4Ee1nHqIh0XpcOJ//jz4AxwFXm7LpxtMAAAAASUVORK5CYII=>
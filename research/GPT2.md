# TRELLIS.2 Colab GLB “먼지(Dust)” 문제 심층 리서치

## 문제 재정의와 관찰된 증상

제공하신 로그를 기준으로 보면, **3-stage diffusion 및 sparse voxel 구조 자체는 정상**(연결성/NaN/Depth ratio 등)인데, 최종 GLB에서 “먼지/알록달록 파편”처럼 보이는 현상은 **‘mesh extraction(표면 삼각화)’ 단계에서 삼각형이 극단적으로 적게 생성되거나(예: 463K voxels → 45K faces), 생성된 삼각형들이 과도하게 분절(connected components 수천 개)되는 상황**으로 해석됩니다.

여기서 중요한 코드 사실 하나를 먼저 정리합니다.

* `o_voxel.postprocess.to_glb()`는 “메시를 **추출**(meshing)하는 함수”가 아니라, **이미 추출된 mesh(verts/faces)** 에 대해  
  **(1) 클리닝/단순화, (2) (옵션) 리메시, (3) UV 언랩, (4) 텍스처 베이킹(속성 샘플링), (5) GLB 생성**을 수행하는 “후처리 + 베이킹 + 익스포트” 함수입니다. citeturn7search11turn30view0turn30view2turn30view3

즉, 질문에서 “경로 A — to_glb 내부에서 flexible_dual_grid_to_mesh 호출”로 서술하신 부분은 **upstream 코드 기준으로는 호출 위치가 다릅니다**. `flexible_dual_grid_to_mesh`는 `to_glb()`가 아니라, **Shape VAE decoder 단계에서 호출되어 mesh(verts/faces)를 처음 만들어내는 함수**입니다. citeturn32view1turn32view2

이 구분이 Q1~Q4 전체를 푸는 열쇠입니다.

## upstream 파이프라인 분해

### mesh extraction이 실제로 일어나는 위치

TRELLIS.2 shape decoder(`FlexiDualGridVaeDecoder`)는 내부에서 다음을 수행합니다.

- voxel 단위 shape 출력 `h.feats[..., 0:3]` → dual vertex offset(시그모이드 + margin)으로 변환  
- `h.feats[..., 3:6]` → `intersected` boolean(3축 교차 플래그) 생성  
- `h.feats[..., 6:7]` → `quad_lerp` (softplus) 생성  
- 그리고 **`flexible_dual_grid_to_mesh(v.coords[:,1:], v.feats, i.feats, q.feats, grid_size=self.resolution, aabb=...)`로 최종 mesh verts/faces 생성** citeturn32view1turn32view2

즉, 질문에서 말한 “dual contouring(또는 FDG) 기반 mesh extraction 결과가 dust”라면, 가장 먼저 의심해야 하는 지점은 **`flexible_dual_grid_to_mesh`의 quad(면) 생성 로직**입니다.

### to_glb가 실제로 하는 일: UV + 베이킹 + GLB

`o_voxel.postprocess.to_glb()`는 입력으로 아래를 받습니다.

- `vertices (N,3)`, `faces (M,3)` : mesh geometry  
- `attr_volume (L,C)`, `coords (L,3)`, `attr_layout (dict of slice)` : sparse voxel attribute volume과 레이아웃  
- `aabb`, `voxel_size` 또는 `grid_size`  
그리고 내부에서 **UV 언랩 + UV 공간 rasterize + 3D 위치(표면 점)→ voxel attr volume에서 trilinear 샘플링 + PBR 텍스처 생성**을 합니다. citeturn7search11turn30view0turn30view2turn30view3

핵심만 뽑으면:

- `nvdiffrast`로 UV space에 rasterize citeturn30view0turn30view1  
- raster 결과에서 texel별 3D position을 얻고, (단순화/리메시로 인한 오차 보정 목적의) 원본 mesh로 다시 투영한 뒤 citeturn30view1turn30view2  
- `flex_gemm.ops.grid_sample.grid_sample_3d`로 `attr_volume`에서 **trilinear interpolation** 수행 citeturn30view2  
- `attr_layout`에 따라 `base_color`, `metallic`, `roughness`, `alpha`를 슬라이스로 뽑아 0~255 텍스처로 변환하고(inpaint 포함), `trimesh`의 PBRMaterial로 묶음 citeturn30view2turn30view3

따라서 “GLB가 먼지처럼 보인다”가 **정말 to_glb 때문인지** 구분하려면, 먼저 **shape decoder가 만든 verts/faces 자체가 이미 dust인지**(즉, faces가 극단적으로 적고, 컴포넌트가 수천 개인지)를 확인하는 것이 upstream 관점에서 가장 정확합니다. citeturn32view2turn13view0turn13view2

## flexible_dual_grid_to_mesh와 “먼지”가 생기는 메커니즘

아래는 `o_voxel.convert.flexible_dual_grid_to_mesh`의 핵심 흐름입니다(코드 그대로 요약).

- `coords`(활성 voxel 좌표, N개)를 **CUDA hashmap에 삽입** (capacity = 2*N) citeturn13view0  
- 각 voxel의 `intersected_flag`(N×3 boolean)에서 True인 “교차 edge”만 골라, 그 edge를 둘러싼 **4개 이웃 voxel 좌표(quad의 4 꼭짓점 voxel)를 구성** citeturn13view0turn12view3  
- 그 4개 좌표를 hashmap lookup 하여 **4개 모두가 활성 voxel일 때만 quad로 인정**하고, 그 quad를 두 삼각형으로 split하여 faces를 생성 citeturn13view0turn13view1turn13view2

여기서 dust를 만드는 “가장 직접적인 조건”은 다음입니다.

- `connected_voxel_indices = hashmap_lookup(...)` 결과에서  
  `connected_voxel_valid = (indices != 0xffffffff).all(dim=1)`로 **4개 중 하나라도 lookup 실패하면 quad를 통째로 버립니다**. citeturn13view0turn13view1  
- 따라서 lookup 실패율이 조금만 높아도(예: 4개 중 하나라도 못 찾는 비율), quad가 대량으로 탈락하고 faces가 급감 → **“파편 같은 매우 희박한 삼각형”**이 남습니다. citeturn13view0turn13view1

### Q1에 대한 “코드 기반” 답변

#### GitHub issues에 동일 증상 보고가 있는가?

2026-03-11 기준으로, 공개된 `microsoft/TRELLIS.2` 이슈에서 **“flexible_dual_grid_to_mesh가 faces를 극단적으로 적게 뽑아 dust가 된다”**를 정확히 동일한 키워드/수치로 명시한 케이스는 쉽게 확인되지 않습니다(검색으로는 직접 매칭이 약함). 대신 “mesh가 아니라 point cloud/voxel 샘플처럼 보인다”는 유형의 보고(#99)는 존재합니다. citeturn19view0  

이건 동일 원인이라고 단정할 수는 없지만, “메시화 단계가 정상적으로 완주하지 않거나, 결과가 mesh로 보이지 않는다”는 점에서 **증상 범주가 인접**합니다. citeturn19view0

#### Colab A100(sm_80, CUDA 12.4)에서 인접 voxel을 못 찾는 원인 후보

upstream README/모델 카드에서 TRELLIS.2는 **A100/H100에서 검증**, **CUDA Toolkit 12.4 권장**이라고 명시합니다. 사용하신 Colab A100 + CUDA 12.4 조합 자체는 “공식적으로 목표로 삼는 조합”에 가깝습니다. citeturn14search0turn15search2  

따라서 “A100이라서 원천적으로 안 된다”보다는 아래 같은 **구현-조건 불일치**가 더 설득력 있는 가설입니다(가설임을 명시합니다).

- **가설 A: CUDA hashmap 구현이 특정 capacity 조건(예: power-of-two, 최소 여유율 등)을 암묵적으로 가정**하는데, 현재 Python 래퍼가 `capacity = 2*N`로 고정되어 있어 특정 N에서 충돌/삽입 실패가 급증 → lookup 실패율 증가 → quad 대량 탈락 → dust  
  - 근거: 실제 코드가 capacity를 2*N으로 두고, 실패한 lookup을 `0xffffffff`로 처리한 뒤 4개 중 하나라도 실패하면 quad를 버리는 구조이기 때문에, “hashmap 쪽 작은 실패율”이 “면 생성의 대형 실패”로 증폭될 수 있습니다. citeturn13view0turn13view1  

- **가설 B: 경계(out-of-range) 이웃이 많아 quad가 구조적으로 탈락**  
  - 이웃 voxel은 `coords + {0,1} offset`으로 생성되므로, `coords`가 경계에 몰려 있으면 이웃 일부가 grid 밖이 됩니다. 그러면 lookup은 실패하고 quad가 버려집니다. citeturn12view3turn13view0  
  - 다만, 제공하신 “내부 연결성 OK”와 “MC로는 형태가 선명”을 고려하면, 이것만으로 face/vert ratio가 0.096까지 붕괴하는 수준인지 여부는 추가 검증이 필요합니다(가능성은 있으나 단독 원인으로는 약함).

- **가설 C: `intersected_flag` 자체가 희박/불안정**해서 quad 후보(M)가 작다  
  - quad는 `edge_neighbor_voxel[intersected_flag]`에서 생성되므로, intersected가 True인 위치가 작으면 원천적으로 faces가 적습니다. citeturn13view0turn32view2  
  - 하지만 질문에서 “voxel 구조는 잘 연결되어 있고 MC는 형태가 좋다”고 하신 맥락에선, 원인 우선순위는 hashmap/lookup 쪽이 더 높아 보입니다(이 역시 가설).

#### 1024³에 specific한 크기 제한이 있는가?

`_init_hashmap()`은 `VOL = grid_size[0]*grid_size[1]*grid_size[2]`가 `2^32`보다 작으면 uint32 key를 쓰고, 아니면 uint64로 바꾸는 단순 분기입니다. 1024³(≈1.07e9)은 `2^32`보다 작으므로 **1024³에 특화된 하드 리미트는 코드 상 보이지 않습니다.** citeturn12view0turn11view1  

다만, `grid_size`가 int32 텐서일 때 `VOL` 계산이 **signed int32 overflow**를 일으킬 수 있는 구간(예: 2048³=2^33)은 잠재적 위험 구간입니다(이 경우 실제 볼륨은 2^32를 넘어 uint64여야 하는데, overflow가 나면 잘못된 분기를 탈 수 있음). 이건 1024³에서는 해당되지 않지만, “해상도 증가” 실험을 할 때 주의 포인트입니다. citeturn12view0turn12view4

## attrs/layout이 RGB인가 latent인가

### layout의 의미

`MeshWithVoxel`은 `layout: Dict[str, slice]`를 가지고 있고, `query_attrs()`/`query_vertex_attrs()`는 **이 layout을 이용해 attrs의 특정 채널 슬라이스를 꺼내는 API**를 제공합니다. 즉, `layout`은 “attrs의 채널 의미를 정의하는 딕셔너리”입니다. citeturn5view0

또한 `to_glb` 함수 시그니처/주석에서 `attr_volume: (L,C)` “features”, `coords: (L,3)` “voxel coords”, `attr_layout: dict of slice”라고 직접 설명합니다. citeturn7search11turn14search2

### attrs가 직접 PBR 값인지 여부

`to_glb`는 베이킹 단계에서 `attrs = grid_sample_3d(attr_volume, coords, grid=..., mode='trilinear')`로 샘플링한 뒤, 곧바로

- `base_color = clip(attrs[..., attr_layout['base_color']] * 255)`
- `metallic = clip(attrs[..., attr_layout['metallic']] * 255)`
- `roughness = clip(attrs[..., attr_layout['roughness']] * 255)`
- `alpha = clip(attrs[..., attr_layout['alpha']] * 255)`

처럼 **0~1 범위의 채널을 0~255 텍스처로 변환**합니다. citeturn30view2turn30view3  

이 로직은 attrs를 “latent feature”로 취급하지 않고, **즉시 PBR 텍스처 채널로 취급**한다는 강한 증거입니다. 즉, upstream 기준으로 `attrs/layout`는 (적어도 `to_glb`가 기대하는 의미에서) **direct PBR parameter volume (base color/metallic/roughness/alpha)** 입니다. citeturn30view2turn30view3  

이 해석은 TRELLIS.2 모델 카드/프로젝트 페이지가 “PBR 속성(베이스 컬러, 메탈릭, 러프니스, 오파시티/알파)” 지원을 명시하는 것과도 일치합니다. citeturn15search2turn33search2

### “confetti vertex color”의 가장 그럴듯한 원인

사용자 우회 경로 B에서 “cKDTree로 nearest voxel attr 매핑을 했더니 confetti” 현상은 upstream 설계와 비교하면 자연스럽습니다.

- upstream은 texel(또는 surface point)에서 attribute를 얻을 때 **trilinear interpolation**을 씁니다. 즉, voxel attr은 “표면에서 연속적으로 샘플링”되는 전제입니다. citeturn30view2  
- 반면 nearest-voxel 매핑은 **표면을 지나는 샘플이 voxel 경계에서 갑자기 다른 voxel로 점프**하므로, 고주파 “색종이(confetti)” 패턴이 생기기 쉽습니다(특히 voxel 해상도가 높고, shell이 얇으면 더 심해짐). 이 차이는 upstream의 샘플링 코드가 직접 보여줍니다. citeturn30view2turn30view3  

결론적으로 Q2의 “latent feature인가?”에 대해서는, **`to_glb`가 기대하는 `attrs`는 latent가 아니라 PBR 채널(0~1)** 이고, confetti는 주로 “nearest 매핑 방식 때문”일 가능성이 큽니다. citeturn30view2turn30view3

## Python marching cubes mesh에 upstream texture baking을 연결할 수 있는가

### 결론부터: 가능성이 높다

`o_voxel.postprocess.to_glb()`는 애초에 입력으로 **임의의 vertices/faces**를 받고, 별도의 `attr_volume/coords/layout`로부터 텍스처를 샘플링해 GLB를 만듭니다. 즉, meshing과 baking이 “함수 내부에서 완전히 분리된 파이프라인”이라기보다, **to_glb 자체가 ‘mesh + volume attrs → UV + bake → GLB’ API**로 설계돼 있습니다. citeturn7search11turn30view2turn30view3  

따라서 경로 B의 marching cubes 결과물(verts/faces)을 다음 조건만 만족시키면, upstream 베이킹을 그대로 재사용할 수 있습니다.

- MC mesh의 좌표계가 `aabb`와 일치(보통 [-0.5,0.5]^3)  
- `voxel_size` 또는 `grid_size`가 attr_volume/coords가 생성된 그리드와 일치  
- `coords/attr_volume/layout`가 TRELLIS.2가 만든 것과 동일(또는 적절히 호환)

`to_glb`는 내부에서 UV 언랩과 nvdiffrast rasterization, `grid_sample_3d` 기반 속성 샘플링을 수행하므로, 사용자가 별도로 “베이킹 네트워크” 같은 것을 붙일 필요는 없게 됩니다. citeturn30view0turn30view2turn30view3

### 왜 사용자 시도에서 “연결을 못 했다”가 나왔을 수 있나 (가능성)

1) **좌표계/스케일 불일치**  
`to_glb`는 `grid=((valid_pos - aabb[0]) / voxel_size)`로 3D 포인트를 voxel grid 좌표로 변환해 샘플링합니다. MC mesh가 같은 스케일이 아니면 샘플링이 엉뚱한 위치에서 일어나 텍스처가 깨질 수 있습니다. citeturn30view2  

2) **attr_layout 불일치**  
`to_glb`는 `attr_layout['base_color']` 등 키가 있어야 동작합니다. citeturn30view2turn30view3  

3) **면 수가 너무 커서(예: 2.9M faces) UV 언랩/래스터/메모리에서 병목**  
`to_glb`는 내부에서 decimation/UV 언랩을 하는데, 너무 큰 mesh는 시간이 매우 오래 걸리거나 메모리 병목이 날 수 있습니다(특히 texture_size가 큰 경우). 코드가 out_faces를 100000 페이스씩 래스터라이즈하는 chunking을 하지만, UV 언랩/단순화의 비용은 여전히 큽니다. citeturn30view0turn30view1  

실무적으로는 MC로 watertight-ish를 만든 뒤라도, `to_glb`에 넣기 전에 **decimation_target을 강하게 걸거나**, 외부에서 미리 simplify해서 넘기는 쪽이 안전합니다. `to_glb` 자체도 simplification 파라미터(`decimation_target`)를 지원합니다. citeturn7search11turn3view0  

## 대안적 mesh extraction, 워크어라운드, 유사 사례

### dust 회피를 위한 가장 현실적인 우회로

현재 관찰된 장애 지점이 `flexible_dual_grid_to_mesh`라면(= faces/컴포넌트 수가 비정상), “모델이 만든 voxel 구조는 괜찮다”는 전제에서 다음 우회가 가장 비용 대비 효과가 큽니다.

- **Geometry:** Python marching cubes/다른 iso-surface 기법으로 안정적으로 mesh 생성(이미 경로 B에서 성공)  
- **Texture:** upstream의 `o_voxel.postprocess.to_glb()`로 UV 언랩 + trilinear 샘플링 기반 PBR 텍스처 베이킹 재사용 citeturn7search11turn30view2turn30view3

이 조합은 질문에서 요구한 “PBR texture baking 미연결” 문제(Q3)를 가장 직접적으로 해결할 가능성이 큽니다.

### TRELLIS.2 Colab 성공 사례/참고

- 공식 리포는 **A100/H100 검증**, CUDA 12.4 권장을 명시합니다. citeturn14search0turn15search2  
- 다만, “공식 Colab 예제”를 직접 제공해달라는 요청 이슈(#16)는 존재합니다(즉, 최소 2025-12-17 당시에는 공식 Colab 노트북이 널리 배포되었다고 보기 어렵습니다). citeturn33search10  
- 커뮤니티에서는 TRELLIS.2를 Colab에서 돌린 경험담/노트가 관찰됩니다(예: Reddit에서 Colab 실행 언급). citeturn33search0turn33search7  
- 일본어권에서도 “Colab에서 TRELLIS.2를 A100으로 구동”을 다루는 글이 확인됩니다(휠 캐시/설치 팁 중심). citeturn33search15  

### TRELLIS 1.0의 mesh extraction과의 비교

초기 버전인 `microsoft/TRELLIS`는 “Radiance Fields/3D Gaussians/mesh 등 다양한 출력 형식을 가진다”고 README에서 설명합니다. citeturn15search3  
다만, **TRELLIS 1.0이 mesh를 어떤 방식(FlexiCubes/DMTet 등)으로 추출했는지**를 본 리서치 범위 내의 1차 소스에서 명확히 확정하기는 어려웠습니다(추정만으로 단정하면 위험). citeturn15search3turn15search2  

---

## 요약 결론

- **to_glb는 meshing을 하지 않습니다.** Meshing은 shape decoder가 `flexible_dual_grid_to_mesh`로 수행합니다. citeturn32view2turn7search11  
- “먼지”는 `flexible_dual_grid_to_mesh`에서 **hashmap lookup 실패 → quad 대량 탈락**이 발생할 때 가장 자연스럽게 설명됩니다. citeturn13view0turn13view1  
- `attrs/layout`는 upstream에서 **직접 PBR 채널(0~1)을 의미**하며, to_glb는 이를 **trilinear 샘플링 후 텍스처로 변환**합니다. citeturn30view2turn30view3turn5view0  
- 따라서 경로 B(MC mesh)로 geometry를 만든 뒤, **to_glb에 verts/faces만 바꿔 넣어 texture baking을 재사용**하는 것이 Q3의 가장 강력한 해결 후보입니다. citeturn7search11turn30view2turn30view3
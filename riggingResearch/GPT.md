# 브라우저 런타임 의류 GLB 자동 리깅 문제의 심층 분석과 현실적 해결방안

## 문제 재정의와 실패 원인 정리

현재 파이프라인은 “본 선분(캡슐)까지의 유클리드 거리 → 지수 감쇠 → Laplacian smoothing → top-4” 구조입니다. 이 패턴은 (1) 초기 가중치가 **공간적 근접성**에 의해 쉽게 오염되고, (2) 그 오염이 스무딩으로 **전파/확산**되며, (3) 이후 top‑4로 **날카롭게 잘려** 관절 부근에서 “찢어짐/뒤틀림/압축(종이처럼 얇아짐)”이 눈에 띄게 나타나기 쉽습니다. 이 현상은 자동 리깅 문헌에서 “근접 기반 기본 가중치가 논리적으로 먼 본으로 새는 문제”로 이미 지적된 바 있습니다. entity["people","Ilya Baran","computer graphics researcher"]과 entity["people","Jovan Popović","mit csail professor"]는 근접 기반(메시 구조 무시) 가중치가 “논리적으로 먼 본 사이 보로노이 경계”를 메시가 교차할 때 심각한 아티팩트를 만든다고 명시합니다. citeturn13view2

특히 질문에 포함된 “겨드랑이(팔-몸통)에서 cross-bleeding”은 **Bone Heat/Heat Diffusion 계열**에서도 흔한 실패 모드입니다. Bone Heat는 (요약하면) “가장 가까운(가시) 본에 1을 주는 초기 해”를 만든 뒤, 이를 표면 라플라시안 확산(디퓨전)으로 ‘블러’하여 부드럽게 만드는 구조인데, 이 초기 해가 잘못되면 팔 끝이 가슴 정점에 “가시/근접”로 판정되어 가슴 영역이 팔에 과도하게 묶입니다. entity["people","R. Wareham","cambridge researcher"]–entity["people","J. Lasenby","cambridge engineer"]는 Blender 내부 Bone Heat 결과에서 “팔 본이 가슴에 강한 가중치를 잘못 배정해 왜곡을 유발”하는 예를 제시하고, 그 원인을 초기 해(가까운/가시 본 기반)가 불만족스러운 상태에서 확산으로 덮으려 하기 때문이라고 설명합니다. citeturn14view1turn12view0

마지막으로, 현재는 LBS(Linear Blend Skinning) 기반이므로 **가중치가 조금만 틀어져도** 관절/견갑 주변에서 얇아지거나 찢어지는 것처럼 보이는 현상이 쉽게 커집니다. Pinocchio 논문에서도 품질 문제는 “자동 가중치 생성의 결함 + LBS 고유 결함”이 합쳐진 결과이며, 옷/갑옷 같은 재질은 “고무 같은(rubbery)” 변형을 보일 수 있다고 언급합니다. citeturn13view2

따라서 “단일 σ 조정”이나 “스무딩 횟수 조절”만으로는 근본 해결이 어렵고, 아래 중 최소 2가지를 결합해야 안정적으로 개선됩니다.

- **부위 분할(세그먼테이션)로 cross‑bleeding 자체를 차단**
- **표면 토폴로지 기반 거리/확산(= 메시 연결성 위)로 초기 오염을 줄임**
- **본/의류 정렬(스케일, 포즈, 방향) 자동화로 ‘가정 위반’을 줄임** (Pinocchio도 “캐릭터가 스켈레톤과 대략 같은 방향/포즈/비율”을 가정) citeturn15view0turn15view3
- **(필요 시) 서버사이드 DCC(Blender)로 더 강한 자동 리깅을 fallback**

또한 결과물을 glTF/Three.js에 넣을 때는 `JOINTS_n/WEIGHTS_n`(glTF) 혹은 `skinIndex/skinWeight`(three.js)가 정점당 영향을 주는 조인트 인덱스/가중치를 담고, 가중치는 비음수가 아니어야 하며(그리고 float일 때 합이 1에 가깝게) 구성해야 합니다. citeturn18view0turn18view2turn17view0

## 의류 메시 부위 자동 분할 알고리즘

부위 분할은 “가중치 계산 자체”보다 먼저 해결해야 할 가능성이 큽니다. 왜냐하면 겨드랑이처럼 본이 ‘물리적으로’ 가까운 위치에서는 어떤 거리 기반 가중치도 양쪽 본이 거의 비슷한 점수를 받기 쉬운데, 분할은 이를 **구조적으로 금지**하기 때문입니다.

여기서는 “브라우저 3초” 목표를 위해, 구현 난이도 대비 효과가 큰 순서로 2단계 접근을 추천합니다.

### 빠르고 강한 실전형: 다중 시드 지오데식 분할 + “절연(edge insulation)” 비용

핵심은 3가지입니다.

- **토폴로지를 따르는 거리**: 정점 그래프(인덱스 버퍼)의 간선을 따라 누적 비용을 최소화하는 거리(= 그래프 최단거리)를 쓰면, 공간적으로 가까워도 연결이 좁거나 돌아가야 하는 구간은 멀어집니다.
- **절연 비용(insulation)**: 겨드랑이 경계처럼 “분리되어야 할 곳”을 통과하는 간선 비용을 키우면, 분할이 그 경계를 넘기 어려워집니다. Shapira 계열 파티셔닝은 경계 품질 항으로 “오목(concave) 영역, 면의 이면각(dihedral)”을 활용해 파트를 나누는 방향으로 그래프 컷 에너지를 구성합니다. entity["people","Lior Shapira","israel computer scientist"]–entity["people","Ariel Shamir","interdisciplinary center herzliya"]–entity["people","Daniel Cohen-Or","tel aviv university professor"] citeturn14view2turn1search2turn1search6
- **명시적 시드(seed)**: “왼소매/오른소매/몸통/후드(칼라)”의 확실한 시드 정점 집합을 선정한 후, multi-source Dijkstra로 라벨을 확장합니다.

#### 시드 구성(브라우저에서 안정적으로 잡는 법)

의류가 상의(후디/재킷/셔츠)라는 전제하에, 대개 다음 힌트가 강합니다.

- **목/칼라(후드) 시드**: 메시의 boundary edge(한쪽 면만 붙은 에지) 루프 중에서 “평균 Y가 가장 높은 루프”가 목구멍/후드 입구일 가능성이 큽니다. (셔츠/후디는 목이 열려 있고, 소매/밑단도 boundary가 될 수 있지만 보통 목이 가장 위에 있음)
- **왼/오 소매 시드**: 어깨 높이 근방의 Y 구간에서 |X|가 큰 정점들(예: 상위 1~2% percentile)을 좌/우로 나누면 소매 쪽 끝단 또는 외곽이 잘 잡힙니다.
- **몸통 시드**: X≈0 근방(중심선) + 어깨 높이보다 아래(예: hips~chest 구간)의 정점들은 몸통일 확률이 높습니다.

이때 “좌우 대칭(X=0)을 믿고” seed를 잡을 수 있어야 하므로, Q4의 방향 정렬을 먼저 적용하는 것이 좋습니다(뒤에서 제시).

#### 절연 비용(겨드랑이 “좁은 연결부” 찾기)

간선 비용을
- 기본: `cost = edgeLength`
- 절연: `cost *= (1 + λ * insulation(edge))`
로 둡니다.

여기서 `insulation(edge)`는 다음 두 가지를 곱해 만드는 것이 실전적으로 좋습니다.

- **오목성/주름 지표(간단형)**: 인접한 두 삼각형의 법선으로 이면각 크기를 계산해 크면(강한 꺾임) 비용을 키웁니다. Shapira 파티셔닝도 경계 품질을 이면각 기반으로 반영합니다. citeturn14view2turn1search2
- **리치(리브/밑단) 오검출 완화**: 밑단/소매 끝의 boundary에서도 이면각이 큰 경우가 있어 절연이 과해질 수 있으니, “어깨 높이±ε” 근방에서만 절연을 강하게 하거나, “본(upperArm) 근처”에서만 절연을 강화하는 조건을 추가합니다(이 부분은 휴리스틱이지만, 의류 도메인에서는 효과가 큼).

#### 구현 코드(Three.js BufferGeometry 기반)

아래는 “단일 HTML + ES module”을 상정한 핵심 코드 뼈대입니다(정리/최적화 필요). 그래프 컷 대신 multi-source Dijkstra를 쓰므로 구현 난이도와 디버깅 난이도가 크게 낮습니다.

```js
// geometry: THREE.BufferGeometry (indexed triangles)
// returns: neighbors[v] = {to: Uint32Array, w: Float32Array}
function buildWeightedAdjacency(geometry) {
  const pos = geometry.attributes.position;
  const idx = geometry.index.array;
  const V = pos.count;

  // Map edge key -> {a,b, triNormals[]}
  const edgeMap = new Map();

  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();
  const n = new THREE.Vector3();

  function edgeKey(i, j) { return i < j ? (i + "," + j) : (j + "," + i); }

  function getPos(i, out) {
    out.fromBufferAttribute(pos, i);
    return out;
  }

  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t+1], c = idx[t+2];
    getPos(a, vA); getPos(b, vB); getPos(c, vC);

    // face normal
    n.subVectors(vB, vA).cross(vC.subVectors(vC, vA)).normalize();

    const edges = [[a,b],[b,c],[c,a]];
    for (const [i,j] of edges) {
      const k = edgeKey(i,j);
      let e = edgeMap.get(k);
      if (!e) { e = {i: Math.min(i,j), j: Math.max(i,j), normals: []}; edgeMap.set(k, e); }
      e.normals.push(n.clone());
    }
  }

  // Build neighbors lists
  const tmp = Array.from({length: V}, () => []);
  const pI = new THREE.Vector3(), pJ = new THREE.Vector3();

  for (const e of edgeMap.values()) {
    const i = e.i, j = e.j;
    getPos(i, pI); getPos(j, pJ);
    const len = pI.distanceTo(pJ);

    // Simple dihedral magnitude as insulation. If boundary edge (only one normal), insulation=0 or mild.
    let dihedral = 0.0;
    if (e.normals.length === 2) {
      dihedral = Math.acos(THREE.MathUtils.clamp(e.normals[0].dot(e.normals[1]), -1, 1)); // 0..pi
    }

    tmp[i].push({to: j, w: len * (1.0 + 1.5 * (dihedral / Math.PI))});
    tmp[j].push({to: i, w: len * (1.0 + 1.5 * (dihedral / Math.PI))});
  }

  // Pack into typed arrays
  const neighbors = new Array(V);
  for (let v = 0; v < V; v++) {
    const arr = tmp[v];
    const to = new Uint32Array(arr.length);
    const w = new Float32Array(arr.length);
    for (let k = 0; k < arr.length; k++) { to[k]=arr[k].to; w[k]=arr[k].w; }
    neighbors[v] = {to, w};
  }
  return neighbors;
}

// Multi-source Dijkstra labeling
function multiSourceLabel(neighbors, seedsByLabel) {
  const V = neighbors.length;
  const dist = new Float32Array(V);
  dist.fill(Infinity);
  const label = new Int16Array(V);
  label.fill(-1);

  // Min-heap (binary). Keep simple for clarity.
  const heap = [];
  function push(d, v, lab) {
    heap.push({d, v, lab});
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p].d <= heap[i].d) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  }
  function pop() {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      while (true) {
        let l = i*2+1, r = l+1, m = i;
        if (l < heap.length && heap[l].d < heap[m].d) m = l;
        if (r < heap.length && heap[r].d < heap[m].d) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  }

  for (let lab = 0; lab < seedsByLabel.length; lab++) {
    for (const v of seedsByLabel[lab]) {
      dist[v] = 0; label[v] = lab;
      push(0, v, lab);
    }
  }

  while (heap.length) {
    const {d, v, lab} = pop();
    if (d !== dist[v]) continue;
    const nb = neighbors[v];
    for (let k = 0; k < nb.to.length; k++) {
      const u = nb.to[k];
      const nd = d + nb.w[k];
      if (nd < dist[u]) {
        dist[u] = nd;
        label[u] = lab;
        push(nd, u, lab);
      }
    }
  }

  return label; // per-vertex label
}
```

#### 장단점

장점은 (1) 구현 난이도가 낮고, (2) 토폴로지를 따르므로 “공간적으로 가까워도 구조적으로 다른 영역”을 잘 분리하며, (3) 라벨별로 “허용 본 리스트”를 걸면 cross‑bleeding이 원천 차단된다는 점입니다. 반면, (1) 시드 선택이 틀리면 분할 전체가 틀어지고, (2) 후드/칼라처럼 형태 다양성이 큰 파트는 boundary 기반만으로는 불안정할 수 있습니다(다만 이는 후드가 있을 때만 케이스 분기하면 완화됩니다). citeturn14view2turn1search6

### 고품질(난이도↑): Shape Diameter Function(SDF) + k-way Graph Cut

SDF는 표면 각 지점에서 “로컬 두께(지름)” 계열 값을 만들어, 얇은 팔다리/소매와 두꺼운 몸통을 구분하는 데 강합니다. Shapira 논문은 (1) 면(face)별 SDF를 구해 (2) 1D 히스토그램을 GMM으로 클러스터링하고 (3) α‑expansion 기반 k‑way graph cut으로 “확률(데이터 항) + 오목성/이면각(스무딩 항)”을 함께 최적화해 파티션을 얻습니다. citeturn14view2turn1search2turn1search6

브라우저에서 그대로 구현하기엔 (레이 캐스팅 기반 SDF, EM, α‑expansion) 모두 비용이 크므로, 현실적으로는 Phase 2~3에서만 고려하는 것이 맞습니다.

## Heat Diffusion 기반 가중치 계산의 올바른 구현

여기서 “올바른 Heat Diffusion”은 단순 Laplacian smoothing(= 확산)만 반복하는 것이 아니라, **본을 열원(경계조건/강제항)으로 둔 선형 시스템**을 풀어 “부드럽되, 본에 붙는 성질”을 갖게 만드는 것을 의미합니다.

Pinocchio(Baran & Popović)는 “캐릭터를 절연된 열전도체로 보고, 특정 bone만 온도 1, 나머지 bone은 0으로 고정했을 때의 평형 온도”를 가중치로 취합니다. 다만 볼륨(3D)에서 평형을 직접 풀면 느리므로, 표면에서 평형을 푸는 대신 “가장 가까운 본에서 전달되는 열”을 일부 정점에 추가하는 형태로 시스템을 구성합니다. citeturn14view0turn13view0

### 표면 기반 Bone Heat(= Pinocchio 식) 핵심 수식과 구현 포인트

Pinocchio가 제시하는 표면 평형 시스템은 다음 형태로 요약됩니다.

- 정점별 가중치 벡터 \(w^i\) (bone i에 대한 모든 정점의 weight)
- 디스크리트 표면 라플라시안 \(\Delta\)는 cotangent formula로 계산 entity["people","Mark Meyer","caltech researcher"] 등 citeturn14view0turn12view2
- “가장 가까운 본” 초기값 \(p^i\): 정점 j에서 가장 가까운 bone이 i면 1, 아니면 0(동률이면 1/k 분배) citeturn14view0
- 강제항 행렬 \(H\): \(H_{jj} = c / d(j)^2\) (정점 j에서 가장 가까운 bone까지 거리 d(j)), 단 “정점→bone 최단선분이 볼륨 내부에 완전히 들어가면” 적용하고 아니면 0 citeturn14view0turn14view1

이때 선형 시스템은

\[
(-\Delta + H) w^i = H p^i
\]

형태가 되며(논문 표기 그대로는 \(-\Delta w^i + H w^i = Hp^i\)), 좌변 행렬이 bone i에 무관하므로 한 번 factorization 후 여러 RHS를 푸는 구조가 가능합니다. citeturn14view0turn13view0

Bone Heat의 약점도 여기서 그대로 나타납니다. “가장 가까운/가시 본” 기반 \(p^i\)가 이미 잘못되면(팔 본이 가슴에 보이거나 더 가깝게 판정), 확산이 그 오류를 “완화”하지 못하고 “부드럽게 퍼뜨리는” 결과가 됩니다. citeturn14view1turn12view0turn14view0

따라서 의류에서는 Pinocchio를 그대로 쓰기보다, 아래 2개를 반드시 함께 넣는 것이 실전적으로 중요합니다.

- **(필수) 세그먼테이션 라벨별 허용 bone 제한**: torso 라벨은 torso 계열만, sleeve 라벨은 arm 계열만
- **(권장) insulation(절연) 또는 아예 그래프 컷으로 경계 차단**: 겨드랑이 경계로 열/확산이 새지 않게 함(Shapira류가 concavity 기반 경계를 쓴 이유와 같은 맥락) citeturn14view2turn1search6

image_group{"layout":"carousel","aspect_ratio":"16:9","query":["Pinocchio heat-based attachment weights figure","bone heat weighting chest arm artifact visualization","shape diameter function mesh segmentation graph cut dihedral angle"],"num_per_query":1}

### 브라우저에서의 현실적 구현: “정확한 직접해” 대신 “고정점 반복(빠른 근사)”

브라우저 단일 HTML 제약에서 “희소 Cholesky factorization”까지 직접 구현하는 것은 부담이 큽니다. 대신 아래 형태의 고정점 반복(Jacobi/Gauss‑Seidel 류)을 쓰면, 같은 목표(부드럽고 본에 붙는 가중치)를 상당히 좋은 품질로 얻을 수 있습니다.

핵심 아이디어는 선형 시스템 \((L+H)w=Hp\)를 각 정점 v에 대해

\[
w^{new}[v] =
\frac{\sum_{u \in N(v)} C_{vu} w[u] + H_v p[v]}
{\sum_{u \in N(v)} C_{vu} + H_v}
\]

로 업데이트하는 것입니다. 여기서 \(C_{vu}\)는 cotangent 라플라시안에서 나온 전도도(간선 가중치)이며, Pinocchio가 cotangent formula 기반 라플라시안을 쓰는 점은 논문에 명시되어 있습니다. citeturn14view0turn12view2

아래 코드는 “라벨별 bone subset + 반복 확산” 뼈대이며, 현 구조(지수감쇠→스무딩)와 매우 비슷한 복잡도인데도 결과가 달라지는 이유는 (1) 초기 p가 더 의미 있고, (2) H가 anchor로 작동하며, (3) 전도도 \(C\)가 균일 평균이 아니라 cotangent 기반이기 때문입니다. citeturn14view0turn12view2

```js
// Build cotangent conductance C for each undirected edge (i,j).
// NOTE: For clothing (thin shell), cotangent Laplacian on surface makes sense. citeturn12view2turn14view0
function buildCotangentConductance(geometry) {
  const pos = geometry.attributes.position;
  const idx = geometry.index.array;
  const V = pos.count;

  const edgeW = new Map(); // "i,j" -> weight sum

  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), bc = new THREE.Vector3();

  function key(i,j){ return i<j ? (i+","+j) : (j+","+i); }
  function add(i,j,w){
    const k = key(i,j);
    edgeW.set(k, (edgeW.get(k) || 0) + w);
  }
  function get(i,out){ out.fromBufferAttribute(pos,i); }

  for (let t=0;t<idx.length;t+=3){
    const i=idx[t], j=idx[t+1], k=idx[t+2];
    get(i,a); get(j,b); get(k,c);

    // angles: cot at each vertex
    // cot(theta_i) = ( (b-a)·(c-a) ) / ||(b-a)x(c-a)|| 
    ab.subVectors(b,a);
    ac.subVectors(c,a);
    bc.subVectors(c,b);

    const area2_i = ab.clone().cross(ac).length(); // 2*Area of triangle
    const cot_i = area2_i > 1e-12 ? ab.dot(ac)/area2_i : 0;

    const ba = ab.clone().multiplyScalar(-1);
    const ca = ac.clone().multiplyScalar(-1);
    const area2_j = ba.clone().cross(bc).length();
    const cot_j = area2_j > 1e-12 ? ba.dot(bc)/area2_j : 0;

    const cb = bc.clone().multiplyScalar(-1);
    const area2_k = ca.clone().cross(cb).length();
    const cot_k = area2_k > 1e-12 ? ca.dot(cb)/area2_k : 0;

    // For edge opposite vertex i is (j,k), add cot_i/2
    add(j,k, cot_i * 0.5);
    add(i,k, cot_j * 0.5);
    add(i,j, cot_k * 0.5);
  }

  // neighbors list
  const tmp = Array.from({length: V}, ()=>[]);
  for (const [k,w] of edgeW.entries()){
    const [is,js] = k.split(",");
    const i = parseInt(is,10), j = parseInt(js,10);
    const ww = Math.max(0, w); // clamp negative (can happen with obtuse triangles)
    tmp[i].push({to:j,w:ww});
    tmp[j].push({to:i,w:ww});
  }

  const neighbors = new Array(V);
  for (let v=0; v<V; v++){
    const arr = tmp[v];
    const to = new Uint32Array(arr.length);
    const w = new Float32Array(arr.length);
    let sum = 0;
    for (let k=0;k<arr.length;k++){ to[k]=arr[k].to; w[k]=arr[k].w; sum += arr[k].w; }
    neighbors[v] = {to,w,sumW:sum};
  }
  return neighbors;
}

// Iterative approximate solve:
// w_i[v] = (Σ C_vu w_i[u] + H_v p_i[v]) / (Σ C_vu + H_v)
function diffuseWeights(neighbors, p, H, iterations=40) {
  const V = neighbors.length;
  const w = new Float32Array(V);
  w.set(p); // init

  const next = new Float32Array(V);

  for (let it=0; it<iterations; it++){
    for (let v=0; v<V; v++){
      const nb = neighbors[v];
      let acc = 0;
      for (let k=0; k<nb.to.length; k++){
        acc += nb.w[k] * w[ nb.to[k] ];
      }
      const hv = H[v];
      const denom = nb.sumW + hv;
      next[v] = denom > 1e-12 ? (acc + hv * p[v]) / denom : w[v];
    }
    w.set(next);
  }
  return w;
}
```

#### “열 전달 범위 제한”과 “insulation”을 어디에 넣나?

- **범위 제한(가장 효과 큼)**: 라벨별 허용 bone 집합만으로 \(p^i\)와 H를 구성합니다. 예를 들어 torso 라벨에서는 `{hips, spine, chest, upperChest, neck}`만 경쟁시키고, sleeve 라벨에서는 `{upperArm, lowerArm, hand}`(+ 어깨 seam 보정을 위해 `upperChest` 정도만)로 제한합니다. 이렇게 하면 “팔이 몸통을 끌고 올라가는 문제”의 근본 원인인 경쟁 자체가 사라집니다. (Pinocchio가 말한 “근접만으로는 torso가 arm에 붙을 수 있다” 문제를 구조적으로 차단) citeturn13view2turn14view0
- **insulation(soft)**: `neighbors[v].w[k]`에 추가 계수 `insulFactor(edge)`를 곱합니다. `insulFactor`는 Q1에서 만든 dihedral 기반 절연(겨드랑이 근방만) 또는 라벨 경계 후보(edge cut)에서 급감하도록 설계합니다. Shapira의 경계 품질 항이 “오목성(이면각)”을 기반으로 하듯, 같은 신호를 “확산 전도도 감소”로 쓰는 것입니다. citeturn14view2turn1search6
- **볼륨 기반 “내부 선분” 판정(복잡하지만 정확)**: Pinocchio처럼 “정점→bone 최단선분이 내부에 있으면 H 적용, 아니면 0”을 구현하면 옷의 빈 공간(소매 안쪽)에서 잘못된 결합을 줄일 수 있습니다. citeturn14view0turn14view1 다만 의류 GLB는 비폐곡면(non‑watertight)인 경우가 많아 내부/외부 판정이 까다롭고, 브라우저 3초 목표에서는 “부위 분할 + 범위 제한”이 우선순위가 더 높습니다.

### Voxel grid(32³~64³) vs 표면 직접 방식 비교

Pinocchio는 볼륨에서 heat equilibrium을 풀면 느리기 때문에 “표면에서 풀고, 일부 정점은 nearest bone heat를 추가”하는 방식을 택합니다. citeturn14view0 이 선택은 브라우저에도 유리합니다(정점 수 5만이면 64³ voxel=262k보다 오히려 적을 때도 많음).

- **Voxel grid 장점**: 격자 PDE는 규칙적이어서 GPU(FBO ping-pong)로 반복 확산을 구현하기 쉽습니다. three.js의 `GPUComputationRenderer`는 변수를 “두 개의 render target”로 유지해 ping‑pong을 수행하는 구조를 갖습니다. citeturn8view1
- **Voxel grid 단점(의류에서 치명적 가능)**: 얇은 앞판/뒤판이 voxel에서 서로 붙거나, 비폐곡면 의류가 “채워진 볼륨”으로 잘못 해석되면 확산이 원치 않는 경로로 새어 torso↔sleeve, front↔back leak가 발생할 수 있습니다. 이 문제는 내부/외부, thickness 처리에 달려 있어 구현 난이도가 급증합니다.
- **표면 방식 장점**: 연결성이 분리되어 있으면 확산이 자연스럽게 막히고(앞/뒤 레이어가 토폴로지상 분리되어 있으면 완벽), “구조를 무시한 유클리드 거리”의 약점을 강하게 보완합니다. Pinocchio가 라플라시안 확산 기반으로 weights를 만들고, 근접 기반의 단점을 강조하는 맥락과 맞습니다. citeturn13view2turn14view0

실무 결론은 보통 다음입니다.

- 브라우저에서 “3초/단일 파일” 목표라면: **표면 방식 + 분할 + 범위 제한**이 가장 비용 대비 효과가 큼.
- 특정 케이스(메시가 매우 복잡하거나, 비정상 토폴로지)에서만: voxel 기반을 fallback/보조로 사용.

### GPU 가속(가능한 범위)

정점 그래프 기반 라플라시안(불규칙 valence)을 WebGL fragment shader로 직접 풀기는 어렵습니다. GPU를 쓰려면 보통 “규칙 격자(= voxel)” 또는 “정점들을 2D 텍스처에 배치하고, adjacency를 텍스처로 참조”해야 합니다(후자는 구현 난이도↑).

그럼에도 voxel 확산을 하고 싶다면 `GPUComputationRenderer`로 ping‑pong 반복을 구현할 수 있습니다. 아래는 “방법론 스켈레톤”입니다. citeturn8view1

```js
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js';

// gridSize: e.g. 64. For 3D, you can pack Z slices into a 2D atlas (gridSize x (gridSize*gridSize)).
const gpuCompute = new GPUComputationRenderer(sizeX, sizeY, renderer);
const w0 = gpuCompute.createTexture();   // initial weights / temperature
// Fill w0.image.data[...] with initial values

const diffuseFrag = `
// read neighbors in voxel atlas, compute next temperature.
// (Implementation omitted: atlas indexing + boundary conditions)
void main() {
  // ...
}
`;

const wVar = gpuCompute.addVariable('textureW', diffuseFrag, w0);
gpuCompute.setVariableDependencies(wVar, [wVar]);

const err = gpuCompute.init();
if (err) console.error(err);

// per iteration/frame
gpuCompute.compute();
const tex = gpuCompute.getCurrentRenderTarget(wVar).texture;
```

## 본 위치를 의류에 맞게 피팅하는 방법

Q3은 “가중치가 좋아져도, 본이 옷 크기/포즈와 어긋나면 결과가 나쁘다”는 문제를 다룹니다. Pinocchio 자체도 skeleton embedding을 통해 “스켈레톤을 캐릭터 내부에 맞게 재배치”하는 단계를 핵심으로 두고 있으며, 캐릭터가 스켈레톤과 대략 같은 방향/포즈/비율이라는 가정을 명시합니다. citeturn15view0turn15view3turn15view2

여기서는 VRM 아바타 스켈레톤이 이미 존재하고(18본), 의류가 상의라는 점에서 “완전 자동 skeleton embedding” 대신 **의류 단서 기반의 경량 피팅**이 실용적입니다.

### 피팅 전략 선택

- **전략 A: ‘옷을 VRM에 맞춘다’(추천)**  
  VRM 애니메이션/리타게팅은 보통 VRM 표준 좌표·자세(우수 Y‑Up, metric, VRM 1.0의 Z+ 방향 가정 등)에 기대는 경우가 많습니다. entity["organization","VRM Consortium","vrm specification group"] citeturn19view0turn19view2  
  따라서 스켈레톤을 크게 바꾸기보다, **의류를 스켈레톤에 정렬(orientation/scale/offset)**하는 것이 downstream 리스크가 적습니다.
- **전략 B: ‘스켈레톤을 옷에 맞춘다’**  
  여러 소스의 의류를 단독으로 rigging해서 다양한 캐릭터에 재사용해야 한다면 필요할 수 있습니다. 다만 VRM 표준 애니메이션 호환성이 떨어질 수 있어 “서버사이드 DCC 리깅” 쪽이 더 낫습니다.

이 보고서는 전략 A 기준으로 제안하되, 전략 B도 최소한의 범위에서 포함합니다.

### 의류에서 “어깨선/소매끝/허리선” 자동 추정

브라우저에서 안정적인 추정은 “수평 슬라이스 통계 + 좌우 분리”가 가장 구현 대비 강합니다.

1) **어깨 높이 \(y_{shoulder}\)**  
Y를 일정 bin으로 나누고, 각 bin에서 X 범위(예: p95(x) − p5(x))를 계산합니다. 상의는 소매가 시작되는 높이에서 X 범위가 급증하는 경향이 있습니다. 그 peak 구간을 \(y_{shoulder}\)로 둡니다(후디/재킷도 대체로 성립).

2) **왼/오 소매 방향 및 끝점**  
Q1에서 분할된 sleeve 라벨이 있으면 더 쉽습니다. 왼 소매 라벨의 정점들을 PCA로 잡아 주축을 구한 뒤(또는 단순히 X축 방향으로 farthest point), 가장 먼 점을 cuff 근사로 둡니다. “PCA 기반 OBB”는 잘 알려진 접근이며, 예를 들어 Open3D 문서는 oriented bounding box를 PCA 기반으로 계산한다고 명시합니다. citeturn7search3  
(여기서는 PCA를 “방향 추정” 용도로만 사용)

3) **허리/밑단 높이 \(y_{hem}\)**  
boundary loop 중 평균 Y가 가장 낮은 루프가 밑단일 가능성이 큽니다(상의가 열린 모델이면). 닫힌 의류(예: 좁은 밑단)에서는 “Y 최소 percentile”로 대체합니다.

### T‑pose vs A‑pose vs arms‑down 감지

VRM 쪽에서는 “T‑pose Z+ orientation” 같은 표준화 의도가 있고, VRM 0.x/1.0에서 pose/orientation 기준이 바뀐 맥락도 설명돼 있습니다. citeturn19view0turn19view2

의류가 T‑pose인지 A‑pose인지 감지하는 가벼운 방법은 “소매 주축”의 Z‑수직이 아닌 **Y 성분 비율**을 보는 것입니다.

- 소매 주축 벡터 `dir`을 구하고,
- `angle = asin(|dir.y|)` 또는 `atan2(|dir.y|, sqrt(dir.x^2+dir.z^2))`
- angle이 작으면 T‑pose(수평), 크면 A/arms‑down(아래로).

이 값으로 “본의 rest 방향”이나 “의류의 초기 회전 보정”을 선택할 수 있습니다(Phase 2에서 권장).

### 구현 코드(어깨 높이 + 소매 방향)

```js
function estimateShoulderY(positions, bins=40) {
  // positions: Float32Array [x0,y0,z0, x1,y1,z1, ...]
  let yMin = Infinity, yMax = -Infinity;
  const N = positions.length / 3;
  for (let i=0;i<N;i++){
    const y = positions[i*3+1];
    yMin = Math.min(yMin,y);
    yMax = Math.max(yMax,y);
  }
  const hist = Array.from({length: bins}, ()=>({xs:[]}));
  for (let i=0;i<N;i++){
    const y = positions[i*3+1];
    const b = Math.min(bins-1, Math.max(0, Math.floor((y - yMin) / (yMax - yMin + 1e-9) * bins)));
    hist[b].xs.push(positions[i*3+0]);
  }
  let bestB = Math.floor(bins*0.6), bestWidth = -Infinity;
  for (let b=0;b<bins;b++){
    const xs = hist[b].xs;
    if (xs.length < 50) continue;
    xs.sort((a,b)=>a-b);
    const p5 = xs[Math.floor(xs.length*0.05)];
    const p95 = xs[Math.floor(xs.length*0.95)];
    const w = p95 - p5;
    if (w > bestWidth){ bestWidth = w; bestB = b; }
  }
  return yMin + (bestB + 0.5) / bins * (yMax - yMin);
}

// Very small PCA via covariance + power iteration (good enough for sleeve axis)
function pcaAxis(points) {
  // points: Array<THREE.Vector3>
  const mean = new THREE.Vector3();
  for (const p of points) mean.add(p);
  mean.multiplyScalar(1/Math.max(1,points.length));

  // covariance
  let xx=0,xy=0,xz=0,yy=0,yz=0,zz=0;
  for (const p of points) {
    const x=p.x-mean.x, y=p.y-mean.y, z=p.z-mean.z;
    xx += x*x; xy += x*y; xz += x*z;
    yy += y*y; yz += y*z;
    zz += z*z;
  }
  // power iteration for largest eigenvector
  let v = new THREE.Vector3(1,0,0);
  for (let it=0; it<12; it++){
    const nx = xx*v.x + xy*v.y + xz*v.z;
    const ny = xy*v.x + yy*v.y + yz*v.z;
    const nz = xz*v.x + yz*v.y + zz*v.z;
    v.set(nx,ny,nz).normalize();
  }
  return v;
}
```

## 방향(Orientation) 자동 감지의 로버스트 설계

VRM은 “Right‑handed Y‑Up, metric units” 준수를 강조하고, VRM 1.0에서 Z+ orientation으로 바뀐 맥락을 설명합니다. citeturn19view0turn19view2 하지만 실제 GLB 의류는 제작 툴/에셋 소스에 따라 축이 뒤섞인 경우가 많아 Q4가 필요합니다.

또한 “PCA로 얇은 축=depth”는 자주 쓰는 접근입니다. 예를 들어 Open3D는 OBB를 PCA 기반으로 계산한다고 명시합니다. citeturn7search3

### 추천하는 로버스트 방법: “24가지 축 배치 스캔 + 점수 기반 선택”

가장 안전한 방식은 “추정이 애매할 때 틀리는 것”을 줄이기 위해 **가능한 모든 축 배치(회전) 후보를 시험**하는 것입니다.

- 후보는 (Up 축 3개 × Up 부호 2개) × (Forward 축 2개 × 부호 2개) = 최대 24개(직교 조건 포함)입니다.
- 각 후보 회전을 적용했을 때 다음 점수를 계산합니다.

점수 항(의류 상의 기준):

1) **Y‑extent 최댓값**: 회전 후 AABB의 Y 범위가 가장 큰 후보에 가산점  
2) **좌우 대칭성**: X=0 평면에 대한 대칭 오차(예: `Σ ||p - mirror(p)||`의 근사)를 최소화하는 후보에 가산점  
3) **소매 존재성**: 어깨 높이 근방에서 좌/우에 “고X 외팔(outlier)”이 동시에 존재하는 후보에 가산점(소매가 양쪽으로 뻗는 상의 가정)

전/후(front/back)는 완전 대칭 의류에서는 순수 기하만으로 결정 불가능할 수 있으므로, 이 경우 “VRM 1.0이 Z+를 전제”하는 쪽으로 기본값을 두고(= forward를 +Z로), 텍스처/디테일 힌트(지퍼, 로고 등)를 추가로 쓸 때만 더 강한 판단을 합니다. citeturn19view0turn19view2

### 구현 코드(후보 회전 스캔 뼈대)

```js
// Returns a quaternion that maps (srcUp, srcFwd) to (Y+, Z+)
function basisToQuat(up, fwd) {
  const z = fwd.clone().normalize();
  const y = up.clone().normalize();
  const x = new THREE.Vector3().crossVectors(y, z).normalize();
  // Re-orthogonalize
  const zz = new THREE.Vector3().crossVectors(x, y).normalize();

  const m = new THREE.Matrix4().makeBasis(x, y, zz);
  const q = new THREE.Quaternion().setFromRotationMatrix(m);
  return q;
}

function scoreOrientation(points) {
  // points: Array<THREE.Vector3> in candidate space
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity,minZ=Infinity,maxZ=-Infinity;
  for (const p of points){
    minX=Math.min(minX,p.x); maxX=Math.max(maxX,p.x);
    minY=Math.min(minY,p.y); maxY=Math.max(maxY,p.y);
    minZ=Math.min(minZ,p.z); maxZ=Math.max(maxZ,p.z);
  }
  const extentY = maxY - minY;
  const extentX = maxX - minX;
  const extentZ = maxZ - minZ;

  // symmetry: compare histogram of x with histogram of -x (rough)
  const bins = 30;
  const histP = new Float32Array(bins);
  const histN = new Float32Array(bins);
  const xMid = (minX+maxX)*0.5;
  for (const p of points){
    const x = p.x - xMid;
    const b = Math.min(bins-1, Math.max(0, Math.floor((Math.abs(x)/(extentX+1e-9))*bins)));
    if (x >= 0) histP[b]++; else histN[b]++;
  }
  let symErr = 0;
  for (let b=0;b<bins;b++) symErr += Math.abs(histP[b]-histN[b]);

  // basic score (tune weights)
  return extentY*2.0 - symErr*0.01 - Math.abs(extentZ - extentX)*0.1;
}
```

이 스캔/점수 방식은 “PCA 한 번으로 끝내는” 방식보다 구현이 다소 길지만, 실제 에셋 다양성을 고려하면 실패율을 낮추는 데 유리합니다.

## 서버사이드 Blender 리깅 파이프라인

브라우저에서 3초 내에 “모든 상의, 모든 토폴로지, 모든 포즈”를 만족시키는 자동 리깅은 상당히 어렵습니다. 상용 파이프라인도 보통 “DCC(Blender/Maya)로 1차 자동 + 아티스트 보정 + 런타임 재생” 흐름입니다. Pinocchio도 PC 기준 자동 리깅이 “분 단위” 수준의 속도였고(프로토타입), 모델 전제 조건이 있습니다. citeturn2view0turn15view0

따라서 “브라우저 <3초” 목표를 지키면서도 품질을 보장하려면, 실무적으로는 다음 구조가 가장 안전합니다.

- 브라우저: 빠른 분할+근사(Phase 1~2)
- 서버: Blender로 고품질 리깅(Phase 3 / fallback)

### FastAPI → Blender headless → GLB 반환

Blender를 커맨드라인 백그라운드 모드로 실행하고 파이썬 스크립트를 돌리는 방식은 커뮤니티에서도 널리 쓰이며, 기본 형태는 `blender --background --python script.py` 입니다. citeturn4search7turn4search11

#### FastAPI 엔드포인트 예시

```py
# fastapi_app.py
from fastapi import FastAPI, UploadFile, File
from fastapi.responses import FileResponse
import subprocess, tempfile, os, uuid

app = FastAPI()

BLENDER_BIN = "/usr/bin/blender"  # WSL2 path example
RIG_SCRIPT = "/opt/rig/rig_glb.py"

@app.post("/rig")
async def rig(file: UploadFile = File(...)):
  job_id = str(uuid.uuid4())
  with tempfile.TemporaryDirectory() as td:
    inp = os.path.join(td, f"{job_id}.glb")
    outp = os.path.join(td, f"{job_id}_rigged.glb")

    with open(inp, "wb") as f:
      f.write(await file.read())

    cmd = [
      BLENDER_BIN, "--background", "--factory-startup",
      "--python", RIG_SCRIPT, "--",
      "--input", inp, "--output", outp
    ]
    # timeout 목표: <10s
    subprocess.run(cmd, check=True, timeout=10)

    return FileResponse(outp, media_type="model/gltf-binary", filename="rigged.glb")
```

#### Blender 파이썬(의류 import → armature 생성 → auto weights → export)

아래는 “핵심 흐름”만 담은 예시입니다(에러 처리/선택/스케일 정규화는 실제로 더 필요).

```py
# rig_glb.py
import bpy
import argparse
from mathutils import Vector

def clear_scene():
  bpy.ops.object.select_all(action='SELECT')
  bpy.ops.object.delete(use_global=False)

def import_glb(path):
  bpy.ops.import_scene.gltf(filepath=path)

def export_glb(path):
  bpy.ops.export_scene.gltf(
    filepath=path,
    export_format='GLB',
    export_skins=True,
    export_animations=False
  )

def create_vrm18_armature():
  bpy.ops.object.add(type='ARMATURE', enter_editmode=True)
  arm_obj = bpy.context.object
  arm = arm_obj.data
  arm.edit_bones.remove(arm.edit_bones[0])

  bones = {
    "hips": (Vector((0,0.90,0)), Vector((0,1.05,0))),
    "spine": (Vector((0,1.05,0)), Vector((0,1.20,0))),
    "chest": (Vector((0,1.20,0)), Vector((0,1.35,0))),
    "upperChest": (Vector((0,1.35,0)), Vector((0,1.48,0))),
    "neck": (Vector((0,1.48,0)), Vector((0,1.58,0))),
    "head": (Vector((0,1.58,0)), Vector((0,1.70,0))),
    "leftUpperArm": (Vector((-0.15,1.35,0)), Vector((-0.40,1.35,0))),
    "leftLowerArm": (Vector((-0.40,1.35,0)), Vector((-0.62,1.35,0))),
    "leftHand": (Vector((-0.62,1.35,0)), Vector((-0.72,1.35,0))),
    "rightUpperArm": (Vector((0.15,1.35,0)), Vector((0.40,1.35,0))),
    "rightLowerArm": (Vector((0.40,1.35,0)), Vector((0.62,1.35,0))),
    "rightHand": (Vector((0.62,1.35,0)), Vector((0.72,1.35,0))),
    "leftUpperLeg": (Vector((-0.09,0.85,0)), Vector((-0.09,0.48,0))),
    "leftLowerLeg": (Vector((-0.09,0.48,0)), Vector((-0.09,0.05,0))),
    "leftFoot": (Vector((-0.09,0.05,0)), Vector((-0.09,0.00,0.10))),
    "rightUpperLeg": (Vector((0.09,0.85,0)), Vector((0.09,0.48,0))),
    "rightLowerLeg": (Vector((0.09,0.48,0)), Vector((0.09,0.05,0))),
    "rightFoot": (Vector((0.09,0.05,0)), Vector((0.09,0.00,0.10))),
  }

  created = {}
  for name,(h,t) in bones.items():
    b = arm.edit_bones.new(name)
    b.head = h
    b.tail = t
    created[name] = b

  # parent chain (minimal)
  created["spine"].parent = created["hips"]
  created["chest"].parent = created["spine"]
  created["upperChest"].parent = created["chest"]
  created["neck"].parent = created["upperChest"]
  created["head"].parent = created["neck"]

  created["leftUpperArm"].parent = created["upperChest"]
  created["leftLowerArm"].parent = created["leftUpperArm"]
  created["leftHand"].parent = created["leftLowerArm"]

  created["rightUpperArm"].parent = created["upperChest"]
  created["rightLowerArm"].parent = created["rightUpperArm"]
  created["rightHand"].parent = created["rightLowerArm"]

  created["leftUpperLeg"].parent = created["hips"]
  created["leftLowerLeg"].parent = created["leftUpperLeg"]
  created["leftFoot"].parent = created["leftLowerLeg"]

  created["rightUpperLeg"].parent = created["hips"]
  created["rightLowerLeg"].parent = created["rightUpperLeg"]
  created["rightFoot"].parent = created["rightLowerLeg"]

  bpy.ops.object.mode_set(mode='OBJECT')
  return arm_obj

def main(inp, outp):
  clear_scene()
  import_glb(inp)

  # pick first mesh object
  mesh_obj = next(o for o in bpy.data.objects if o.type == 'MESH')
  arm_obj = create_vrm18_armature()

  # select mesh then armature
  bpy.context.view_layer.objects.active = arm_obj
  mesh_obj.select_set(True)
  arm_obj.select_set(True)

  # Automatic weights (Bone Heat 방식)
  bpy.ops.object.parent_set(type='ARMATURE_AUTO')

  export_glb(outp)

if __name__ == "__main__":
  ap = argparse.ArgumentParser()
  ap.add_argument("--input", required=True)
  ap.add_argument("--output", required=True)
  args = ap.parse_args()
  main(args.input, args.output)
```

Blender의 자동 가중치(Bone Heat)는 위에서 언급한 heat diffusion 계열 방식과 같은 형태의 확산 방정식을 사용한다는 점이 BoneGlow 논문에서 직접적으로 기술됩니다(Blender 내부 bone heat 구현을 언급). citeturn14view1turn12view0turn14view0

### “Voxel Heat Diffuse Skinning” 애드온 적용(주의점 포함)

`Voxel Heat Diffuse Skinning`은 BlenderMarket 기반의 유료 애드온으로, “physically based energy attenuation”, “Surface Heat Diffuse Skinning” 등을 포함하며, Blender v2.78~v3.2 지원 및 bone heat weighting 실패/누락/불만족을 해결하는 용도라고 설명됩니다. entity["company","Blender Market","blender addon marketplace"] citeturn5view2turn4search6

다만 이 애드온은 **상용 라이선스/설치 파일 관리가 필요**하므로, “서버에서 자동 설치/사용”을 하려면 (1) 운영 환경에 애드온 파일을 배포할 권리, (2) Blender 환경에서 애드온 활성화 자동화, (3) 버전 호환(당신의 Blender 3.0.1은 지원 범위에 포함) 같은 운영 이슈를 함께 해결해야 합니다. citeturn5view2

### 서버사이드에서 자주 맞닥뜨리는 엣지 케이스와 안정화 팁

- **Bone Heat Weighting 실패(“failed to find solution…”)**: 스케일이 너무 작을 때 스케일업 후 자동 가중치를 적용하면 해결되는 케이스가 보고되어 있습니다. citeturn6search7
- **중복 정점/지오메트리 문제**: 중복 정점이 많아 실패했고 “remove doubles”로 해결된 사례가 있습니다. citeturn4search2
- **의류/몸통 겹침(레이어)**: 기본 Bone Heat도 arm/chest에서 잘못 붙는 사례가 문헌에 존재하므로(앞서 설명), 의류는 특히 “분할 후 가중치 전이” 또는 애드온 사용이 유리한 경우가 많습니다. citeturn14view1turn5view2

## 최종 추천 조합과 단계별 구현 플랜

아래 플랜은 “브라우저 <3초”를 우선 달성하면서도 품질을 단계적으로 끌어올리는 구성입니다. Pinocchio가 “축/포즈/비율 가정”을 두는 이유는 자동 리깅이 근본적으로 ill‑posed이기 때문이므로, (분할·정렬·제약)으로 가정을 강제하는 방향이 안정적입니다. citeturn15view3turn15view0turn13view2

### Phase 1: 즉시 “쓸만한 결과”를 내는 최단 경로

목표는 “Cross‑bleeding 제거 + 팔 올림 시 몸통 찢어짐 크게 완화”입니다.

1) **Orientation 스캔 기반 정렬(Q4의 24 후보 점수 방식)**  
   최소한 (Up, 좌우 대칭)만이라도 잡아 X=0 대칭 seed가 안정적으로 동작하게 만듭니다. VRM은 Right‑handed Y‑Up, metric을 강조합니다. citeturn19view0

2) **Q1 세그먼테이션(다중 시드 지오데식 라벨링)**  
   torso / leftSleeve / rightSleeve / collar(가능하면) 4개 라벨만으로도 효과가 큽니다. Shapira류가 concavity/이면각을 분할 경계로 쓰는 직관을 insulation으로 차용합니다. citeturn14view2turn1search6

3) **라벨별 bone 후보 제한 + “지오데식 거리 기반” 초기 weight**  
   torso 라벨: torso 계열 4~6개, sleeve 라벨: arm 3개(+upperChest 보정) 정도만 경쟁시키고, 초기 weight는 “메시 그래프 최단거리 기반 exp falloff”로 구성합니다(현재의 캡슐 거리 대신).

4) **짧은 반복 diffusing(20~40회) + top‑4**  
   이때 확산은 “라벨 내부에서만” 수행하여 cross‑bleeding이 다시 생기지 않게 합니다.

이 Phase 1은 Pinocchio의 핵심 메시(근접만으로는 실패, 구조를 반영해야 함)와 정합적입니다. citeturn13view2

### Phase 2: 1주 내 “프로덕션 근접” 품질

목표는 “팔 다양한 포즈(Up/Wave/Dab/Cross‑arms) 안정 + 경계(겨드랑이) 선명”입니다.

1) **표면 Bone Heat(핀occhio 식) 근사 구현을 라벨 내부에서 적용(Q2)**  
   위에 제시한 반복 업데이트를 “cotangent conductance + H anchor”로 바꿉니다. Pinocchio는 실제로 cotangent 라플라시안과 H, p를 이용해 선형 시스템을 구성합니다. citeturn14view0turn12view2

2) **H 항 설계를 “의류용”으로 수정**  
   Pinocchio의 “정점→bone 선분이 볼륨 내부면 H 적용”은 의류에서 어려우므로, 우선은 라벨 제한으로 대신하고, 가능하면 (간단 voxel SDF)로 “소매 안쪽” 같은 빈 공간에서 H를 감쇠시킵니다. citeturn14view0turn14view1

3) **본 피팅(Q3) 중 최소한 ‘스케일/오프셋’ 자동화**  
   Pinocchio도 캐릭터를 unit cube로 리스케일해 허용오차를 상대화합니다. citeturn15view2  
   브라우저에서는 VRM 골격 높이(발~머리) 기준으로 의류를 스케일/정렬하고, 어깨 높이를 추정해 upperArm 위치 오프셋만 보정해도 성능 대비 효과가 큽니다.

4) **품질 디버깅 툴링**  
   각 라벨/본의 weight를 색으로 표시해 “오염이 어디서 시작되는지”를 눈으로 확인합니다(Phase 2에서 필수).

### Phase 3: 상용 서비스 수준

목표는 “최악의 의류 메시에서도 일정 품질 보장 + 브라우저 실패 시 자동 복구”입니다.

1) **서버사이드 Blender 리깅을 fallback으로 연결(Q5)**  
   브라우저가 “시간 초과(>3초) / 분할 실패 / 품질 점수 낮음”이면 서버로 보내 고품질 리깅을 받아옵니다. Blender는 headless 실행이 널리 쓰이며 기본 CLI 형태가 알려져 있습니다. citeturn4search7turn4search11

2) **애드온(가능 시) 또는 후처리 기반 보정**  
   `Voxel Heat Diffuse Skinning`은 bone heat weighting 실패/누락/불만족을 해결하는 목적과 기능을 명시합니다. citeturn5view2turn4search6  
   라이선스/운영이 가능하면 Phase 3에서 가장 큰 품질 점프를 기대할 수 있습니다.

3) **캐싱/재사용**  
   동일 의류 GLB(해시) + 동일 VRM 골격(또는 표준 18본) 조합이면 리깅 결과를 캐싱하여 10초 목표를 안정적으로 만족시키고, 서버 비용을 줄입니다(운영 설계).

이 최종 구조는 “브라우저는 빠른 근사로 UX 유지, 서버는 품질 보장”이라는 분업이며, Pinocchio가 지적하는 근접 기반 실패, Bone Heat의 arm/chest 실패 모드, VRM 좌표/포즈 표준화 맥락을 모두 반영한 현실적인 타협점입니다. citeturn13view2turn14view1turn19view0turn15view0
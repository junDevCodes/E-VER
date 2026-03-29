/**
 * GLB 본(Bone) 구조 정밀 비교 스크립트
 *
 * 두 GLB 파일의 바이너리에서 JSON 청크를 추출하여
 * nodes, skins, meshes, accessors를 비교 분석한다.
 *
 * 비교 항목:
 *   1. 본 개수 비교
 *   2. 본 이름 목록 (인덱스 순서대로)
 *   3. 본 계층 구조 (parent-child 관계)
 *   4. 본 이름 일치/불일치
 *   5. skin의 joints 배열 순서
 *   6. 각 본의 translation/rotation (rest pose) 차이
 *   7. 메쉬 속성 (JOINTS_0, WEIGHTS_0 존재 여부)
 *   8. accessor 정보 (inverseBindMatrices)
 *
 * 사용법: node scripts/compare-glb-bones.mjs
 */

import { readFileSync } from "fs";
import { resolve, basename } from "path";

// ========== GLB 파싱 ==========

/** GLB 파일에서 JSON 청크를 파싱하여 반환 */
function parseGlbJson(filePath) {
  const buf = readFileSync(filePath);

  // GLB 헤더: magic(4) + version(4) + length(4) = 12 바이트
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546c67) {
    throw new Error("유효하지 않은 GLB 매직 넘버: 0x" + magic.toString(16));
  }

  const version = buf.readUInt32LE(4);
  const totalLength = buf.readUInt32LE(8);

  // 첫 번째 청크 (JSON)
  const chunkLength = buf.readUInt32LE(12);
  const chunkType = buf.readUInt32LE(16);
  if (chunkType !== 0x4e4f534a) {
    throw new Error("첫 번째 청크가 JSON이 아닙니다.");
  }

  const jsonStr = buf.toString("utf8", 20, 20 + chunkLength);
  const gltf = JSON.parse(jsonStr);

  return { gltf, version, totalLength, fileSize: buf.length };
}

// ========== 유틸리티 ==========

function getNodeName(nodes, idx) {
  if (idx === undefined || idx === null) return "(없음)";
  const node = nodes[idx];
  if (!node) return `(노드 #${idx} 존재하지 않음)`;
  return node.name || `(이름 없음 #${idx})`;
}

/** 노드 부모 맵 구축: childIdx -> parentIdx */
function buildParentMap(nodes) {
  const parentMap = {};
  for (let i = 0; i < nodes.length; i++) {
    const children = nodes[i]?.children || [];
    for (const childIdx of children) {
      parentMap[childIdx] = i;
    }
  }
  return parentMap;
}

/** 벡터 차이의 유클리디안 거리 */
function vecDistance(a, b) {
  if (!a || !b || a.length !== b.length) return null;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += (a[i] - b[i]) ** 2;
  }
  return Math.sqrt(sum);
}

/** 벡터를 문자열로 포맷 */
function vecStr(v, precision = 4) {
  if (!v) return "(없음)";
  return "[" + v.map((x) => x.toFixed(precision)).join(", ") + "]";
}

const SEP = "=".repeat(100);
const SUBSEP = "-".repeat(100);

// ========== 개별 파일 분석 ==========

function analyzeFile(filePath) {
  const { gltf, version, totalLength, fileSize } = parseGlbJson(filePath);
  const nodes = gltf.nodes || [];
  const skins = gltf.skins || [];
  const meshes = gltf.meshes || [];
  const accessors = gltf.accessors || [];
  const bufferViews = gltf.bufferViews || [];
  const parentMap = buildParentMap(nodes);

  // 스킨별 본 정보 추출
  const skinData = skins.map((skin, si) => {
    const joints = skin.joints || [];
    const bones = joints.map((nodeIdx, ji) => {
      const node = nodes[nodeIdx];
      return {
        jointIndex: ji,
        nodeIndex: nodeIdx,
        name: getNodeName(nodes, nodeIdx),
        parentNodeIndex: parentMap[nodeIdx],
        parentName:
          parentMap[nodeIdx] !== undefined
            ? getNodeName(nodes, parentMap[nodeIdx])
            : "(루트)",
        translation: node?.translation || null,
        rotation: node?.rotation || null,
        scale: node?.scale || null,
        children: node?.children || [],
        hasMesh: node?.mesh !== undefined,
        hasSkin: node?.skin !== undefined,
      };
    });

    return {
      skinIndex: si,
      skinName: skin.name || "(이름 없음)",
      skeleton: skin.skeleton,
      skeletonName:
        skin.skeleton !== undefined
          ? getNodeName(nodes, skin.skeleton)
          : "(없음)",
      inverseBindMatricesAccessor: skin.inverseBindMatrices,
      jointCount: joints.length,
      joints: joints,
      bones: bones,
    };
  });

  // 메쉬 속성 분석
  const meshData = meshes.map((mesh, mi) => {
    const prims = (mesh.primitives || []).map((prim, pi) => {
      const attrs = prim.attributes || {};
      return {
        primIndex: pi,
        mode: prim.mode,
        material: prim.material,
        hasJOINTS_0: "JOINTS_0" in attrs,
        hasWEIGHTS_0: "WEIGHTS_0" in attrs,
        hasJOINTS_1: "JOINTS_1" in attrs,
        hasWEIGHTS_1: "WEIGHTS_1" in attrs,
        hasPOSITION: "POSITION" in attrs,
        hasNORMAL: "NORMAL" in attrs,
        hasTANGENT: "TANGENT" in attrs,
        hasTEXCOORD_0: "TEXCOORD_0" in attrs,
        allAttributes: Object.keys(attrs),
        indices: prim.indices,
      };
    });

    return {
      meshIndex: mi,
      meshName: mesh.name || "(이름 없음)",
      primitiveCount: prims.length,
      primitives: prims,
    };
  });

  // accessor 정보 (inverseBindMatrices용)
  const ibmAccessors = skinData
    .filter((s) => s.inverseBindMatricesAccessor !== undefined)
    .map((s) => {
      const accIdx = s.inverseBindMatricesAccessor;
      const acc = accessors[accIdx];
      if (!acc) return { skinName: s.skinName, accessorIndex: accIdx, error: "accessor 없음" };
      return {
        skinName: s.skinName,
        accessorIndex: accIdx,
        componentType: acc.componentType,
        count: acc.count,
        type: acc.type,
        byteOffset: acc.byteOffset,
        bufferView: acc.bufferView,
        bufferViewInfo: acc.bufferView !== undefined ? bufferViews[acc.bufferView] : null,
      };
    });

  return {
    fileName: basename(filePath),
    filePath,
    fileSize,
    glTFVersion: version,
    totalLength,
    generator: gltf.asset?.generator || "(알 수 없음)",
    assetVersion: gltf.asset?.version || "(알 수 없음)",
    nodeCount: nodes.length,
    skinCount: skins.length,
    meshCount: meshes.length,
    animationCount: (gltf.animations || []).length,
    accessorCount: accessors.length,
    nodes,
    parentMap,
    skinData,
    meshData,
    ibmAccessors,
  };
}

// ========== 개별 파일 출력 ==========

function printFileInfo(info) {
  console.log(SEP);
  console.log(`파일: ${info.fileName}`);
  console.log(SEP);
  console.log(`  경로: ${info.filePath}`);
  console.log(`  파일 크기: ${(info.fileSize / 1024 / 1024).toFixed(2)} MB (${info.fileSize.toLocaleString()} bytes)`);
  console.log(`  glTF 버전: ${info.assetVersion}`);
  console.log(`  생성기: ${info.generator}`);
  console.log(`  총 노드 수: ${info.nodeCount}`);
  console.log(`  총 스킨 수: ${info.skinCount}`);
  console.log(`  총 메쉬 수: ${info.meshCount}`);
  console.log(`  총 애니메이션 수: ${info.animationCount}`);
  console.log(`  총 accessor 수: ${info.accessorCount}`);

  // 스킨 정보 출력
  for (const skin of info.skinData) {
    console.log(`\n  --- 스킨 #${skin.skinIndex}: "${skin.skinName}" ---`);
    console.log(`  조인트(본) 개수: ${skin.jointCount}`);
    console.log(`  스켈레톤 루트: #${skin.skeleton} ("${skin.skeletonName}")`);
    console.log(`  inverseBindMatrices accessor: #${skin.inverseBindMatricesAccessor}`);

    console.log(`\n  본 목록 (joints 배열 순서):`);
    const hdr = "    " +
      "J#".padEnd(5) +
      "N#".padEnd(6) +
      "본 이름".padEnd(35) +
      "부모 본".padEnd(35) +
      "translation".padEnd(30) +
      "rotation".padEnd(35) +
      "scale";
    console.log(hdr);
    console.log("    " + "-".repeat(hdr.length));

    for (const bone of skin.bones) {
      const line = "    " +
        String(bone.jointIndex).padEnd(5) +
        String(bone.nodeIndex).padEnd(6) +
        bone.name.padEnd(35) +
        bone.parentName.padEnd(35) +
        vecStr(bone.translation).padEnd(30) +
        vecStr(bone.rotation).padEnd(35) +
        vecStr(bone.scale);
      console.log(line);
    }
  }

  // 메쉬 정보 출력
  console.log(`\n  --- 메쉬 정보 ---`);
  for (const mesh of info.meshData) {
    console.log(`  메쉬 #${mesh.meshIndex}: "${mesh.meshName}" (${mesh.primitiveCount}개 primitive)`);
    for (const prim of mesh.primitives) {
      const skinAttrs = [];
      if (prim.hasJOINTS_0) skinAttrs.push("JOINTS_0");
      if (prim.hasWEIGHTS_0) skinAttrs.push("WEIGHTS_0");
      if (prim.hasJOINTS_1) skinAttrs.push("JOINTS_1");
      if (prim.hasWEIGHTS_1) skinAttrs.push("WEIGHTS_1");
      const skinAttrStr = skinAttrs.length > 0 ? skinAttrs.join(", ") : "(없음 - 스키닝 미적용)";
      console.log(`    primitive #${prim.primIndex}: 속성=[${prim.allAttributes.join(", ")}]`);
      console.log(`      스키닝 속성: ${skinAttrStr}`);
      console.log(`      기본 속성: POSITION=${prim.hasPOSITION}, NORMAL=${prim.hasNORMAL}, TANGENT=${prim.hasTANGENT}, TEXCOORD_0=${prim.hasTEXCOORD_0}`);
    }
  }

  // IBM accessor 정보
  if (info.ibmAccessors.length > 0) {
    console.log(`\n  --- inverseBindMatrices Accessor 정보 ---`);
    for (const ibm of info.ibmAccessors) {
      console.log(`  스킨 "${ibm.skinName}" → accessor #${ibm.accessorIndex}:`);
      if (ibm.error) {
        console.log(`    오류: ${ibm.error}`);
      } else {
        const compTypeMap = { 5120: "BYTE", 5121: "UNSIGNED_BYTE", 5122: "SHORT", 5123: "UNSIGNED_SHORT", 5125: "UNSIGNED_INT", 5126: "FLOAT" };
        console.log(`    componentType: ${ibm.componentType} (${compTypeMap[ibm.componentType] || "알 수 없음"})`);
        console.log(`    type: ${ibm.type}`);
        console.log(`    count: ${ibm.count} (= 본 개수와 일치해야 함)`);
        if (ibm.bufferViewInfo) {
          console.log(`    bufferView #${ibm.bufferView}: byteOffset=${ibm.bufferViewInfo.byteOffset || 0}, byteLength=${ibm.bufferViewInfo.byteLength}`);
        }
      }
    }
  }

  // 노드 계층 구조 트리 출력
  console.log(`\n  --- 노드 계층 구조 (트리) ---`);
  const rootNodes = [];
  for (let i = 0; i < info.nodes.length; i++) {
    if (info.parentMap[i] === undefined) {
      rootNodes.push(i);
    }
  }

  function printTree(nodeIdx, depth) {
    const node = info.nodes[nodeIdx];
    const prefix = "  ".repeat(depth + 1);
    const name = getNodeName(info.nodes, nodeIdx);
    let tags = [];
    if (node?.mesh !== undefined) tags.push("메쉬");
    if (node?.skin !== undefined) tags.push("스킨");
    // 이 노드가 조인트인지 확인
    for (const skin of info.skinData) {
      if (skin.joints.includes(nodeIdx)) {
        tags.push(`조인트(스킨#${skin.skinIndex})`);
        break;
      }
    }
    const tagStr = tags.length > 0 ? ` [${tags.join(", ")}]` : "";
    console.log(`${prefix}|- #${nodeIdx} ${name}${tagStr}`);
    const children = node?.children || [];
    for (const childIdx of children) {
      printTree(childIdx, depth + 1);
    }
  }

  for (const rootIdx of rootNodes) {
    printTree(rootIdx, 1);
  }

  console.log("");
}

// ========== 비교 로직 ==========

function compareFiles(infoA, infoB) {
  console.log("\n" + SEP);
  console.log("정밀 비교 결과");
  console.log(`  A (기존 모델): ${infoA.fileName}`);
  console.log(`  B (새 모델):   ${infoB.fileName}`);
  console.log(SEP);

  // ===== 1. 기본 메타데이터 비교 =====
  console.log("\n[1] 기본 메타데이터 비교");
  console.log(SUBSEP);
  const metaFields = [
    ["파일 크기", `${(infoA.fileSize / 1024 / 1024).toFixed(2)} MB`, `${(infoB.fileSize / 1024 / 1024).toFixed(2)} MB`],
    ["생성기", infoA.generator, infoB.generator],
    ["glTF 버전", infoA.assetVersion, infoB.assetVersion],
    ["노드 수", infoA.nodeCount, infoB.nodeCount],
    ["스킨 수", infoA.skinCount, infoB.skinCount],
    ["메쉬 수", infoA.meshCount, infoB.meshCount],
    ["애니메이션 수", infoA.animationCount, infoB.animationCount],
    ["accessor 수", infoA.accessorCount, infoB.accessorCount],
  ];
  for (const [label, a, b] of metaFields) {
    const match = String(a) === String(b) ? "  [일치]" : "  [차이]";
    console.log(`  ${label.padEnd(15)} A: ${String(a).padEnd(30)} B: ${String(b).padEnd(30)}${match}`);
  }

  // 스킨이 없으면 비교 불가
  if (infoA.skinData.length === 0 || infoB.skinData.length === 0) {
    console.log("\n[!] 하나 이상의 파일에 스킨이 없습니다. 본 비교를 할 수 없습니다.");
    return;
  }

  const skinA = infoA.skinData[0];
  const skinB = infoB.skinData[0];

  // ===== 2. 본 개수 비교 =====
  console.log("\n[2] 본 개수 비교");
  console.log(SUBSEP);
  console.log(`  A (${skinA.skinName}): ${skinA.jointCount}개 본`);
  console.log(`  B (${skinB.skinName}): ${skinB.jointCount}개 본`);
  if (skinA.jointCount === skinB.jointCount) {
    console.log(`  → 본 개수 일치 (${skinA.jointCount}개)`);
  } else {
    console.log(`  → 본 개수 차이: ${Math.abs(skinA.jointCount - skinB.jointCount)}개`);
  }

  console.log(`\n  스켈레톤 루트:`);
  console.log(`    A: #${skinA.skeleton} ("${skinA.skeletonName}")`);
  console.log(`    B: #${skinB.skeleton} ("${skinB.skeletonName}")`);

  // ===== 3. 본 이름 목록 (인덱스 순서대로) =====
  console.log("\n[3] 본 이름 목록 비교 (joints 배열 인덱스 순서)");
  console.log(SUBSEP);

  const maxLen = Math.max(skinA.jointCount, skinB.jointCount);
  const hdr3 = "  " + "J#".padEnd(5) + "A 본 이름".padEnd(40) + "B 본 이름".padEnd(40) + "일치";
  console.log(hdr3);
  console.log("  " + "-".repeat(hdr3.length));

  let nameMatchCount = 0;
  let nameMismatchCount = 0;
  for (let i = 0; i < maxLen; i++) {
    const aName = i < skinA.bones.length ? skinA.bones[i].name : "(없음)";
    const bName = i < skinB.bones.length ? skinB.bones[i].name : "(없음)";
    const match = aName === bName;
    if (match) nameMatchCount++;
    else nameMismatchCount++;
    const matchStr = match ? "[O]" : "[X]";
    console.log(`  ${String(i).padEnd(5)}${aName.padEnd(40)}${bName.padEnd(40)}${matchStr}`);
  }
  console.log(`\n  이름 일치: ${nameMatchCount}개, 불일치: ${nameMismatchCount}개`);

  // ===== 4. 본 이름 집합 비교 (순서 무관) =====
  console.log("\n[4] 본 이름 집합 비교 (순서 무관)");
  console.log(SUBSEP);

  const aNamesSet = new Set(skinA.bones.map((b) => b.name));
  const bNamesSet = new Set(skinB.bones.map((b) => b.name));

  const commonNames = [...aNamesSet].filter((n) => bNamesSet.has(n));
  const onlyInA = [...aNamesSet].filter((n) => !bNamesSet.has(n));
  const onlyInB = [...bNamesSet].filter((n) => !aNamesSet.has(n));

  console.log(`  양쪽 모두 존재하는 본: ${commonNames.length}개`);
  if (commonNames.length > 0) {
    for (const name of commonNames) {
      const aIdx = skinA.bones.findIndex((b) => b.name === name);
      const bIdx = skinB.bones.findIndex((b) => b.name === name);
      const idxInfo = aIdx === bIdx ? `동일 인덱스 [${aIdx}]` : `인덱스 다름 A[${aIdx}] B[${bIdx}]`;
      console.log(`    ${name} → ${idxInfo}`);
    }
  }

  if (onlyInA.length > 0) {
    console.log(`\n  A에만 있는 본 (${onlyInA.length}개):`);
    for (const name of onlyInA) {
      const idx = skinA.bones.findIndex((b) => b.name === name);
      console.log(`    - [${idx}] ${name}`);
    }
  } else {
    console.log(`\n  A에만 있는 본: 없음`);
  }

  if (onlyInB.length > 0) {
    console.log(`\n  B에만 있는 본 (${onlyInB.length}개):`);
    for (const name of onlyInB) {
      const idx = skinB.bones.findIndex((b) => b.name === name);
      console.log(`    - [${idx}] ${name}`);
    }
  } else {
    console.log(`\n  B에만 있는 본: 없음`);
  }

  // ===== 5. 본 계층 구조 (parent-child) 비교 =====
  console.log("\n[5] 본 계층 구조 (parent-child 관계) 비교");
  console.log(SUBSEP);

  // 이름 기준으로 부모-자식 관계 비교
  let hierarchyMatch = 0;
  let hierarchyMismatch = 0;
  const hierarchyDiffs = [];

  for (const name of commonNames) {
    const aBone = skinA.bones.find((b) => b.name === name);
    const bBone = skinB.bones.find((b) => b.name === name);

    if (aBone.parentName === bBone.parentName) {
      hierarchyMatch++;
    } else {
      hierarchyMismatch++;
      hierarchyDiffs.push({
        name,
        aParent: aBone.parentName,
        bParent: bBone.parentName,
      });
    }
  }

  console.log(`  부모 관계 일치: ${hierarchyMatch}개`);
  console.log(`  부모 관계 불일치: ${hierarchyMismatch}개`);

  if (hierarchyDiffs.length > 0) {
    console.log(`\n  부모 관계 차이 상세:`);
    for (const diff of hierarchyDiffs) {
      console.log(`    본: "${diff.name}"`);
      console.log(`      A 부모: "${diff.aParent}"`);
      console.log(`      B 부모: "${diff.bParent}"`);
    }
  }

  // 자식 노드 비교 (공통 본에 대해)
  console.log(`\n  자식 노드 비교 (공통 본에 대해):`);
  let childMatch = 0;
  let childMismatch = 0;
  for (const name of commonNames) {
    const aBone = skinA.bones.find((b) => b.name === name);
    const bBone = skinB.bones.find((b) => b.name === name);

    // A에서 이 본의 자식 이름들
    const aChildNames = (aBone.children || [])
      .map((ci) => getNodeName(infoA.nodes, ci))
      .sort();
    const bChildNames = (bBone.children || [])
      .map((ci) => getNodeName(infoB.nodes, ci))
      .sort();

    const aStr = JSON.stringify(aChildNames);
    const bStr = JSON.stringify(bChildNames);

    if (aStr === bStr) {
      childMatch++;
    } else {
      childMismatch++;
      console.log(`    본 "${name}":`);
      console.log(`      A 자식: ${aStr}`);
      console.log(`      B 자식: ${bStr}`);
    }
  }
  if (childMismatch === 0) {
    console.log(`    모든 공통 본의 자식 관계가 일치합니다. (${childMatch}개)`);
  } else {
    console.log(`\n    자식 일치: ${childMatch}개, 불일치: ${childMismatch}개`);
  }

  // ===== 6. 본의 translation/rotation (rest pose) 차이 =====
  console.log("\n[6] 본 Rest Pose (translation / rotation / scale) 차이");
  console.log(SUBSEP);

  const THRESHOLD_T = 0.0001; // translation 임계값
  const THRESHOLD_R = 0.0001; // rotation 임계값
  const THRESHOLD_S = 0.0001; // scale 임계값

  let poseMatch = 0;
  let poseDiffs = [];

  for (const name of commonNames) {
    const aBone = skinA.bones.find((b) => b.name === name);
    const bBone = skinB.bones.find((b) => b.name === name);

    const tDist = vecDistance(
      aBone.translation || [0, 0, 0],
      bBone.translation || [0, 0, 0]
    );
    const rDist = vecDistance(
      aBone.rotation || [0, 0, 0, 1],
      bBone.rotation || [0, 0, 0, 1]
    );
    const sDist = vecDistance(
      aBone.scale || [1, 1, 1],
      bBone.scale || [1, 1, 1]
    );

    const hasTDiff = tDist !== null && tDist > THRESHOLD_T;
    const hasRDiff = rDist !== null && rDist > THRESHOLD_R;
    const hasSDiff = sDist !== null && sDist > THRESHOLD_S;

    if (hasTDiff || hasRDiff || hasSDiff) {
      poseDiffs.push({
        name,
        aT: aBone.translation,
        bT: bBone.translation,
        tDist,
        aR: aBone.rotation,
        bR: bBone.rotation,
        rDist,
        aS: aBone.scale,
        bS: bBone.scale,
        sDist,
        hasTDiff,
        hasRDiff,
        hasSDiff,
      });
    } else {
      poseMatch++;
    }
  }

  console.log(`  Rest Pose 일치: ${poseMatch}개`);
  console.log(`  Rest Pose 차이: ${poseDiffs.length}개`);

  if (poseDiffs.length > 0) {
    console.log(`\n  Rest Pose 차이 상세:`);
    for (const d of poseDiffs) {
      console.log(`\n    본: "${d.name}"`);
      if (d.hasTDiff) {
        console.log(`      translation: A=${vecStr(d.aT)}  B=${vecStr(d.bT)}  거리=${d.tDist.toFixed(6)}`);
      }
      if (d.hasRDiff) {
        console.log(`      rotation:    A=${vecStr(d.aR)}  B=${vecStr(d.bR)}  거리=${d.rDist.toFixed(6)}`);
      }
      if (d.hasSDiff) {
        console.log(`      scale:       A=${vecStr(d.aS)}  B=${vecStr(d.bS)}  거리=${d.sDist.toFixed(6)}`);
      }
    }
  }

  // ===== 7. skin joints 배열 순서 비교 =====
  console.log("\n[7] Skin Joints 배열 순서 비교 (raw node index)");
  console.log(SUBSEP);

  console.log(`  A joints 배열 길이: ${skinA.joints.length}`);
  console.log(`  B joints 배열 길이: ${skinB.joints.length}`);

  const minJoints = Math.min(skinA.joints.length, skinB.joints.length);
  let jointOrderMatch = 0;
  let jointOrderDiffs = [];
  for (let i = 0; i < minJoints; i++) {
    const aNodeIdx = skinA.joints[i];
    const bNodeIdx = skinB.joints[i];
    const aName = getNodeName(infoA.nodes, aNodeIdx);
    const bName = getNodeName(infoB.nodes, bNodeIdx);
    if (aName === bName) {
      jointOrderMatch++;
    } else {
      jointOrderDiffs.push({ jointIdx: i, aNodeIdx, bNodeIdx, aName, bName });
    }
  }

  console.log(`  이름 기준 순서 일치: ${jointOrderMatch}/${minJoints}`);
  if (jointOrderDiffs.length > 0) {
    console.log(`  순서 불일치 상세:`);
    for (const d of jointOrderDiffs) {
      console.log(`    joints[${d.jointIdx}]: A=#${d.aNodeIdx} "${d.aName}" / B=#${d.bNodeIdx} "${d.bName}"`);
    }
  }

  // ===== 8. 메쉬 속성 비교 =====
  console.log("\n[8] 메쉬 속성 비교 (스키닝 관련)");
  console.log(SUBSEP);

  console.log(`  A 메쉬 수: ${infoA.meshData.length}`);
  console.log(`  B 메쉬 수: ${infoB.meshData.length}`);

  const printMeshSummary = (label, meshData) => {
    for (const mesh of meshData) {
      console.log(`\n  [${label}] 메쉬 #${mesh.meshIndex}: "${mesh.meshName}"`);
      for (const prim of mesh.primitives) {
        const j0 = prim.hasJOINTS_0 ? "있음" : "없음";
        const w0 = prim.hasWEIGHTS_0 ? "있음" : "없음";
        const j1 = prim.hasJOINTS_1 ? "있음" : "없음";
        const w1 = prim.hasWEIGHTS_1 ? "있음" : "없음";
        console.log(`    prim #${prim.primIndex}: JOINTS_0=${j0}, WEIGHTS_0=${w0}, JOINTS_1=${j1}, WEIGHTS_1=${w1}`);
        console.log(`      전체 속성: ${prim.allAttributes.join(", ")}`);
      }
    }
  };

  printMeshSummary("A", infoA.meshData);
  printMeshSummary("B", infoB.meshData);

  // ===== 9. inverseBindMatrices accessor 비교 =====
  console.log("\n[9] inverseBindMatrices Accessor 비교");
  console.log(SUBSEP);

  const printIBM = (label, ibms) => {
    for (const ibm of ibms) {
      console.log(`  [${label}] 스킨 "${ibm.skinName}" → accessor #${ibm.accessorIndex}:`);
      if (ibm.error) {
        console.log(`    오류: ${ibm.error}`);
      } else {
        const compTypeMap = { 5120: "BYTE", 5121: "UNSIGNED_BYTE", 5122: "SHORT", 5123: "UNSIGNED_SHORT", 5125: "UNSIGNED_INT", 5126: "FLOAT" };
        console.log(`    type=${ibm.type}, componentType=${ibm.componentType}(${compTypeMap[ibm.componentType] || "?"}), count=${ibm.count}`);
      }
    }
  };

  printIBM("A", infoA.ibmAccessors);
  printIBM("B", infoB.ibmAccessors);

  if (infoA.ibmAccessors.length > 0 && infoB.ibmAccessors.length > 0) {
    const ibmA = infoA.ibmAccessors[0];
    const ibmB = infoB.ibmAccessors[0];
    if (!ibmA.error && !ibmB.error) {
      if (ibmA.count !== ibmB.count) {
        console.log(`\n  [!] IBM count 차이: A=${ibmA.count}, B=${ibmB.count} (본 개수와 맞아야 함)`);
      } else {
        console.log(`\n  IBM count 일치: ${ibmA.count}`);
      }
      if (ibmA.type !== ibmB.type) {
        console.log(`  [!] IBM type 차이: A=${ibmA.type}, B=${ibmB.type}`);
      }
      if (ibmA.componentType !== ibmB.componentType) {
        console.log(`  [!] IBM componentType 차이: A=${ibmA.componentType}, B=${ibmB.componentType}`);
      }
    }
  }

  // ===== 10. 종합 요약 =====
  console.log("\n" + SEP);
  console.log("종합 요약");
  console.log(SEP);

  const issues = [];
  if (skinA.jointCount !== skinB.jointCount) {
    issues.push(`본 개수 차이: A=${skinA.jointCount}개, B=${skinB.jointCount}개`);
  }
  if (onlyInA.length > 0) {
    issues.push(`A에만 존재하는 본 ${onlyInA.length}개: ${onlyInA.join(", ")}`);
  }
  if (onlyInB.length > 0) {
    issues.push(`B에만 존재하는 본 ${onlyInB.length}개: ${onlyInB.join(", ")}`);
  }
  if (nameMismatchCount > 0) {
    issues.push(`joints 배열 인덱스 순서에서 이름 불일치 ${nameMismatchCount}개`);
  }
  if (hierarchyMismatch > 0) {
    issues.push(`부모-자식 관계 불일치 ${hierarchyMismatch}개`);
  }
  if (poseDiffs.length > 0) {
    issues.push(`Rest Pose 차이 ${poseDiffs.length}개 본`);
  }

  // 메쉬 스키닝 속성 체크
  const aMeshHasSkinning = infoA.meshData.some((m) => m.primitives.some((p) => p.hasJOINTS_0 && p.hasWEIGHTS_0));
  const bMeshHasSkinning = infoB.meshData.some((m) => m.primitives.some((p) => p.hasJOINTS_0 && p.hasWEIGHTS_0));
  if (!aMeshHasSkinning) issues.push("A 모델: 메쉬에 JOINTS_0/WEIGHTS_0 속성이 없음 (스키닝 미적용)");
  if (!bMeshHasSkinning) issues.push("B 모델: 메쉬에 JOINTS_0/WEIGHTS_0 속성이 없음 (스키닝 미적용)");

  if (issues.length === 0) {
    console.log("\n  모든 비교 항목이 일치합니다. 두 모델의 본 구조가 동일합니다.");
  } else {
    console.log(`\n  발견된 차이점 (${issues.length}개):`);
    for (let i = 0; i < issues.length; i++) {
      console.log(`  ${i + 1}. ${issues[i]}`);
    }
  }

  console.log("");
}

// ========== 메인 실행 ==========

const FILE_A = resolve("C:/Users/SSAFY/Downloads/demo_garments_assets/rigged_clothing_v3.glb");
const FILE_B = resolve("C:/Users/SSAFY/Downloads/demo_garments_assets/MsizeRigging.glb");

console.log("GLB 본 구조 정밀 비교 스크립트");
console.log(`실행 시각: ${new Date().toLocaleString("ko-KR")}`);
console.log(`A (기존 모델): ${FILE_A}`);
console.log(`B (새 모델):   ${FILE_B}`);
console.log("");

const infoA = analyzeFile(FILE_A);
printFileInfo(infoA);

const infoB = analyzeFile(FILE_B);
printFileInfo(infoB);

compareFiles(infoA, infoB);

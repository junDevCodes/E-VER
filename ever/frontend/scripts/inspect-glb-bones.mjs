/**
 * GLB 본(Bone) 구조 분석 스크립트
 *
 * GLB 바이너리 포맷에서 JSON 청크를 추출하여
 * 스킨(skin), 조인트(joint/bone) 정보를 출력한다.
 *
 * 사용법: node scripts/inspect-glb-bones.mjs [glb파일경로 ...]
 * 인자 없이 실행하면 public/models/ 아래 모든 알려진 GLB 파일을 분석한다.
 */

import { readFileSync, existsSync } from "fs";
import { resolve, basename } from "path";

function getNodeName(nodes, idx) {
  if (idx === undefined || idx === null) return "(없음)";
  const node = nodes[idx];
  if (!node) return "(노드 #" + idx + ")";
  return node.name || "(노드 #" + idx + ")";
}

/**
 * GLB 파일에서 JSON 청크를 파싱하여 반환
 */
function parseGlbJson(filePath) {
  const buf = readFileSync(filePath);

  // GLB 헤더: magic(4) + version(4) + length(4) = 12 바이트
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546c67) {
    throw new Error("유효하지 않은 GLB 매직 넘버: 0x" + magic.toString(16));
  }

  // 첫 번째 청크 (JSON)
  const chunkLength = buf.readUInt32LE(12);
  const chunkType = buf.readUInt32LE(16);
  if (chunkType !== 0x4e4f534a) {
    throw new Error("첫 번째 청크가 JSON이 아닙니다.");
  }

  const jsonStr = buf.toString("utf8", 20, 20 + chunkLength);
  return JSON.parse(jsonStr);
}

/**
 * 노드 부모 관계 맵 구축
 */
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

/**
 * 노드 계층 구조를 트리 형태로 출력
 */
function printNodeHierarchy(nodes) {
  const parentMap = buildParentMap(nodes);

  const rootNodes = [];
  for (let i = 0; i < nodes.length; i++) {
    if (parentMap[i] === undefined) {
      rootNodes.push(i);
    }
  }

  console.log("\n노드 계층 구조:");

  function printTree(nodeIdx, depth) {
    const node = nodes[nodeIdx];
    const prefix = "  ".repeat(depth);
    const name = getNodeName(nodes, nodeIdx);
    let suffix = "";
    if (node?.mesh !== undefined) suffix += " [메쉬]";
    if (node?.skin !== undefined) suffix += " [스킨]";
    console.log(prefix + "|- #" + nodeIdx + " " + name + suffix);

    const children = node?.children || [];
    for (const childIdx of children) {
      printTree(childIdx, depth + 1);
    }
  }

  for (const rootIdx of rootNodes) {
    printTree(rootIdx, 1);
  }
}

/**
 * glTF JSON에서 본(조인트) 구조를 추출하여 출력
 */
function analyzeBones(gltf, fileName) {
  const nodes = gltf.nodes || [];
  const skins = gltf.skins || [];

  console.log("=".repeat(80));
  console.log("파일: " + fileName);
  console.log("glTF 버전: " + (gltf.asset?.version || "알 수 없음"));
  console.log("생성기: " + (gltf.asset?.generator || "알 수 없음"));
  console.log("총 노드 수: " + nodes.length);
  console.log("총 스킨 수: " + skins.length);
  console.log("총 메쉬 수: " + (gltf.meshes || []).length);
  console.log("총 애니메이션 수: " + (gltf.animations || []).length);
  console.log("=".repeat(80));

  if (skins.length === 0) {
    console.log("[!] 스킨(Skin)이 없습니다. 리깅되지 않은 모델입니다.");
    printNodeHierarchy(nodes);
    console.log("");
    return { fileName, skins: [], nodes };
  }

  const parentMap = buildParentMap(nodes);
  const skinResults = [];

  for (let si = 0; si < skins.length; si++) {
    const skin = skins[si];
    const joints = skin.joints || [];
    const skinName = skin.name || "(이름 없음)";

    console.log("\n--- 스킨 #" + si + ': "' + skinName + '" ---');
    console.log("  조인트(본) 개수: " + joints.length);
    if (skin.skeleton !== undefined) {
      const skelName = getNodeName(nodes, skin.skeleton);
      console.log("  스켈레톤 루트 노드: #" + skin.skeleton + ' ("' + skelName + '")');
    }

    // 헤더
    console.log("");
    console.log(
      "  " +
        "인덱스".padEnd(8) +
        " " +
        "본 이름".padEnd(40) +
        " " +
        "부모 본".padEnd(40) +
        " 트랜스폼"
    );
    console.log(
      "  " +
        "-".repeat(8) +
        " " +
        "-".repeat(40) +
        " " +
        "-".repeat(40) +
        " " +
        "-".repeat(30)
    );

    const boneDetails = [];

    for (let ji = 0; ji < joints.length; ji++) {
      const nodeIdx = joints[ji];
      const node = nodes[nodeIdx];
      const boneName = getNodeName(nodes, nodeIdx);

      // 부모 본 찾기
      const parentNodeIdx = parentMap[nodeIdx];
      let parentBoneName = "(루트)";
      if (parentNodeIdx !== undefined) {
        parentBoneName = getNodeName(nodes, parentNodeIdx);
      }

      // 트랜스폼 정보
      const parts = [];
      if (node?.translation) {
        parts.push("T[" + node.translation.map((v) => v.toFixed(3)).join(", ") + "]");
      }
      if (node?.rotation) {
        parts.push("R[" + node.rotation.map((v) => v.toFixed(3)).join(", ") + "]");
      }
      if (node?.scale) {
        parts.push("S[" + node.scale.map((v) => v.toFixed(3)).join(", ") + "]");
      }
      const transform = parts.join(" ");

      console.log(
        "  " +
          String(ji).padEnd(8) +
          " " +
          boneName.padEnd(40) +
          " " +
          parentBoneName.padEnd(40) +
          " " +
          transform
      );

      boneDetails.push({
        index: ji,
        nodeIndex: nodeIdx,
        name: boneName,
        parentName: parentBoneName,
        parentNodeIndex: parentNodeIdx,
        translation: node?.translation || null,
        rotation: node?.rotation || null,
        scale: node?.scale || null,
      });
    }

    skinResults.push({
      skinIndex: si,
      skinName: skinName,
      jointCount: joints.length,
      bones: boneDetails,
    });

    // 본 이름 목록 (간결 버전)
    console.log("\n  본 이름 목록 (순서대로):");
    for (let ji = 0; ji < joints.length; ji++) {
      const nodeIdx = joints[ji];
      console.log("    [" + ji + "] " + getNodeName(nodes, nodeIdx));
    }
  }

  // 노드 트리도 출력
  printNodeHierarchy(nodes);

  console.log("");
  return { fileName, skins: skinResults, nodes };
}

/**
 * 두 모델의 본 구조를 비교
 */
function compareBones(results) {
  const skinned = results.filter((r) => r.skins.length > 0);
  if (skinned.length < 2) {
    console.log("\n비교할 스킨이 있는 모델이 2개 미만입니다. 비교를 건너뜁니다.\n");
    return;
  }

  console.log("\n" + "=".repeat(80));
  console.log("본 구조 비교");
  console.log("=".repeat(80));

  for (let i = 0; i < skinned.length; i++) {
    for (let j = i + 1; j < skinned.length; j++) {
      const a = skinned[i];
      const b = skinned[j];

      console.log("\n--- 비교: " + a.fileName + " vs " + b.fileName + " ---");

      const aBones = a.skins[0].bones;
      const bBones = b.skins[0].bones;

      console.log("  " + a.fileName + ": " + aBones.length + "개 본");
      console.log("  " + b.fileName + ": " + bBones.length + "개 본");

      // 이름 기반 비교
      const aNames = new Set(aBones.map((bone) => bone.name));
      const bNames = new Set(bBones.map((bone) => bone.name));

      const common = [...aNames].filter((n) => bNames.has(n));
      const onlyA = [...aNames].filter((n) => !bNames.has(n));
      const onlyB = [...bNames].filter((n) => !aNames.has(n));

      console.log("\n  공통 본 (" + common.length + "개):");
      for (const name of common) {
        const aIdx = aBones.findIndex((bone) => bone.name === name);
        const bIdx = bBones.findIndex((bone) => bone.name === name);
        const idxMatch = aIdx === bIdx ? " [O]" : " [X] (" + aIdx + " vs " + bIdx + ")";
        console.log("    " + name + " - 인덱스 일치:" + idxMatch);
      }

      if (onlyA.length > 0) {
        console.log("\n  " + a.fileName + "에만 있는 본 (" + onlyA.length + "개):");
        for (const name of onlyA) {
          console.log("    - " + name);
        }
      }

      if (onlyB.length > 0) {
        console.log("\n  " + b.fileName + "에만 있는 본 (" + onlyB.length + "개):");
        for (const name of onlyB) {
          console.log("    - " + name);
        }
      }

      // 순서 비교
      const minLen = Math.min(aBones.length, bBones.length);
      let orderMismatches = 0;
      for (let k = 0; k < minLen; k++) {
        if (aBones[k].name !== bBones[k].name) {
          orderMismatches++;
        }
      }
      console.log(
        "\n  순서 불일치: " + orderMismatches + "/" + minLen + " (처음 " + minLen + "개 기준)"
      );
    }
  }
  console.log("");
}

// === 메인 실행 ===

const args = process.argv.slice(2);
if (args.length === 0) {
  const modelsDir = resolve("public/models");
  const defaultFiles = [
    resolve(modelsDir, "garments/oversized-logo-hoodie.glb"),
    resolve(modelsDir, "sample_garment.glb"),
    resolve(modelsDir, "sample_20260311_rigged.glb"),
    resolve(modelsDir, "sample_20260311.glb"),
    resolve(modelsDir, "sample_custom.glb"),
    resolve(modelsDir, "628b6c44.glb"),
    resolve(modelsDir, "8a29bfd5.glb"),
  ];
  for (const f of defaultFiles) {
    if (existsSync(f)) {
      args.push(f);
    }
  }
}

console.log("분석할 GLB 파일 " + args.length + "개:\n");
for (const a of args) {
  console.log("  - " + basename(a));
}
console.log("");

const results = [];
for (const arg of args) {
  const filePath = resolve(arg);
  try {
    const gltf = parseGlbJson(filePath);
    const result = analyzeBones(gltf, basename(filePath));
    results.push(result);
  } catch (err) {
    console.error("오류 (" + basename(arg) + "): " + err.message);
  }
}

if (results.length >= 2) {
  compareBones(results);
}

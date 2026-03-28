export interface CategoryMaskSnapshot {
  data: Uint8Array;
  width: number;
  height: number;
}

// 전경 복원 대상: 머리카락, 얼굴 피부, 바디 피부(팔/손 포함)
const ALWAYS_SELECT_PATTERNS = ['hair', 'faceskin'] as const;

function normalizeLabel(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/** 전경 복원에 사용할 카테고리 인덱스를 고른다.
 *  bodyskin이 있으면 일반 skin은 중복 선택하지 않는다. */
export function resolveForegroundCategoryIndexes(labels: string[]): number[] {
  const normalizedLabels = labels.map(normalizeLabel);
  const result: number[] = [];
  let skinIndex = -1;
  let bodySkinIndex = -1;

  for (let i = 0; i < normalizedLabels.length; i += 1) {
    const label = normalizedLabels[i];

    if (
      ALWAYS_SELECT_PATTERNS.includes(
        label as (typeof ALWAYS_SELECT_PATTERNS)[number],
      )
    ) {
      result.push(i);
    } else if (label === 'bodyskin') {
      bodySkinIndex = i;
    } else if (label === 'skin') {
      skinIndex = i;
    }
  }

  // bodyskin이 있으면 우선 선택, 없으면 skin 폴백
  if (bodySkinIndex !== -1) {
    result.push(bodySkinIndex);
  } else if (skinIndex !== -1) {
    result.push(skinIndex);
  }

  return result.sort((a, b) => a - b);
}

/** category mask에서 전경 복원용 alpha 이미지를 만든다. */
export function buildForegroundMaskImageData(
  snapshot: CategoryMaskSnapshot,
  selectedCategoryIndexes: readonly number[],
): Uint8ClampedArray {
  const imageData = new Uint8ClampedArray(snapshot.data.length * 4);

  if (selectedCategoryIndexes.length === 0) {
    return imageData;
  }

  const selectedSet = new Set(selectedCategoryIndexes);

  for (let index = 0; index < snapshot.data.length; index += 1) {
    const selected = selectedSet.has(snapshot.data[index]);
    const imageOffset = index * 4;
    const alpha = selected ? 255 : 0;

    imageData[imageOffset] = 255;
    imageData[imageOffset + 1] = 255;
    imageData[imageOffset + 2] = 255;
    imageData[imageOffset + 3] = alpha;
  }

  return imageData;
}

export interface CategoryMaskSnapshot {
  data: Uint8Array;
  width: number;
  height: number;
}

const TARGET_LABEL_PATTERNS = ['hair', 'faceskin', 'bodyskin', 'skin'] as const;

function normalizeLabel(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/** 전경 복원에 사용할 카테고리 인덱스를 고른다. */
export function resolveForegroundCategoryIndexes(labels: string[]): number[] {
  const normalizedLabels = labels.map(normalizeLabel);
  const hasBodySkin = normalizedLabels.includes('bodyskin');

  return normalizedLabels.flatMap((label, index) => {
    if (label === 'skin' && hasBodySkin) {
      return [];
    }

    return TARGET_LABEL_PATTERNS.includes(label as (typeof TARGET_LABEL_PATTERNS)[number])
      ? [index]
      : [];
  });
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

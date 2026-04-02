export interface CategoryMaskSnapshot {
  data: Uint8Array;
  width: number;
  height: number;
}

export interface ForegroundCategorySelection {
  headCategoryIndexes: number[];
  bodyCategoryIndexes: number[];
  combinedCategoryIndexes: number[];
}

export interface NormalizedMaskRegion {
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
}

// 전경 복원 대상: 머리카락, 얼굴 피부, 바디 피부(팔/손 포함)
const HEAD_CATEGORY_PATTERNS = ['hair', 'faceskin'] as const;

function normalizeLabel(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/** 전경 복원에 사용할 카테고리 인덱스를 고른다.
 *  bodyskin이 있으면 일반 skin은 중복 선택하지 않는다. */
export function resolveForegroundCategorySelection(
  labels: string[],
): ForegroundCategorySelection {
  const normalizedLabels = labels.map(normalizeLabel);
  const headCategoryIndexes: number[] = [];
  const bodyCategoryIndexes: number[] = [];
  let skinIndex = -1;
  let bodySkinIndex = -1;

  for (let i = 0; i < normalizedLabels.length; i += 1) {
    const label = normalizedLabels[i];

    if (
      HEAD_CATEGORY_PATTERNS.includes(
        label as (typeof HEAD_CATEGORY_PATTERNS)[number],
      )
    ) {
      headCategoryIndexes.push(i);
    } else if (label === 'bodyskin') {
      bodySkinIndex = i;
    } else if (label === 'skin') {
      skinIndex = i;
    }
  }

  // bodyskin이 있으면 우선 선택, 없으면 skin 폴백
  if (bodySkinIndex !== -1) {
    bodyCategoryIndexes.push(bodySkinIndex);
  } else if (skinIndex !== -1) {
    bodyCategoryIndexes.push(skinIndex);
  }

  const combinedCategoryIndexes = [...headCategoryIndexes, ...bodyCategoryIndexes].sort(
    (a, b) => a - b,
  );

  return {
    headCategoryIndexes,
    bodyCategoryIndexes,
    combinedCategoryIndexes,
  };
}

export function resolveForegroundCategoryIndexes(labels: string[]): number[] {
  return resolveForegroundCategorySelection(labels).combinedCategoryIndexes;
}

function buildAllowedRegionMask(
  snapshot: CategoryMaskSnapshot,
  regions: readonly NormalizedMaskRegion[],
): Uint8Array {
  const allowed = new Uint8Array(snapshot.data.length);

  if (regions.length === 0) {
    return allowed;
  }

  regions.forEach((region) => {
    const xStart = Math.max(0, Math.floor(region.xMin * snapshot.width));
    const yStart = Math.max(0, Math.floor(region.yMin * snapshot.height));
    const xEnd = Math.min(
      snapshot.width,
      Math.ceil(region.xMax * snapshot.width),
    );
    const yEnd = Math.min(
      snapshot.height,
      Math.ceil(region.yMax * snapshot.height),
    );

    for (let y = yStart; y < yEnd; y += 1) {
      for (let x = xStart; x < xEnd; x += 1) {
        allowed[y * snapshot.width + x] = 1;
      }
    }
  });

  return allowed;
}

/** category mask에서 전경 복원용 alpha 이미지를 만든다. */
export function buildForegroundMaskImageData(
  snapshot: CategoryMaskSnapshot,
  selectedCategoryIndexes: readonly number[],
): Uint8ClampedArray {
  return buildRegionLimitedForegroundMaskImageData(
    snapshot,
    selectedCategoryIndexes,
    [],
  );
}

/** 지정된 영역 안에서만 category mask 전경 alpha 이미지를 만든다. */
export function buildRegionLimitedForegroundMaskImageData(
  snapshot: CategoryMaskSnapshot,
  selectedCategoryIndexes: readonly number[],
  regions: readonly NormalizedMaskRegion[],
): Uint8ClampedArray {
  const imageData = new Uint8ClampedArray(snapshot.data.length * 4);

  if (selectedCategoryIndexes.length === 0) {
    return imageData;
  }

  const selectedSet = new Set(selectedCategoryIndexes);
  const allowedRegionMask =
    regions.length > 0 ? buildAllowedRegionMask(snapshot, regions) : null;

  for (let index = 0; index < snapshot.data.length; index += 1) {
    const inAllowedRegion = allowedRegionMask ? allowedRegionMask[index] === 1 : true;
    const selected = inAllowedRegion && selectedSet.has(snapshot.data[index]);
    const imageOffset = index * 4;
    const alpha = selected ? 255 : 0;

    imageData[imageOffset] = 255;
    imageData[imageOffset + 1] = 255;
    imageData[imageOffset + 2] = 255;
    imageData[imageOffset + 3] = alpha;
  }

  return imageData;
}

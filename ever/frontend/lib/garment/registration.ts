export const GARMENT_CATEGORY_OPTIONS = [
  {
    value: "top",
    label: "상의",
    description: "티셔츠, 셔츠, 블라우스처럼 상체 중심 의류",
  },
  {
    value: "bottom",
    label: "하의",
    description: "팬츠, 스커트처럼 허리와 하체 기준 의류",
  },
  {
    value: "dress",
    label: "원피스",
    description: "상하체 실측이 함께 필요한 원피스류",
  },
  {
    value: "outer",
    label: "아우터",
    description: "자켓, 코트, 후드 집업 등 겉옷",
  },
  {
    value: "accessory",
    label: "액세서리",
    description: "가방, 모자, 스카프 등 부가 아이템",
  },
] as const;

export type GarmentCategory = (typeof GARMENT_CATEGORY_OPTIONS)[number]["value"];

export const OCCLUSION_HINT_OPTIONS = [
  {
    value: "none",
    label: "기본",
    description: "특수 전경 복원 힌트 없이 처리합니다.",
  },
  {
    value: "upper_body",
    label: "상체 복원",
    description: "상의, 원피스, 일반 아우터에 적합합니다.",
  },
  {
    value: "hooded_outer",
    label: "후드 아우터",
    description: "후드가 포함된 아우터에 사용합니다.",
  },
  {
    value: "headwear",
    label: "머리 착용형",
    description: "모자처럼 머리 영역을 가리는 아이템에 사용합니다.",
  },
  {
    value: "accessory",
    label: "액세서리",
    description: "소형 액세서리 전용 힌트입니다.",
  },
] as const;

export type OcclusionHint = (typeof OCCLUSION_HINT_OPTIONS)[number]["value"];

export const GARMENT_SIZE_OPTIONS = [
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "2XL",
  "3XL",
  "FREE",
] as const;

export type GarmentSizeLabel = (typeof GARMENT_SIZE_OPTIONS)[number];

export const GARMENT_FIT_TYPE_OPTIONS = [
  {
    value: "slim",
    label: "슬림",
  },
  {
    value: "regular",
    label: "레귤러",
  },
  {
    value: "oversize",
    label: "오버사이즈",
  },
] as const;

export type GarmentFitType =
  (typeof GARMENT_FIT_TYPE_OPTIONS)[number]["value"];

export interface MaterialOption {
  key: string;
  label: string;
  token: string;
  description: string;
  ignoredByPhysics?: boolean;
}

export const MATERIAL_OPTIONS: MaterialOption[] = [
  {
    key: "cotton_jersey",
    label: "면",
    token: "면",
    description: "면 저지, 순면, 코튼 계열",
  },
  {
    key: "polyester",
    label: "폴리에스터",
    token: "폴리에스터",
    description: "가볍고 구김이 적은 합성섬유",
  },
  {
    key: "nylon",
    label: "나일론",
    token: "나일론",
    description: "내구성과 탄성이 좋은 합성섬유",
  },
  {
    key: "rayon",
    label: "레이온",
    token: "레이온",
    description: "비스코스, 인견, 큐프라 계열",
  },
  {
    key: "tencel",
    label: "텐셀",
    token: "텐셀",
    description: "리오셀, 모달 등 부드러운 셀룰로오스 섬유",
  },
  {
    key: "linen",
    label: "린넨",
    token: "린넨",
    description: "마, 헴프 계열의 시원한 직물",
  },
  {
    key: "silk",
    label: "실크",
    token: "실크",
    description: "비단, 실크 계열",
  },
  {
    key: "chiffon",
    label: "시폰",
    token: "시폰",
    description: "얇고 가벼운 쉬폰 계열",
  },
  {
    key: "satin",
    label: "사틴",
    token: "사틴",
    description: "매끄러운 광택감이 있는 직물",
  },
  {
    key: "acrylic",
    label: "아크릴",
    token: "아크릴",
    description: "니트류에서 자주 쓰이는 합성섬유",
  },
  {
    key: "jersey_knit",
    label: "저지 니트",
    token: "니트",
    description: "저지, 니트 짜임",
  },
  {
    key: "flannel",
    label: "플란넬",
    token: "플란넬",
    description: "기모감이 있는 포근한 직물",
  },
  {
    key: "twill",
    label: "트윌",
    token: "트윌",
    description: "능직 계열의 조직감 있는 직물",
  },
  {
    key: "velvet",
    label: "벨벳",
    token: "벨벳",
    description: "부드러운 파일감이 있는 직물",
  },
  {
    key: "wool_suiting",
    label: "울",
    token: "울",
    description: "양모, 캐시미어 등 울 계열",
  },
  {
    key: "denim_light",
    label: "데님",
    token: "데님",
    description: "청 원단, 데님 계열",
  },
  {
    key: "fleece",
    label: "플리스",
    token: "플리스",
    description: "보온성이 높은 플리스 계열",
  },
  {
    key: "canvas",
    label: "캔버스",
    token: "캔버스",
    description: "두껍고 탄탄한 캔버스 직물",
  },
  {
    key: "leather",
    label: "가죽",
    token: "가죽",
    description: "레더, 스웨이드, 합성피혁 계열",
  },
  {
    key: "spandex",
    label: "스판덱스",
    token: "스판덱스",
    description: "혼방 표기용 보조 소재",
    ignoredByPhysics: true,
  },
  {
    key: "polyurethane",
    label: "폴리우레탄",
    token: "폴리우레탄",
    description: "혼방 표기용 보조 소재",
    ignoredByPhysics: true,
  },
  {
    key: "elastane",
    label: "엘라스테인",
    token: "엘라스테인",
    description: "혼방 표기용 보조 소재",
    ignoredByPhysics: true,
  },
];

export const MAX_MATERIAL_COMPONENTS = 4;
export const MAX_SIZE_ROWS = 20;
export const MAX_IMAGE_FILE_BYTES = 10 * 1024 * 1024;
export const GARMENT_IMAGE_ACCEPT =
  "image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp";

export const MEASUREMENT_FIELDS = [
  "shoulder_width_cm",
  "chest_cm",
  "total_length_cm",
  "waist_cm",
  "hip_cm",
  "sleeve_length_cm",
  "inseam_cm",
  "rise_cm",
  "thigh_cm",
  "hem_cm",
] as const;

export type GarmentMeasurementField = (typeof MEASUREMENT_FIELDS)[number];

export const MEASUREMENT_FIELD_OPTIONS: ReadonlyArray<{
  key: GarmentMeasurementField;
  label: string;
  unit: "cm";
  description: string;
}> = [
  {
    key: "shoulder_width_cm",
    label: "어깨너비",
    unit: "cm",
    description: "좌우 어깨 끝 기준",
  },
  {
    key: "chest_cm",
    label: "가슴단면/둘레 기준",
    unit: "cm",
    description: "상의 중심 품 측정",
  },
  {
    key: "total_length_cm",
    label: "총장",
    unit: "cm",
    description: "목점 또는 허리 기준부터 밑단까지",
  },
  {
    key: "waist_cm",
    label: "허리",
    unit: "cm",
    description: "허리 단면 또는 둘레 기준",
  },
  {
    key: "hip_cm",
    label: "힙",
    unit: "cm",
    description: "엉덩이 가장 넓은 지점",
  },
  {
    key: "sleeve_length_cm",
    label: "소매길이",
    unit: "cm",
    description: "어깨점부터 소매 끝까지",
  },
  {
    key: "inseam_cm",
    label: "인심",
    unit: "cm",
    description: "가랑이부터 밑단까지",
  },
  {
    key: "rise_cm",
    label: "밑위",
    unit: "cm",
    description: "허리선부터 가랑이까지",
  },
  {
    key: "thigh_cm",
    label: "허벅지",
    unit: "cm",
    description: "허벅지 가장 넓은 지점",
  },
  {
    key: "hem_cm",
    label: "밑단",
    unit: "cm",
    description: "밑단 너비 기준",
  },
] as const;

export interface MaterialComponentDraft {
  id: string;
  materialKey: string;
  percent: string;
}

export type GarmentSizeRowDraft = {
  id: string;
  size: string;
  fitType: GarmentFitType | "";
} & Record<GarmentMeasurementField, string>;

export interface GarmentSizePayload {
  size: string;
  fit_type: string;
  shoulder_width_cm?: number;
  chest_cm?: number;
  total_length_cm?: number;
  waist_cm?: number;
  hip_cm?: number;
  sleeve_length_cm?: number;
  inseam_cm?: number;
  rise_cm?: number;
  thigh_cm?: number;
  hem_cm?: number;
}

const MEASUREMENT_FIELD_LABEL_MAP = new Map(
  MEASUREMENT_FIELD_OPTIONS.map((field) => [field.key, field.label]),
);

const MATERIAL_OPTION_MAP = new Map(
  MATERIAL_OPTIONS.map((option) => [option.key, option]),
);

const CATEGORY_DEFAULT_OCCLUSION_HINT: Record<GarmentCategory, OcclusionHint> = {
  top: "upper_body",
  bottom: "none",
  dress: "upper_body",
  outer: "upper_body",
  accessory: "accessory",
};

const CATEGORY_RECOMMENDED_FIELDS: Record<
  GarmentCategory,
  readonly GarmentMeasurementField[]
> = {
  top: [
    "shoulder_width_cm",
    "chest_cm",
    "total_length_cm",
    "sleeve_length_cm",
  ],
  bottom: [
    "waist_cm",
    "hip_cm",
    "total_length_cm",
    "inseam_cm",
    "rise_cm",
    "thigh_cm",
    "hem_cm",
  ],
  dress: [
    "shoulder_width_cm",
    "chest_cm",
    "waist_cm",
    "hip_cm",
    "total_length_cm",
    "sleeve_length_cm",
  ],
  outer: [
    "shoulder_width_cm",
    "chest_cm",
    "total_length_cm",
    "sleeve_length_cm",
  ],
  accessory: ["total_length_cm"],
};

let draftSequence = 0;

function createDraftId(prefix: string): string {
  draftSequence += 1;
  return `${prefix}-${draftSequence}`;
}

function parsePercent(value: string): number | null {
  if (value.trim() === "") {
    return null;
  }

  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 100) {
    return null;
  }

  return Math.round(parsed * 10) / 10;
}

function parseMeasurement(value: string): number | null {
  if (value.trim() === "") {
    return null;
  }

  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return null;
  }

  return Math.round(parsed * 10) / 10;
}

function getFilledMaterialComponents(
  components: MaterialComponentDraft[],
): MaterialComponentDraft[] {
  return components.filter((component) => component.materialKey.trim() !== "");
}

function getActiveSizeRows(
  rows: GarmentSizeRowDraft[],
): GarmentSizeRowDraft[] {
  return rows.filter((row) => {
    if (row.size.trim() !== "") {
      return true;
    }

    return MEASUREMENT_FIELDS.some((field) => row[field].trim() !== "");
  });
}

export function getMaterialOption(
  materialKey: string,
): MaterialOption | undefined {
  return MATERIAL_OPTION_MAP.get(materialKey);
}

export function getMeasurementFieldLabel(
  field: GarmentMeasurementField,
): string {
  return MEASUREMENT_FIELD_LABEL_MAP.get(field) ?? field;
}

export function getDefaultOcclusionHintForCategory(
  category: GarmentCategory,
): OcclusionHint {
  return CATEGORY_DEFAULT_OCCLUSION_HINT[category];
}

export function getRecommendedMeasurementFields(
  category: GarmentCategory,
): readonly GarmentMeasurementField[] {
  return CATEGORY_RECOMMENDED_FIELDS[category];
}

export function createEmptyMaterialComponent(): MaterialComponentDraft {
  return {
    id: createDraftId("material"),
    materialKey: "",
    percent: "100",
  };
}

export function createEmptySizeRow(): GarmentSizeRowDraft {
  return {
    id: createDraftId("size"),
    size: "",
    fitType: "regular",
    shoulder_width_cm: "",
    chest_cm: "",
    total_length_cm: "",
    waist_cm: "",
    hip_cm: "",
    sleeve_length_cm: "",
    inseam_cm: "",
    rise_cm: "",
    thigh_cm: "",
    hem_cm: "",
  };
}

export function getMaterialPercentageTotal(
  components: MaterialComponentDraft[],
): number {
  return getFilledMaterialComponents(components).reduce((total, component) => {
    const percent = parsePercent(component.percent);
    return total + (percent ?? 0);
  }, 0);
}

export function hasPhysicsRecognizedMaterial(
  components: MaterialComponentDraft[],
): boolean {
  return getFilledMaterialComponents(components).some((component) => {
    const option = getMaterialOption(component.materialKey);
    return option !== undefined && !option.ignoredByPhysics;
  });
}

export function validateMaterialComposition(
  components: MaterialComponentDraft[],
): string | null {
  const filledComponents = getFilledMaterialComponents(components);

  if (filledComponents.length === 0) {
    return "재질은 1개 이상 선택해 주세요.";
  }

  const selectedKeys = new Set<string>();

  for (const component of filledComponents) {
    const option = getMaterialOption(component.materialKey);
    if (!option) {
      return "지원하지 않는 재질이 선택되었습니다.";
    }

    if (selectedKeys.has(component.materialKey)) {
      return "같은 재질은 한 번만 선택해 주세요.";
    }
    selectedKeys.add(component.materialKey);

    if (parsePercent(component.percent) === null) {
      return `${option.label} 혼용률은 0보다 크고 100 이하인 숫자로 입력해 주세요.`;
    }
  }

  const total = getMaterialPercentageTotal(filledComponents);
  if (Math.abs(total - 100) > 0.001) {
    return "재질 혼용률 합계는 100%여야 합니다.";
  }

  return null;
}

export function buildMaterialComposition(
  components: MaterialComponentDraft[],
): string | null {
  const filledComponents = getFilledMaterialComponents(components);
  if (filledComponents.length === 0) {
    return null;
  }

  return filledComponents
    .map((component) => {
      const option = getMaterialOption(component.materialKey);
      const percent = parsePercent(component.percent);
      if (!option || percent === null) {
        return null;
      }

      const formattedPercent = Number.isInteger(percent)
        ? percent.toFixed(0)
        : percent.toFixed(1);

      return `${option.token} ${formattedPercent}%`;
    })
    .filter((value): value is string => value !== null)
    .join(", ");
}

export function validateSizeRows(rows: GarmentSizeRowDraft[]): string | null {
  const activeRows = getActiveSizeRows(rows);
  if (activeRows.length === 0) {
    return "사이즈 차트는 1개 이상 입력해 주세요.";
  }

  const seenKeys = new Set<string>();

  for (const [index, row] of activeRows.entries()) {
    const rowLabel = `${index + 1}번째 사이즈 행`;

    if (row.size.trim() === "") {
      return `${rowLabel}에서 사이즈를 선택해 주세요.`;
    }

    if (row.fitType.trim() === "") {
      return `${rowLabel}에서 핏 타입을 선택해 주세요.`;
    }

    const hasMeasurement = MEASUREMENT_FIELDS.some((field) => {
      return row[field].trim() !== "";
    });

    if (!hasMeasurement) {
      return `${rowLabel}에 실측값을 1개 이상 입력해 주세요.`;
    }

    const dedupeKey = `${row.size}:${row.fitType}`;
    if (seenKeys.has(dedupeKey)) {
      return "같은 사이즈와 핏 타입 조합은 한 번만 등록할 수 있습니다.";
    }
    seenKeys.add(dedupeKey);

    for (const field of MEASUREMENT_FIELDS) {
      if (row[field].trim() === "") {
        continue;
      }

      if (parseMeasurement(row[field]) === null) {
        return `${rowLabel}의 ${getMeasurementFieldLabel(field)} 값을 확인해 주세요.`;
      }
    }
  }

  return null;
}

export function buildGarmentSizePayload(
  rows: GarmentSizeRowDraft[],
): GarmentSizePayload[] {
  return getActiveSizeRows(rows).map((row) => {
    const payload: GarmentSizePayload = {
      size: row.size,
      fit_type: row.fitType || "regular",
    };

    for (const field of MEASUREMENT_FIELDS) {
      const parsed = parseMeasurement(row[field]);
      if (parsed !== null) {
        payload[field] = parsed;
      }
    }

    return payload;
  });
}

export function validateGarmentImageFile(file: File): string | null {
  const supportedTypes = new Set(["image/png", "image/jpeg", "image/webp"]);
  if (!supportedTypes.has(file.type)) {
    return "이미지는 PNG, JPG, WEBP 형식만 업로드할 수 있습니다.";
  }

  if (file.size > MAX_IMAGE_FILE_BYTES) {
    return "이미지 파일당 최대 10MB까지 업로드할 수 있습니다.";
  }

  return null;
}

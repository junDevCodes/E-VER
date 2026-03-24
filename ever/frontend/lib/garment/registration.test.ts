import { describe, expect, it } from "vitest";
import {
  buildGarmentSizePayload,
  buildMaterialComposition,
  createEmptySizeRow,
  validateMaterialComposition,
  validateSizeRows,
  type GarmentSizeRowDraft,
  type MaterialComponentDraft,
} from "@/lib/garment/registration";

function createMaterialDraft(
  materialKey: string,
  percent: string,
  id: string,
): MaterialComponentDraft {
  return {
    id,
    materialKey,
    percent,
  };
}

function createSizeDraft(
  overrides: Partial<GarmentSizeRowDraft>,
): GarmentSizeRowDraft {
  return {
    ...createEmptySizeRow(),
    id: overrides.id ?? "size-row",
    ...overrides,
  };
}

describe("garment registration helpers", () => {
  it("builds backend-friendly material composition text", () => {
    const material = buildMaterialComposition([
      createMaterialDraft("cotton_jersey", "70", "m1"),
      createMaterialDraft("polyester", "30", "m2"),
    ]);

    expect(material).toBe("면 70%, 폴리에스터 30%");
  });

  it("validates material percentage total", () => {
    const error = validateMaterialComposition([
      createMaterialDraft("cotton_jersey", "60", "m1"),
      createMaterialDraft("polyester", "30", "m2"),
    ]);

    expect(error).toBe("재질 혼용률 합계는 100%여야 합니다.");
  });

  it("rejects duplicate size and fit combinations", () => {
    const error = validateSizeRows([
      createSizeDraft({
        id: "s1",
        size: "M",
        fitType: "regular",
        shoulder_width_cm: "45.5",
      }),
      createSizeDraft({
        id: "s2",
        size: "M",
        fitType: "regular",
        chest_cm: "54",
      }),
    ]);

    expect(error).toBe(
      "같은 사이즈와 핏 타입 조합은 한 번만 등록할 수 있습니다.",
    );
  });

  it("serializes size rows and omits blank measurements", () => {
    const payload = buildGarmentSizePayload([
      createSizeDraft({
        size: "L",
        fitType: "oversize",
        shoulder_width_cm: "50",
        chest_cm: "61.2",
        total_length_cm: "",
      }),
    ]);

    expect(payload).toEqual([
      {
        size: "L",
        fit_type: "oversize",
        shoulder_width_cm: 50,
        chest_cm: 61.2,
      },
    ]);
  });
});

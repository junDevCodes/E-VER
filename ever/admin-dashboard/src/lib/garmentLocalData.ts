import type { GarmentVariant, VariantFormValue } from '../types/garment'

const VARIANT_STORAGE_KEY = 'admin-dashboard-garment-variants'

type VariantMap = Record<string, GarmentVariant[]>

function readJson<T>(key: string, fallback: T): T {
  const raw = window.localStorage.getItem(key)

  if (raw === null) {
    return fallback
  }

  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function writeJson<T>(key: string, value: T): void {
  window.localStorage.setItem(key, JSON.stringify(value))
}

function buildSeedVariants(garmentId: string): GarmentVariant[] {
  return [
    {
      id: `${garmentId}-variant-default`,
      color: '화이트',
      pattern: 'solid',
      size: 'M',
      fitType: 'regular',
      isDefault: true,
      modelUrl: null,
      shoulderWidthCm: null,
      chestCm: null,
      totalLengthCm: null,
      waistCm: null,
      hipCm: null,
      sleeveLengthCm: null,
      inseamCm: null,
      riseCm: null,
    },
  ]
}

function getVariantMap(): VariantMap {
  return readJson<VariantMap>(VARIANT_STORAGE_KEY, {})
}

function saveVariantMap(value: VariantMap): void {
  writeJson(VARIANT_STORAGE_KEY, value)
}

export function listVariants(garmentId: string): GarmentVariant[] {
  const variantMap = getVariantMap()
  const saved = variantMap[garmentId]

  if (saved !== undefined) {
    return saved
  }

  const seeded = buildSeedVariants(garmentId)
  variantMap[garmentId] = seeded
  saveVariantMap(variantMap)
  return seeded
}

export function createVariant(garmentId: string, payload: VariantFormValue): GarmentVariant[] {
  const current = listVariants(garmentId)
  const nextVariant: GarmentVariant = {
    id: crypto.randomUUID(),
    color: payload.color,
    pattern: payload.pattern,
    size: payload.size,
    fitType: payload.fitType,
    isDefault: payload.isDefault,
    modelUrl: null,
    shoulderWidthCm: payload.shoulderWidthCm.trim() === '' ? null : Number(payload.shoulderWidthCm),
    chestCm: payload.chestCm.trim() === '' ? null : Number(payload.chestCm),
    totalLengthCm: payload.totalLengthCm.trim() === '' ? null : Number(payload.totalLengthCm),
    waistCm: payload.waistCm.trim() === '' ? null : Number(payload.waistCm),
    hipCm: payload.hipCm.trim() === '' ? null : Number(payload.hipCm),
    sleeveLengthCm: payload.sleeveLengthCm.trim() === '' ? null : Number(payload.sleeveLengthCm),
    inseamCm: payload.inseamCm.trim() === '' ? null : Number(payload.inseamCm),
    riseCm: payload.riseCm.trim() === '' ? null : Number(payload.riseCm),
  }

  const variants = current.map((variant) => ({
    ...variant,
    isDefault: payload.isDefault ? false : variant.isDefault,
  }))

  const next = [...variants, nextVariant]
  const variantMap = getVariantMap()
  variantMap[garmentId] = next
  saveVariantMap(variantMap)
  return next
}

export function updateVariant(garmentId: string, variantId: string): GarmentVariant[] {
  const current = listVariants(garmentId)
  const next = current.map((variant) => ({
    ...variant,
    isDefault: variant.id === variantId,
  }))
  const variantMap = getVariantMap()
  variantMap[garmentId] = next
  saveVariantMap(variantMap)
  return next
}

export function deleteVariant(garmentId: string, variantId: string): GarmentVariant[] {
  const current = listVariants(garmentId)
  const next = current.filter((variant) => variant.id !== variantId)
  const normalized = next.map((variant, index) => ({
    ...variant,
    isDefault: index === 0 ? true : variant.isDefault,
  }))

  const variantMap = getVariantMap()
  variantMap[garmentId] = normalized
  saveVariantMap(variantMap)
  return normalized
}

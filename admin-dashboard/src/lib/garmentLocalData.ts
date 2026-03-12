import type { GarmentCategory, GarmentVariant, VariantFormValue } from '../types/garment'

const CATEGORY_STORAGE_KEY = 'admin-dashboard-garment-categories'
const VARIANT_STORAGE_KEY = 'admin-dashboard-garment-variants'

type CategoryMap = Record<string, GarmentCategory>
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
  const now = new Date().toISOString()

  return [
    {
      id: `${garmentId}-variant-default`,
      garmentId,
      color: '화이트',
      size: 'M',
      fitType: 'regular',
      isDefault: true,
      memo: '기본 운영 변형',
      updatedAt: now,
    },
  ]
}

export function getCategoryMap(): CategoryMap {
  return readJson<CategoryMap>(CATEGORY_STORAGE_KEY, {})
}

export function saveCategory(garmentId: string, category: GarmentCategory): void {
  const categoryMap = getCategoryMap()
  categoryMap[garmentId] = category
  writeJson(CATEGORY_STORAGE_KEY, categoryMap)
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
    garmentId,
    color: payload.color,
    size: payload.size,
    fitType: payload.fitType,
    isDefault: payload.isDefault,
    memo: payload.memo,
    updatedAt: new Date().toISOString(),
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
    updatedAt: variant.id === variantId ? new Date().toISOString() : variant.updatedAt,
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

import type { FavoriteItem } from '@/lib/api';
import type { GarmentItem } from '@/lib/garmentCatalog';

export interface FavoriteGarmentEntry {
  garment: GarmentItem;
  favoritedAt: string;
}

export interface FavoriteCatalogResult {
  resolved: FavoriteGarmentEntry[];
  missing: FavoriteItem[];
}

export function mapFavoriteGarments(
  favorites: FavoriteItem[],
  garments: GarmentItem[],
): FavoriteCatalogResult {
  const garmentMap = new Map(garments.map((garment) => [garment.id, garment]));
  const resolved: FavoriteGarmentEntry[] = [];
  const missing: FavoriteItem[] = [];

  for (const favorite of favorites) {
    const garment = garmentMap.get(favorite.garmentId);
    if (garment === undefined) {
      missing.push(favorite);
      continue;
    }

    resolved.push({
      garment,
      favoritedAt: favorite.createdAt,
    });
  }

  return { resolved, missing };
}

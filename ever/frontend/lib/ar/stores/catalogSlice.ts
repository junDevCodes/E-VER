/** 의류 카탈로그 상태 슬라이스. */
import type { StateCreator } from 'zustand';
import type { GarmentRenderAdjustment } from '@ssafy-mhk/e-ver';
import type { ForegroundOcclusionProfile } from '@/lib/ar/compositing/occlusionProfile';
import { DEFAULT_GARMENT_ASSET } from '@/lib/ar/garmentAssetCatalog';

/** 기본 의류 GLB URL — showcase 의류 에셋 폴더의 기본 GLB를 사용한다. */
const DEFAULT_GARMENT_URL = DEFAULT_GARMENT_ASSET.modelUrl;

export interface CatalogSlice {
  garmentLoaded: boolean;
  setGarmentLoaded: (loaded: boolean) => void;
  garmentError: string | null;
  setGarmentError: (error: string | null) => void;
  garmentUrl: string;
  setGarmentUrl: (url: string) => void;
  garmentScaleHint: number | null;
  setGarmentScaleHint: (scaleHint: number | null) => void;
  garmentRenderAdjustment: GarmentRenderAdjustment | null;
  setGarmentRenderAdjustment: (adjustment: GarmentRenderAdjustment | null) => void;
  garmentOcclusionProfile: ForegroundOcclusionProfile;
  setGarmentOcclusionProfile: (profile: ForegroundOcclusionProfile) => void;
}

export const createCatalogSlice: StateCreator<CatalogSlice, [], [], CatalogSlice> = (
  set,
) => ({
  garmentLoaded: false,
  setGarmentLoaded: (loaded) => set({ garmentLoaded: loaded }),
  garmentError: null,
  setGarmentError: (error) => set({ garmentError: error }),
  garmentUrl: DEFAULT_GARMENT_URL,
  setGarmentUrl: (url) => set({ garmentUrl: url }),
  garmentScaleHint: null,
  setGarmentScaleHint: (scaleHint) => set({ garmentScaleHint: scaleHint }),
  garmentRenderAdjustment: DEFAULT_GARMENT_ASSET.renderAdjustment,
  setGarmentRenderAdjustment: (adjustment) =>
    set({ garmentRenderAdjustment: adjustment }),
  garmentOcclusionProfile: DEFAULT_GARMENT_ASSET.occlusionProfile,
  setGarmentOcclusionProfile: (profile) => set({ garmentOcclusionProfile: profile }),
});

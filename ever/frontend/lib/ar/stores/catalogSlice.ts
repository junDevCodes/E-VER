/** 의류 카탈로그 상태 슬라이스. */
import type { StateCreator } from 'zustand';
import { resolveApiAssetUrl } from '@/lib/ar/api';
import {
  resolveForegroundOcclusionProfile,
  type ForegroundOcclusionProfile,
} from '@/lib/ar/compositing/occlusionProfile';

/** 기본 의류 GLB URL — API base를 통해 백엔드 정적 파일을 참조한다. */
const DEFAULT_GARMENT_URL = resolveApiAssetUrl('/static/rigged/sample_20260311_rigged.glb');

export interface CatalogSlice {
  garmentLoaded: boolean;
  setGarmentLoaded: (loaded: boolean) => void;
  garmentError: string | null;
  setGarmentError: (error: string | null) => void;
  garmentUrl: string;
  setGarmentUrl: (url: string) => void;
  garmentScaleHint: number | null;
  setGarmentScaleHint: (scaleHint: number | null) => void;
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
  garmentOcclusionProfile: resolveForegroundOcclusionProfile({
    category: 'top',
    name: '기본 샘플 의류',
    assetUrl: DEFAULT_GARMENT_URL,
  }),
  setGarmentOcclusionProfile: (profile) => set({ garmentOcclusionProfile: profile }),
});

/**
 * 전역 앱 상태를 도메인별 슬라이스로 구성한다.
 *
 * 슬라이스 구조:
 *   - tracking:    웹캠 + 포즈 추적 상태
 *   - measurement: 신체 측정 결과
 *   - catalog:     의류 카탈로그/모델 로딩
 *   - session:     피팅 세션 (M3 확장 예정)
 *   - fit:         핏 평가 (M6 확장 예정)
 *   - ui:          UI 패널/모드/물리 제어
 */
import { create } from 'zustand';

import {
  createCatalogSlice,
  createFitSlice,
  createMeasurementSlice,
  createSessionSlice,
  createTrackingSlice,
  createUiSlice,
} from '@/lib/stores';
import type {
  CatalogSlice,
  FitSlice,
  MeasurementSlice,
  SessionSlice,
  TrackingSlice,
  UiSlice,
} from '@/lib/stores';

/** 모든 슬라이스를 합친 전역 앱 상태 타입. */
export type AppState = TrackingSlice &
  MeasurementSlice &
  CatalogSlice &
  SessionSlice &
  FitSlice &
  UiSlice;

/** 전역 Zustand 스토어. */
export const useAppStore = create<AppState>()((...args) => ({
  ...createTrackingSlice(...args),
  ...createMeasurementSlice(...args),
  ...createCatalogSlice(...args),
  ...createSessionSlice(...args),
  ...createFitSlice(...args),
  ...createUiSlice(...args),
}));

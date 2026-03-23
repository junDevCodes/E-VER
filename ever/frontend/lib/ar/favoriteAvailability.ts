import type { GarmentItem } from '@/lib/ar/garmentCatalog';

export interface FavoriteAvailability {
  disabled: boolean;
  message: string | null;
}

/** 즐겨찾기 버튼의 활성 가능 여부와 안내 메시지를 계산한다. */
export function getFavoriteAvailability(
  garment: GarmentItem,
  isAuthenticated: boolean,
  isReady: boolean = true,
): FavoriteAvailability {
  if (garment.source !== 'api') {
    return {
      disabled: true,
      message: '샘플 의류는 즐겨찾기할 수 없습니다.',
    };
  }

  if (!isReady) {
    return {
      disabled: true,
      message: '로그인 상태를 확인하는 중입니다.',
    };
  }

  if (!isAuthenticated) {
    return {
      disabled: true,
      message: '로그인 후 즐겨찾기를 사용할 수 있습니다.',
    };
  }

  return {
    disabled: false,
    message: null,
  };
}

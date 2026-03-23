'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  createFavorite,
  deleteFavorite,
  fetchFavorites,
  type FavoriteItem,
} from '@/lib/ar/api';

interface FavoriteState {
  items: FavoriteItem[];
  favoriteIds: Set<string>;
  pendingIds: Record<string, boolean>;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  toggleFavorite: (garmentId: string) => Promise<void>;
  clearError: () => void;
}

export function useFavorites(accessToken: string | null): FavoriteState {
  const [items, setItems] = useState<FavoriteItem[]>([]);
  const [pendingIds, setPendingIds] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const favoriteIds = useMemo(
    () => new Set(items.map((item) => item.garmentId)),
    [items],
  );

  const refresh = useCallback(async (): Promise<void> => {
    if (accessToken === null) {
      setItems([]);
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetchFavorites(accessToken);
      setItems(response.items);
      setError(null);
    } catch (favoriteError) {
      setError(
        favoriteError instanceof Error
          ? favoriteError.message
          : '즐겨찾기 목록을 불러오지 못했습니다.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (accessToken === null) {
      setItems([]);
      setPendingIds({});
      setIsLoading(false);
      setError(null);
      return;
    }

    void refresh();
  }, [accessToken, refresh]);

  const toggleFavorite = useCallback(
    async (garmentId: string): Promise<void> => {
      if (accessToken === null) {
        setError('로그인 후 즐겨찾기를 저장할 수 있습니다.');
        return;
      }

      setPendingIds((current) => ({ ...current, [garmentId]: true }));
      const isFavorite = items.some((item) => item.garmentId === garmentId);

      try {
        if (isFavorite) {
          await deleteFavorite(accessToken, garmentId);
          setItems((current) =>
            current.filter((item) => item.garmentId !== garmentId),
          );
        } else {
          const created = await createFavorite(accessToken, garmentId);
          setItems((current) => [created, ...current]);
        }
        setError(null);
      } catch (favoriteError) {
        setError(
          favoriteError instanceof Error
            ? favoriteError.message
            : '즐겨찾기 저장에 실패했습니다.',
        );
      } finally {
        setPendingIds((current) => {
          const next = { ...current };
          delete next[garmentId];
          return next;
        });
      }
    },
    [accessToken, items],
  );

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    items,
    favoriteIds,
    pendingIds,
    isLoading,
    error,
    refresh,
    toggleFavorite,
    clearError,
  };
}

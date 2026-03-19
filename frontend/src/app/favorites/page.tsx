'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { FavoriteGarmentCard } from '@/components/ui/FavoriteGarmentCard';
import { FavoriteLoginCard } from '@/components/ui/FavoriteLoginCard';
import { fetchGarments } from '@/lib/api';
import { mapFavoriteGarments } from '@/lib/favoriteCatalog';
import { mapApiGarment, type GarmentItem } from '@/lib/garmentCatalog';
import { useFavorites } from '@/hooks/useFavorites';
import { useUserSession } from '@/hooks/useUserSession';

export default function FavoritesPage(): JSX.Element {
  const userSession = useUserSession();
  const favorites = useFavorites(userSession.accessToken);
  const [garments, setGarments] = useState<GarmentItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  useEffect(() => {
    let disposed = false;

    void fetchGarments()
      .then((items) => {
        if (disposed) {
          return;
        }

        setGarments(items.map(mapApiGarment));
        setCatalogError(null);
      })
      .catch((error) => {
        if (disposed) {
          return;
        }

        setCatalogError(
          error instanceof Error
            ? error.message
            : '의류 카탈로그를 불러오지 못했습니다.',
        );
      })
      .finally(() => {
        if (!disposed) {
          setCatalogLoading(false);
        }
      });

    return () => {
      disposed = true;
    };
  }, []);

  const favoriteCatalog = useMemo(
    () => mapFavoriteGarments(favorites.items, garments),
    [favorites.items, garments],
  );

  const handleLogin = useCallback(
    (payload: { email: string; password: string }) => userSession.login(payload),
    [userSession],
  );

  const isSessionPending = !userSession.isReady;
  const isAuthenticated = userSession.isReady && userSession.isAuthenticated;

  return (
    <main className="min-h-screen overflow-y-auto bg-[radial-gradient(circle_at_top,#16334a_0%,#09111b_38%,#04070e_100%)] px-4 py-8 text-white sm:px-6 lg:px-10">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-col gap-4 rounded-[32px] border border-white/10 bg-black/28 p-6 backdrop-blur-xl sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.34em] text-cyan-200/78">
              My Favorites
            </p>
            <h1 className="mt-3 text-3xl font-semibold text-white">
              저장한 의류를 다시 시착할 수 있습니다
            </h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-300/82">
              즐겨찾기 목록은 로그인 사용자 계정 기준으로 동기화됩니다. 목록에서
              바로 시착 화면으로 이동하면 해당 의류를 우선 선택합니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              className="inline-flex items-center rounded-full border border-white/12 px-4 py-2 text-sm text-slate-200 transition hover:bg-white/8"
              href="/"
            >
              시착 화면으로 돌아가기
            </Link>
            {isAuthenticated ? (
              <button
                className="inline-flex items-center rounded-full bg-white/10 px-4 py-2 text-sm text-white transition hover:bg-white/14"
                onClick={() => void userSession.logout()}
                type="button"
              >
                {userSession.user?.name ?? '로그인 사용자'} 로그아웃
              </button>
            ) : null}
          </div>
        </header>

        {isSessionPending ? (
          <section className="rounded-[32px] border border-white/10 bg-black/24 p-6 text-sm text-slate-300/82 backdrop-blur">
            로그인 상태를 확인하는 중입니다.
          </section>
        ) : !isAuthenticated ? (
          <FavoriteLoginCard
            error={userSession.error}
            isSubmitting={userSession.isLoading}
            onSubmit={handleLogin}
          />
        ) : (
          <section className="grid gap-4 rounded-[32px] border border-white/10 bg-black/24 p-6 backdrop-blur xl:grid-cols-[0.72fr_0.28fr]">
            <div>
              <p className="text-sm text-slate-300/82">
                총 <span className="font-semibold text-white">{favorites.items.length}개</span>의
                즐겨찾기 상품이 동기화되었습니다.
              </p>
            </div>
            <div className="rounded-[24px] border border-white/10 bg-white/6 px-4 py-4 text-sm text-slate-300">
              {catalogLoading || favorites.isLoading
                ? '목록을 동기화하는 중입니다.'
                : '상품 상태를 확인한 뒤 바로 시착 화면으로 이동할 수 있습니다.'}
            </div>
          </section>
        )}

        {favorites.error !== null ? (
          <div className="rounded-2xl border border-amber-300/18 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
            {favorites.error}
          </div>
        ) : null}
        {catalogError !== null ? (
          <div className="rounded-2xl border border-rose-300/18 bg-rose-400/10 px-4 py-3 text-sm text-rose-100">
            {catalogError}
          </div>
        ) : null}

        {isAuthenticated && favoriteCatalog.resolved.length === 0 && !favorites.isLoading ? (
          <section className="rounded-[32px] border border-dashed border-white/12 bg-white/6 px-6 py-12 text-center">
            <h2 className="text-xl font-semibold text-white">아직 저장된 의류가 없습니다</h2>
            <p className="mt-3 text-sm leading-6 text-slate-300/78">
              시착 화면의 의류 카드에서 하트 버튼을 누르면 이 목록에 추가됩니다.
            </p>
          </section>
        ) : null}

        <div className="grid gap-4">
          {favoriteCatalog.resolved.map((entry) => (
            <FavoriteGarmentCard
              key={entry.garment.id}
              entry={entry}
              isPending={Boolean(favorites.pendingIds[entry.garment.id])}
              onRemove={(garmentId) => void favorites.toggleFavorite(garmentId)}
            />
          ))}
        </div>

        {isAuthenticated && favoriteCatalog.missing.length > 0 ? (
          <section className="rounded-[28px] border border-white/10 bg-black/24 px-5 py-4 text-sm text-slate-300">
            현재 카탈로그에 없는 즐겨찾기 상품이 {favoriteCatalog.missing.length}개 있습니다.
            상품 삭제나 권한 변경으로 목록에서 숨겨졌을 가능성이 있습니다.
          </section>
        ) : null}
      </div>
    </main>
  );
}

'use client';

import { useState, type FormEvent } from 'react';

import type { LoginPayload } from '@/lib/ar/api';

interface FavoriteLoginCardProps {
  isSubmitting: boolean;
  error: string | null;
  onSubmit: (payload: LoginPayload) => Promise<boolean>;
}

const INPUT_CLASS =
  'mt-2 w-full rounded-2xl border border-white/12 bg-black/30 px-4 py-3 text-base text-white outline-none transition placeholder:text-slate-500 focus:border-cyan-300/50 focus:bg-black/40';

export function FavoriteLoginCard({
  isSubmitting,
  error,
  onSubmit,
}: FavoriteLoginCardProps) {
  const [form, setForm] = useState<LoginPayload>({
    email: '',
    password: '',
  });

  const handleSubmit = async (
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> => {
    event.preventDefault();
    await onSubmit(form);
  };

  return (
    <section className="rounded-[32px] border border-white/10 bg-[linear-gradient(135deg,rgba(8,15,28,0.95),rgba(6,11,20,0.82))] p-6 shadow-[0_28px_90px_rgba(0,0,0,0.4)] backdrop-blur">
      <p className="font-mono text-[11px] uppercase tracking-[0.32em] text-cyan-200/78">
        Favorite Sync
      </p>
      <h2 className="mt-3 text-2xl font-semibold text-white">
        로그인 후 즐겨찾기를 계정에 저장하세요
      </h2>
      <p className="mt-3 max-w-2xl text-base leading-6 text-slate-300/82">
        현재 사용자 앱에는 별도 계정 화면이 없으므로, 이 화면에서 로그인하면
        즐겨찾기와 피팅 세션이 같은 사용자 컨텍스트로 연결됩니다.
      </p>

      <form className="mt-6 grid gap-4 md:grid-cols-[1fr_1fr_auto]" onSubmit={handleSubmit}>
        <label className="block text-base text-slate-200">
          이메일
          <input
            className={INPUT_CLASS}
            onChange={(event) =>
              setForm((current) => ({ ...current, email: event.target.value }))
            }
            placeholder="user@example.com"
            required
            type="email"
            value={form.email}
          />
        </label>

        <label className="block text-base text-slate-200">
          비밀번호
          <input
            className={INPUT_CLASS}
            onChange={(event) =>
              setForm((current) => ({ ...current, password: event.target.value }))
            }
            placeholder="비밀번호"
            required
            type="password"
            value={form.password}
          />
        </label>

        <div className="flex items-end">
          <button
            className="w-full rounded-2xl bg-cyan-400 px-5 py-3 text-base font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-60"
            disabled={isSubmitting}
            type="submit"
          >
            {isSubmitting ? '로그인 중...' : '로그인'}
          </button>
        </div>
      </form>

      {error !== null ? (
        <div className="mt-4 rounded-2xl border border-rose-300/18 bg-rose-400/10 px-4 py-3 text-base text-rose-100">
          {error}
        </div>
      ) : null}
    </section>
  );
}

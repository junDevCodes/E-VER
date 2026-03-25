"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { EverClient, type BodyPreset, useEverStore } from "@ssafy-mhk/e-ver";

type PresetGender = "female" | "male";
type PanelState = "loading" | "ready" | "error";

const SIZE_ORDER = ["XS", "S", "M", "L", "XL", "XXL", "2XL", "3XL"];

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return fallback;
}

function sortPresets(items: BodyPreset[]): BodyPreset[] {
  return [...items].sort((left, right) => {
    const sizeDelta =
      SIZE_ORDER.indexOf(left.size_band) - SIZE_ORDER.indexOf(right.size_band);
    if (sizeDelta !== 0) {
      return sizeDelta;
    }

    return left.preset_id.localeCompare(right.preset_id);
  });
}

export default function AvatarPresetPanel() {
  const client = useMemo(
    () => new EverClient(process.env.NEXT_PUBLIC_EVER_API_BASE_URL ?? "/api/v1"),
    [],
  );
  const { activeAvatarUrl, setActiveAvatarUrl } = useEverStore();
  const activeAvatarUrlRef = useRef(activeAvatarUrl);

  const [gender, setGender] = useState<PresetGender>("female");
  const [status, setStatus] = useState<PanelState>("loading");
  const [error, setError] = useState<string | null>(null);
  const [presets, setPresets] = useState<BodyPreset[]>([]);

  useEffect(() => {
    activeAvatarUrlRef.current = activeAvatarUrl;
  }, [activeAvatarUrl]);

  useEffect(() => {
    let cancelled = false;

    async function loadPresets() {
      setStatus("loading");
      setError(null);

      try {
        const response = await client.listBodyPresets(gender);
        const readyPresets = sortPresets(
          response.filter((preset) => Boolean(preset.model_url)),
        );

        if (cancelled) {
          return;
        }

        setPresets(readyPresets);
        setStatus("ready");

        const hasMatchingActive = readyPresets.some(
          (preset) => preset.model_url === activeAvatarUrlRef.current,
        );

        if (!hasMatchingActive && readyPresets[0]?.model_url) {
          setActiveAvatarUrl(readyPresets[0].model_url);
        }
      } catch (error) {
        if (cancelled) {
          return;
        }

        setError(getErrorMessage(error, "아바타 프리셋을 불러오지 못했습니다."));
        setStatus("error");
      }
    }

    void loadPresets();

    return () => {
      cancelled = true;
    };
  }, [activeAvatarUrl, client, gender, setActiveAvatarUrl]);

  return (
    <aside className="absolute left-6 top-6 z-30 flex w-[min(360px,calc(100vw-3rem))] flex-col overflow-hidden rounded-[28px] border border-white/12 bg-slate-950/78 text-white shadow-2xl shadow-black/40 backdrop-blur-xl">
      <div className="border-b border-white/10 px-5 py-4">
        <p className="text-xs uppercase tracking-[0.3em] text-lime-200/70">
          Avatar Library
        </p>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight">
          백엔드 아바타 3D 모델
        </h2>
        <p className="mt-2 text-sm leading-6 text-white/65">
          공개된 body preset 중 GLB가 준비된 항목만 불러와 씬에 바로 연결합니다.
        </p>
      </div>

      <div className="flex gap-2 border-b border-white/10 px-5 py-4">
        {(["female", "male"] as const).map((option) => {
          const selected = option === gender;
          return (
            <button
              key={option}
              type="button"
              onClick={() => setGender(option)}
              className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                selected
                  ? "bg-lime-300 text-slate-950"
                  : "bg-white/6 text-white/75 hover:bg-white/12"
              }`}
            >
              {option === "female" ? "여성 프리셋" : "남성 프리셋"}
            </button>
          );
        })}
      </div>

      <div className="max-h-[52vh] overflow-y-auto px-4 py-4">
        {status === "loading" ? (
          <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-5 text-sm text-white/70">
            body preset 목록을 불러오는 중입니다.
          </div>
        ) : null}

        {status === "error" ? (
          <div className="rounded-2xl border border-rose-300/30 bg-rose-400/10 px-4 py-5 text-sm text-rose-100">
            {error}
          </div>
        ) : null}

        {status === "ready" && presets.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-5 text-sm text-white/70">
            사용 가능한 아바타 GLB가 아직 없습니다.
          </div>
        ) : null}

        <div className="flex flex-col gap-3">
          {presets.map((preset) => {
            const isActive = preset.model_url === activeAvatarUrl;

            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setActiveAvatarUrl(preset.model_url)}
                className={`rounded-[22px] border p-4 text-left transition ${
                  isActive
                    ? "border-lime-300/60 bg-lime-300/15"
                    : "border-white/10 bg-white/5 hover:bg-white/10"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-base font-semibold text-white">
                      {preset.preset_id}
                    </p>
                    <p className="mt-1 text-xs uppercase tracking-[0.2em] text-white/45">
                      {preset.base_gender} · {preset.size_band}
                    </p>
                  </div>
                  {isActive ? (
                    <span className="rounded-full bg-lime-300/20 px-3 py-1 text-[11px] font-medium text-lime-100">
                      씬 반영됨
                    </span>
                  ) : null}
                </div>

                <p className="mt-3 text-sm text-white/65">
                  {preset.upper_body_silhouette} · {preset.torso_or_pelvis_profile}
                </p>

                <div className="mt-3 flex flex-wrap gap-2 text-xs text-white/55">
                  {preset.height_cm ? (
                    <span className="rounded-full bg-white/8 px-2 py-1">
                      {preset.height_cm}cm
                    </span>
                  ) : null}
                  {preset.chest_cm ? (
                    <span className="rounded-full bg-white/8 px-2 py-1">
                      chest {preset.chest_cm}
                    </span>
                  ) : null}
                  {preset.waist_cm ? (
                    <span className="rounded-full bg-white/8 px-2 py-1">
                      waist {preset.waist_cm}
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
}

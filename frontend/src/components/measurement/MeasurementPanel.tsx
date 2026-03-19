'use client';

import React from 'react';
import {
  formatAccuracyGrade,
  formatConfidenceScore,
  formatMeasuredAt,
  formatMeasurementMethod,
} from '@/lib/measurement/measurementMetadata';
import { useAppStore } from '@/lib/store';
import type { BodyMeasurements, SizeRecommendation } from '@/types/measurement';
import { ConsentBanner } from '@/components/ui/ConsentBanner';

interface MeasurementPanelProps {
  measurements: BodyMeasurements | null;
  sizeRecommendation: SizeRecommendation | null;
  referenceHeight: number;
  onHeightChange: (cm: number) => void;
  weight: number | null;
  onWeightChange: (kg: number | null) => void;
  onMeasure: () => void;
  isMeasuring: boolean;
  canMeasure: boolean;
}

const INPUT_CLASSNAME =
  'mt-1.5 w-full rounded-2xl border border-white/10 bg-white/6 px-3 py-2 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-cyan-300/50 focus:bg-white/10';

export function MeasurementPanel({
  measurements,
  sizeRecommendation,
  referenceHeight,
  onHeightChange,
  weight,
  onWeightChange,
  onMeasure,
  isMeasuring,
  canMeasure,
}: MeasurementPanelProps) {
  const isGuest = useAppStore((state) => state.isGuest);
  const bodyDataConsent = useAppStore((state) => state.bodyDataConsent);
  const setBodyDataConsent = useAppStore((state) => state.setBodyDataConsent);
  const statusLabel = !canMeasure
    ? '대기'
    : isMeasuring
      ? '측정 중'
      : measurements
        ? '완료'
        : '준비';

  return (
    <section data-testid="measurement-panel" className="w-full max-w-sm rounded-[28px] border border-white/10 bg-black/45 p-5 text-white shadow-[0_24px_80px_rgba(0,0,0,0.32)] backdrop-blur-xl">
      {/* 게스트 모드 데이터 비저장 안내 배너 */}
      <ConsentBanner
        hasConsent={bodyDataConsent}
        isLoggedIn={!isGuest}
        onConsentChange={setBodyDataConsent}
      />

      <div className="mt-4 flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.32em] text-cyan-200/80">
            신체 측정
          </p>
          <h2 className="mt-2 text-xl font-semibold text-white">신체 측정</h2>
        </div>
        <span
          data-testid="measurement-status"
          className={`rounded-full px-3 py-1 font-mono text-[11px] uppercase tracking-[0.2em] ${
            isMeasuring
              ? 'border border-amber-300/35 bg-amber-500/20 text-amber-100'
              : canMeasure
                ? 'border border-emerald-300/35 bg-emerald-500/20 text-emerald-100'
                : 'border border-white/10 bg-white/10 text-slate-300'
          }`}
        >
          {statusLabel}
        </span>
      </div>

      <p className="mt-3 text-sm leading-6 text-slate-200/78">
        {canMeasure
          ? '정면을 보고 1~2초 정도 가만히 서 있으면 어깨, 가슴, 허리 치수를 추정하고 추천 사이즈를 계산합니다.'
          : '카메라와 포즈 추적이 안정되면 측정을 시작할 수 있습니다.'}
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm text-slate-200/85">
          키 (cm)
          <input
            type="number"
            inputMode="decimal"
            value={referenceHeight}
            onChange={(event) => {
              const nextValue = event.currentTarget.valueAsNumber;
              if (Number.isFinite(nextValue)) {
                onHeightChange(Math.max(100, Math.min(250, nextValue)));
              }
            }}
            className={INPUT_CLASSNAME}
            min={100}
            max={250}
          />
        </label>

        <label className="block text-sm text-slate-200/85">
          체중 (kg)
          <input
            type="number"
            inputMode="decimal"
            value={weight ?? ''}
            onChange={(event) => {
              const nextValue = event.currentTarget.valueAsNumber;
              onWeightChange(Number.isFinite(nextValue) ? nextValue : null);
            }}
            className={INPUT_CLASSNAME}
            min={20}
            max={300}
            placeholder="선택 입력"
          />
        </label>
      </div>

      <button
        data-testid="measurement-start-button"
        type="button"
        onClick={onMeasure}
        disabled={!canMeasure || isMeasuring}
        className="mt-4 w-full rounded-2xl border border-cyan-300/30 bg-cyan-400/16 px-4 py-3 text-sm font-semibold text-cyan-50 transition hover:bg-cyan-400/24 disabled:cursor-wait disabled:border-white/10 disabled:bg-white/10 disabled:text-slate-300"
      >
        {!canMeasure
          ? '포즈 추적 대기 중'
          : isMeasuring
            ? '측정 중...'
            : measurements
              ? '다시 측정'
              : '측정 시작'}
      </button>

      <div className="mt-4 rounded-2xl border border-white/8 bg-white/5 p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium text-white">측정 결과</h3>
          {sizeRecommendation ? (
            <span className="rounded-full bg-white/8 px-2.5 py-1 text-[11px] font-medium text-slate-200">
              추천 {sizeRecommendation.size}
            </span>
          ) : null}
        </div>

        {measurements ? (
          <>
            <div className="mt-3 grid gap-2 rounded-2xl border border-white/8 bg-black/20 p-3 text-sm text-slate-100">
              <MetaRow
                label="정확도 등급"
                value={formatAccuracyGrade(measurements.accuracyGrade)}
                testId="measurement-accuracy-grade"
              />
              <MetaRow
                label="신뢰도"
                value={formatConfidenceScore(measurements.confidenceScore)}
                testId="measurement-confidence-score"
              />
              <MetaRow
                label="측정 방식"
                value={formatMeasurementMethod(measurements.measurementMethod)}
                testId="measurement-method"
              />
              <MetaRow
                label="최근 갱신"
                value={formatMeasuredAt(measurements.measuredAt)}
                testId="measurement-measured-at"
              />
            </div>

            <div className="mt-3 space-y-2">
              <Row label="어깨" value={measurements.shoulderWidthCm} unit="cm" />
              <Row label="가슴" value={measurements.chestCircumferenceCm} unit="cm" />
              <Row label="허리" value={measurements.waistCircumferenceCm} unit="cm" />
              <Row label="엉덩이 너비" value={measurements.hipWidthCm} unit="cm" />
              <Row label="팔 길이" value={measurements.armLengthCm} unit="cm" />
              <Row label="상체 길이" value={measurements.torsoLengthCm} unit="cm" />
              <Row label="다리 길이" value={measurements.legLengthCm} unit="cm" />
            </div>
          </>
        ) : (
          <p className="mt-3 text-sm leading-6 text-slate-300/72">
            아직 측정 결과가 없습니다. 카메라가 켜진 상태에서 자세를 안정적으로 유지해 주세요.
          </p>
        )}
      </div>

      {sizeRecommendation ? (
        <div className="mt-4 rounded-2xl border border-cyan-300/12 bg-cyan-300/10 p-4 text-cyan-50">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-xs tracking-[0.24em] text-cyan-100/72">추천 사이즈</p>
              <div className="mt-2 flex items-end gap-2">
              <span className="text-3xl font-semibold leading-none">
                <span data-testid="measurement-size-result">{sizeRecommendation.size}</span>
                </span>
                <span className="pb-1 text-sm text-cyan-100/78">
                  {sizeRecommendation.fitDescription}
                </span>
              </div>
            </div>
            <span className="font-mono text-xs text-cyan-100/78">
              {(sizeRecommendation.confidence * 100).toFixed(0)}%
            </span>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function MetaRow({
  label,
  value,
  testId,
}: {
  label: string;
  value: string;
  testId: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-slate-300">{label}</span>
      <span data-testid={testId} className="font-mono text-xs text-white">
        {value}
      </span>
    </div>
  );
}

function Row({
  label,
  value,
  unit,
}: {
  label: string;
  value: number | null;
  unit: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm text-slate-100">
      <span className="text-slate-300">{label}</span>
      <span className="font-mono tabular-nums text-white">
        {value !== null ? `${value.toFixed(1)} ${unit}` : '-'}
      </span>
    </div>
  );
}

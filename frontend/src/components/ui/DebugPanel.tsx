'use client';

import React from 'react';

import type { BodyMeasurements } from '@/types/measurement';
import type { PoseRig } from '@/types/pose';
import type { TrackingQuality } from '@/types/tracking';

const TRACKING_QUALITY_LEVEL_LABELS = {
  idle: '대기',
  good: '정상',
  degraded: '주의',
  blocked: '차단',
} as const;

const TRACKING_QUALITY_REASON_LABELS = {
  no_person_detected: '사용자 미감지',
  pose_not_locked: '포즈 잠금 대기',
  multi_person_detected: '다중 인원 감지',
  low_visibility: '가시성 낮음',
  occluded: '가림 발생',
  backlight_detected: '역광 감지',
  distance_out_of_range: '거리 범위 이탈',
  resolution_too_low: '해상도 부족',
  tracking_lost: '추적 유실',
} as const;

interface DebugPanelProps {
  visible: boolean;
  fps: number;
  poseRig: PoseRig | null;
  detectedPersonCount: number;
  lockedPersonId: string | null;
  trackingQuality: TrackingQuality;
  measurements: BodyMeasurements | null;
  particleCount?: number;
  constraintCount?: number;
}

export function DebugPanel({
  visible,
  fps,
  poseRig,
  detectedPersonCount,
  lockedPersonId,
  trackingQuality,
  measurements,
  particleCount,
  constraintCount,
}: DebugPanelProps) {
  if (!visible) {
    return null;
  }

  return (
    <div className="absolute right-4 top-20 z-30 w-[min(18rem,calc(100vw-2rem))] rounded-3xl border border-cyan-300/15 bg-slate-950/75 p-4 font-mono text-[11px] text-slate-200 backdrop-blur-xl shadow-[0_18px_45px_rgba(2,6,23,0.45)] sm:right-6 sm:top-24">
      <p className="text-[10px] uppercase tracking-[0.28em] text-cyan-200/80">
        디버그 패널
      </p>
      <div className="mt-4 space-y-4">
        <section>
          <SectionTitle title="세션" />
          <InfoRow label="FPS" value={fps.toString()} />
          <InfoRow label="감지 인원" value={detectedPersonCount.toString()} />
          <InfoRow label="잠금 대상" value={lockedPersonId ?? '미설정'} />
          <InfoRow
            label="추적 품질"
            value={formatTrackingQuality(trackingQuality)}
          />
        </section>

        <section>
          <SectionTitle title="포즈" />
          {poseRig ? (
            <>
              <InfoRow
                label="골반 회전"
                value={formatTriple(
                  poseRig.hips.rotation.x,
                  poseRig.hips.rotation.y,
                  poseRig.hips.rotation.z,
                )}
              />
              <InfoRow
                label="척추"
                value={formatTriple(
                  poseRig.spine.x,
                  poseRig.spine.y,
                  poseRig.spine.z,
                )}
              />
              <InfoRow
                label="왼팔"
                value={formatTriple(
                  poseRig.leftUpperArm.x,
                  poseRig.leftUpperArm.y,
                  poseRig.leftUpperArm.z,
                )}
              />
              <InfoRow
                label="오른팔"
                value={formatTriple(
                  poseRig.rightUpperArm.x,
                  poseRig.rightUpperArm.y,
                  poseRig.rightUpperArm.z,
                )}
              />
            </>
          ) : (
            <p className="text-rose-200/85">포즈 데이터가 없습니다.</p>
          )}
        </section>

        <section>
          <SectionTitle title="물리" />
          <InfoRow label="파티클" value={formatOptionalNumber(particleCount)} />
          <InfoRow
            label="제약 수"
            value={formatOptionalNumber(constraintCount)}
          />
        </section>

        <section>
          <SectionTitle title="측정" />
          <InfoRow
            label="어깨"
            value={formatMeasurement(measurements?.shoulderWidthCm)}
          />
          <InfoRow
            label="가슴"
            value={formatMeasurement(measurements?.chestCircumferenceCm)}
          />
          <InfoRow
            label="허리"
            value={formatMeasurement(measurements?.waistCircumferenceCm)}
          />
        </section>
      </div>
    </div>
  );
}

function SectionTitle({ title }: { title: string }) {
  return (
    <p className="mb-2 text-[10px] uppercase tracking-[0.28em] text-cyan-200/70">
      {title}
    </p>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 py-0.5">
      <span className="text-slate-400">{label}</span>
      <span className="text-right text-slate-100">{value}</span>
    </div>
  );
}

function formatTriple(x: number, y: number, z: number): string {
  return `${formatNumber(x)}, ${formatNumber(y)}, ${formatNumber(z)}`;
}

function formatMeasurement(value: number | null | undefined): string {
  if (value === null || value === undefined) {
    return '연결 대기';
  }

  return `${formatNumber(value)} cm`;
}

function formatOptionalNumber(value: number | undefined): string {
  if (value === undefined) {
    return '연결 대기';
  }

  return value.toString();
}

function formatNumber(value: number): string {
  return value.toFixed(2);
}

function formatTrackingQuality(trackingQuality: TrackingQuality): string {
  const levelLabel =
    TRACKING_QUALITY_LEVEL_LABELS[trackingQuality.level] ?? trackingQuality.level;

  if (trackingQuality.reasons.length === 0) {
    return `${levelLabel} / 정상`;
  }

  return `${levelLabel} / ${trackingQuality.reasons
    .map((reason) => TRACKING_QUALITY_REASON_LABELS[reason] ?? reason)
    .join(', ')}`;
}

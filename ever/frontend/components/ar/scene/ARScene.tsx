'use client';

import { createPortal } from 'react-dom';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Leva } from 'leva';
import { EverFittingScene } from '@ssafy-mhk/e-ver';
import { MeasurementPanel } from '@/components/ar/measurement/MeasurementPanel';
import { PoseDebugOverlay } from '@/components/ar/pose/PoseDebugOverlay';
import { SceneErrorBoundary } from '@/components/ar/scene/SceneErrorBoundary';
import { SegmentationDebugOverlay } from '@/components/ar/scene/SegmentationDebugOverlay';
import { DebugPanel } from '@/components/ar/ui/DebugPanel';
import { useEverFittingSceneAdapter } from '@/hooks/ar/useEverFittingSceneAdapter';
import { useAppStore } from '@/lib/ar/store';
import { isE2EMockMode } from '@/lib/ar/testing/e2e';
import type {
  TrackingQualityLevel,
  TrackingQualityReason,
} from '@/types/tracking';

const AVATAR_TRY_ON_ENABLED =
  process.env.NEXT_PUBLIC_ENABLE_AVATAR_TRYON !== 'false';
const AVATAR_TRY_ON_DISABLED_MESSAGE =
  '아바타 착의 경로가 준비되지 않아 3D 의류 렌더링을 비활성화했습니다.';
const DEFAULT_BODY_GENDER =
  process.env.NEXT_PUBLIC_DEFAULT_BODY_GENDER === 'female' ? 'female' : 'male';
const BODY_PRESET_RENDER_MODE =
  process.env.NEXT_PUBLIC_BODY_PRESET_RENDER_MODE === 'preset-native'
    ? 'preset-native'
    : 'rigged_avatar';

const TRACKING_QUALITY_LEVEL_LABELS: Record<TrackingQualityLevel, string> = {
  idle: '대기',
  good: '정상',
  degraded: '주의',
  blocked: '차단',
};

const TRACKING_QUALITY_REASON_LABELS: Record<TrackingQualityReason, string> = {
  no_person_detected: '사용자 미감지',
  pose_not_locked: '포즈 잠금 대기',
  multi_person_detected: '다중 인원 감지',
  low_visibility: '가시성 낮음',
  occluded: '가림 발생',
  backlight_detected: '역광 감지',
  distance_out_of_range: '거리 범위 이탈',
  resolution_too_low: '해상도 부족',
  tracking_lost: '추적 손실',
};

function formatTrackingQualityReasons(reasons: TrackingQualityReason[]): string {
  if (reasons.length === 0) {
    return '정상';
  }

  return reasons
    .map((reason) => TRACKING_QUALITY_REASON_LABELS[reason] ?? reason)
    .join(', ');
}

export function ARScene({
  enabled = true,
  enableBackgroundMeasurement = false,
  showMeasurementPanel = false,
}: {
  enabled?: boolean;
  enableBackgroundMeasurement?: boolean;
  showMeasurementPanel?: boolean;
}) {
  const e2eMockMode = isE2EMockMode();
  const hasInitializedRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const [debugBtnPos, setDebugBtnPos] = useState<{ bottom: number; right: number } | null>(null);

  // 컨테이너 크기 + 화면 위치 추적 (가시 영역 필터링 + 디버그 버튼 위치)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) {
      return;
    }

    const updateLayout = (): void => {
      const rect = el.getBoundingClientRect();
      setContainerSize((prev) =>
        prev.width === Math.round(rect.width) && prev.height === Math.round(rect.height)
          ? prev
          : { width: Math.round(rect.width), height: Math.round(rect.height) },
      );
      setDebugBtnPos({
        bottom: Math.round(window.innerHeight - rect.bottom) + 10,
        right: Math.round(window.innerWidth - rect.right) + 10,
      });
    };

    const observer = new ResizeObserver(() => updateLayout());
    observer.observe(el);
    window.addEventListener('scroll', updateLayout, { passive: true });
    updateLayout();

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', updateLayout);
    };
  }, []);

  // === 스토어 상태 ===
  const debugMode = useAppStore((s) => s.debugMode);
  const debugShowPose = useAppStore((s) => s.debugShowPose);
  const debugShowGarment = useAppStore((s) => s.debugShowGarment);
  const debugShowSegmentation = useAppStore((s) => s.debugShowSegmentation);
  const setDebugShowPose = useAppStore((s) => s.setDebugShowPose);
  const setDebugShowGarment = useAppStore((s) => s.setDebugShowGarment);
  const setDebugShowSegmentation = useAppStore((s) => s.setDebugShowSegmentation);
  const garmentUrl = useAppStore((s) => s.garmentUrl);
  const garmentLoaded = useAppStore((s) => s.garmentLoaded);
  const garmentError = useAppStore((s) => s.garmentError);
  const garmentScaleHint = useAppStore((s) => s.garmentScaleHint);
  const garmentRenderAdjustment = useAppStore((s) => s.garmentRenderAdjustment);
  const measurementPanelOpen = useAppStore((s) => s.measurementPanelOpen);
  const setGarmentLoaded = useAppStore((s) => s.setGarmentLoaded);
  const setGarmentError = useAppStore((s) => s.setGarmentError);
  const webcamReady = useAppStore((s) => s.webcamReady);
  const webcamError = useAppStore((s) => s.webcamError);
  const storeIsTracking = useAppStore((s) => s.isTracking);
  const detectedPersonCount = useAppStore((s) => s.detectedPersonCount);
  const lockedPersonId = useAppStore((s) => s.lockedPersonId);
  const trackingQuality = useAppStore((s) => s.trackingQuality);
  const poseRig = useAppStore((s) => s.poseRig);
  const bodyPresetError = useAppStore((s) => s.bodyPresetError);
  const selectedFitType = useAppStore((s) => s.selectedFitType);
  const measurementPanelVisible = showMeasurementPanel || measurementPanelOpen;
  const measurementPipelineEnabled =
    measurementPanelVisible || enableBackgroundMeasurement;
  const [canvasReady, setCanvasReady] = useState(false);
  const {
    normalizedLandmarks,
    resolvedBodyPreset,
    videoRef,
    fps,
    config,
    isMeasuring,
    measurements,
    sizeRecommendation,
    startMeasurement,
    updateConfig,
    canMeasure,
    handleRuntimeStateChange,
  } = useEverFittingSceneAdapter({ enabled });
  const sceneCanvasReady = e2eMockMode || canvasReady;
  const effectiveBodyPresetLabel = resolvedBodyPreset.selection?.presetId ?? '미설정';

  const handleGarmentLoadStateChange = useCallback(
    ({ loaded, error }: { loaded: boolean; error: string | null }) => {
      setGarmentLoaded(loaded);
      setGarmentError(error);
    },
    [setGarmentError, setGarmentLoaded],
  );

  // 의류 URL 변경 시 로드 상태 초기화
  useEffect(() => {
    if (e2eMockMode) {
      return;
    }

    if (!hasInitializedRef.current) {
      hasInitializedRef.current = true;
      return;
    }
    setGarmentLoaded(false);
    setGarmentError(null);
  }, [e2eMockMode, garmentUrl, setGarmentError, setGarmentLoaded]);

  useEffect(() => {
    if (!e2eMockMode) {
      return;
    }

    setGarmentLoaded(false);
    setGarmentError(null);

    const timeoutId = window.setTimeout(() => {
      setGarmentLoaded(true);
    }, 150);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [e2eMockMode, garmentUrl, setGarmentError, setGarmentLoaded]);

  useEffect(() => {
    if (e2eMockMode || AVATAR_TRY_ON_ENABLED) {
      return;
    }

    setGarmentLoaded(false);
    setGarmentError(AVATAR_TRY_ON_DISABLED_MESSAGE);
  }, [e2eMockMode, garmentUrl, setGarmentError, setGarmentLoaded]);

  const handleToggleDebug = useCallback(() => {
    useAppStore.getState().toggleDebug();
  }, []);

  return (
    <div ref={containerRef} className="relative h-full w-full">
      {/* Leva 물리 컨트롤 패널 — 디버그 모드에서만 표시 */}
      <Leva hidden={!debugMode} collapsed />

      {/* Three.js Canvas */}
      {e2eMockMode ? (
        <div
          id="ar-scene-root"
          data-testid="ar-scene-canvas"
          className="h-full w-full bg-[radial-gradient(circle_at_top,#153047,#05070c_62%)]"
        />
      ) : (
        <SceneErrorBoundary resetKey={garmentUrl}>
          <Suspense fallback={null}>
            <EverFittingScene
              garmentUrl={
                enabled && AVATAR_TRY_ON_ENABLED && (!debugMode || debugShowGarment)
                  ? garmentUrl
                  : null
              }
              enabled={enabled}
              width={1280}
              height={720}
              mockMode={e2eMockMode}
              viewportWidth={containerSize.width}
              viewportHeight={containerSize.height}
              // 일반 시착에서는 silhouette segmentation 비용을 끄고,
              // 명시적 측정 패널에서만 추가 추론을 허용한다.
              // 디버그 실루엣은 프론트엔드 자체 ImageSegmenter를 사용한다.
              outputSegmentationMasks={measurementPanelVisible}
              measurementEnabled={measurementPipelineEnabled}
              autoStartMeasurement={measurementPanelVisible}
              fitType={selectedFitType}
              garmentScaleHint={garmentScaleHint}
              garmentRenderAdjustment={garmentRenderAdjustment}
              bodyPresetOptions={{
                gender: DEFAULT_BODY_GENDER,
                renderMode: BODY_PRESET_RENDER_MODE,
              }}
              debugMaterials={false}
              showEnvironment={false}
              showStats={debugMode}
              showWebcamBackground
              onCanvasReadyChange={(ready: boolean) => {
                setCanvasReady(ready);
                if (ready) {
                  console.info('[ARScene] R3F 씬 마운트 완료');
                }
              }}
              onRuntimeStateChange={handleRuntimeStateChange}
              onGarmentLoadStateChange={handleGarmentLoadStateChange}
            />
          </Suspense>
        </SceneErrorBoundary>
      )}
      <PoseDebugOverlay
        landmarks={normalizedLandmarks}
        videoRef={videoRef}
        visible={debugMode && debugShowPose && enabled}
      />
      <SegmentationDebugOverlay
        videoRef={videoRef}
        enabled={debugMode && debugShowSegmentation && enabled}
      />
      {/* 디버그/측정 오버레이 — Portal로 body에 직접 렌더하여 z-stacking 문제 해결 */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div
            id="ar-debug-overlay"
            className="pointer-events-none fixed inset-0 z-[100]"
          >
            {/* 진단 상태 표시 (디버그 모드에서만 보임) */}
            {debugMode && (
              <div
                data-testid="scene-status-panel"
                className="absolute left-[260px] top-3 space-y-1 rounded-lg bg-black/70 px-3 py-2 font-mono text-xs text-white"
              >
                <div data-testid="app-status-canvas" data-state={sceneCanvasReady ? 'ready' : 'pending'}>
                  Canvas: {sceneCanvasReady ? 'ready' : 'pending'}
                </div>
                <div data-testid="app-status-webcam" data-state={webcamReady ? 'ready' : 'pending'}>
                  웹캠: {webcamReady ? 'ready' : 'pending'}
                </div>
                <div data-testid="app-status-tracking" data-state={storeIsTracking ? 'ready' : 'pending'}>
                  포즈추적: {storeIsTracking ? `ready ${fps}fps` : 'pending'}
                </div>
                <div data-testid="app-status-person-count" data-count={detectedPersonCount}>
                  감지 인원: {detectedPersonCount}
                </div>
                <div
                  data-testid="app-status-locked-person"
                  data-state={lockedPersonId ? 'locked' : 'unlocked'}
                >
                  잠금 대상: {lockedPersonId ?? '미설정'}
                </div>
                <div
                  data-testid="app-status-tracking-quality"
                  data-level={trackingQuality.level}
                >
                  추적 품질: {TRACKING_QUALITY_LEVEL_LABELS[trackingQuality.level]} /{' '}
                  {formatTrackingQualityReasons(trackingQuality.reasons)}
                </div>
                <div data-testid="app-status-garment" data-state={garmentLoaded ? 'ready' : 'pending'}>
                  의류: {garmentUrl.split('/').pop()} {garmentLoaded ? 'ready' : 'pending'}
                </div>
                <div
                  data-testid="app-status-body-preset"
                  data-state={resolvedBodyPreset.loading ? 'pending' : 'ready'}
                >
                  바디프리셋: {effectiveBodyPresetLabel}{' '}
                  {resolvedBodyPreset.loading ? 'pending' : 'ready'}
                </div>
                {garmentError && (
                  <div className="text-red-400">에러: {garmentError}</div>
                )}
                {bodyPresetError && (
                  <div className="text-amber-300">바디프리셋: {bodyPresetError}</div>
                )}
                {webcamError && (
                  <div className="text-red-400">웹캠에러: {webcamError}</div>
                )}
              </div>
            )}

            {/* 디버그 세부 토글 버튼 */}
            {debugMode && (
              <div className="pointer-events-auto absolute left-3 top-[180px] flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => setDebugShowPose(!debugShowPose)}
                  className={`rounded px-2.5 py-1 font-mono text-[10px] font-semibold transition-colors ${
                    debugShowPose
                      ? 'bg-cyan-500/80 text-white'
                      : 'bg-black/50 text-white/60'
                  }`}
                >
                  포즈
                </button>
                <button
                  type="button"
                  onClick={() => setDebugShowGarment(!debugShowGarment)}
                  className={`rounded px-2.5 py-1 font-mono text-[10px] font-semibold transition-colors ${
                    debugShowGarment
                      ? 'bg-blue-500/80 text-white'
                      : 'bg-black/50 text-white/60'
                  }`}
                >
                  의류
                </button>
                <button
                  type="button"
                  onClick={() => setDebugShowSegmentation(!debugShowSegmentation)}
                  className={`rounded px-2.5 py-1 font-mono text-[10px] font-semibold transition-colors ${
                    debugShowSegmentation
                      ? 'bg-pink-500/80 text-white'
                      : 'bg-black/50 text-white/60'
                  }`}
                >
                  실루엣
                </button>
              </div>
            )}

            {/* 디버그 패널 */}
            <DebugPanel
              visible={debugMode}
              fps={fps}
              poseRig={poseRig}
              detectedPersonCount={detectedPersonCount}
              lockedPersonId={lockedPersonId}
              trackingQuality={trackingQuality}
              measurements={measurements}
            />

            {/* 측정 패널 */}
            {measurementPanelVisible && enabled && (
              <div className="pointer-events-auto absolute inset-x-4 top-20 md:inset-x-auto md:right-6 md:bottom-28 md:top-auto">
                <MeasurementPanel
                  measurements={measurements}
                  sizeRecommendation={sizeRecommendation}
                  referenceHeight={config.referenceHeightCm}
                  onHeightChange={(cm) => updateConfig({ referenceHeightCm: cm })}
                  weight={config.weightKg}
                  onWeightChange={(kg) => updateConfig({ weightKg: kg })}
                  onMeasure={startMeasurement}
                  isMeasuring={isMeasuring}
                  canMeasure={canMeasure}
                />
              </div>
            )}
          </div>,
          document.body,
        )}
      {/* 디버그 모드 토글 — 별도 포탈로 최상위 z-index 보장 */}
      {typeof document !== 'undefined' &&
        debugBtnPos &&
        createPortal(
          <button
            type="button"
            onClick={handleToggleDebug}
            style={{
              position: 'fixed',
              bottom: debugBtnPos.bottom,
              right: debugBtnPos.right,
              zIndex: 2147483647,
              width: 28,
              height: 28,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 4,
              border: 'none',
              background: 'rgba(0,0,0,0.45)',
              color: 'rgba(255,255,255,0.7)',
              fontSize: 10,
              fontWeight: 600,
              cursor: 'pointer',
              pointerEvents: 'auto',
            }}
            aria-label="디버그 모드 토글"
            title="디버그 모드"
          >
            D
          </button>,
          document.body,
        )}
    </div>
  );
}

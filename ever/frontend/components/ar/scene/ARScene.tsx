'use client';

import { createPortal } from 'react-dom';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Leva } from 'leva';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import {
  EverFittingScene,
  type EverFittingRuntimeState,
  type PoseLandmarkLike,
} from '@ssafy-mhk/e-ver';
import { MeasurementPanel } from '@/components/ar/measurement/MeasurementPanel';
import { PoseDebugOverlay } from '@/components/ar/pose/PoseDebugOverlay';
import { ForegroundOcclusionOverlay } from '@/components/ar/scene/ForegroundOcclusionOverlay';
import { SceneErrorBoundary } from '@/components/ar/scene/SceneErrorBoundary';
import { DebugPanel } from '@/components/ar/ui/DebugPanel';
import { computeBodyFirstFitting } from '@/lib/ar/bodyPreset/bodyFirstFitting';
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

function getLocalizedWebcamError(message: string | null): string | null {
  switch (message) {
    case 'Camera permission was denied.':
      return '카메라 권한이 거부되었습니다.';
    case 'No available camera was found.':
      return '사용 가능한 카메라를 찾을 수 없습니다.';
    case 'The camera is already in use by another app.':
      return '카메라가 이미 다른 앱에서 사용 중입니다.';
    case 'The requested camera settings are not supported.':
      return '요청한 카메라 설정을 지원하지 않습니다.';
    case 'This browser does not support camera access.':
      return '이 브라우저는 카메라 접근을 지원하지 않습니다.';
    case 'Failed to start the camera.':
      return '카메라를 시작하지 못했습니다.';
    default:
      return message;
  }
}

function toNormalizedLandmarks(
  landmarks: PoseLandmarkLike[] | null,
): NormalizedLandmark[] | null {
  if (!landmarks) {
    return null;
  }

  return landmarks.map((landmark) => ({
    x: landmark.x,
    y: landmark.y,
    z: landmark.z,
    visibility: typeof landmark.visibility === 'number' ? landmark.visibility : 0,
  }));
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
  const garmentUrl = useAppStore((s) => s.garmentUrl);
  const garmentLoaded = useAppStore((s) => s.garmentLoaded);
  const garmentError = useAppStore((s) => s.garmentError);
  const garmentOcclusionProfile = useAppStore((s) => s.garmentOcclusionProfile);
  const garmentScaleHint = useAppStore((s) => s.garmentScaleHint);
  const measurementPanelOpen = useAppStore((s) => s.measurementPanelOpen);
  const setGarmentLoaded = useAppStore((s) => s.setGarmentLoaded);
  const setGarmentError = useAppStore((s) => s.setGarmentError);
  const setPoseTrackingState = useAppStore((s) => s.setPoseTrackingState);
  const setWebcamReady = useAppStore((s) => s.setWebcamReady);
  const setWebcamError = useAppStore((s) => s.setWebcamError);
  const setMeasurements = useAppStore((s) => s.setMeasurements);
  const setSizeRecommendation = useAppStore((s) => s.setSizeRecommendation);
  const setIsMeasuring = useAppStore((s) => s.setIsMeasuring);
  const webcamReady = useAppStore((s) => s.webcamReady);
  const webcamError = useAppStore((s) => s.webcamError);
  const storeIsTracking = useAppStore((s) => s.isTracking);
  const detectedPersonCount = useAppStore((s) => s.detectedPersonCount);
  const lockedPersonId = useAppStore((s) => s.lockedPersonId);
  const trackingQuality = useAppStore((s) => s.trackingQuality);
  const poseRig = useAppStore((s) => s.poseRig);
  const setStoreGarmentScale = useAppStore((s) => s.setGarmentScale);
  const selectedFitType = useAppStore((s) => s.selectedFitType);
  const bodyPresetError = useAppStore((s) => s.bodyPresetError);
  const setBodyPresetSelection = useAppStore((s) => s.setBodyPresetSelection);
  const setBodyPresetError = useAppStore((s) => s.setBodyPresetError);
  const measurementPanelVisible = showMeasurementPanel || measurementPanelOpen;
  const measurementPipelineEnabled =
    measurementPanelVisible || enableBackgroundMeasurement;
  const [canvasReady, setCanvasReady] = useState(false);
  const [runtimeState, setRuntimeState] = useState<EverFittingRuntimeState | null>(null);
  const emptyVideoRef = useRef<HTMLVideoElement | null>(null);

  const normalizedLandmarks = useMemo(
    () => toNormalizedLandmarks(runtimeState?.landmarks ?? null),
    [runtimeState?.landmarks],
  );
  const resolvedBodyPreset = useMemo(
    () => ({
      selection: runtimeState?.bodyPresetSelection ?? null,
      loading: runtimeState?.bodyPresetLoading ?? true,
      error: runtimeState?.bodyPresetError ?? null,
    }),
    [
      runtimeState?.bodyPresetError,
      runtimeState?.bodyPresetLoading,
      runtimeState?.bodyPresetSelection,
    ],
  );
  const videoRef = runtimeState?.videoRef ?? emptyVideoRef;
  const drawLandmarks = runtimeState?.drawLandmarks ?? (() => {});
  const confidence = runtimeState?.confidence ?? 0;
  const fps = runtimeState?.fps ?? 0;
  const isTracking = runtimeState?.isTracking ?? false;
  const config = runtimeState?.config ?? { referenceHeightCm: 170, weightKg: null };
  const garmentScale = runtimeState?.garmentScale ?? null;
  const isMeasuring = runtimeState?.isMeasuring ?? false;
  const measurements = runtimeState?.measurements ?? null;
  const sizeRecommendation = runtimeState?.sizeRecommendation ?? null;
  const startMeasurement = runtimeState?.startMeasurement ?? (() => {});
  const updateConfig = runtimeState?.updateConfig ?? (() => {});

  const runtimeGarmentScale = useMemo(
    () =>
      computeBodyFirstFitting({
        measurements,
        measurementScale: garmentScale,
        presetSelection: resolvedBodyPreset.selection,
        fitType: selectedFitType,
        garmentScaleHint,
      }).scale,
    [
      garmentScale,
      garmentScaleHint,
      measurements,
      resolvedBodyPreset.selection,
      selectedFitType,
    ],
  );

  const canMeasure = enabled && webcamReady && storeIsTracking;
  const sceneCanvasReady = e2eMockMode || canvasReady;
  const effectiveBodyPresetLabel = resolvedBodyPreset.selection?.presetId ?? '미설정';

  const handleRuntimeStateChange = useCallback(
    (nextRuntime: EverFittingRuntimeState) => {
      const nextLandmarks = toNormalizedLandmarks(nextRuntime.landmarks);

      setRuntimeState(nextRuntime);
      setWebcamReady(nextRuntime.webcamReady);
      setWebcamError(getLocalizedWebcamError(nextRuntime.webcamError));
      setPoseTrackingState({
        landmarks: nextLandmarks,
        poseRig: nextRuntime.poseRig,
        poseConfidence: nextRuntime.confidence,
        poseFps: nextRuntime.fps,
        isTracking: nextRuntime.isTracking,
        silhouetteWidths: nextRuntime.silhouetteWidths,
        poseFrameWidth: nextRuntime.poseFrameWidth,
        poseFrameHeight: nextRuntime.poseFrameHeight,
        detectedPersonCount: nextRuntime.detectedPersonCount,
        lockedPersonId: nextRuntime.lockedPersonId,
        trackingQuality: nextRuntime.trackingQuality,
      });
      setMeasurements(nextRuntime.measurements);
      setSizeRecommendation(nextRuntime.sizeRecommendation);
      setBodyPresetSelection(nextRuntime.bodyPresetSelection);
      setBodyPresetError(nextRuntime.bodyPresetError);
      setIsMeasuring(nextRuntime.isMeasuring);
    },
    [
      setBodyPresetError,
      setBodyPresetSelection,
      setIsMeasuring,
      setMeasurements,
      setPoseTrackingState,
      setSizeRecommendation,
      setWebcamError,
      setWebcamReady,
    ],
  );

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

  useEffect(() => {
    setStoreGarmentScale(runtimeGarmentScale);
  }, [runtimeGarmentScale, setStoreGarmentScale]);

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
              garmentUrl={enabled && AVATAR_TRY_ON_ENABLED ? garmentUrl : null}
              enabled={enabled}
              width={1280}
              height={720}
              mockMode={e2eMockMode}
              viewportWidth={containerSize.width}
              viewportHeight={containerSize.height}
              measurementEnabled={measurementPipelineEnabled}
              autoStartMeasurement={measurementPanelVisible}
              bodyPresetOptions={{
                gender: DEFAULT_BODY_GENDER,
                renderMode: BODY_PRESET_RENDER_MODE,
              }}
              debugMaterials={debugMode}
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
      {!e2eMockMode &&
        enabled &&
        AVATAR_TRY_ON_ENABLED &&
        garmentOcclusionProfile.restoreForeground &&
        webcamReady &&
        storeIsTracking ? (
          <ForegroundOcclusionOverlay
            videoRef={videoRef}
            landmarks={normalizedLandmarks}
            profile={garmentOcclusionProfile}
          />
        ) : null}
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

            {/* 포즈 디버그 오버레이 */}
            <PoseDebugOverlay
              drawLandmarks={drawLandmarks}
              visible={debugMode && enabled}
              fps={fps}
              confidence={confidence}
              isTracking={isTracking}
            />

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

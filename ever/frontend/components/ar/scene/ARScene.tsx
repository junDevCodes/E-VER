'use client';

import { createPortal } from 'react-dom';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Leva } from 'leva';
import { OrthographicCamera, Stats } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { MeasurementPanel } from '@/components/ar/measurement/MeasurementPanel';
import { PoseDebugOverlay } from '@/components/ar/pose/PoseDebugOverlay';
import { AnimatedGarment } from '@/components/ar/scene/AnimatedGarment';
import { ForegroundOcclusionOverlay } from '@/components/ar/scene/ForegroundOcclusionOverlay';
import { SceneErrorBoundary } from '@/components/ar/scene/SceneErrorBoundary';
import { WebcamBackground } from '@/components/ar/scene/WebcamBackground';
import { DebugPanel } from '@/components/ar/ui/DebugPanel';
import { useBodyPresetSelection } from '@/hooks/ar/useBodyPresetSelection';
import { usePhysicsControls } from '@/components/ar/ui/PhysicsControls';
import { useMeasurement } from '@/hooks/ar/useMeasurement';
import { usePoseTracker } from '@/hooks/ar/usePoseTracker';
import { useWebcam } from '@/hooks/ar/useWebcam';
import { computeBodyFirstFitting } from '@/lib/ar/bodyPreset/bodyFirstFitting';
import { useAppStore } from '@/lib/ar/store';
import { isE2EMockMode } from '@/lib/ar/testing/e2e';
import type {
  TrackingQualityLevel,
  TrackingQualityReason,
} from '@/types/tracking';

const AVATAR_TRY_ON_ENABLED =
  process.env.NEXT_PUBLIC_ENABLE_AVATAR_TRYON !== 'false';
const RUNTIME_BONE_FALLBACK_ENABLED =
  process.env.NEXT_PUBLIC_ENABLE_RUNTIME_BONE_FALLBACK === 'true';
const AVATAR_TRY_ON_DISABLED_MESSAGE =
  '아바타 착의 경로가 준비되지 않아 3D 의류 렌더링을 비활성화했습니다.';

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

/** 씬 배경색을 설정하는 컴포넌트 */
function SceneBackground() {
  return <color attach="background" args={['#000000']} />;
}

/** Canvas 초기화 확인용 컴포넌트 */
function CanvasReadySignal({ onReady }: { onReady: () => void }) {
  useEffect(() => {
    onReady();
  }, [onReady]);
  return null;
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
  const { videoRef } = useWebcam({ width: 1280, height: 720, enabled });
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
  const physicsEnabled = useAppStore((s) => s.physicsEnabled);
  const measurementPanelOpen = useAppStore((s) => s.measurementPanelOpen);
  const setGarmentLoaded = useAppStore((s) => s.setGarmentLoaded);
  const setGarmentError = useAppStore((s) => s.setGarmentError);
  const webcamReady = useAppStore((s) => s.webcamReady);
  const webcamError = useAppStore((s) => s.webcamError);
  const storeLandmarks = useAppStore((s) => s.landmarks);
  const storeIsTracking = useAppStore((s) => s.isTracking);
  const detectedPersonCount = useAppStore((s) => s.detectedPersonCount);
  const lockedPersonId = useAppStore((s) => s.lockedPersonId);
  const trackingQuality = useAppStore((s) => s.trackingQuality);
  const poseRig = useAppStore((s) => s.poseRig);
  const silhouetteWidths = useAppStore((s) => s.silhouetteWidths);
  const poseFrameWidth = useAppStore((s) => s.poseFrameWidth);
  const poseFrameHeight = useAppStore((s) => s.poseFrameHeight);
  const physicsResetVersion = useAppStore((s) => s.physicsResetVersion);
  const setStoreMeasurements = useAppStore((s) => s.setMeasurements);
  const setStoreSizeRecommendation = useAppStore((s) => s.setSizeRecommendation);
  const setStoreGarmentScale = useAppStore((s) => s.setGarmentScale);
  const setStoreIsMeasuring = useAppStore((s) => s.setIsMeasuring);
  const selectedFitType = useAppStore((s) => s.selectedFitType);
  const bodyPresetError = useAppStore((s) => s.bodyPresetError);
  const setBodyPresetSelection = useAppStore((s) => s.setBodyPresetSelection);
  const setBodyPresetError = useAppStore((s) => s.setBodyPresetError);
  const measurementPanelVisible = showMeasurementPanel || measurementPanelOpen;
  const measurementPipelineEnabled =
    measurementPanelVisible || enableBackgroundMeasurement;

  // === 물리 파라미터 (leva GUI) ===
  const { params: physicsParams } = usePhysicsControls();

  // === 포즈 추적 ===
  const {
    landmarks,
    worldLandmarks,
    confidence,
    fps,
    isTracking,
    drawLandmarks,
  } = usePoseTracker(videoRef, {
    enabled,
    modelComplexity: 'lite',
    outputSegmentationMasks: measurementPipelineEnabled,
    viewportWidth: containerSize.width,
    viewportHeight: containerSize.height,
  });

  // === 신체 측정 ===
  const {
    config,
    garmentScale,
    isMeasuring,
    measurements,
    measure,
    sizeRecommendation,
    startMeasurement,
    updateConfig,
  } = useMeasurement();
  const resolvedBodyPreset = useBodyPresetSelection(measurements);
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
  const [canvasReady, setCanvasReady] = useState(false);
  const sceneCanvasReady = e2eMockMode || canvasReady;
  const effectiveBodyPresetLabel = resolvedBodyPreset.selection.presetId;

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

  // 측정 결과를 글로벌 스토어에 동기화 (값이 변경된 경우에만)
  useEffect(() => {
    setStoreMeasurements(measurements);
    setStoreSizeRecommendation(sizeRecommendation);
    setStoreGarmentScale(runtimeGarmentScale);
  }, [
    measurements,
    sizeRecommendation,
    runtimeGarmentScale,
    setStoreMeasurements,
    setStoreSizeRecommendation,
    setStoreGarmentScale,
  ]);

  useEffect(() => {
    setStoreIsMeasuring(isMeasuring);
  }, [isMeasuring, setStoreIsMeasuring]);

  useEffect(() => {
    setBodyPresetSelection(resolvedBodyPreset.selection);
    setBodyPresetError(resolvedBodyPreset.error);
  }, [
    resolvedBodyPreset.error,
    resolvedBodyPreset.selection,
    setBodyPresetError,
    setBodyPresetSelection,
  ]);

  // 측정 패널 열림 시 자동 측정 시작
  useEffect(() => {
    if (!measurementPanelVisible || !canMeasure || measurements || isMeasuring) {
      return;
    }
    startMeasurement();
  }, [canMeasure, isMeasuring, measurementPanelVisible, measurements, startMeasurement]);

  // 측정 중일 때 프레임마다 랜드마크 공급
  useEffect(() => {
    if (!measurementPanelVisible || !isMeasuring || !storeLandmarks) {
      return;
    }
    measure(storeLandmarks, {
      silhouetteWidths,
      imageWidth: poseFrameWidth || 1280,
      imageHeight: poseFrameHeight || 720,
    });
  }, [
    isMeasuring,
    storeLandmarks,
    measure,
    measurementPanelVisible,
    poseFrameHeight,
    poseFrameWidth,
    silhouetteWidths,
  ]);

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
        <Canvas
          id="ar-scene-root"
          dpr={[1, 1]}
          frameloop="always"
          gl={{
            antialias: true,
            alpha: false,
            powerPreference: 'high-performance',
          }}
          style={{ width: '100%', height: '100%' }}
          onCreated={(state) => {
            console.info('[ARScene] Canvas 초기화 완료 - renderer:', state.gl.info);
            setCanvasReady(true);
          }}
        >
          <SceneBackground />
          <CanvasReadySignal onReady={() => console.info('[ARScene] R3F 씬 마운트 완료')} />

          <OrthographicCamera
            makeDefault
            position={[0, 0, 100]}
            zoom={180}
            near={0.1}
            far={1000}
          />

          <ambientLight intensity={0.95} />
          <directionalLight position={[4, 6, 8]} intensity={1.15} />
          <directionalLight position={[-5, 4, 6]} intensity={0.45} />
          <hemisphereLight args={['#ffffff', '#7d8aa6', 0.35]} />

          <WebcamBackground videoRef={videoRef} />

          <SceneErrorBoundary resetKey={garmentUrl}>
            <Suspense fallback={null}>
              {enabled && AVATAR_TRY_ON_ENABLED ? (
                <AnimatedGarment
                  url={garmentUrl}
                  landmarks={landmarks}
                  worldLandmarks={worldLandmarks}
                  poseFrameWidth={poseFrameWidth}
                  poseFrameHeight={poseFrameHeight}
                  garmentScale={runtimeGarmentScale}
                  enableRuntimeBoneFallback={RUNTIME_BONE_FALLBACK_ENABLED}
                  physicsEnabled={physicsEnabled}
                  physicsParams={physicsParams}
                  physicsResetVersion={physicsResetVersion}
                />
              ) : null}
            </Suspense>
          </SceneErrorBoundary>

          {debugMode && <Stats />}
        </Canvas>
      )}
      {!e2eMockMode &&
        enabled &&
        AVATAR_TRY_ON_ENABLED &&
        garmentOcclusionProfile.restoreForeground &&
        webcamReady &&
        storeIsTracking ? (
          <ForegroundOcclusionOverlay
            videoRef={videoRef}
            landmarks={landmarks}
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

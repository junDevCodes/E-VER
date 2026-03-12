'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { OrthographicCamera, Stats } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { MeasurementPanel } from '@/components/measurement/MeasurementPanel';
import { PoseDebugOverlay } from '@/components/pose/PoseDebugOverlay';
import { AnimatedGarment } from '@/components/scene/AnimatedGarment';
import { SceneErrorBoundary } from '@/components/scene/SceneErrorBoundary';
import { WebcamBackground } from '@/components/scene/WebcamBackground';
import { DebugPanel } from '@/components/ui/DebugPanel';
import { usePhysicsControls } from '@/components/ui/PhysicsControls';
import { useMeasurement } from '@/hooks/useMeasurement';
import { usePoseTracker } from '@/hooks/usePoseTracker';
import { useWebcam } from '@/hooks/useWebcam';
import { useAppStore } from '@/lib/store';
import { isE2EMockMode } from '@/lib/testing/e2e';

/** 씬 배경색을 설정하는 컴포넌트 */
function SceneBackground() {
  return <color attach="background" args={['#1a1a2e']} />;
}

/** Canvas 초기화 확인용 컴포넌트 */
function CanvasReadySignal({ onReady }: { onReady: () => void }) {
  useEffect(() => {
    onReady();
  }, [onReady]);
  return null;
}

export function ARScene() {
  const e2eMockMode = isE2EMockMode();
  const { videoRef } = useWebcam({ width: 1280, height: 720 });
  const hasInitializedRef = useRef(false);

  // === 스토어 상태 ===
  const debugMode = useAppStore((s) => s.debugMode);
  const garmentUrl = useAppStore((s) => s.garmentUrl);
  const garmentLoaded = useAppStore((s) => s.garmentLoaded);
  const garmentError = useAppStore((s) => s.garmentError);
  const physicsEnabled = useAppStore((s) => s.physicsEnabled);
  const measurementPanelOpen = useAppStore((s) => s.measurementPanelOpen);
  const setGarmentLoaded = useAppStore((s) => s.setGarmentLoaded);
  const setGarmentError = useAppStore((s) => s.setGarmentError);
  const webcamReady = useAppStore((s) => s.webcamReady);
  const webcamError = useAppStore((s) => s.webcamError);
  const storeLandmarks = useAppStore((s) => s.landmarks);
  const storeIsTracking = useAppStore((s) => s.isTracking);
  const silhouetteWidths = useAppStore((s) => s.silhouetteWidths);
  const poseFrameWidth = useAppStore((s) => s.poseFrameWidth);
  const poseFrameHeight = useAppStore((s) => s.poseFrameHeight);
  const physicsResetVersion = useAppStore((s) => s.physicsResetVersion);
  const setStoreMeasurements = useAppStore((s) => s.setMeasurements);
  const setStoreSizeRecommendation = useAppStore((s) => s.setSizeRecommendation);
  const setStoreGarmentScale = useAppStore((s) => s.setGarmentScale);
  const setStoreIsMeasuring = useAppStore((s) => s.setIsMeasuring);

  // === 물리 파라미터 (leva GUI) ===
  const { params: physicsParams } = usePhysicsControls();

  // === 포즈 추적 ===
  const {
    poseRig,
    worldLandmarks,
    confidence,
    fps,
    isTracking,
    drawLandmarks,
  } = usePoseTracker(videoRef, {
    enabled: true,
    modelComplexity: 'lite',
    outputSegmentationMasks: measurementPanelOpen,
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

  const canMeasure = webcamReady && storeIsTracking;
  const [canvasReady, setCanvasReady] = useState(false);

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

    setCanvasReady(true);
    setGarmentLoaded(false);
    setGarmentError(null);

    const timeoutId = window.setTimeout(() => {
      setGarmentLoaded(true);
    }, 150);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [e2eMockMode, garmentUrl, setGarmentError, setGarmentLoaded]);

  // 측정 결과를 글로벌 스토어에 동기화 (값이 변경된 경우에만)
  useEffect(() => {
    setStoreMeasurements(measurements);
    setStoreSizeRecommendation(sizeRecommendation);
    setStoreGarmentScale(garmentScale);
  }, [
    measurements,
    sizeRecommendation,
    garmentScale,
    setStoreMeasurements,
    setStoreSizeRecommendation,
    setStoreGarmentScale,
  ]);

  useEffect(() => {
    setStoreIsMeasuring(isMeasuring);
  }, [isMeasuring, setStoreIsMeasuring]);

  // 측정 패널 열림 시 자동 측정 시작
  useEffect(() => {
    if (!measurementPanelOpen || !canMeasure || measurements || isMeasuring) {
      return;
    }
    startMeasurement();
  }, [canMeasure, isMeasuring, measurementPanelOpen, measurements, startMeasurement]);

  // 측정 중일 때 프레임마다 랜드마크 공급
  useEffect(() => {
    if (!measurementPanelOpen || !isMeasuring || !storeLandmarks) {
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
    measurementPanelOpen,
    poseFrameHeight,
    poseFrameWidth,
    silhouetteWidths,
  ]);

  return (
    <div className="relative h-full w-full">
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
              <AnimatedGarment
                url={garmentUrl}
                poseRig={poseRig}
                worldLandmarks={worldLandmarks}
                measurementScale={garmentScale}
                physicsEnabled={physicsEnabled}
                physicsParams={physicsParams}
                physicsResetVersion={physicsResetVersion}
              />
            </Suspense>
          </SceneErrorBoundary>

          {debugMode && <Stats />}
        </Canvas>
      )}

      {/* 진단 상태 표시 (항상 보임) */}
      <div
        data-testid="scene-status-panel"
        className="pointer-events-none absolute left-3 top-3 z-50 space-y-1 rounded-lg bg-black/70 px-3 py-2 font-mono text-xs text-white"
      >
        <div data-testid="app-status-canvas" data-state={canvasReady ? 'ready' : 'pending'}>
          Canvas: {canvasReady ? 'ready' : 'pending'}
        </div>
        <div data-testid="app-status-webcam" data-state={webcamReady ? 'ready' : 'pending'}>
          웹캠: {webcamReady ? 'ready' : 'pending'}
        </div>
        <div data-testid="app-status-tracking" data-state={storeIsTracking ? 'ready' : 'pending'}>
          포즈추적: {storeIsTracking ? `ready ${fps}fps` : 'pending'}
        </div>
        <div data-testid="app-status-garment" data-state={garmentLoaded ? 'ready' : 'pending'}>
          의류: {garmentUrl.split('/').pop()} {garmentLoaded ? 'ready' : 'pending'}
        </div>
        {garmentError && (
          <div className="text-red-400">에러: {garmentError}</div>
        )}
        {webcamError && (
          <div className="text-red-400">웹캠에러: {webcamError}</div>
        )}
      </div>

      {/* HTML 오버레이 (Three.js 밖) */}

      {/* 포즈 디버그 오버레이 */}
      <PoseDebugOverlay
        drawLandmarks={drawLandmarks}
        visible={debugMode}
        fps={fps}
        confidence={confidence}
        isTracking={isTracking}
      />

      {/* 디버그 패널 */}
      <DebugPanel
        visible={debugMode}
        fps={fps}
        poseRig={poseRig}
        measurements={measurements}
      />

      {/* 측정 패널 */}
      {measurementPanelOpen && (
        <div className="absolute inset-x-4 top-20 z-20 md:inset-x-auto md:right-6 md:bottom-28 md:top-auto">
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
    </div>
  );
}

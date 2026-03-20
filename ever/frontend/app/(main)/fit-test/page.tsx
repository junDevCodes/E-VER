'use client'

import { useEffect, useRef } from 'react'

import VisionOverlay from './components/VisionOverlay'
import DebugFab from './components/DebugFab'
import SideCaptureGuide from './components/SideCaptureGuide'
import { useFitTestVision } from './hooks/useFitTestVision'

export default function FitTestPage() {
  const vision = useFitTestVision()
  const webcamContainerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    vision.startHarness('INIT')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="relative w-full h-full bg-black" ref={webcamContainerRef}>
      <video
        ref={vision.videoRef}
        autoPlay
        playsInline
        muted
        className="w-full h-full object-cover transform scale-x-[-1]"
      />

      <VisionOverlay
        containerRef={webcamContainerRef}
        videoRef={vision.videoRef}
        loopSnapshot={vision.loopSnapshot}
        trackingProfile={vision.trackingProfile}
        onEvent={vision.appendEvent}
        onStateChange={vision.handleOverlayStateChange}
        onRegisterController={vision.registerOverlayController}
      />

      <SideCaptureGuide state={vision.sideCaptureState} />

      <DebugFab
        cameraState={vision.cameraState}
        posePhase={vision.posePhase}
        poseMessage={vision.poseMessage}
        isRunning={vision.isRunning}
        errorMessage={vision.errorMessage}
        retryCount={vision.retryCount}
        metrics={vision.metrics}
        loopSnapshot={vision.loopSnapshot}
        latestFrameContract={vision.latestFrameContract}
        performanceDiagnostics={vision.performanceDiagnostics}
        readinessItems={vision.readinessItems}
        trackingProfileId={vision.trackingProfileId}
        trackingProfile={vision.trackingProfile}
        defaultTaskLogId={vision.defaultTaskLogId}
        changeTrackingProfile={vision.changeTrackingProfile}
        overlayEnabled={vision.overlayEnabled}
        overlayStats={vision.overlayStats}
        qualityGateSnapshot={vision.qualityGateSnapshot}
        qualityGateTaskLog={vision.qualityGateTaskLog}
        userHeightCm={vision.userHeightCm}
        userWeightKg={vision.userWeightKg}
        updateUserHeightCm={vision.updateUserHeightCm}
        updateUserWeightKg={vision.updateUserWeightKg}
        measurementResult={vision.measurementResult}
        measurementSmoothed={vision.measurementSmoothed}
        measurementStable={vision.measurementStable}
        measurementSmoothingInfo={vision.measurementSmoothingInfo}
        measurementPathInfo={vision.measurementPathInfo}
        measurementUserInputRequired={vision.measurementUserInputRequired}
        measurementProvenance={vision.measurementProvenance}
        bodyMeasurementTaskLog={vision.bodyMeasurementTaskLog}
        events={vision.events}
        appendEvent={vision.appendEvent}
        sessionRecovery={vision.sessionRecovery}
        startHarness={vision.startHarness}
        stopHarness={vision.stopHarness}
        sideCaptureState={vision.sideCaptureState}
      />
    </div>
  )
}

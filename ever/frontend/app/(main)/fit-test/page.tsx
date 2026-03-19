'use client'

import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import ClothingList from '@/components/home/ClothingList'
import ARScene from './components/ARScene'
import VisionOverlay from './components/VisionOverlay'
import DebugFab from './components/DebugFab'
import AvatarLoader, { INITIAL_ASSET_STATE } from './components/AvatarLoader'
import type { AssetState } from './components/AvatarLoader'
import { useFitTestVision } from './hooks/useFitTestVision'

export default function FitTestPage() {
  const vision = useFitTestVision()
  const containerRef = useRef<HTMLDivElement>(null)

  // GA-3: Asset loading state
  const [assetState, setAssetState] = useState<AssetState>({ ...INITIAL_ASSET_STATE })
  const boneMapRef = useRef<Map<string, THREE.Bone>>(new Map())
  const skinnedMeshesRef = useRef<THREE.SkinnedMesh[]>([])

  // Auto-start on mount
  useEffect(() => {
    vision.startHarness('INIT')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="w-full h-full relative bg-black" ref={containerRef}>
      {/* Webcam background — same style as root page (object-cover, mirrored) */}
      <div className="absolute inset-0 w-full h-full bg-black">
        <video
          ref={vision.videoRef}
          autoPlay
          playsInline
          muted
          className="w-full h-full object-cover transform scale-x-[-1]"
        />
      </div>

      {/* AR Canvas: transparent overlay for 3D scene */}
      <ARScene poseMapperResultRef={vision.poseMapperResultRef}>
        <AvatarLoader
          boneMapRef={boneMapRef}
          skinnedMeshesRef={skinnedMeshesRef}
          onStateChange={setAssetState}
        />
      </ARScene>

      {/* Vision overlay: Skeleton / Mask / Width toggles */}
      <VisionOverlay
        containerRef={containerRef}
        videoRef={vision.videoRef}
        loopSnapshot={vision.loopSnapshot}
        trackingProfile={vision.trackingProfile}
        onEvent={vision.appendEvent}
        onStateChange={vision.handleOverlayStateChange}
        onRegisterController={vision.registerOverlayController}
      />

      {/* Clothing selector UI */}
      <ClothingList />

      {/* Collapsible debug overlay */}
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
        assetState={assetState}
        poseMapperResultRef={vision.poseMapperResultRef}
      />
    </div>
  )
}

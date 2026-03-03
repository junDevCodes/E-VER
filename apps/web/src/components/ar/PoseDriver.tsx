import { useFrame } from "@react-three/fiber";
import { useARStore } from "../../stores/arStore";
import type { UsePoseEstimationReturn } from "./types";
import type { PoseEstimationResult } from "../../hooks/usePoseEstimation";

interface PoseDriverProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  poseEstimation: UsePoseEstimationReturn;
  poseResultRef: React.MutableRefObject<PoseEstimationResult | null>;
  renderFpsTick: () => void;
}

/**
 * Standalone pose detection driver that runs MediaPipe every frame.
 * Decoupled from VRMAvatar so pose works without a VRM model.
 */
export function PoseDriver({
  videoRef,
  poseEstimation,
  poseResultRef,
  renderFpsTick,
}: PoseDriverProps) {
  const setPoseMs = useARStore((s) => s.setPoseMs);

  useFrame(() => {
    const video = videoRef.current;
    if (!video || !poseEstimation.ready || video.readyState < 2) {
      renderFpsTick();
      return;
    }

    const result = poseEstimation.detect(video);
    setPoseMs(poseEstimation.lastPoseMs);

    if (result) {
      poseResultRef.current = result;
    }

    renderFpsTick();
  });

  return null;
}

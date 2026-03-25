import React, { useRef, useState, useCallback } from "react";
import * as THREE from "three";
import { EverContext, type EverContextType } from "./ever-context";

export interface EverProviderProps {
  children: React.ReactNode;
}

/**
 * EverProvider coordinates the shared state between tracking and rendering.
 * It manages the video reference for MediaPipe and the bone mappings for 3D models.
 */
export const EverProvider: React.FC<EverProviderProps> = ({ children }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [avatarBones, setAvatarBonesState] = useState<Record<string, THREE.Bone> | null>(null);

  const setAvatarBones = useCallback((bones: Record<string, THREE.Bone> | null) => {
    setAvatarBonesState(bones);
  }, []);

  const value: EverContextType = {
    videoRef,
    avatarBones,
    setAvatarBones,
    isProviderReady: true,
  };

  return <EverContext.Provider value={value}>{children}</EverContext.Provider>;
};

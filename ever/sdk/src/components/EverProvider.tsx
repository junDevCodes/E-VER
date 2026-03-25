/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useRef, useState, useCallback } from "react";
import * as THREE from "three";

export interface EverContextType {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  avatarBones: Record<string, THREE.Bone> | null;
  setAvatarBones: (bones: Record<string, THREE.Bone> | null) => void;
  isProviderReady: boolean;
}

const EverContext = createContext<EverContextType | undefined>(undefined);

export const useEver = () => {
  const context = useContext(EverContext);
  if (!context) {
    throw new Error("useEver must be used within an EverProvider");
  }
  return context;
};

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

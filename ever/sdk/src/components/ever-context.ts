import { createContext, useContext } from "react";
import * as THREE from "three";

export interface EverContextType {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  avatarBones: Record<string, THREE.Bone> | null;
  setAvatarBones: (bones: Record<string, THREE.Bone> | null) => void;
  isProviderReady: boolean;
}

export const EverContext = createContext<EverContextType | undefined>(undefined);

export function useEver(): EverContextType {
  const context = useContext(EverContext);
  if (!context) {
    throw new Error("useEver must be used within an EverProvider");
  }
  return context;
}

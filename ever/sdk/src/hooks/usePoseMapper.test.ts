import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { usePoseMapper } from '../hooks/usePoseMapper';
import { renderHook } from '@testing-library/react';

describe('usePoseMapper', () => {
  it('should calculate rotations correctly for skeleton mapping', () => {
    const { result } = renderHook(() => usePoseMapper());
    const { mapPoseToBones } = result.current;

    // Dummy landmarks (Normalized MediaPipe format)
    const dummyLandmarks = Array.from({ length: 33 }, () => ({
      x: 0,
      y: 0,
      z: 0,
      visibility: 1,
    }));
    // Left Shoulder (11) at (0, 0), Left Elbow (13) at (0.2, 0) -> Horizontal arm
    dummyLandmarks[11] = { x: 0.5, y: 0.5, z: 0, visibility: 1 };
    dummyLandmarks[13] = { x: 0.5, y: 0.7, z: 0, visibility: 1 }; // Vertical shift

    const bones: Record<string, THREE.Bone> = {
      'LeftUpperArm': new THREE.Bone(),
    };

    mapPoseToBones(dummyLandmarks, bones);

    // Expect some rotation (not identity)
    expect(bones['LeftUpperArm'].quaternion.w).not.toBe(1);
  });

  it('should handle missing landmarks gracefully', () => {
    const { result } = renderHook(() => usePoseMapper());
    const { mapPoseToBones } = result.current;

    const bones = { 'Hips': new THREE.Bone() };
    expect(() => mapPoseToBones([], bones)).not.toThrow();
  });
});

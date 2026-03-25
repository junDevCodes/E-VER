import { describe, it, expect, beforeEach } from 'vitest';
import { useEverStore } from './useEverStore';

describe('useEverStore', () => {
  beforeEach(() => {
    // Reset Zustand state if necessary or just test transitions
    useEverStore.getState().setWebcamActive(false);
  });

  it('should update webcam status', () => {
    const store = useEverStore.getState();
    store.setWebcamActive(true);
    expect(useEverStore.getState().isWebcamActive).toBe(true);
  });

  it('should handle landmark updates', () => {
    const store = useEverStore.getState();
    const mockLandmarks = [{ x: 1, y: 2, z: 3 }];
    store.setLandmarks(mockLandmarks, mockLandmarks);
    expect(useEverStore.getState().landmarks).toEqual(mockLandmarks);
  });
});

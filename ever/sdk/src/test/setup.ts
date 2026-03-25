import { vi } from 'vitest';

// Mock Three.js if needed
vi.mock('three', async () => {
  const actual = await vi.importActual<typeof import('three')>('three');
  return {
    ...actual,
    // Add mocks for heavy classes if necessary
  };
});

// Mock MediaPipe
vi.mock('@mediapipe/tasks-vision', () => ({
  PoseLandmarker: {
    createFromOptions: vi.fn(),
  },
  FilesetResolver: {
    forVisionTasks: vi.fn(),
  },
}));

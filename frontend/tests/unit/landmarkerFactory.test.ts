import { describe, expect, it } from 'vitest';

import {
  DEFAULT_NUM_POSES,
  MODEL_ASSET_PATHS,
  POSE_DETECTION_INTERVAL,
  WASM_FILES_URL,
} from '@/lib/pose/landmarkerFactory';

// === MediaPipe Landmarker 팩토리 테스트 ===

describe('landmarkerFactory 상수', () => {
  it('WASM 파일 URL이 MediaPipe CDN을 가리켜야 한다', () => {
    expect(WASM_FILES_URL).toContain('mediapipe');
    expect(WASM_FILES_URL).toContain('wasm');
  });

  it('모델 에셋 경로에 lite, full, heavy가 모두 있어야 한다', () => {
    expect(MODEL_ASSET_PATHS).toHaveProperty('lite');
    expect(MODEL_ASSET_PATHS).toHaveProperty('full');
    expect(MODEL_ASSET_PATHS).toHaveProperty('heavy');
  });

  it('각 모델 경로가 유효한 URL이어야 한다', () => {
    for (const path of Object.values(MODEL_ASSET_PATHS)) {
      expect(path).toMatch(/^https:\/\//);
      expect(path).toContain('pose_landmarker');
    }
  });

  it('프레임 감지 간격이 양수여야 한다', () => {
    expect(POSE_DETECTION_INTERVAL).toBeGreaterThan(0);
  });

  it('기본 포즈 후보 수는 Person Lock을 위해 2 이상이어야 한다', () => {
    expect(DEFAULT_NUM_POSES).toBeGreaterThanOrEqual(2);
  });
});

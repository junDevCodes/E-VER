import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_NUM_POSES,
  MEDIAPIPE_TASKS_VISION_VERSION,
  MODEL_ASSET_PATHS,
  POSE_DETECTION_INTERVAL,
  WASM_FILES_URL,
} from '@/lib/ar/pose/landmarkerFactory';

// === MediaPipe Landmarker 팩토리 테스트 ===

describe('landmarkerFactory 상수', () => {
  it('WASM 파일 URL이 MediaPipe CDN을 가리켜야 한다', () => {
    expect(WASM_FILES_URL).toContain('mediapipe');
    expect(WASM_FILES_URL).toContain('wasm');
    expect(WASM_FILES_URL).toContain(`@${MEDIAPIPE_TASKS_VISION_VERSION}/wasm`);
  });

  it('설치한 MediaPipe 패키지 버전과 WASM CDN 버전이 일치해야 한다', () => {
    const packageJson = JSON.parse(
      readFileSync(resolve(process.cwd(), 'package.json'), 'utf8'),
    ) as {
      dependencies: Record<string, string>;
    };

    const depVersion = packageJson.dependencies['@mediapipe/tasks-vision'].replace(/^[\^~>=<]+/, '');
    expect(depVersion).toBe(
      MEDIAPIPE_TASKS_VISION_VERSION,
    );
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

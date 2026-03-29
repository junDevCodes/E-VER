import { describe, expect, it } from 'vitest';
import {
  buildBodyPresetAssetUrl,
  buildBodyPresetMatchRequest,
  createFallbackBodyPresetSelection,
  pickDefaultBodyPreset,
  toBodyPresetSelection,
} from '@/lib/ar/bodyPreset/presetSelection';

describe('bodyPresetSelection', () => {
  it('기본 프리셋은 M 사이즈를 우선 선택해야 한다', () => {
    const selected = pickDefaultBodyPreset([
      {
        id: '1',
        presetId: 'male-s-balanced-tapered',
        baseGender: 'male',
        sizeBand: 'S',
        upperBodySilhouette: 'balanced',
        torsoOrPelvisProfile: 'tapered',
        modelUrl: '',
        heightCm: 170,
        chestCm: 90,
        waistCm: 74,
        hipCm: 90,
        shoulderWidthCm: 42,
        armLengthCm: null,
        inseamCm: null,
        torsoLengthCm: null,
        neckToHipCm: null,
      },
      {
        id: '2',
        presetId: 'male-m-balanced-balanced',
        baseGender: 'male',
        sizeBand: 'M',
        upperBodySilhouette: 'balanced',
        torsoOrPelvisProfile: 'balanced',
        modelUrl: '',
        heightCm: 175,
        chestCm: 96,
        waistCm: 80,
        hipCm: 96,
        shoulderWidthCm: 44,
        armLengthCm: null,
        inseamCm: null,
        torsoLengthCm: null,
        neckToHipCm: null,
      },
    ]);

    expect(selected?.presetId).toBe('male-m-balanced-balanced');
    expect(selected?.modelUrl).toContain('/assets/body-presets/rigged_avatar.glb');
  });

  it('매칭 요청은 비교 가능한 측정값만 포함해야 한다', () => {
    const payload = buildBodyPresetMatchRequest(
      {
        heightCm: 174,
        shoulderWidthCm: 43,
        chestCircumferenceCm: 95,
        waistCircumferenceCm: 79,
        hipWidthCm: 32,
        armLengthCm: null,
        legLengthCm: null,
        torsoLengthCm: null,
      },
      'male',
    );

    expect(payload).toEqual({
      gender: 'male',
      height_cm: 174,
      chest_cm: 95,
      waist_cm: 79,
      shoulder_width_cm: 43,
    });
  });

  it('fallback 선택은 성별별 기본 preset URL을 생성해야 한다', () => {
    const selection = createFallbackBodyPresetSelection('female');

    expect(selection.presetId).toBe('female-m-balanced-balanced');
    expect(selection.modelUrl).toBe(buildBodyPresetAssetUrl('female-m-balanced-balanced'));
    expect(selection.source).toBe('fallback');
    expect(selection.taxonomy.sizeBand).toBe('M');
    expect(selection.metrics.heightCm).toBeNull();
  });

  it('preset summary를 UI 선택 상태로 변환해야 한다', () => {
    const selection = toBodyPresetSelection(
      {
        id: '10',
        presetId: 'male-l-broad-balanced',
        baseGender: 'male',
        sizeBand: 'L',
        upperBodySilhouette: 'broad',
        torsoOrPelvisProfile: 'balanced',
        modelUrl: '',
        heightCm: 178,
        chestCm: 102,
        waistCm: 86,
        hipCm: 100,
        shoulderWidthCm: 46,
        armLengthCm: null,
        inseamCm: null,
        torsoLengthCm: null,
        neckToHipCm: null,
      },
      'default',
    );

    expect(selection).toMatchObject({
      id: '10',
      presetId: 'male-l-broad-balanced',
      label: '남성 L',
      gender: 'male',
      source: 'default',
      taxonomy: {
        sizeBand: 'L',
        upperBodySilhouette: 'broad',
        torsoOrPelvisProfile: 'balanced',
      },
      metrics: {
        chestCm: 102,
        shoulderWidthCm: 46,
      },
    });
    expect(selection.modelUrl).toContain('/assets/body-presets/rigged_avatar.glb');
  });
});

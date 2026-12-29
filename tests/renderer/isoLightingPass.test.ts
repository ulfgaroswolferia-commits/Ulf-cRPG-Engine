import { describe, expect, it } from 'vitest';
import { createForestClearingMap } from '../../src/core/worldMap';
import {
  buildScreenSpaceLightsForScene,
  computeRgbTintForPoint,
  computeTallPropShadowOffset
} from '../../src/renderer/isoLightingPass';

describe('isoLightingPass', () => {
  it('collects enabled map lights and adds player torch/staff light when equipped', () => {
    const map = createForestClearingMap();
    const baseLights = buildScreenSpaceLightsForScene(map, 0, 1.0, {
      x: 10,
      y: 10,
      z: 0,
      offHand: null,
      mainHand: null
    });
    const torchLights = buildScreenSpaceLightsForScene(map, 0, 1.0, {
      x: 10,
      y: 10,
      z: 0,
      offHand: 'offhand_torch',
      mainHand: null
    });
    expect(torchLights.length).toBe(baseLights.length + 1);
  });

  it('returns 0xffffff in non-PBR buffer modes and compressed RGB tint in final_pbr', () => {
    const surface = { nx: 0, ny: 0, roughness: 0.7, metallic: 0.1 };
    const lit = { r: 0, g: 0, b: 0, specular: 0 };
    expect(computeRgbTintForPoint('normal_map', 0, 0, 0, 0, 0.7, 0.1, 1, 0.8, [], surface, lit)).toBe(
      0xffffff
    );
    const pbrTint = computeRgbTintForPoint('final_pbr', 0, 0, 0, 0, 0.7, 0.1, 1, 0.8, [], surface, lit);
    expect(pbrTint).toBeGreaterThan(0);
    expect(pbrTint).toBeLessThan(0xffffff);
  });

  it('computes directional tall-prop shadow away from nearest light', () => {
    const out = { sdx: 0, sdy: 0 };
    computeTallPropShadowOffset(100, 100, [], out);
    expect(out).toEqual({ sdx: -16, sdy: 8 });

    computeTallPropShadowOffset(
      100,
      100,
      [{ screenX: 60, screenY: 100, zHeightPx: 42, r: 1, g: 0.7, b: 0.3, intensity: 1.5, radiusPx: 200 }],
      out
    );
    expect(out.sdx).toBeCloseTo(26, 2);
    expect(out.sdy).toBeCloseTo(0, 2);
  });
});

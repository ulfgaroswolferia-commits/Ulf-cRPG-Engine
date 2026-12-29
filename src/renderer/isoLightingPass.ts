import { TILE_WIDTH, gridToScreen } from '../core/isoMath';
import { CameraRotation, toRotatedContinuous } from '../core/mapRotation';
import type { IsometricWorldMap } from '../core/worldMap';
import {
  evaluateDeferredPbrLightAtPoint,
  type RenderBufferMode,
  type ScreenSpacePointLight
} from './deferredPipeline';

export interface PlayerLightCarrier {
  x: number;
  y: number;
  z: number;
  offHand?: string | null;
  mainHand?: string | null;
}

/**
 * Pure screen-space point light collector for a map + optional player torch/staff light.
 * Testable without PixiJS or DOM.
 */
export function buildScreenSpaceLightsForScene(
  map: IsometricWorldMap,
  rotation: CameraRotation,
  elapsedSeconds: number,
  player: PlayerLightCarrier
): ScreenSpacePointLight[] {
  const result: ScreenSpacePointLight[] = [];
  const { width: mapW, height: mapH } = map;

  for (const l of map.lights) {
    if (!l.enabled) continue;
    const rot = toRotatedContinuous(l.x + 0.5, l.y + 0.5, mapW, mapH, rotation);
    const scr = gridToScreen(rot.rx, rot.ry, l.z);
    const flicker =
      1 +
      Math.sin(elapsedSeconds * l.flickerSpeed + l.x * 1.7) * 0.09 +
      Math.cos(elapsedSeconds * l.flickerSpeed * 1.6 + l.y) * 0.05;

    result.push({
      screenX: scr.x,
      screenY: scr.y,
      zHeightPx: 42,
      r: l.color.r / 255,
      g: l.color.g / 255,
      b: l.color.b / 255,
      intensity: l.intensity * flicker,
      radiusPx: l.radius * (TILE_WIDTH * 0.5)
    });
  }

  const pRot = toRotatedContinuous(player.x, player.y, mapW, mapH, rotation);
  const pScr = gridToScreen(pRot.rx, pRot.ry, player.z + 1.4);

  if (player.offHand === 'offhand_torch' || player.mainHand === 'weapon_astral_staff') {
    const isStaff = player.mainHand === 'weapon_astral_staff';
    result.push({
      screenX: pScr.x,
      screenY: pScr.y,
      zHeightPx: 46,
      r: isStaff ? 0.35 : 1.0,
      g: isStaff ? 0.88 : 0.68,
      b: isStaff ? 1.0 : 0.28,
      intensity: 1.45 + Math.sin(elapsedSeconds * 5.0) * 0.08,
      radiusPx: 5.8 * (TILE_WIDTH * 0.5)
    });
  }

  return result;
}

/**
 * Evaluates a softly compressed RGB tint for a sprite at screen position (sx, sy)
 * using scratch buffers to guarantee zero per-call object allocations.
 */
export function computeRgbTintForPoint(
  bufferMode: RenderBufferMode,
  sx: number,
  sy: number,
  nx: number,
  ny: number,
  roughness: number,
  metallic: number,
  fovFactor: number,
  ambientLightIntensity: number,
  lights: ReadonlyArray<ScreenSpacePointLight>,
  scratchSurface: { nx: number; ny: number; roughness: number; metallic: number },
  scratchLit: { r: number; g: number; b: number; specular: number }
): number {
  if (bufferMode !== 'final_pbr') {
    return 0xffffff;
  }

  scratchSurface.nx = nx;
  scratchSurface.ny = ny;
  scratchSurface.roughness = roughness;
  scratchSurface.metallic = metallic;

  const effectiveAmbient = Math.max(0.42, ambientLightIntensity);
  const lit = evaluateDeferredPbrLightAtPoint(
    sx,
    sy,
    scratchSurface,
    lights,
    effectiveAmbient,
    scratchLit
  );

  const compress = (v: number): number => v / (1.0 + v * 0.55);
  const r = Math.min(242, Math.max(18, Math.round(compress(lit.r) * fovFactor * 245)));
  const g = Math.min(242, Math.max(20, Math.round(compress(lit.g) * fovFactor * 245)));
  const b = Math.min(246, Math.max(26, Math.round(compress(lit.b) * fovFactor * 250)));
  return (r << 16) | (g << 8) | b;
}

/**
 * Resolves the directional penumbra shadow offset for a tall prop given screen lights.
 * Returns the nearest light index alongside (sdx, sdy) so static props can cache the result
 * across frames when neither map revision, camera rotation, nor light count changed.
 */
export function computeTallPropShadowOffset(
  scrX: number,
  scrY: number,
  lights: ReadonlyArray<ScreenSpacePointLight>,
  out: { sdx: number; sdy: number }
): void {
  if (lights.length === 0) {
    out.sdx = -16;
    out.sdy = 8;
    return;
  }
  let nearest = lights[0];
  let bestDSq = Infinity;
  for (let i = 0; i < lights.length; i++) {
    const l = lights[i];
    const lx = scrX - l.screenX;
    const ly = scrY - l.screenY;
    const dSq = lx * lx + ly * ly;
    if (dSq < bestDSq) {
      bestDSq = dSq;
      nearest = l;
    }
  }
  const dx = scrX - nearest.screenX;
  const dy = scrY - nearest.screenY;
  const len = Math.max(1, Math.sqrt(bestDSq));
  out.sdx = (dx / len) * 26;
  out.sdy = (dy / len) * 13;
}

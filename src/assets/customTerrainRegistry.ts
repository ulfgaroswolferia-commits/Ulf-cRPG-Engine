import type { TileTerrainType } from '../core/worldMap';

export interface CustomTerrainBuffer {
  terrain: TileTerrainType;
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface CustomTerrainSample {
  r: number;
  g: number;
  b: number;
  nx: number;
  ny: number;
}

/**
 * Number of world tiles spanned across one full seamless texture repeat (4x4 tiles).
 * Larger patches eliminate visible per-tile grid repetition while keeping cache size small (16 patches).
 */
export const CUSTOM_TERRAIN_PATCH_TILES = 4;

const customTerrainUrlRegistry = new Map<TileTerrainType, string>();
const customTerrainBufferCache = new Map<TileTerrainType, CustomTerrainBuffer>();

export function registerCustomTerrainTexture(terrain: TileTerrainType, url: string): void {
  customTerrainUrlRegistry.set(terrain, url);
}

export function resolveCustomTerrainTextureUrl(terrain: TileTerrainType): string | null {
  return customTerrainUrlRegistry.get(terrain) ?? null;
}

export function listRegisteredCustomTerrainTextures(): Array<{
  terrain: TileTerrainType;
  url: string;
}> {
  const out: Array<{ terrain: TileTerrainType; url: string }> = [];
  for (const [terrain, url] of customTerrainUrlRegistry.entries()) {
    out.push({ terrain, url });
  }
  return out;
}

export function clearCustomTerrainTextureRegistry(): void {
  customTerrainUrlRegistry.clear();
  customTerrainBufferCache.clear();
}

export function setCustomTerrainBuffer(
  terrain: TileTerrainType,
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): void {
  if (width <= 0 || height <= 0 || rgba.length < width * height * 4) return;
  customTerrainBufferCache.set(terrain, { terrain, rgba, width, height });
}

export function getCustomTerrainBuffer(terrain: TileTerrainType): CustomTerrainBuffer | null {
  return customTerrainBufferCache.get(terrain) ?? null;
}

export function clearCustomTerrainBuffers(): void {
  customTerrainBufferCache.clear();
}

/**
 * Computes the deterministic 4x4 world-space patch index (0..15) for a world grid tile.
 * Adjacent tiles share continuous UV coordinates across diamond edges.
 */
export function getCustomTerrainPatchIndex(worldX: number, worldY: number): number {
  const px = ((worldX % CUSTOM_TERRAIN_PATCH_TILES) + CUSTOM_TERRAIN_PATCH_TILES) % CUSTOM_TERRAIN_PATCH_TILES;
  const py = ((worldY % CUSTOM_TERRAIN_PATCH_TILES) + CUSTOM_TERRAIN_PATCH_TILES) % CUSTOM_TERRAIN_PATCH_TILES;
  return py * CUSTOM_TERRAIN_PATCH_TILES + px;
}

function wrapCoord(v: number, size: number): number {
  const m = v % size;
  return m < 0 ? m + size : m;
}

function sampleLum(rgba: Uint8ClampedArray, width: number, height: number, x: number, y: number): number {
  const wx = wrapCoord(x, width);
  const wy = wrapCoord(y, height);
  const i = (wy * width + wx) * 4;
  return (rgba[i] * 0.299 + rgba[i + 1] * 0.587 + rgba[i + 2] * 0.114) / 255;
}

/**
 * Bilinearly samples a seamless custom terrain texture in continuous world-space UV coordinates,
 * and computes a Sobel-derived luminance normal (nx, ny) for dynamic PBR torch & daylight lighting.
 */
export function sampleCustomTerrainWorldUv(
  buf: CustomTerrainBuffer,
  patchIdx: number,
  tileU: number,
  tileV: number,
  out: CustomTerrainSample
): CustomTerrainSample {
  const pNorm = ((patchIdx % 16) + 16) % 16;
  const patchX = pNorm & 3;
  const patchY = (pNorm >> 2) & 3;

  const worldU = (patchX + tileU) / CUSTOM_TERRAIN_PATCH_TILES;
  const worldV = (patchY + tileV) / CUSTOM_TERRAIN_PATCH_TILES;

  const fx = worldU * buf.width;
  const fy = worldV * buf.height;
  const x0 = wrapCoord(Math.floor(fx), buf.width);
  const y0 = wrapCoord(Math.floor(fy), buf.height);
  const x1 = wrapCoord(x0 + 1, buf.width);
  const y1 = wrapCoord(y0 + 1, buf.height);
  const tx = fx - Math.floor(fx);
  const ty = fy - Math.floor(fy);

  const i00 = (y0 * buf.width + x0) * 4;
  const i10 = (y0 * buf.width + x1) * 4;
  const i01 = (y1 * buf.width + x0) * 4;
  const i11 = (y1 * buf.width + x1) * 4;

  const w00 = (1 - tx) * (1 - ty);
  const w10 = tx * (1 - ty);
  const w01 = (1 - tx) * ty;
  const w11 = tx * ty;

  const rgba = buf.rgba;
  let r = rgba[i00] * w00 + rgba[i10] * w10 + rgba[i01] * w01 + rgba[i11] * w11;
  let g = rgba[i00 + 1] * w00 + rgba[i10 + 1] * w10 + rgba[i01 + 1] * w01 + rgba[i11 + 1] * w11;
  let b = rgba[i00 + 2] * w00 + rgba[i10 + 2] * w10 + rgba[i01 + 2] * w01 + rgba[i11 + 2] * w11;

  // Harmonize extreme dark/bright painterly terrain albedos under dawn/night PBR lighting
  if (buf.terrain === 'forest_soil') {
    // Lift crushed humus shadows so damp soil, twigs, and moss stay readable at dawn/dusk
    r = Math.min(255, r * 1.24 + 16);
    g = Math.min(255, g * 1.24 + 15);
    b = Math.min(255, b * 1.18 + 11);
  } else if (buf.terrain === 'mossy_cobble') {
    // Slightly warm and ground bright grey cobblestones so they blend naturally with dirt courtyards
    r = r * 0.88;
    g = g * 0.87;
    b = b * 0.83;
  }

  out.r = Math.round(r);
  out.g = Math.round(g);
  out.b = Math.round(b);

  const lL = sampleLum(rgba, buf.width, buf.height, x0 - 1, y0);
  const lR = sampleLum(rgba, buf.width, buf.height, x0 + 1, y0);
  const lU = sampleLum(rgba, buf.width, buf.height, x0, y0 - 1);
  const lD = sampleLum(rgba, buf.width, buf.height, x0, y0 + 1);
  out.nx = Math.max(-1, Math.min(1, (lL - lR) * 2.4));
  out.ny = Math.max(-1, Math.min(1, (lU - lD) * 2.4 - 0.18));

  return out;
}

import { ELEVATION_STEP_PX, TILE_HEIGHT, TILE_WIDTH } from '../core/isoMath';
import { PropKind, TileTerrainType } from '../core/worldMap';
import { RGBAColor } from '../rpg/characterData';
import {
  getCustomTerrainBuffer,
  sampleCustomTerrainWorldUv,
  type CustomTerrainSample
} from './customTerrainRegistry';
import {
  generateGlionoxForestTilePbr,
  getGlionoxBushPbr,
  getGlionoxStumpPbr,
  getGlionoxTreePbr,
  getGlionoxWildflowerOrGrassPbr,
  getOgaCabinPbr,
  getOgaChestPbr,
  getOgaDeadTreePbr,
  getOgaGraveyardFencePbr,
  getOgaLanternPostPbr,
  getOgaPillarOrObeliskPbr,
  getOgaRockCliffPbr,
  getOgaSignpostPbr,
  getOgaWellPbr,
  getOgaWoodenFencePbr,
  getKenneyDungeonPropPbr
} from './glionoxAtlas';

export interface SynthesizedPbrBufferPair {
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
  albedoRGBA: Uint8ClampedArray;
  normalMaterialRGBA: Uint8ClampedArray;
}

function hash2D(x: number, y: number): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    value += amp * valueNoise(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return value;
}

/**
 * Voronoi cellular distance for realistic cobblestones, flagstone slabs, and cracked rock.
 */
function voronoiStone(x: number, y: number): { f1: number; f2: number; edge: number; cellId: number } {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;

  let f1Sq = 64.0;
  let f2Sq = 64.0;
  let cellId = 0;

  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const rx = i - fx + hash2D(ix + i, iy + j) * 0.78;
      const ry = j - fy + hash2D(ix + i + 37, iy + j + 91) * 0.78;
      const dSq = rx * rx + ry * ry;
      if (dSq < f1Sq) {
        f2Sq = f1Sq;
        f1Sq = dSq;
        cellId = hash2D(ix + i + 11, iy + j + 23);
      } else if (dSq < f2Sq) {
        f2Sq = dSq;
      }
    }
  }
  const f1 = Math.sqrt(f1Sq);
  const f2 = Math.sqrt(f2Sq);
  return { f1, f2, edge: f2 - f1, cellId };
}

function blendPixel(
  albedo: Uint8ClampedArray,
  normalMat: Uint8ClampedArray,
  w: number,
  h: number,
  x: number,
  y: number,
  color: RGBAColor,
  shade: number,
  alpha: number,
  nx: number,
  ny: number,
  roughness: number,
  metallic: number
): void {
  const px = Math.round(x);
  const py = Math.round(y);
  if (px < 0 || px >= w || py < 0 || py >= h || alpha <= 0) return;
  const idx = (py * w + px) * 4;

  const r = Math.min(255, Math.max(0, Math.round(color.r * shade)));
  const g = Math.min(255, Math.max(0, Math.round(color.g * shade)));
  const b = Math.min(255, Math.max(0, Math.round(color.b * shade)));

  const prevA = albedo[idx + 3] / 255;
  const outA = alpha + prevA * (1 - alpha);
  if (outA <= 0) return;

  albedo[idx] = Math.round((r * alpha + albedo[idx] * prevA * (1 - alpha)) / outA);
  albedo[idx + 1] = Math.round((g * alpha + albedo[idx + 1] * prevA * (1 - alpha)) / outA);
  albedo[idx + 2] = Math.round((b * alpha + albedo[idx + 2] * prevA * (1 - alpha)) / outA);
  albedo[idx + 3] = Math.min(255, Math.round(outA * 255));

  if (alpha >= 0.5 || prevA < 0.05) {
    normalMat[idx] = Math.min(255, Math.max(0, Math.round((nx * 0.5 + 0.5) * 255)));
    normalMat[idx + 1] = Math.min(255, Math.max(0, Math.round((ny * 0.5 + 0.5) * 255)));
    normalMat[idx + 2] = Math.min(255, Math.max(0, Math.round(roughness * 255)));
    normalMat[idx + 3] = Math.min(255, Math.max(0, Math.round(metallic * 255)));
  }
}

function writePbrPixel(
  albedo: Uint8ClampedArray,
  normalMat: Uint8ClampedArray,
  w: number,
  h: number,
  x: number,
  y: number,
  color: RGBAColor,
  shade: number,
  nx: number,
  ny: number,
  roughness: number,
  metallic: number
): void {
  blendPixel(albedo, normalMat, w, h, x, y, color, shade, 1.0, nx, ny, roughness, metallic);
}

/**
 * Computes tangent-space normal map from luminance/height gradients of the Albedo buffer
 * where normals weren't explicitly overridden, giving every painterly detail crisp 3D relief.
 */
function enhanceNormalsFromAlbedoRelief(
  albedo: Uint8ClampedArray,
  normalMat: Uint8ClampedArray,
  w: number,
  h: number,
  strength = 2.2
): void {
  const lumGrid = new Float32Array(w * h);
  for (let idx = 0, p = 0; idx < w * h; idx++, p += 4) {
    if (albedo[p + 3] >= 16) {
      lumGrid[idx] = (albedo[p] * 0.299 + albedo[p + 1] * 0.587 + albedo[p + 2] * 0.114) / 255;
    }
  }

  for (let y = 1; y < h - 1; y++) {
    const rowOffset = y * w;
    for (let x = 1; x < w - 1; x++) {
      const i = (rowOffset + x) * 4;
      if (albedo[i + 3] < 16) continue;

      const dX = (lumGrid[rowOffset + x - 1] - lumGrid[rowOffset + x + 1]) * strength;
      const dY = (lumGrid[rowOffset - w + x] - lumGrid[rowOffset + w + x]) * strength;

      const baseNx = (normalMat[i] / 255 - 0.5) * 2;
      const baseNy = (normalMat[i + 1] / 255 - 0.5) * 2;

      const nx = Math.max(-1, Math.min(1, baseNx * 0.65 + dX * 0.65));
      const ny = Math.max(-1, Math.min(1, baseNy * 0.65 + dY * 0.65));

      normalMat[i] = Math.round((nx * 0.5 + 0.5) * 255);
      normalMat[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
    }
  }
}

const tileCache = new Map<string, SynthesizedPbrBufferPair>();
const scratchCustomSample: CustomTerrainSample = { r: 0, g: 0, b: 0, nx: 0, ny: 0 };

export function clearProceduralTileCache(): void {
  tileCache.clear();
}

/**
 * Generates an isometric 2:1 tile sprite with sculpted Voronoi stonework, multi-layered grass blades,
 * wildflowers, water ripples, and 3D extruded cliff rock faces.
 * When a seamless painterly ground texture is registered for `terrain`, samples it in continuous
 * 4x4 world-space UV coordinates so adjacent tiles have zero grid seams.
 */
export function generateTilePbrBuffers(
  terrain: TileTerrainType,
  elevationSteps = 1,
  variant = 0
): SynthesizedPbrBufferPair {
  const customTerrain = getCustomTerrainBuffer(terrain);

  if (
    !customTerrain &&
    (terrain === 'forest_grass' ||
      terrain === 'forest_soil' ||
      terrain === 'dirt_path' ||
      terrain === 'abyss_water')
  ) {
    const glionoxTile = generateGlionoxForestTilePbr(terrain, elevationSteps, variant);
    if (glionoxTile) return glionoxTile;
  }

  const vNorm = customTerrain ? ((variant % 16) + 16) % 16 : ((variant % 4) + 4) % 4;
  const key = `${terrain}_z${elevationSteps}_v${vNorm}_ct${customTerrain ? 1 : 0}`;
  const cached = tileCache.get(key);
  if (cached) return cached;

  const variantSeedX = vNorm * 19.3;
  const variantSeedY = vNorm * 31.7;

  const skirtSteps = Math.max(1, elevationSteps + 1);
  const skirtPx = skirtSteps * ELEVATION_STEP_PX;
  const width = TILE_WIDTH;
  const height = TILE_HEIGHT + skirtPx;
  const halfW = width * 0.5;
  const halfH = TILE_HEIGHT * 0.5;

  const albedoRGBA = new Uint8ClampedArray(width * height * 4);
  const normalMaterialRGBA = new Uint8ClampedArray(width * height * 4);

  let baseColor: RGBAColor = { r: 66, g: 72, b: 84 };
  let roughness = 0.68;
  let metallic = 0.14;

  if (terrain === 'sanctum_marble') {
    baseColor = { r: 122, g: 128, b: 142 };
    roughness = 0.25;
    metallic = 0.32;
  } else if (terrain === 'mossy_cobble') {
    baseColor = { r: 68, g: 82, b: 64 };
    roughness = 0.76;
    metallic = 0.08;
  } else if (terrain === 'arcane_inlay') {
    baseColor = { r: 52, g: 64, b: 92 };
    roughness = 0.22;
    metallic = 0.62;
  } else if (terrain === 'stairs_stone') {
    baseColor = { r: 96, g: 92, b: 86 };
    roughness = 0.58;
    metallic = 0.15;
  } else if (terrain === 'abyss_water') {
    baseColor = { r: 18, g: 58, b: 86 };
    roughness = 0.08;
    metallic = 0.78;
  } else if (terrain === 'forest_grass') {
    baseColor = { r: 46, g: 84, b: 38 };
    roughness = 0.82;
    metallic = 0.03;
  } else if (terrain === 'dirt_path') {
    baseColor = { r: 108, g: 82, b: 56 };
    roughness = 0.74;
    metallic = 0.06;
  } else if (terrain === 'forest_soil') {
    baseColor = { r: 38, g: 58, b: 34 };
    roughness = 0.86;
    metallic = 0.02;
  } else if (terrain === 'ash_glass') {
    baseColor = { r: 60, g: 68, b: 74 };
    roughness = 0.62;
    metallic = 0.24;
  } else if (terrain === 'crater_metal') {
    baseColor = { r: 70, g: 66, b: 64 };
    roughness = 0.44;
    metallic = 0.52;
  } else if (terrain === 'war_mud') {
    baseColor = { r: 76, g: 62, b: 46 };
    roughness = 0.68;
    metallic = 0.08;
  } else if (terrain === 'scorched_earth') {
    baseColor = { r: 50, g: 46, b: 44 };
    roughness = 0.88;
    metallic = 0.04;
  } else if (terrain === 'capital_cobble') {
    baseColor = { r: 90, g: 88, b: 84 };
    roughness = 0.56;
    metallic = 0.14;
  } else if (terrain === 'sewer_water') {
    baseColor = { r: 32, g: 54, b: 52 };
    roughness = 0.14;
    metallic = 0.65;
  } else if (terrain === 'coastal_sand') {
    baseColor = { r: 116, g: 106, b: 86 };
    roughness = 0.78;
    metallic = 0.05;
  } else if (terrain === 'black_glass') {
    baseColor = { r: 32, g: 40, b: 54 };
    roughness = 0.18;
    metallic = 0.58;
  }

  const isNatural =
    terrain === 'forest_grass' ||
    terrain === 'dirt_path' ||
    terrain === 'forest_soil' ||
    terrain === 'ash_glass' ||
    terrain === 'war_mud' ||
    terrain === 'scorched_earth' ||
    terrain === 'coastal_sand';

  // 1. Render Top Diamond Face with Voronoi Cellular Relief & fBm Micro-Detail (seamless 1px overdraw, no dark grid borders)
  for (let y = 0; y < TILE_HEIGHT; y++) {
    for (let x = 0; x < width; x++) {
      const dx = Math.abs(x - halfW) / halfW;
      const dy = Math.abs(y - halfH) / halfH;
      if (dx + dy <= 1.032) {
        const u = ((x - halfW) / halfW + (y - halfH) / halfH) * 0.5 + 0.5;
        const v = ((y - halfH) / halfH - (x - halfW) / halfW) * 0.5 + 0.5;

        const detailNoise = fbm((x + variantSeedX) * 0.12, (y + variantSeedY) * 0.12, 4);
        const fineNoise = valueNoise((x + variantSeedX) * 0.45, (y + variantSeedY) * 0.45);
        let nx = (detailNoise - fbm((x + variantSeedX + 1) * 0.12, (y + variantSeedY) * 0.12, 3)) * 2.8;
        let ny = (detailNoise - fbm((x + variantSeedX) * 0.12, (y + variantSeedY + 1) * 0.12, 3)) * 2.8 - 0.22;
        let shade = 0.82 + (detailNoise - 0.5) * 0.38 + (fineNoise - 0.5) * 0.14;
        let pixelColor = { ...baseColor };

        let pixelRoughness = roughness;
        let pixelMetallic = metallic;

        if (customTerrain) {
          const sample = sampleCustomTerrainWorldUv(
            customTerrain,
            vNorm,
            u,
            v,
            scratchCustomSample
          );
          pixelColor = { r: sample.r, g: sample.g, b: sample.b };
          shade = 1.0;
          nx = sample.nx;
          ny = sample.ny;
        } else if (terrain === 'forest_grass' || terrain === 'forest_soil') {
          const patch = fbm((u + vNorm * 0.7) * 4.5, (v + vNorm * 0.4) * 4.5, 3);
          if (patch > 0.56) {
            pixelColor =
              terrain === 'forest_grass'
                ? { r: 64, g: 112, b: 48 }
                : { r: 52, g: 76, b: 42 };
          } else if (patch < 0.38) {
            pixelColor = { r: 58, g: 52, b: 36 }; // Earthy soil showing through
          }
          // Seamless organic grass/soil without diamond grid borders
        } else if (terrain === 'dirt_path') {
          const vor = voronoiStone((u + vNorm * 0.6) * 7.5, (v + vNorm * 0.3) * 7.5);
          // Embedded trail cobblestones & gravel (no artificial green diamond border)
          if (vor.f1 < 0.28 && detailNoise > 0.46) {
            pixelColor = { r: 124, g: 108, b: 88 };
            shade = 0.95 + (0.28 - vor.f1) * 0.6;
            nx += (vor.f1 - 0.14) * 1.4;
            pixelRoughness = 0.45;
            pixelMetallic = 0.18;
          }
        } else if (terrain === 'abyss_water') {
          const wave =
            Math.sin((u + vNorm * 0.25) * 18 + detailNoise * 5) * 0.5 +
            Math.cos((v + vNorm * 0.25) * 18 - detailNoise * 5) * 0.5;
          shade = 0.88 + wave * 0.22;
          nx = wave * 0.45;
          ny = -0.35 + wave * 0.35;
          pixelRoughness = 0.05;
          pixelMetallic = 0.88;
        } else if (terrain === 'stairs_stone') {
          const stepIdx = Math.floor(y / 8);
          const stepLocal = y % 8;
          shade = stepLocal < 2 ? 0.48 : 1.08 - stepIdx * 0.025;
          ny = stepLocal < 2 ? 0.82 : -0.32;
        } else {
          // Sculpted Voronoi Flagstones / Cobblestones for dungeon_stone, mossy_cobble, sanctum_marble, arcane_inlay
          const scale = terrain === 'mossy_cobble' ? 6.2 : 4.2;
          const vor = voronoiStone((u + vNorm * 0.5) * scale, (v + vNorm * 0.5) * scale);
          const slabTint = (vor.cellId - 0.5) * 18;
          pixelColor = {
            r: Math.min(255, Math.max(0, baseColor.r + slabTint)),
            g: Math.min(255, Math.max(0, baseColor.g + slabTint)),
            b: Math.min(255, Math.max(0, baseColor.b + slabTint))
          };

          if (vor.edge < 0.085) {
            // Deep mortar joint between stones
            if (terrain === 'mossy_cobble' || (terrain === 'dungeon_stone' && detailNoise > 0.58)) {
              pixelColor = { r: 48, g: 88, b: 42 }; // Lush moss in stone crevices
              shade = 0.78;
              pixelRoughness = 0.92;
            } else {
              shade *= 0.46;
              pixelRoughness = 0.96;
            }
            ny += 0.55;
          } else if (vor.edge < 0.15) {
            // Beveled wet stone highlight (Victor Vran / PoE specular sheen)
            shade *= 1.16;
            nx -= 0.32;
            ny -= 0.32;
            pixelRoughness = Math.max(0.2, roughness - 0.26);
            pixelMetallic = Math.min(0.48, metallic + 0.2);
          }

          if (terrain === 'arcane_inlay') {
            const rDist = Math.hypot(u - 0.5, v - 0.5);
            if (
              Math.abs(rDist - 0.34) < 0.035 ||
              Math.abs(rDist - 0.18) < 0.028 ||
              Math.abs(u - v) < 0.024 ||
              Math.abs(u + v - 1.0) < 0.024
            ) {
              pixelColor = { r: 82, g: 228, b: 255 };
              shade = 1.35;
              pixelRoughness = 0.12;
              pixelMetallic = 0.82;
            }
          }
        }

        writePbrPixel(
          albedoRGBA,
          normalMaterialRGBA,
          width,
          height,
          x,
          y,
          pixelColor,
          shade,
          Math.max(-1, Math.min(1, nx)),
          Math.max(-1, Math.min(1, ny)),
          pixelRoughness,
          pixelMetallic
        );
      }
    }
  }

  // 1B. Overlay Individual Procedural Grass Blades & Wildflowers on Forest Grass (only when no custom painterly texture is active)
  if (!customTerrain && (terrain === 'forest_grass' || terrain === 'forest_soil')) {
    const bladeCount = terrain === 'forest_grass' ? 150 : 65;
    for (let i = 0; i < bladeCount; i++) {
      const rx = hash2D(i * 13.7, elevationSteps + 1.3);
      const ry = hash2D(i * 29.3, elevationSteps + 7.1);
      // Map unit square (rx, ry) into diamond
      const px = halfW + (rx - ry) * (halfW - 8);
      const py = (rx + ry) * (halfH - 4) + 4;
      const bladeH = 4 + Math.floor(hash2D(i, 99) * 5);
      const lean = (hash2D(i, 41) - 0.5) * 2.5;
      const isFlower = terrain === 'forest_grass' && i % 22 === 0;

      for (let b = 0; b < bladeH; b++) {
        const t = b / bladeH;
        const bx = px + lean * t;
        const by = py - b;
        const col: RGBAColor = isFlower && b >= bladeH - 2
          ? i % 44 === 0
            ? { r: 245, g: 210, b: 78 }
            : { r: 168, g: 138, b: 235 }
          : { r: 58 + Math.round(t * 36), g: 102 + Math.round(t * 48), b: 44 + Math.round(t * 18) };
        blendPixel(
          albedoRGBA,
          normalMaterialRGBA,
          width,
          height,
          bx,
          by,
          col,
          0.9 + t * 0.25,
          0.92,
          lean * 0.2,
          -0.55,
          0.7,
          0.05
        );
      }
    }
  }

  // 2. Render Sculpted 3D Cliff Rock / Root-Laced Earth Wall below the front diamond edges
  for (let x = 0; x < width; x++) {
    const bottomDiamondY = Math.round(TILE_HEIGHT - Math.abs(x - halfW) * 0.5);
    const isLeftFace = x < halfW;

    for (let sy = 0; sy < skirtPx; sy++) {
      const py = bottomDiamondY + sy;
      if (py >= height) continue;

      const vor = voronoiStone(x * 0.08, sy * 0.11);
      const rockNoise = fbm(x * 0.15, sy * 0.15, 3);
      let cliffCol: RGBAColor = isNatural
        ? sy < 5
          ? { r: 48, g: 82, b: 38 } // Overhanging grass lip
          : { r: 76, g: 62, b: 48 }
        : baseColor;

      if (!isNatural && vor.edge < 0.09) {
        cliffCol = { r: 38, g: 42, b: 48 };
      }

      const depthDarken = 1.0 - (sy / Math.max(1, skirtPx)) * 0.28;
      const faceShade =
        (isLeftFace ? 0.72 : 0.48) *
        (0.84 + rockNoise * 0.32) *
        (vor.edge < 0.09 ? 0.62 : 1.0) *
        depthDarken;

      const nx = (isLeftFace ? -0.68 : 0.68) + (rockNoise - 0.5) * 0.3;
      const ny = 0.32 + (vor.f1 - 0.3) * 0.25;

      writePbrPixel(
        albedoRGBA,
        normalMaterialRGBA,
        width,
        height,
        x,
        py,
        cliffCol,
        faceShade,
        Math.max(-1, Math.min(1, nx)),
        Math.max(-1, Math.min(1, ny)),
        roughness,
        metallic
      );
    }
  }

  enhanceNormalsFromAlbedoRelief(albedoRGBA, normalMaterialRGBA, width, height, 1.85);

  const pair: SynthesizedPbrBufferPair = {
    width,
    height,
    anchorX: 0.5,
    anchorY: (TILE_HEIGHT * 0.5) / height,
    albedoRGBA,
    normalMaterialRGBA
  };

  if (tileCache.size >= 128) {
    const oldest = tileCache.keys().next().value;
    if (oldest !== undefined) tileCache.delete(oldest);
  }
  tileCache.set(key, pair);
  return pair;
}

const propCache = new Map<string, SynthesizedPbrBufferPair>();
const MAX_PROCEDURAL_PROP_CACHE = 128;

export function clearProceduralPropCache(): void {
  propCache.clear();
}

/**
 * Generates high-detail painterly 2.5D Prop sprites with sculpted bark, layered foliage boughs,
 * roaring campfire flames with roasting spit, canvas pavilion tents, iron-bound chests,
 * and carved stone altars/walls + matching Normal+Material maps.
 */
export function generatePropPbrBuffers(
  kind: PropKind,
  isOpen = false,
  rotatedSizeX = 1,
  rotatedSizeY = 1,
  variant = 0
): SynthesizedPbrBufferPair {
  if (kind === 'pine_tree' || kind === 'ancient_oak') {
    const glionoxTree = getGlionoxTreePbr(variant);
    if (glionoxTree) return glionoxTree;
  } else if (kind === 'dead_tree') {
    const deadTree = getOgaDeadTreePbr(variant);
    if (deadTree) return deadTree;
  } else if (kind === 'tree_stump') {
    const glionoxStump = getGlionoxStumpPbr(variant);
    if (glionoxStump) return glionoxStump;
  } else if (kind === 'berry_bush') {
    const glionoxBush = getGlionoxBushPbr(variant);
    if (glionoxBush) return glionoxBush;
  } else if (kind === 'wildflower_patch') {
    const glionoxFlora = getGlionoxWildflowerOrGrassPbr(variant);
    if (glionoxFlora) return glionoxFlora;
  } else if (kind === 'slavic_cottage') {
    const cabin = getOgaCabinPbr(variant, isOpen);
    if (cabin) return cabin;
  } else if (kind === 'slavic_well') {
    const well = getOgaWellPbr();
    if (well) return well;
  } else if (kind === 'torch_sconce' && variant > 0) {
    const lantern = getOgaLanternPostPbr(isOpen);
    if (lantern) return lantern;
  } else if (kind === 'wattle_fence' && variant > 1) {
    const woodFence = getOgaWoodenFencePbr(variant);
    if (woodFence) return woodFence;
  } else if (kind === 'graveyard_fence') {
    const graveFence = getOgaGraveyardFencePbr(variant);
    if (graveFence) return graveFence;
  } else if (kind === 'travel_signpost' && variant > 0) {
    const signpost = getOgaSignpostPbr(variant);
    if (signpost) return signpost;
  } else if (kind === 'pillar') {
    if (variant > 0) {
      const obelisk = getOgaPillarOrObeliskPbr(variant);
      if (obelisk) return obelisk;
    } else {
      const stoneCol = getKenneyDungeonPropPbr('stoneColumn_N.png', 0.5, 384 / 512, 28, 14, 0.72, 0.08);
      if (stoneCol) return stoneCol;
    }
  } else if (kind === 'chest') {
    if (variant === 3) {
      const dChest = getKenneyDungeonPropPbr(isOpen ? 'chestOpen_N.png' : 'chestClosed_N.png', 0.5, 384 / 512, 28, 14, 0.68, 0.15);
      if (dChest) return dChest;
    }
    const ogaChest = getOgaChestPbr(isOpen, variant);
    if (ogaChest) return ogaChest;
  } else if (kind === 'rock_cliff') {
    const cliff = getOgaRockCliffPbr(variant);
    if (cliff) return cliff;
  } else if (kind === 'dungeon_barrel') {
    const fn = variant === 1 ? 'barrels_N.png' : 'barrel_N.png';
    const barrel = getKenneyDungeonPropPbr(fn, 0.5, 384 / 512, 28, 14, 0.76, 0.08);
    if (barrel) return barrel;
  } else if (kind === 'dungeon_crate') {
    const fn = variant === 1 ? 'woodenCrates_N.png' : 'woodenCrate_N.png';
    const crate = getKenneyDungeonPropPbr(fn, 0.5, 384 / 512, 28, 14, 0.74, 0.08);
    if (crate) return crate;
  } else if (kind === 'dungeon_table') {
    const table = getKenneyDungeonPropPbr('tableRound_N.png', 0.5, 384 / 512, 32, 16, 0.72, 0.08);
    if (table) return table;
  } else if (kind === 'dungeon_support') {
    const support = getKenneyDungeonPropPbr('woodenSupports_N.png', 0.5, 384 / 512, 28, 14, 0.78, 0.06);
    if (support) return support;
  } else if (kind === 'dungeon_column') {
    const col = getKenneyDungeonPropPbr('stoneColumn_N.png', 0.5, 384 / 512, 28, 14, 0.72, 0.08);
    if (col) return col;
  } else if (kind === 'wall_block') {
    const wall = getKenneyDungeonPropPbr(variant === 2 ? 'stoneWallBroken_N.png' : 'stoneWall_N.png', 0.5, 384 / 512, 32, 16, 0.7, 0.1);
    if (wall) return wall;
  } else if (kind === 'door') {
    const door = getKenneyDungeonPropPbr(isOpen ? 'stoneWallDoorOpen_N.png' : 'stoneWallDoorClosed_N.png', 0.5, 384 / 512, 32, 16, 0.7, 0.1);
    if (door) return door;
  }

  const key = `${kind}_${isOpen ? 'open' : 'closed'}_${rotatedSizeX}x${rotatedSizeY}_v${variant}`;
  const cached = propCache.get(key);
  if (cached) return cached;

  const isMulti = rotatedSizeX > 1 || rotatedSizeY > 1;
  const width = isMulti ? 192 : 128;
  const height = 160;
  const albedoRGBA = new Uint8ClampedArray(width * height * 4);
  const normalMaterialRGBA = new Uint8ClampedArray(width * height * 4);

  let anchorX = 0.5;
  let anchorY = 124 / height;

  if (rotatedSizeX === 2 && rotatedSizeY === 1) {
    anchorX = 64 / width;
    anchorY = 96 / height;
  } else if (rotatedSizeX === 1 && rotatedSizeY === 2) {
    anchorX = 128 / width;
    anchorY = 96 / height;
  }

  const baseAnchorPxX = Math.round(width * anchorX);
  const baseAnchorPxY = Math.round(height * anchorY);

  const renderSoftGroundAO = (cx: number, cy: number, rx: number, ry: number): void => {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
        if (d <= 1.0) {
          blendPixel(
            albedoRGBA,
            normalMaterialRGBA,
            width,
            height,
            x,
            y,
            { r: 8, g: 10, b: 14 },
            1.0,
            (1.0 - d) * 0.45,
            0,
            -0.5,
            0.9,
            0.0
          );
        }
      }
    }
  };

  const renderFoliageCluster = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    baseCol: RGBAColor,
    highlightCol: RGBAColor,
    seedOffset: number
  ): void => {
    // Paint dozens of overlapping leaf/needle sub-clusters for rich organic canopy volume
    for (let sub = 0; sub < 28; sub++) {
      const angle = hash2D(sub * 11.3, seedOffset) * Math.PI * 2;
      const dist = Math.sqrt(hash2D(sub * 23.1, seedOffset + 5)) * 0.78;
      const scx = cx + Math.cos(angle) * rx * dist;
      const scy = cy + Math.sin(angle) * ry * dist;
      const srx = rx * (0.28 + hash2D(sub, seedOffset + 19) * 0.22);
      const sry = ry * (0.28 + hash2D(sub, seedOffset + 31) * 0.22);

      const globalDx = (scx - cx) / rx;
      const globalDy = (scy - cy) / ry;
      const isTopLit = globalDy < 0 && globalDx < 0.35;
      const col = isTopLit ? highlightCol : baseCol;
      const clusterShade = 0.72 - globalDy * 0.28 - globalDx * 0.12;

      for (let y = Math.floor(scy - sry); y <= Math.ceil(scy + sry); y++) {
        for (let x = Math.floor(scx - srx); x <= Math.ceil(scx + srx); x++) {
          const lx = (x - scx) / srx;
          const ly = (y - scy) / sry;
          const dSq = lx * lx + ly * ly;
          if (dSq <= 1.0) {
            const n = valueNoise(x * 0.42, y * 0.42);
            if (dSq > 0.72 && n < 0.38) continue;
            const nz = Math.sqrt(Math.max(0.05, 1.0 - dSq));
            const shade = clusterShade * (0.8 + 0.32 * nz + (n - 0.5) * 0.25);
            writePbrPixel(
              albedoRGBA,
              normalMaterialRGBA,
              width,
              height,
              x,
              y,
              col,
              shade,
              Math.max(-1, Math.min(1, globalDx * 0.5 + lx * 0.5)),
              Math.max(-1, Math.min(1, globalDy * 0.5 + ly * 0.5)),
              0.78,
              0.04
            );
          }
        }
      }
    }
  };

  const renderGnarledTrunk = (
    cx: number,
    cy: number,
    baseRadius: number,
    topRadius: number,
    trunkHeight: number,
    barkColor: RGBAColor
  ): void => {
    for (let sy = 0; sy <= trunkHeight; sy++) {
      const t = sy / trunkHeight;
      const r = baseRadius * (1 - t) + topRadius * t + (sy < 8 ? (8 - sy) * 0.65 : 0);
      const sway = Math.sin(t * Math.PI * 1.4) * 3.0;
      const py = cy - sy;
      for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
        const nx = dx / Math.max(1, r);
        if (Math.abs(nx) <= 1.0) {
          const barkGroove = Math.sin(dx * 1.6 + valueNoise(dx * 0.3, sy * 0.2) * 3.0);
          const shade = (0.72 - nx * 0.26) * (0.86 + barkGroove * 0.16);
          writePbrPixel(
            albedoRGBA,
            normalMaterialRGBA,
            width,
            height,
            cx + sway + dx,
            py,
            barkColor,
            shade,
            nx * 0.85,
            0.15,
            0.84,
            0.03
          );
        }
      }
    }
  };

  const renderIsoPrism = (
    cx: number,
    cy: number,
    halfW: number,
    halfH: number,
    prismHeight: number,
    topColor: RGBAColor,
    sideColor: RGBAColor,
    roughness: number,
    metallic: number,
    voronoiScale = 0.12
  ): void => {
    const topCenterY = cy - prismHeight;
    for (let y = Math.floor(topCenterY - halfH); y <= Math.ceil(topCenterY + halfH); y++) {
      for (let x = Math.floor(cx - halfW); x <= Math.ceil(cx + halfW); x++) {
        const dx = Math.abs(x - cx) / halfW;
        const dy = Math.abs(y - topCenterY) / halfH;
        if (dx + dy <= 1.0) {
          const vor = voronoiStone(x * voronoiScale, y * voronoiScale);
          const n = fbm(x * 0.18, y * 0.18, 3);
          const edgeBevel = 1.0 - (dx + dy) < 0.09 ? 1.18 : 0.9 + n * 0.2;
          const mortar = vor.edge < 0.08 ? 0.62 : 1.0;
          writePbrPixel(
            albedoRGBA,
            normalMaterialRGBA,
            width,
            height,
            x,
            y,
            topColor,
            edgeBevel * mortar,
            ((x - cx) / halfW) * 0.25,
            -0.55,
            roughness,
            metallic
          );
        }
      }
    }

    for (let x = Math.floor(cx - halfW); x <= Math.ceil(cx + halfW); x++) {
      const frontEdgeY = Math.round(topCenterY + halfH - Math.abs(x - cx) * (halfH / halfW));
      const isLeft = x < cx;
      const isCornerSeam = Math.abs(x - cx) <= 2;

      for (let sy = 0; sy < prismHeight; sy++) {
        const py = frontEdgeY + sy;
        const vor = voronoiStone(x * voronoiScale, sy * voronoiScale);
        const n = fbm(x * 0.16, sy * 0.16, 3);
        const mortar = sy % 13 === 0 || vor.edge < 0.075;
        const aoBottom = sy > prismHeight - 8 ? 0.72 + ((prismHeight - sy) / 8) * 0.28 : 1.0;
        const cornerHighlight = isCornerSeam ? 1.16 : 1.0;
        const shade =
          (isLeft ? 0.82 : 0.52) *
          (0.86 + n * 0.26) *
          (mortar ? 0.58 : 1.0) *
          aoBottom *
          cornerHighlight;

        writePbrPixel(
          albedoRGBA,
          normalMaterialRGBA,
          width,
          height,
          x,
          py,
          sideColor,
          shade,
          isLeft ? -0.72 : 0.72,
          0.25,
          roughness,
          metallic
        );
      }
    }
  };

  if (kind === 'pine_tree') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 36, 18);
    renderGnarledTrunk(baseAnchorPxX, baseAnchorPxY, 9, 4, 44, { r: 84, g: 54, b: 34 });
    // 4 tiered lush conifer boughs with sunlit tips and deep inner needle shadows
    renderFoliageCluster(
      baseAnchorPxX,
      baseAnchorPxY - 38,
      38,
      22,
      { r: 26, g: 58, b: 34 },
      { r: 48, g: 94, b: 48 },
      11
    );
    renderFoliageCluster(
      baseAnchorPxX,
      baseAnchorPxY - 60,
      31,
      20,
      { r: 32, g: 68, b: 38 },
      { r: 58, g: 112, b: 54 },
      27
    );
    renderFoliageCluster(
      baseAnchorPxX,
      baseAnchorPxY - 80,
      23,
      18,
      { r: 38, g: 78, b: 44 },
      { r: 72, g: 128, b: 62 },
      43
    );
    renderFoliageCluster(
      baseAnchorPxX,
      baseAnchorPxY - 98,
      14,
      15,
      { r: 46, g: 92, b: 48 },
      { r: 88, g: 146, b: 72 },
      61
    );
  } else if (kind === 'ancient_oak') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 44, 22);
    renderGnarledTrunk(baseAnchorPxX, baseAnchorPxY, 13, 7, 48, { r: 76, g: 52, b: 32 });
    renderFoliageCluster(
      baseAnchorPxX - 18,
      baseAnchorPxY - 58,
      28,
      22,
      { r: 36, g: 72, b: 32 },
      { r: 68, g: 118, b: 48 },
      101
    );
    renderFoliageCluster(
      baseAnchorPxX + 18,
      baseAnchorPxY - 56,
      28,
      22,
      { r: 32, g: 66, b: 30 },
      { r: 62, g: 108, b: 44 },
      137
    );
    renderFoliageCluster(
      baseAnchorPxX,
      baseAnchorPxY - 78,
      36,
      26,
      { r: 44, g: 84, b: 36 },
      { r: 86, g: 138, b: 56 },
      173
    );
  } else if (kind === 'tree_stump') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 24, 12);
    renderGnarledTrunk(baseAnchorPxX, baseAnchorPxY, 12, 9, 18, { r: 96, g: 68, b: 44 });
  } else if (kind === 'berry_bush') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 24, 12);
    renderFoliageCluster(
      baseAnchorPxX,
      baseAnchorPxY - 14,
      22,
      14,
      { r: 42, g: 78, b: 36 },
      { r: 78, g: 124, b: 52 },
      variant * 19 + 7
    );
  } else if (kind === 'wildflower_patch') {
    renderFoliageCluster(
      baseAnchorPxX,
      baseAnchorPxY - 6,
      14,
      8,
      { r: 74, g: 118, b: 48 },
      { r: 224, g: 186, b: 64 },
      variant * 23 + 3
    );
  } else if (kind === 'campfire') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 34, 17);
    // Ring of 10 individual field boulders around ash pit
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const rx = baseAnchorPxX + Math.cos(a) * 24;
      const ry = baseAnchorPxY - 4 + Math.sin(a) * 12;
      renderIsoPrism(
        rx,
        ry + 4,
        7,
        4,
        7,
        { r: 104, g: 100, b: 96 },
        { r: 74, g: 70, b: 66 },
        0.72,
        0.1
      );
    }
    // Glowing red-hot ember bed & charred split logs
    for (let y = -8; y <= 8; y++) {
      for (let x = -18; x <= 18; x++) {
        const d = Math.hypot(x / 18, y / 8);
        if (d <= 1.0) {
          const ember = valueNoise(x * 0.45, y * 0.45);
          const col =
            ember > 0.52 && isOpen
              ? { r: 255, g: 112, b: 28 }
              : { r: 42, g: 34, b: 30 };
          writePbrPixel(
            albedoRGBA,
            normalMaterialRGBA,
            width,
            height,
            baseAnchorPxX + x,
            baseAnchorPxY - 4 + y,
            col,
            isOpen ? 1.25 : 0.8,
            0,
            -0.6,
            0.5,
            0.2
          );
        }
      }
    }
    // Wooden spit / tripod stand over the campfire for roasting sausage!
    renderGnarledTrunk(baseAnchorPxX - 22, baseAnchorPxY + 2, 2.5, 2, 34, {
      r: 108,
      g: 74,
      b: 42
    });
    renderGnarledTrunk(baseAnchorPxX + 22, baseAnchorPxY + 2, 2.5, 2, 34, {
      r: 108,
      g: 74,
      b: 42
    });
    for (let sx = -22; sx <= 22; sx++) {
      writePbrPixel(
        albedoRGBA,
        normalMaterialRGBA,
        width,
        height,
        baseAnchorPxX + sx,
        baseAnchorPxY - 30,
        { r: 92, g: 64, b: 36 },
        1.0,
        0,
        -0.5,
        0.6,
        0.3
      );
    }

    if (isOpen) {
      // Multi-layered roaring fire tongues
      for (let y = -36; y <= 2; y++) {
        for (let x = -16; x <= 16; x++) {
          const hNorm = (2 - y) / 38; // 0 at base, 1 at tip
          const wave = Math.sin(y * 0.32 + x * 0.25) * 3.5 * hNorm;
          const widthAtY = (1.0 - hNorm * 0.82) * 15;
          const dist = Math.abs(x - wave) / Math.max(1, widthAtY);
          if (dist <= 1.0) {
            const core = 1.0 - dist;
            const col: RGBAColor =
              core > 0.62
                ? { r: 255, g: 244, b: 156 }
                : core > 0.32
                  ? { r: 255, g: 164, b: 42 }
                  : { r: 232, g: 68, b: 18 };
            blendPixel(
              albedoRGBA,
              normalMaterialRGBA,
              width,
              height,
              baseAnchorPxX + x,
              baseAnchorPxY - 6 + y,
              col,
              1.35,
              Math.min(1, core * 1.35),
              0,
              -0.85,
              0.05,
              0.95
            );
          }
        }
      }
    }
  } else if (kind === 'ground_loot') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 22, 11);
    if (!isOpen) {
      // Adventurer's leather knapsack + gleaming brass buckle + visible sausage coil / potion flask
      renderIsoPrism(
        baseAnchorPxX - 4,
        baseAnchorPxY,
        16,
        9,
        16,
        { r: 146, g: 88, b: 44 },
        { r: 112, g: 64, b: 32 },
        0.55,
        0.22
      );
      renderIsoPrism(
        baseAnchorPxX + 8,
        baseAnchorPxY + 2,
        10,
        6,
        11,
        { r: 186, g: 72, b: 62 },
        { r: 142, g: 52, b: 44 },
        0.4,
        0.15
      );
      // Gold glint badge
      renderIsoPrism(
        baseAnchorPxX - 2,
        baseAnchorPxY - 8,
        5,
        3,
        6,
        { r: 248, g: 212, b: 86 },
        { r: 212, g: 168, b: 54 },
        0.15,
        0.95
      );
    } else {
      renderIsoPrism(
        baseAnchorPxX,
        baseAnchorPxY,
        12,
        6,
        4,
        { r: 86, g: 68, b: 52 },
        { r: 64, g: 50, b: 38 },
        0.8,
        0.05
      );
    }
  } else if (kind === 'wall_block') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 58, 29);
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY,
      58,
      29,
      68,
      { r: 94, g: 98, b: 112 },
      { r: 78, g: 82, b: 96 },
      0.62,
      0.18,
      0.09
    );
  } else if (kind === 'pillar') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 34, 17);
    // Stepped plinth base + fluted shaft + carved capital
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY,
      32,
      16,
      14,
      { r: 108, g: 112, b: 126 },
      { r: 88, g: 92, b: 106 },
      0.5,
      0.25
    );
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY - 12,
      22,
      11,
      68,
      { r: 122, g: 126, b: 140 },
      { r: 102, g: 106, b: 120 },
      0.42,
      0.32
    );
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY - 76,
      30,
      15,
      12,
      { r: 136, g: 140, b: 154 },
      { r: 112, g: 116, b: 130 },
      0.38,
      0.35
    );
  } else if (kind === 'door') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 54, 27);
    if (!isOpen) {
      renderIsoPrism(
        baseAnchorPxX,
        baseAnchorPxY,
        54,
        26,
        64,
        { r: 128, g: 86, b: 48 },
        { r: 98, g: 64, b: 36 },
        0.52,
        0.42
      );
      // Iron reinforcement bands
      renderIsoPrism(
        baseAnchorPxX,
        baseAnchorPxY - 18,
        55,
        27,
        5,
        { r: 148, g: 156, b: 168 },
        { r: 112, g: 118, b: 130 },
        0.25,
        0.88
      );
      renderIsoPrism(
        baseAnchorPxX,
        baseAnchorPxY - 42,
        55,
        27,
        5,
        { r: 148, g: 156, b: 168 },
        { r: 112, g: 118, b: 130 },
        0.25,
        0.88
      );
    } else {
      renderIsoPrism(
        baseAnchorPxX - 34,
        baseAnchorPxY - 12,
        16,
        8,
        64,
        { r: 112, g: 94, b: 72 },
        { r: 88, g: 72, b: 54 },
        0.5,
        0.4
      );
      renderIsoPrism(
        baseAnchorPxX + 34,
        baseAnchorPxY + 12,
        16,
        8,
        64,
        { r: 112, g: 94, b: 72 },
        { r: 88, g: 72, b: 54 },
        0.5,
        0.4
      );
    }
  } else if (kind === 'chest') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 32, 16);
    const lidColor = isOpen ? { r: 238, g: 198, b: 78 } : { r: 142, g: 94, b: 46 };
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY,
      28,
      14,
      24,
      lidColor,
      { r: 96, g: 62, b: 32 },
      0.32,
      0.68
    );
    // Brass lock plate
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY - 8,
      8,
      4,
      10,
      { r: 232, g: 192, b: 84 },
      { r: 196, g: 154, b: 58 },
      0.2,
      0.92
    );
  } else if (kind === 'torch_sconce') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 18, 9);
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY,
      12,
      6,
      46,
      { r: 96, g: 86, b: 76 },
      { r: 64, g: 58, b: 54 },
      0.48,
      0.68
    );
    if (isOpen) {
      for (let y = -18; y <= 4; y++) {
        for (let x = -10; x <= 10; x++) {
          const d = Math.hypot(x / 9, y / 14);
          if (d <= 1.0) {
            writePbrPixel(
              albedoRGBA,
              normalMaterialRGBA,
              width,
              height,
              baseAnchorPxX + x,
              baseAnchorPxY - 52 + y,
              d < 0.45 ? { r: 255, g: 242, b: 148 } : { r: 255, g: 164, b: 48 },
              1.4 - d * 0.35,
              0,
              -0.85,
              0.08,
              0.92
            );
          }
        }
      }
    }
  } else if (kind === 'watermill_wheel') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 24, 12);
    const wheelCenterY = baseAnchorPxY - 48;

    // Oak axle and eight spokes, with enough width to stay readable at normal zoom.
    renderIsoPrism(
      baseAnchorPxX,
      wheelCenterY,
      46,
      5,
      7,
      { r: 112, g: 72, b: 38 },
      { r: 78, g: 48, b: 28 },
      0.72,
      0.08
    );

    for (let y = -40; y <= 40; y++) {
      for (let x = -40; x <= 40; x++) {
        const radius = Math.hypot(x, y);
        if (radius < 32 || radius > 39) continue;
        const grain = Math.sin(Math.atan2(y, x) * 16) * 0.08 + Math.sin(x * 0.42 + y * 0.17) * 0.035;
        const rimColor = radius > 37 ? { r: 78, g: 48, b: 27 } : { r: 142, g: 96, b: 52 };
        writePbrPixel(
          albedoRGBA,
          normalMaterialRGBA,
          width,
          height,
          baseAnchorPxX + x,
          wheelCenterY + y,
          rimColor,
          0.88 + grain,
          x / 39,
          y / 39,
          0.76,
          0.04
        );
      }
    }

    for (let spoke = 0; spoke < 8; spoke++) {
      const angle = (spoke / 8) * Math.PI * 2;
      const endX = Math.cos(angle) * 33;
      const endY = Math.sin(angle) * 33;
      const steps = Math.ceil(Math.hypot(endX, endY));
      for (let step = 7; step <= steps; step++) {
        const t = step / steps;
        const px = baseAnchorPxX + Math.cos(angle) * 33 * t;
        const py = wheelCenterY + Math.sin(angle) * 33 * t;
        for (let thickness = -2; thickness <= 2; thickness++) {
          writePbrPixel(
            albedoRGBA,
            normalMaterialRGBA,
            width,
            height,
            px + Math.sin(angle) * thickness,
            py - Math.cos(angle) * thickness,
            thickness === -2 ? { r: 166, g: 116, b: 62 } : { r: 118, g: 76, b: 40 },
            0.9,
            Math.cos(angle),
            -0.35,
            0.8,
            0.02
          );
        }
      }
    }

    for (let y = -10; y <= 10; y++) {
      for (let x = -10; x <= 10; x++) {
        const radius = Math.hypot(x, y);
        if (radius > 10) continue;
        const hubColor = radius < 4 ? { r: 76, g: 82, b: 86 } : { r: 166, g: 112, b: 58 };
        writePbrPixel(
          albedoRGBA,
          normalMaterialRGBA,
          width,
          height,
          baseAnchorPxX + x,
          wheelCenterY + y,
          hubColor,
          0.9,
          x / 10,
          y / 10,
          0.6,
          radius < 4 ? 0.62 : 0.04
        );
      }
    }
  } else if (kind === 'perched_crow') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 18, 9);
    const bodyCenterOffsetY = -28;
    const bodyColor = { r: 34, g: 39, b: 48 };
    const featherColor = { r: 50, g: 59, b: 73 };
    for (let y = -35; y <= -20; y++) {
      for (let x = -12; x <= 14; x++) {
        const body = ((x - 1) / 12) ** 2 + ((y - bodyCenterOffsetY) / 7) ** 2;
        if (body <= 1) {
          writePbrPixel(albedoRGBA, normalMaterialRGBA, width, height, baseAnchorPxX + x, baseAnchorPxY + y, body < 0.58 ? featherColor : bodyColor, 0.82, 0.12, -0.42, 0.72, 0.08);
        }
      }
    }

    // Beaked head, folded wing, tail, and legs make the silhouette read as a perched bird.
    for (let y = -38; y <= -29; y++) {
      for (let x = -17; x <= -8; x++) {
        if (((x + 12) / 5) ** 2 + ((y + 34) / 4.5) ** 2 <= 1) {
          writePbrPixel(albedoRGBA, normalMaterialRGBA, width, height, baseAnchorPxX + x, baseAnchorPxY + y, bodyColor, 0.88, -0.25, -0.4, 0.7, 0.06);
        }
      }
    }
    for (let x = -23; x <= -16; x++) {
      const widthAtX = Math.max(0, Math.floor((x + 23) * 0.45));
      for (let y = -35 - widthAtX; y <= -35 + widthAtX; y++) {
        writePbrPixel(albedoRGBA, normalMaterialRGBA, width, height, baseAnchorPxX + x, baseAnchorPxY + y, { r: 186, g: 132, b: 52 }, 0.9, -0.4, -0.2, 0.5, 0.08);
      }
    }
    for (let x = -3; x <= 10; x++) {
      const y = bodyCenterOffsetY + 3 + Math.round((x + 3) * 0.3);
      writePbrPixel(albedoRGBA, normalMaterialRGBA, width, height, baseAnchorPxX + x, y, featherColor, 0.84, 0, -0.3, 0.78, 0.04);
      writePbrPixel(albedoRGBA, normalMaterialRGBA, width, height, baseAnchorPxX + x, y + 1, featherColor, 0.84, 0, -0.3, 0.78, 0.04);
    }
    for (const x of [-2, 5]) {
      for (let y = baseAnchorPxY - 21; y <= baseAnchorPxY - 13; y++) {
        writePbrPixel(albedoRGBA, normalMaterialRGBA, width, height, baseAnchorPxX + x, y, { r: 92, g: 62, b: 40 }, 0.84, 0, -0.4, 0.82, 0.02);
      }
    }
    renderIsoPrism(baseAnchorPxX, baseAnchorPxY - 12, 24, 4, 4, { r: 112, g: 76, b: 44 }, { r: 78, g: 50, b: 30 }, 0.78, 0.06);
  } else if (kind === 'arcane_crystal') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 28, 14);
    const cColor = isOpen ? { r: 72, g: 232, b: 255 } : { r: 62, g: 84, b: 102 };
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY,
      26,
      13,
      14,
      { r: 78, g: 84, b: 98 },
      { r: 58, g: 64, b: 78 },
      0.5,
      0.35
    );
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY - 12,
      18,
      9,
      54,
      cColor,
      cColor,
      0.12,
      0.92
    );
  } else if (kind === 'slavic_shrine') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 34, 17);
    // Mossy fieldstone ritual plinth ring
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY,
      30,
      15,
      12,
      { r: 96, g: 108, b: 84 },
      { r: 74, g: 82, b: 66 },
      0.72,
      0.08
    );
    // Tall carved wooden pillar of four-faced Światowid
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY - 10,
      16,
      8,
      72,
      { r: 138, g: 98, b: 58 },
      { r: 104, g: 72, b: 42 },
      0.68,
      0.12
    );
    // Conical wooden cap (kołpak Światowida) above the four carved faces
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY - 78,
      20,
      10,
      14,
      { r: 164, g: 122, b: 68 },
      { r: 118, g: 84, b: 46 },
      0.62,
      0.18
    );
    // Carved facial reliefs & solar Swarga rune on the idol shaft
    for (let y = -68; y <= -28; y++) {
      for (let x = -11; x <= 11; x++) {
        const isBrow = y === -62 || y === -46;
        const isEyeGlow = isOpen && (y === -59 || y === -58) && (Math.abs(x - 4) <= 1 || Math.abs(x + 4) <= 1);
        const isRune = isOpen && Math.abs(x) <= 4 && y >= -40 && y <= -32 && (Math.abs(x) === Math.abs(y + 36) || x === 0 || y === -36);
        if (isEyeGlow || isRune) {
          writePbrPixel(
            albedoRGBA,
            normalMaterialRGBA,
            width,
            height,
            baseAnchorPxX + x,
            baseAnchorPxY + y,
            { r: 255, g: 192, b: 64 },
            1.35,
            0,
            -0.8,
            0.12,
            0.9
          );
        } else if (isBrow) {
          writePbrPixel(
            albedoRGBA,
            normalMaterialRGBA,
            width,
            height,
            baseAnchorPxX + x,
            baseAnchorPxY + y,
            { r: 68, g: 46, b: 28 },
            0.85,
            0,
            0.65,
            0.8,
            0.05
          );
        }
      }
    }
    // Sacred offering fire bowl at the foot of the idol
    if (isOpen) {
      for (let y = -20; y <= -8; y++) {
        for (let x = -7; x <= 7; x++) {
          const d = Math.hypot(x / 6, (y + 13) / 6);
          if (d <= 1.0) {
            blendPixel(
              albedoRGBA,
              normalMaterialRGBA,
              width,
              height,
              baseAnchorPxX + x,
              baseAnchorPxY + y,
              d < 0.5 ? { r: 255, g: 238, b: 132 } : { r: 255, g: 142, b: 36 },
              1.3,
              1.0 - d * 0.6,
              0,
              -0.85,
              0.1,
              0.92
            );
          }
        }
      }
    }
  } else if (kind === 'slavic_well') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 38, 19);
    // Cobblestone base ring
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY,
      34,
      17,
      8,
      { r: 112, g: 116, b: 122 },
      { r: 84, g: 88, b: 94 },
      0.65,
      0.12
    );
    // Log-cribbed oak well curb (zrębowa cembrowina studni)
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY - 6,
      26,
      13,
      22,
      { r: 128, g: 88, b: 50 },
      { r: 96, g: 64, b: 36 },
      0.72,
      0.1
    );
    // Deep water mirror inside the well top diamond
    for (let y = -34; y <= -22; y++) {
      for (let x = -16; x <= 16; x++) {
        const dx = Math.abs(x) / 16;
        const dy = Math.abs(y + 28) / 7;
        if (dx + dy <= 0.92) {
          const ripple = Math.sin(x * 0.5 + y * 0.8) * 0.12;
          writePbrPixel(
            albedoRGBA,
            normalMaterialRGBA,
            width,
            height,
            baseAnchorPxX + x,
            baseAnchorPxY + y,
            { r: 28, g: 68, b: 96 },
            0.85 + ripple,
            ripple,
            -0.85,
            0.12,
            0.88
          );
        }
      }
    }
    // Two vertical oak posts + shingled rooflet + windlass & hanging bucket
    renderIsoPrism(
      baseAnchorPxX - 18,
      baseAnchorPxY - 22,
      5,
      3,
      42,
      { r: 118, g: 80, b: 44 },
      { r: 88, g: 58, b: 32 },
      0.7,
      0.1
    );
    renderIsoPrism(
      baseAnchorPxX + 18,
      baseAnchorPxY - 22,
      5,
      3,
      42,
      { r: 118, g: 80, b: 44 },
      { r: 88, g: 58, b: 32 },
      0.7,
      0.1
    );
    // Wooden bucket on rope
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY - 36,
      7,
      4,
      10,
      { r: 148, g: 104, b: 58 },
      { r: 108, g: 74, b: 40 },
      0.6,
      0.25
    );
    // Shingled well canopy rooflet (daszek gontowy)
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY - 60,
      30,
      15,
      14,
      { r: 156, g: 118, b: 64 },
      { r: 114, g: 84, b: 44 },
      0.68,
      0.12
    );
  } else if (kind === 'wattle_fence') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 32, 14);
    // Woven willow wattle fence (pleciony płot wiklinowy) along isometric axis
    const isAltAxis = variant % 2 === 1;
    const dirX = isAltAxis ? -1 : 1;
    for (let s = -24; s <= 24; s++) {
      const px = baseAnchorPxX + s * dirX;
      const py = baseAnchorPxY + Math.round(s * 0.5);
      const isStake = (s + 24) % 12 === 0;
      const h = isStake ? 32 : 25;
      for (let sy = 0; sy < h; sy++) {
        const weave = Math.sin(s * 0.55 + (sy % 5) * 1.4);
        const col = isStake
          ? { r: 96, g: 64, b: 36 }
          : sy % 4 === 0
            ? { r: 148, g: 108, b: 58 }
            : { r: 126, g: 88, b: 46 };
        writePbrPixel(
          albedoRGBA,
          normalMaterialRGBA,
          width,
          height,
          px,
          py - sy,
          col,
          0.78 + weave * 0.18,
          weave * 0.65,
          -0.25,
          0.78,
          0.05
        );
      }
    }
  } else if (kind === 'school_banner') {
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY + 1,
      4,
      3,
      86,
      { r: 146, g: 103, b: 57 },
      { r: 91, g: 61, b: 35 },
      0.76,
      0.04
    );
    renderIsoPrism(
      baseAnchorPxX + 17,
      baseAnchorPxY - 84,
      22,
      3,
      4,
      { r: 184, g: 137, b: 70 },
      { r: 117, g: 80, b: 42 },
      0.68,
      0.14
    );

    for (let fy = 0; fy <= 46; fy++) {
      const wave = Math.round(Math.sin(fy * 0.17) * 2);
      for (let fx = 0; fx <= 34; fx++) {
        const fringeGap = fy > 41 && fx % 8 >= 5;
        if (fringeGap) continue;

        const px = baseAnchorPxX + 4 + fx + wave;
        const py = baseAnchorPxY - 82 + fy;
        const centerX = fx - 17;
        const centerY = fy - 22;
        const crossedSwords =
          Math.abs(centerY) < 13 &&
          (Math.abs(centerX - centerY * 0.48) < 1.6 ||
            Math.abs(centerX + centerY * 0.48) < 1.6);
        const centerMark = Math.abs(centerX) + Math.abs(centerY) <= 3;
        const border = fx <= 1 || fx >= 33 || fy <= 1 || fy >= 44;
        const gold = crossedSwords || centerMark || border;
        const color = gold
          ? { r: 218, g: 174, b: 83 }
          : fx > 27
            ? { r: 117, g: 25, b: 34 }
            : { r: 158, g: 35, b: 43 };

        writePbrPixel(
          albedoRGBA,
          normalMaterialRGBA,
          width,
          height,
          px,
          py,
          color,
          0.94 + Math.sin(fy * 0.11 + fx * 0.2) * 0.08,
          wave / 3,
          0.08,
          0.9,
          gold ? 0.18 : 0.03
        );
      }
    }
  } else if (kind === 'training_dummy') {
    const v = ((variant % 3) + 3) % 3;
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 26, 13);

    // Cross-timber base stand
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY + 1,
      24,
      12,
      5,
      { r: 122, g: 86, b: 48 },
      { r: 86, g: 58, b: 32 },
      0.78,
      0.06
    );
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY - 2,
      10,
      5,
      6,
      { r: 108, g: 76, b: 42 },
      { r: 78, g: 52, b: 28 },
      0.78,
      0.06
    );

    if (v === 1) {
      // Variant 1: Spear-thrusting pell post (słup do pchnięć włócznią)
      renderIsoPrism(
        baseAnchorPxX,
        baseAnchorPxY - 6,
        11,
        6,
        58,
        { r: 146, g: 104, b: 60 },
        { r: 106, g: 74, b: 42 },
        0.76,
        0.05
      );
      // Rope wrapping bands & target ring
      for (let dy = -48; dy <= -20; dy++) {
        for (let dx = -7; dx <= 7; dx++) {
          const px = baseAnchorPxX + dx;
          const py = baseAnchorPxY + dy;
          const isTarget = Math.hypot(dx, dy + 35) <= 6.2;
          const isBullseye = Math.hypot(dx, dy + 35) <= 2.6;
          const isRope = (dy % 3 === 0 || Math.abs(dy + 34) <= 10) && Math.abs(dx) <= 6;
          if (!isTarget && !isRope) continue;
          const col = isBullseye
            ? { r: 186, g: 46, b: 38 }
            : isTarget
              ? { r: 224, g: 204, b: 156 }
              : { r: 184, g: 152, b: 96 };
          writePbrPixel(
            albedoRGBA,
            normalMaterialRGBA,
            width,
            height,
            px,
            py,
            col,
            0.95 - Math.abs(dx) * 0.04,
            dx / 8,
            -0.25,
            0.84,
            0.04
          );
        }
      }
    } else {
      // Variants 0 & 2: Classic straw & timber fencing dummy (kukła treningowa)
      // Central wooden spine post
      renderIsoPrism(
        baseAnchorPxX,
        baseAnchorPxY - 5,
        7,
        4,
        54,
        { r: 126, g: 88, b: 48 },
        { r: 88, g: 60, b: 32 },
        0.78,
        0.05
      );
      // Horizontal wooden crossbar arms
      for (let ax = -22; ax <= 22; ax++) {
        for (let ay = -42; ay <= -37; ay++) {
          const isTop = ay <= -40;
          writePbrPixel(
            albedoRGBA,
            normalMaterialRGBA,
            width,
            height,
            baseAnchorPxX + ax,
            baseAnchorPxY + ay,
            isTop ? { r: 152, g: 112, b: 64 } : { r: 108, g: 76, b: 42 },
            0.95 - Math.abs(ax) * 0.008,
            0,
            isTop ? -0.6 : 0.2,
            0.78,
            0.05
          );
        }
      }
      // Stuffed straw / burlap torso barrel
      for (let ty = -46; ty <= -18; ty++) {
        const halfW = ty < -40 || ty > -22 ? 8 : 10;
        for (let tx = -halfW; tx <= halfW; tx++) {
          const edge = Math.abs(tx) / halfW;
          const isRopeBelt = ty === -31 || ty === -30 || ty === -22 || ty === -43;
          const strawGrain = ((tx * 7 + ty * 13) & 3) * 0.04;
          const col = isRopeBelt
            ? { r: 118, g: 82, b: 46 }
            : { r: 204, g: 174, b: 112 };
          writePbrPixel(
            albedoRGBA,
            normalMaterialRGBA,
            width,
            height,
            baseAnchorPxX + tx,
            baseAnchorPxY + ty,
            col,
            1.02 - edge * 0.32 + strawGrain,
            (tx / halfW) * 0.75,
            -0.2,
            0.86,
            0.03
          );
        }
      }
      // Straw sack head
      for (let hy = -61; hy <= -47; hy++) {
        for (let hx = -7; hx <= 7; hx++) {
          const d = Math.hypot(hx / 7, (hy + 54) / 7);
          if (d > 1.0) continue;
          const isHelm = v === 2 && hy <= -54;
          const col = isHelm
            ? { r: 122, g: 130, b: 142 }
            : { r: 212, g: 184, b: 126 };
          writePbrPixel(
            albedoRGBA,
            normalMaterialRGBA,
            width,
            height,
            baseAnchorPxX + hx,
            baseAnchorPxY + hy,
            col,
            1.04 - d * 0.34,
            hx / 7,
            (hy + 54) / 7,
            isHelm ? 0.36 : 0.85,
            isHelm ? 0.72 : 0.03
          );
        }
      }
      // Variant 2: Round wooden training shield mounted on right arm
      if (v === 2) {
        const shX = baseAnchorPxX + 16;
        const shY = baseAnchorPxY - 37;
        for (let sy = -10; sy <= 10; sy++) {
          for (let sx = -9; sx <= 9; sx++) {
            const d = Math.hypot(sx / 9, sy / 10);
            if (d > 1.0) continue;
            const isRim = d > 0.78;
            const isBoss = d < 0.28;
            const col = isRim || isBoss
              ? { r: 138, g: 146, b: 158 }
              : { r: 156, g: 76, b: 48 };
            writePbrPixel(
              albedoRGBA,
              normalMaterialRGBA,
              width,
              height,
              shX + sx,
              shY + sy,
              col,
              1.05 - d * 0.3,
              sx / 9,
              sy / 10,
              isRim || isBoss ? 0.35 : 0.72,
              isRim || isBoss ? 0.75 : 0.1
            );
          }
        }
      }
    }
  } else if (kind === 'travel_signpost') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 26, 13);
    // Stone base cairn
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY,
      18,
      9,
      12,
      { r: 108, g: 112, b: 118 },
      { r: 82, g: 86, b: 92 },
      0.65,
      0.12
    );
    // Tall carved wooden post
    renderIsoPrism(
      baseAnchorPxX,
      baseAnchorPxY - 10,
      7,
      4,
      68,
      { r: 132, g: 92, b: 52 },
      { r: 96, g: 66, b: 36 },
      0.68,
      0.12
    );
    // Directional wooden arrow boards
    renderIsoPrism(
      baseAnchorPxX + 10,
      baseAnchorPxY - 58,
      22,
      8,
      9,
      { r: 176, g: 132, b: 74 },
      { r: 134, g: 98, b: 52 },
      0.58,
      0.18
    );
    renderIsoPrism(
      baseAnchorPxX - 8,
      baseAnchorPxY - 46,
      18,
      7,
      8,
      { r: 162, g: 118, b: 66 },
      { r: 122, g: 88, b: 48 },
      0.58,
      0.18
    );
    // Warm hanging lantern glow on signpost
    renderIsoPrism(
      baseAnchorPxX + 16,
      baseAnchorPxY - 46,
      5,
      3,
      9,
      { r: 255, g: 214, b: 96 },
      { r: 245, g: 162, b: 48 },
      0.15,
      0.92
    );
  } else if (kind === 'watchtower') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 38, 19);
    // 1. Heavy stone foundation prism (kamienny cokół baszty)
    const stoneCol = { r: 108, g: 112, b: 124 };
    const stoneSide = { r: 82, g: 86, b: 96 };
    renderIsoPrism(baseAnchorPxX, baseAnchorPxY, 32, 16, 38, stoneCol, stoneSide, 0.62, 0.18, 0.09);
    // Arrow slits
    renderIsoPrism(baseAnchorPxX, baseAnchorPxY - 18, 3, 2, 10, { r: 24, g: 26, b: 32 }, { r: 16, g: 18, b: 24 }, 0.9, 0.0);
    // 2. Timber watchroom shaft
    const woodTop = { r: 142, g: 98, b: 54 };
    const woodSide = { r: 104, g: 72, b: 40 };
    renderIsoPrism(baseAnchorPxX, baseAnchorPxY - 38, 28, 14, 36, woodTop, woodSide, 0.68, 0.12, 0.14);
    // Overhanging corbeled balcony platform
    renderIsoPrism(baseAnchorPxX, baseAnchorPxY - 74, 32, 16, 7, { r: 164, g: 118, b: 68 }, { r: 122, g: 86, b: 48 }, 0.65, 0.15);
    // 3. Roof / parapet: variant 0 = crenellated battlements + beacon fire, variant 1 = timber pyramid rooflet, variant 2 = conical blue/slate tile roof
    if (variant === 0) {
      renderIsoPrism(baseAnchorPxX, baseAnchorPxY - 81, 30, 15, 12, { r: 118, g: 122, b: 134 }, { r: 88, g: 92, b: 102 }, 0.58, 0.2);
      if (isOpen) {
        for (let y = -106; y <= -88; y++) {
          for (let x = -8; x <= 8; x++) {
            const d = Math.hypot(x / 7, (y + 96) / 8);
            if (d <= 1.0) {
              writePbrPixel(
                albedoRGBA,
                normalMaterialRGBA,
                width,
                height,
                baseAnchorPxX + x,
                baseAnchorPxY + y,
                d < 0.45 ? { r: 255, g: 242, b: 148 } : { r: 255, g: 154, b: 42 },
                1.35,
                0,
                -0.85,
                0.08,
                0.92
              );
            }
          }
        }
      }
    } else if (variant === 1) {
      renderIsoPrism(baseAnchorPxX, baseAnchorPxY - 81, 32, 16, 18, { r: 178, g: 132, b: 72 }, { r: 132, g: 96, b: 52 }, 0.72, 0.08);
      renderIsoPrism(baseAnchorPxX, baseAnchorPxY - 99, 14, 7, 10, { r: 198, g: 148, b: 82 }, { r: 148, g: 108, b: 58 }, 0.7, 0.1);
    } else {
      renderIsoPrism(baseAnchorPxX, baseAnchorPxY - 81, 28, 14, 22, { r: 68, g: 88, b: 112 }, { r: 48, g: 64, b: 84 }, 0.45, 0.4);
      renderIsoPrism(baseAnchorPxX, baseAnchorPxY - 103, 12, 6, 14, { r: 84, g: 106, b: 132 }, { r: 58, g: 76, b: 98 }, 0.42, 0.45);
    }
  } else if (kind === 'graveyard_fence') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 32, 14);
    // Stone plinth posts on endpoints
    renderIsoPrism(baseAnchorPxX - 22, baseAnchorPxY, 8, 4, 34, { r: 114, g: 116, b: 124 }, { r: 84, g: 86, b: 94 }, 0.6, 0.25);
    renderIsoPrism(baseAnchorPxX + 22, baseAnchorPxY, 8, 4, 34, { r: 114, g: 116, b: 124 }, { r: 84, g: 86, b: 94 }, 0.6, 0.25);
    // Gothic iron railing bars & spearhead finials
    for (let sx = -18; sx <= 18; sx += 4) {
      const isFinial = sx % 8 === 0;
      const h = isFinial ? 36 : 28;
      for (let sy = 0; sy < h; sy++) {
        const col = sy > h - 4 ? { r: 168, g: 172, b: 184 } : { r: 56, g: 60, b: 68 };
        writePbrPixel(albedoRGBA, normalMaterialRGBA, width, height, baseAnchorPxX + sx, baseAnchorPxY - sy, col, 0.85, 0, -0.4, 0.35, 0.75);
      }
    }
    for (let sx = -18; sx <= 18; sx++) {
      for (const ry of [10, 24]) {
        writePbrPixel(albedoRGBA, normalMaterialRGBA, width, height, baseAnchorPxX + sx, baseAnchorPxY - ry, { r: 72, g: 76, b: 86 }, 0.9, 0, -0.6, 0.32, 0.78);
      }
    }
  } else if (kind === 'dead_tree') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 32, 16);
    renderGnarledTrunk(baseAnchorPxX, baseAnchorPxY, 10, 4, 52, { r: 86, g: 82, b: 78 });
    const branches = [
      { dx: -18, dy: -42, len: 26, thick: 3 },
      { dx: 16, dy: -46, len: 24, thick: 3 },
      { dx: -24, dy: -60, len: 20, thick: 2.5 },
      { dx: 22, dy: -64, len: 22, thick: 2.5 },
      { dx: -6, dy: -76, len: 16, thick: 2 }
    ];
    for (const b of branches) {
      for (let s = 0; s < b.len; s++) {
        const t = s / b.len;
        const bx = Math.round(baseAnchorPxX + b.dx * t + Math.sin(t * 3.14) * 3);
        const by = Math.round(baseAnchorPxY + b.dy - s * 0.7);
        for (let w = -Math.ceil(b.thick * (1 - t * 0.5)); w <= Math.ceil(b.thick * (1 - t * 0.5)); w++) {
          writePbrPixel(albedoRGBA, normalMaterialRGBA, width, height, bx + w, by, { r: 76, g: 72, b: 68 }, 0.8, 0, -0.5, 0.85, 0.04);
        }
      }
    }
  } else if (kind === 'rock_cliff') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 36, 18);
    renderIsoPrism(baseAnchorPxX, baseAnchorPxY, 34, 17, 24, { r: 122, g: 114, b: 104 }, { r: 92, g: 84, b: 76 }, 0.75, 0.12, 0.14);
    renderIsoPrism(baseAnchorPxX - 6, baseAnchorPxY - 18, 24, 12, 28, { r: 138, g: 128, b: 118 }, { r: 104, g: 94, b: 86 }, 0.72, 0.14, 0.16);
    renderIsoPrism(baseAnchorPxX + 4, baseAnchorPxY - 38, 16, 8, 20, { r: 148, g: 138, b: 128 }, { r: 112, g: 102, b: 92 }, 0.7, 0.15, 0.18);
    for (let y = -26; y <= -18; y++) {
      for (let x = -14; x <= -2; x++) {
        if ((x + y) % 3 === 0) {
          writePbrPixel(albedoRGBA, normalMaterialRGBA, width, height, baseAnchorPxX + x, baseAnchorPxY + y, { r: 64, g: 98, b: 46 }, 0.88, 0, -0.4, 0.86, 0.02);
        }
      }
    }
  } else if (kind === 'dungeon_barrel') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 24, 12);
    renderIsoPrism(baseAnchorPxX, baseAnchorPxY, 20, 10, 32, { r: 142, g: 96, b: 54 }, { r: 104, g: 68, b: 36 }, 0.65, 0.12);
    renderIsoPrism(baseAnchorPxX, baseAnchorPxY - 8, 21, 11, 4, { r: 96, g: 102, b: 114 }, { r: 72, g: 76, b: 86 }, 0.35, 0.75);
    renderIsoPrism(baseAnchorPxX, baseAnchorPxY - 20, 21, 11, 4, { r: 96, g: 102, b: 114 }, { r: 72, g: 76, b: 86 }, 0.35, 0.75);
  } else if (kind === 'dungeon_crate') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 26, 13);
    renderIsoPrism(baseAnchorPxX, baseAnchorPxY, 22, 11, 26, { r: 162, g: 118, b: 68 }, { r: 122, g: 86, b: 48 }, 0.72, 0.08);
    renderIsoPrism(baseAnchorPxX, baseAnchorPxY - 10, 23, 12, 5, { r: 112, g: 78, b: 42 }, { r: 84, g: 56, b: 30 }, 0.68, 0.14);
  } else if (kind === 'dungeon_table') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 32, 16);
    renderIsoPrism(baseAnchorPxX, baseAnchorPxY, 10, 5, 20, { r: 124, g: 84, b: 46 }, { r: 92, g: 60, b: 32 }, 0.68, 0.12);
    renderIsoPrism(baseAnchorPxX, baseAnchorPxY - 20, 30, 15, 6, { r: 168, g: 122, b: 72 }, { r: 128, g: 90, b: 52 }, 0.65, 0.15);
  } else if (kind === 'dungeon_support') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 28, 14);
    renderIsoPrism(baseAnchorPxX - 14, baseAnchorPxY, 6, 3, 48, { r: 132, g: 92, b: 52 }, { r: 96, g: 64, b: 36 }, 0.72, 0.08);
    renderIsoPrism(baseAnchorPxX + 14, baseAnchorPxY, 6, 3, 48, { r: 132, g: 92, b: 52 }, { r: 96, g: 64, b: 36 }, 0.72, 0.08);
    renderIsoPrism(baseAnchorPxX, baseAnchorPxY - 48, 34, 8, 8, { r: 152, g: 108, b: 62 }, { r: 112, g: 78, b: 44 }, 0.68, 0.12);
  } else if (kind === 'dungeon_column') {
    renderSoftGroundAO(baseAnchorPxX, baseAnchorPxY, 34, 17);
    renderIsoPrism(baseAnchorPxX, baseAnchorPxY, 32, 16, 14, { r: 108, g: 112, b: 126 }, { r: 88, g: 92, b: 106 }, 0.5, 0.25);
    renderIsoPrism(baseAnchorPxX, baseAnchorPxY - 12, 22, 11, 68, { r: 122, g: 126, b: 140 }, { r: 96, g: 100, b: 114 }, 0.42, 0.32);
    renderIsoPrism(baseAnchorPxX, baseAnchorPxY - 78, 30, 15, 12, { r: 136, g: 140, b: 154 }, { r: 112, g: 116, b: 130 }, 0.38, 0.35);
  } else if (
    kind === 'runic_altar' ||
    kind === 'sarcophagus' ||
    kind === 'ranger_tent' ||
    kind === 'fallen_log' ||
    kind === 'exit_path' ||
    kind === 'slavic_cottage' ||
    kind === 'market_stall'
  ) {
    const stepDx = rotatedSizeX > 1 ? 32 : -32;
    const stepDy = 16;

    if (kind === 'slavic_cottage') {
      renderSoftGroundAO(baseAnchorPxX + stepDx * 0.5, baseAnchorPxY + stepDy * 0.5, 68, 34);
      // 1. Fieldstone foundation plinth (kamienna podmurówka)
      renderIsoPrism(
        baseAnchorPxX,
        baseAnchorPxY,
        48,
        24,
        12,
        { r: 108, g: 110, b: 114 },
        { r: 82, g: 84, b: 88 },
        0.72,
        0.08
      );
      renderIsoPrism(
        baseAnchorPxX + stepDx,
        baseAnchorPxY + stepDy,
        48,
        24,
        12,
        { r: 108, g: 110, b: 114 },
        { r: 82, g: 84, b: 88 },
        0.72,
        0.08
      );

      // 2. Timber log cabin walls (zrębowe ściany z bali z bielonymi spoinami)
      const wallTopCol = { r: 124, g: 84, b: 48 };
      const wallSideCol =
        variant % 2 === 1 ? { r: 214, g: 206, b: 188 } : { r: 112, g: 76, b: 44 };
      renderIsoPrism(
        baseAnchorPxX,
        baseAnchorPxY - 10,
        44,
        22,
        36,
        wallTopCol,
        wallSideCol,
        0.68,
        0.1,
        0.16
      );
      renderIsoPrism(
        baseAnchorPxX + stepDx,
        baseAnchorPxY + stepDy - 10,
        44,
        22,
        36,
        wallTopCol,
        wallSideCol,
        0.68,
        0.1,
        0.16
      );

      // 3. Carved oak door & warm glowing amber cottage window
      const midX = baseAnchorPxX + stepDx * 0.5;
      const midY = baseAnchorPxY + stepDy * 0.5;
      renderIsoPrism(
        midX - 10,
        midY - 6,
        10,
        5,
        24,
        { r: 92, g: 58, b: 32 },
        { r: 74, g: 46, b: 26 },
        0.6,
        0.2
      );
      // Glowing hearth window panes
      const winCol = isOpen ? { r: 255, g: 204, b: 84 } : { r: 72, g: 88, b: 104 };
      renderIsoPrism(
        midX + 14,
        midY - 14,
        9,
        5,
        11,
        winCol,
        winCol,
        0.15,
        0.88
      );

      // 4. Steep layered thatched straw roof (wysoka słomiana strzecha)
      const thatchTop = { r: 196, g: 158, b: 82 };
      const thatchSide = { r: 158, g: 124, b: 62 };
      renderIsoPrism(
        baseAnchorPxX,
        baseAnchorPxY - 42,
        50,
        25,
        16,
        thatchTop,
        thatchSide,
        0.84,
        0.04,
        0.22
      );
      renderIsoPrism(
        baseAnchorPxX + stepDx,
        baseAnchorPxY + stepDy - 42,
        50,
        25,
        16,
        thatchTop,
        thatchSide,
        0.84,
        0.04,
        0.22
      );
      renderIsoPrism(
        midX,
        midY - 54,
        42,
        20,
        16,
        { r: 208, g: 170, b: 92 },
        { r: 168, g: 132, b: 68 },
        0.82,
        0.05,
        0.24
      );
      // Roof ridge beam (kalenica) & Slavic crossed gable horns (śparogi) + stone chimney
      renderIsoPrism(
        midX,
        midY - 68,
        32,
        12,
        10,
        { r: 138, g: 98, b: 52 },
        { r: 102, g: 72, b: 38 },
        0.68,
        0.15
      );
      renderIsoPrism(
        midX - 14,
        midY - 72,
        8,
        4,
        14,
        { r: 118, g: 114, b: 110 },
        { r: 88, g: 84, b: 80 },
        0.7,
        0.12
      );
    } else if (kind === 'market_stall') {
      renderSoftGroundAO(baseAnchorPxX + stepDx * 0.5, baseAnchorPxY + stepDy * 0.5, 64, 30);
      const midX = baseAnchorPxX + stepDx * 0.5;
      const midY = baseAnchorPxY + stepDy * 0.5;

      // 1. Timber merchant counter (drewniana lada kramu)
      renderIsoPrism(
        baseAnchorPxX,
        baseAnchorPxY,
        42,
        21,
        22,
        { r: 156, g: 112, b: 64 },
        { r: 114, g: 78, b: 44 },
        0.62,
        0.14
      );
      renderIsoPrism(
        baseAnchorPxX + stepDx,
        baseAnchorPxY + stepDy,
        42,
        21,
        22,
        { r: 156, g: 112, b: 64 },
        { r: 114, g: 78, b: 44 },
        0.62,
        0.14
      );

      // 2. Trade goods displayed on counter (gliniane dzbany, kosze, bele sukna, koła sera)
      renderIsoPrism(
        baseAnchorPxX - 8,
        baseAnchorPxY - 22,
        10,
        5,
        11,
        { r: 194, g: 96, b: 58 },
        { r: 152, g: 72, b: 42 },
        0.45,
        0.22
      );
      renderIsoPrism(
        midX,
        midY - 22,
        12,
        6,
        9,
        { r: 232, g: 192, b: 78 },
        { r: 188, g: 148, b: 54 },
        0.5,
        0.3
      );
      renderIsoPrism(
        baseAnchorPxX + stepDx + 6,
        baseAnchorPxY + stepDy - 22,
        11,
        6,
        10,
        { r: 74, g: 138, b: 92 },
        { r: 52, g: 104, b: 68 },
        0.55,
        0.15
      );

      // 3. Corner timber support posts
      renderIsoPrism(
        baseAnchorPxX - 24,
        baseAnchorPxY - 18,
        4,
        2,
        36,
        { r: 118, g: 82, b: 46 },
        { r: 88, g: 60, b: 34 },
        0.7,
        0.1
      );
      renderIsoPrism(
        baseAnchorPxX + stepDx + 24,
        baseAnchorPxY + stepDy - 18,
        4,
        2,
        36,
        { r: 118, g: 82, b: 46 },
        { r: 88, g: 60, b: 34 },
        0.7,
        0.1
      );

      // 4. Striped linen bazaar awning (płócienny pasiak nad kramem)
      const awningPalette =
        variant % 3 === 0
          ? { top: { r: 186, g: 52, b: 48 }, side: { r: 228, g: 214, b: 184 } }
          : variant % 3 === 1
            ? { top: { r: 58, g: 134, b: 72 }, side: { r: 218, g: 178, b: 74 } }
            : { top: { r: 56, g: 108, b: 168 }, side: { r: 224, g: 208, b: 172 } };

      renderIsoPrism(
        baseAnchorPxX,
        baseAnchorPxY - 48,
        46,
        23,
        12,
        awningPalette.top,
        awningPalette.side,
        0.74,
        0.08
      );
      renderIsoPrism(
        baseAnchorPxX + stepDx,
        baseAnchorPxY + stepDy - 48,
        46,
        23,
        12,
        awningPalette.side,
        awningPalette.top,
        0.74,
        0.08
      );
    } else if (kind === 'ranger_tent') {
      renderSoftGroundAO(baseAnchorPxX + stepDx * 0.5, baseAnchorPxY + stepDy * 0.5, 62, 30);
      renderIsoPrism(
        baseAnchorPxX,
        baseAnchorPxY,
        46,
        23,
        44,
        { r: 158, g: 126, b: 86 },
        { r: 118, g: 92, b: 62 },
        0.74,
        0.1
      );
      renderIsoPrism(
        baseAnchorPxX + stepDx,
        baseAnchorPxY + stepDy,
        46,
        23,
        44,
        { r: 158, g: 126, b: 86 },
        { r: 118, g: 92, b: 62 },
        0.74,
        0.1
      );
      // Wooden ridge beam & crimson heraldic stripe
      renderIsoPrism(
        baseAnchorPxX + stepDx * 0.5,
        baseAnchorPxY + stepDy * 0.5 - 40,
        36,
        14,
        10,
        { r: 156, g: 44, b: 42 },
        { r: 118, g: 32, b: 32 },
        0.65,
        0.18
      );
    } else if (kind === 'fallen_log') {
      renderSoftGroundAO(baseAnchorPxX + stepDx * 0.5, baseAnchorPxY + stepDy * 0.5, 52, 24);
      renderIsoPrism(
        baseAnchorPxX,
        baseAnchorPxY,
        32,
        16,
        18,
        { r: 72, g: 98, b: 48 }, // Moss-covered top bark
        { r: 84, g: 56, b: 34 },
        0.82,
        0.05
      );
      renderIsoPrism(
        baseAnchorPxX + stepDx,
        baseAnchorPxY + stepDy,
        32,
        16,
        18,
        { r: 72, g: 98, b: 48 },
        { r: 84, g: 56, b: 34 },
        0.82,
        0.05
      );
    } else if (kind === 'exit_path') {
      renderSoftGroundAO(baseAnchorPxX + stepDx * 0.5, baseAnchorPxY + stepDy * 0.5, 68, 32);
      // Weathered mossy stone plinths for both gateposts
      renderIsoPrism(
        baseAnchorPxX - 24,
        baseAnchorPxY + 2,
        22,
        11,
        14,
        { r: 88, g: 92, b: 92 },
        { r: 58, g: 62, b: 64 },
        0.78,
        0.08
      );
      renderIsoPrism(
        baseAnchorPxX + stepDx + 20,
        baseAnchorPxY + stepDy + 2,
        22,
        11,
        14,
        { r: 88, g: 92, b: 92 },
        { r: 58, g: 62, b: 64 },
        0.78,
        0.08
      );
      // Dark weathered Slavic oak gateposts spanning the 2-tile exit
      renderIsoPrism(
        baseAnchorPxX - 24,
        baseAnchorPxY - 10,
        16,
        8,
        74,
        { r: 96, g: 70, b: 46 },
        { r: 64, g: 45, b: 28 },
        0.74,
        0.1
      );
      renderIsoPrism(
        baseAnchorPxX + stepDx + 20,
        baseAnchorPxY + stepDy - 10,
        16,
        8,
        74,
        { r: 96, g: 70, b: 46 },
        { r: 64, g: 45, b: 28 },
        0.74,
        0.1
      );
      // Dark oak arch crossbeam spanning the gate
      renderIsoPrism(
        baseAnchorPxX + stepDx * 0.5 - 2,
        baseAnchorPxY + stepDy * 0.5 - 66,
        72,
        18,
        14,
        { r: 108, g: 78, b: 50 },
        { r: 72, g: 50, b: 32 },
        0.7,
        0.12
      );
      // Shingled protective ridge on top of gate crossbeam
      renderIsoPrism(
        baseAnchorPxX + stepDx * 0.5 - 2,
        baseAnchorPxY + stepDy * 0.5 - 78,
        76,
        20,
        9,
        { r: 74, g: 56, b: 38 },
        { r: 48, g: 36, b: 24 },
        0.8,
        0.08
      );
      // Hanging antique-bronze road emblem plaque under the arch
      renderIsoPrism(
        baseAnchorPxX + stepDx * 0.5 - 2,
        baseAnchorPxY + stepDy * 0.5 - 52,
        28,
        8,
        12,
        { r: 162, g: 126, b: 64 },
        { r: 108, g: 82, b: 40 },
        0.54,
        0.28
      );
    } else {
      renderSoftGroundAO(baseAnchorPxX + stepDx * 0.5, baseAnchorPxY + stepDy * 0.5, 58, 28);
      const topCol =
        kind === 'runic_altar' ? { r: 88, g: 214, b: 245 } : { r: 152, g: 144, b: 124 };
      const sideCol =
        kind === 'runic_altar' ? { r: 64, g: 78, b: 104 } : { r: 108, g: 102, b: 90 };

      renderIsoPrism(
        baseAnchorPxX,
        baseAnchorPxY,
        44,
        22,
        36,
        topCol,
        sideCol,
        0.25,
        0.58
      );
      renderIsoPrism(
        baseAnchorPxX + stepDx,
        baseAnchorPxY + stepDy,
        44,
        22,
        36,
        topCol,
        sideCol,
        0.25,
        0.58
      );
    }
  }

  enhanceNormalsFromAlbedoRelief(albedoRGBA, normalMaterialRGBA, width, height, 2.1);

  const pair: SynthesizedPbrBufferPair = {
    width,
    height,
    anchorX,
    anchorY,
    albedoRGBA,
    normalMaterialRGBA
  };

  if (propCache.size >= MAX_PROCEDURAL_PROP_CACHE) {
    const oldest = propCache.keys().next().value;
    if (oldest !== undefined) propCache.delete(oldest);
  }
  propCache.set(key, pair);
  return pair;
}

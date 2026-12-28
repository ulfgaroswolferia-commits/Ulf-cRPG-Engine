import { determineActionCursor, getCursorCss } from '../ui/cursorManager';
import {
  getAmbientCrow3DSpec,
  registerAmbientCrow3DSpec,
  spawnPerchedCrowsForMap,
  updatePerchedCrows,
  type PerchedCrow
} from './ambientCrowSystem';
export { registerAmbientCrow3DSpec };
import {
  getAmbientFauna3DSpec,
  registerAmbientFauna3DSpec,
  spawnAmbientFaunaForMap,
  updateAmbientFauna,
  type AmbientFaunaEntity,
  type AmbientFaunaKind
} from './ambientFaunaSystem';
export { registerAmbientFauna3DSpec };
import {
  Application,
  Container,
  Filter,
  Graphics,
  Rectangle,
  Sprite,
  Text,
  TextStyle,
  Texture
} from 'pixi.js';
import {
  bakeCharacterBuffers,
  BakedCharacterBuffers,
  computeCharacterRecipeHash,
  generateRandomCharacterRecipe
} from '../assets/characterBakery';
import {
  clearGlionoxCaches,
  getOgaGroundMicroTuftPbr,
  preloadGlionoxForestAssets
} from '../assets/glionoxAtlas';
import {
  clearProceduralPropCache,
  clearProceduralTileCache,
  generatePropPbrBuffers,
  generateTilePbrBuffers,
  SynthesizedPbrBufferPair
} from '../assets/proceduralForge';
import {
  disposeDualPbrTexturePair,
  LruTextureCache
} from './textureCacheManager';
import {
  RenderNodePool,
  type PooledRenderableNode
} from './renderNodePool';
import {
  clearCustomActorSprites,
  mapIsoDirection8ToBlenderDir,
  registerCustomActorSprite,
  resolveActorSpriteOrientation,
  resolveCustomActorSprite,
  selectMap3DPreloadClips,
  type CustomActorSpriteSpec,
  type SpriteSheet3DClipRole,
  type SpriteSheet3DClipSpec
} from '../assets/customActorSpriteRegistry';
import {
  getCustomTerrainBuffer,
  getCustomTerrainPatchIndex,
  registerCustomTerrainTexture,
  resolveCustomTerrainTextureUrl,
  setCustomTerrainBuffer
} from '../assets/customTerrainRegistry';
import {
  clearTerrainTransitionCache,
  computeReachableTilesBfs,
  computeTileTransitions,
  generateTerrainTransitionPbr,
  getMicroFoliagePlacement,
  getWorldGroundColorMod,
  getWorldTileVariant,
  MicroFoliagePlacement,
  NeighborTileInfo,
  TerrainEdgeSlot,
  TerrainTransitionKind,
  TerrainTransitionOverlay
} from '../assets/terrainBlending';
import {
  DepthBox3D,
  shouldApplyWallCutaway,
  sortEntitiesTopological
} from '../core/depthSorter';
import {
  computeEdgePanState,
  EdgePanDirection,
  ELEVATION_STEP_PX,
  gridToScreen,
  pickGridTileAtScreen,
  TILE_HEIGHT,
  TILE_WIDTH
} from '../core/isoMath';
import {
  CameraRotation,
  Direction8,
  getRotatedDimensions,
  rotateDirection8,
  rotateFootprint,
  toRotatedContinuous,
  toRotatedGrid,
  toWorldGrid
} from '../core/mapRotation';
import { findPathAStar3D, PathStepNode } from '../core/pathfinding';
import { PropKind, TileTerrainType, WorldPropEntity } from '../core/worldMap';
import {
  type CombatAttackMode,
  computeAttackPreview,
  createDefaultProficiencies,
  EnemyDifficultyTier
} from '../rpg/combatSystem';
import { getMerchantSpecialty } from '../rpg/dialogueSystem';
import {
  ActorEntity,
  CrpgGameState,
  direction8ToVector,
  MERCHANT_ACTOR_IDS,
  resolveTravelSignpostDestination,
  type WeatherMode
} from '../rpg/gameLoop';
import {
  BIOME_COLOR_GRADES,
  type BiomeColorGrade,
  createAtmosphericPostFilter,
  evaluateDeferredPbrLightAtPoint,
  RenderBufferMode,
  resolveBiomeAtmosphereProfile,
  ScreenSpacePointLight,
  updateAtmosphericFilterUniforms
} from './deferredPipeline';
import {
  advanceGhostHpRatio,
  classifyCombatImpact,
  classifyFloatingCombatPopup,
  computeActorLocomotionPose,
  computeArcanePulseScale,
  computeAttackLungeTransform,
  computeDeathCollapsePose,
  computeDodgeGhostOffset,
  computeFearTrembleOffset,
  computeFloatingPopupStagger,
  computeFloatingTextMotion,
  computeHitRecoilTransform,
  computeHoverFloatTransform,
  computeIdleBreathingTransform,
  computeIdleSecondarySway,
  computePropReactionTransform,
  computeStopSettleTransform,
  computeTelegraphAnticipationPose,
  computeTurnPivotScaleX,
  computeWindSwaySkew,
  DEATH_COLLAPSE_DURATION_SEC,
  DODGE_ANIM_DURATION_SEC,
  formatActorCombatStatusStrip,
  isNpcNameCoveredBySpeechMarker,
  resolveActorMotionArchetype,
  resolveNonOverlappingLabelPosition,
  STOP_SETTLE_DURATION_SEC,
  TURN_PIVOT_DURATION_SEC,
  type ActorMotionArchetype,
  type LabelRect,
  type PropReactionKind
} from './sceneMotion';
import {
  ARTICULATED_FRAME_COUNT,
  IDLE_ALIVE_FRAME_COUNT,
  synthesizeArticulatedActorAtlas,
  synthesizeSpriteNormalMap
} from './painterlySpriteAnimator';

export type InspectorToolMode =
  | 'interact'
  | 'paint_terrain'
  | 'raise_elevation'
  | 'lower_elevation'
  | 'flatten_elevation'
  | 'place_prop'
  | 'remove_prop'
  | 'place_torch_light'
  | 'place_arcane_light'
  | 'remove_light'
  | 'spawn_npc'
  | 'spawn_enemy';

export type EditorPropOrientation = '1x1' | '2x1' | '1x2';

export interface PropVisualTransform {
  scaleX: number;
  scaleY: number;
  centerOnFootprint: boolean;
  offsetY: number;
  aoScale: number;
}

export type PropVisualTransformResolver = (
  prop: Pick<WorldPropEntity, 'kind' | 'sizeX' | 'sizeY' | 'heightZ'>
) => PropVisualTransform;

const IDENTITY_PROP_VISUAL_TRANSFORM: PropVisualTransform = {
  scaleX: 1,
  scaleY: 1,
  centerOnFootprint: false,
  offsetY: 0,
  aoScale: 1
};

let customPropVisualTransformResolver: PropVisualTransformResolver | null = null;

export function registerPropVisualTransform(resolver: PropVisualTransformResolver | null): void {
  customPropVisualTransformResolver = resolver;
}

export function resolvePropVisualTransform(
  prop: Pick<WorldPropEntity, 'kind' | 'sizeX' | 'sizeY' | 'heightZ'>
): PropVisualTransform {
  return customPropVisualTransformResolver
    ? customPropVisualTransformResolver(prop)
    : IDENTITY_PROP_VISUAL_TRANSFORM;
}

export const BLOCKING_MODAL_SELECTOR =
  '.character-backdrop, .credits-modal-backdrop, .dialogue-backdrop, .combat-confirm-backdrop, .combat-report-modal-backdrop, .item-details-backdrop, .ostrze-overlay, .ostrze-mobile-drawer-backdrop.is-open';

export {
  clearCustomActorSprites,
  registerCustomActorSprite,
  registerCustomTerrainTexture,
  resolveActorSpriteOrientation,
  resolveCustomActorSprite,
  resolveCustomTerrainTextureUrl,
  type CustomActorSpriteSpec
};

export interface CustomPropSpriteSpec {
  id?: string;
  idPrefix?: string;
  kind?: PropKind;
  /** Optional open/closed state filter (e.g. closed vs open chest). Undefined matches any state. */
  isOpen?: boolean;
  url: string;
  anchorX?: number;
  anchorY?: number;
  targetWidthPx?: number;
  keyOutWhiteBackground?: boolean;
  /** Deterministic horizontal mirror on odd prop variants (ideal for trees & cliffs). */
  allowMirrorX?: boolean;
}

const customPropSpriteRegistry: CustomPropSpriteSpec[] = [];
const customPropSpriteResolveCache = new Map<string, CustomPropSpriteSpec | null>();
const MAX_PROP_RESOLVE_CACHE = 512;

export function registerCustomPropSprite(spec: CustomPropSpriteSpec): void {
  const existingIdx = customPropSpriteRegistry.findIndex(
    (s) =>
      s.isOpen === spec.isOpen &&
      ((spec.id && s.id === spec.id) ||
        (spec.idPrefix && s.idPrefix === spec.idPrefix) ||
        (!spec.id && !spec.idPrefix && spec.kind && s.kind === spec.kind))
  );
  if (existingIdx >= 0) {
    customPropSpriteRegistry[existingIdx] = spec;
  } else {
    customPropSpriteRegistry.push(spec);
  }
  customPropSpriteResolveCache.clear();
}

export function clearCustomPropSprites(): void {
  customPropSpriteRegistry.length = 0;
  customPropSpriteResolveCache.clear();
}

/**
 * Removes solid white backgrounds (both border-connected and enclosed interior pockets)
 * from RGBA pixel buffers and defringes 1px white JPEG halos around dark outlines while
 * preserving warm/tinted bright highlights (e.g. candle flames, cream canvas, pale bark).
 */
export function keyOutWhiteBackgroundRgba(
  px: Uint8ClampedArray,
  width: number,
  height: number
): void {
  const total = width * height;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const isBgLike = (idx4: number): boolean => {
    const a = px[idx4 + 3];
    if (a < 20) return true;
    const r = px[idx4];
    const g = px[idx4 + 1];
    const b = px[idx4 + 2];
    const mn = r < g ? (r < b ? r : b) : g < b ? g : b;
    const mx = r > g ? (r > b ? r : b) : g > b ? g : b;
    return mn >= 216 && mx - mn <= 18;
  };

  const isPureWhiteSeed = (idx4: number): boolean => {
    const a = px[idx4 + 3];
    if (a < 20) return false;
    const r = px[idx4];
    const g = px[idx4 + 1];
    const b = px[idx4 + 2];
    const mn = r < g ? (r < b ? r : b) : g < b ? g : b;
    const mx = r > g ? (r > b ? r : b) : g > b ? g : b;
    return mn >= 222 && mx - mn <= 15;
  };

  const pushIfBg = (x: number, y: number): void => {
    const p = y * width + x;
    if (visited[p]) return;
    if (isBgLike(p * 4)) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };

  const drainQueue = (): void => {
    while (head < tail) {
      const p = queue[head++];
      px[p * 4 + 3] = 0;
      const x = p % width;
      const y = (p - x) / width;
      if (x > 0) pushIfBg(x - 1, y);
      if (x < width - 1) pushIfBg(x + 1, y);
      if (y > 0) pushIfBg(x, y - 1);
      if (y < height - 1) pushIfBg(x, y + 1);
    }
  };

  // Pass 1: Border-connected white background flood-fill
  for (let x = 0; x < width; x++) {
    pushIfBg(x, 0);
    pushIfBg(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    pushIfBg(0, y);
    pushIfBg(width - 1, y);
  }
  drainQueue();

  // Pass 2: Enclosed pure-white background pockets (e.g. between rafters, wheel spokes, branches)
  for (let p = 0; p < total; p++) {
    if (visited[p]) continue;
    if (isPureWhiteSeed(p * 4)) {
      visited[p] = 1;
      queue[tail++] = p;
      drainQueue();
    }
  }

  // Pass 3: Soft 1px white-halo defringing on silhouette edges adjacent to keyed-out background
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (visited[p]) continue;
      const touchesBg =
        (x > 0 && visited[p - 1] === 1) ||
        (x < width - 1 && visited[p + 1] === 1) ||
        (y > 0 && visited[p - width] === 1) ||
        (y < height - 1 && visited[p + width] === 1);
      if (!touchesBg) continue;

      const i4 = p * 4;
      const r = px[i4];
      const g = px[i4 + 1];
      const b = px[i4 + 2];
      const mn = r < g ? (r < b ? r : b) : g < b ? g : b;
      const mx = r > g ? (r > b ? r : b) : g > b ? g : b;
      if (mn >= 115 && mx - mn <= 32) {
        const lum = r * 0.299 + g * 0.587 + b * 0.114;
        const alpha = Math.max(0, Math.min(1, (232 - lum) / 117));
        if (alpha <= 0.06) {
          px[i4 + 3] = 0;
        } else {
          px[i4] = Math.max(0, Math.min(255, Math.round((r - 255 * (1 - alpha)) / alpha)));
          px[i4 + 1] = Math.max(0, Math.min(255, Math.round((g - 255 * (1 - alpha)) / alpha)));
          px[i4 + 2] = Math.max(0, Math.min(255, Math.round((b - 255 * (1 - alpha)) / alpha)));
          px[i4 + 3] = Math.round(px[i4 + 3] * alpha);
        }
      }
    }
  }
}

export function resolveCustomPropSprite(prop: {
  id?: string;
  kind: PropKind;
  isOpen?: boolean;
}): CustomPropSpriteSpec | null {
  const cacheKey = `${prop.id ?? ''}|${prop.kind}|${prop.isOpen === undefined ? '' : prop.isOpen ? '1' : '0'}`;
  const cached = customPropSpriteResolveCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const stateMatches = (s: CustomPropSpriteSpec): boolean =>
    s.isOpen === undefined || prop.isOpen === undefined ? s.isOpen === undefined : s.isOpen === prop.isOpen;
  const pickBest = (predicate: (s: CustomPropSpriteSpec) => boolean): CustomPropSpriteSpec | null => {
    if (prop.isOpen !== undefined) {
      const exactState = customPropSpriteRegistry.find(
        (s) => predicate(s) && s.isOpen === prop.isOpen
      );
      if (exactState) return exactState;
    }
    const anyState = customPropSpriteRegistry.find((s) => predicate(s) && stateMatches(s));
    if (anyState) return anyState;
    return customPropSpriteRegistry.find((s) => predicate(s) && s.isOpen === false) ?? null;
  };

  let resolved: CustomPropSpriteSpec | null = null;
  if (prop.id) {
    resolved =
      pickBest((s) => s.id === prop.id) ??
      pickBest((s) => Boolean(s.idPrefix && prop.id!.startsWith(s.idPrefix)));
  }
  if (!resolved) {
    resolved = pickBest((s) => !s.id && !s.idPrefix && s.kind === prop.kind);
  }

  if (customPropSpriteResolveCache.size >= MAX_PROP_RESOLVE_CACHE) {
    customPropSpriteResolveCache.clear();
  }
  customPropSpriteResolveCache.set(cacheKey, resolved);
  return resolved;
}

interface DualPbrTexturePair {
  albedo: Texture;
  normalMat: Texture;
  anchorX: number;
  anchorY: number;
  allowMirrorX?: boolean;
}

interface CharacterDualFrameTextures {
  recipeHash: string;
  albedoFrames: Texture[][]; // [dir 0..7][frame 0..3]
  normalFrames: Texture[][];
  portraitDataUrl: string;
  bakeDurationMs: number;
  /** Render scale normalization relative to canonical 64px frame width (0.5 for 128px HD sprites). */
  baseScale: number;
  /** Normalized vertical foot anchor matching baked sprite headroom. */
  anchorY: number;
}

export type AmbientTimeOfDay = 'swit' | 'dzien' | 'zmierzch' | 'noc';

/**
 * Computes grid tiles threatened by a telegraphed enemy combat intent so the 2.5D
 * battlefield can render pulsing crimson-amber danger zones before the enemy strikes.
 */
export interface TelegraphVisualStyle {
  fillColor: number;
  strokeColor: number;
  ringColor: number;
}

/**
 * Resolves elemental/tactical color palette for boss telegraph ground danger zones.
 */
export function getTelegraphVisualStyle(intent: string): TelegraphVisualStyle {
  if (intent === 'bog_surge') {
    return { fillColor: 0x16a34a, strokeColor: 0x84cc16, ringColor: 0x4ade80 };
  }
  if (intent === 'astral_rift' || intent === 'terror_howl') {
    return { fillColor: 0x7c3aed, strokeColor: 0x38bdf8, ringColor: 0xa855f7 };
  }
  if (intent === 'rally_order') {
    return { fillColor: 0xd97706, strokeColor: 0xfde047, ringColor: 0xf59e0b };
  }
  return { fillColor: 0xdc2626, strokeColor: 0xf59e0b, ringColor: 0xff3b30 };
}

/**
 * Returns true if the attacking actor uses a black-powder firearm (musket, arquebus, pistol)
 * rather than a bow/crossbow, triggering muzzle flash + black-powder smoke + tracer VFX.
 */
export function isFirearmAttacker(attacker: {
  id?: string;
  name?: string;
  mainHand?: string | null;
}): boolean {
  const text = `${attacker.id ?? ''} ${attacker.name ?? ''} ${attacker.mainHand ?? ''}`.toLowerCase();
  return /muszkiet|rusznic|pistolet|garlacz|garłacz|arkebuz|strzelec|setnik_hauk|hauk|firearm|musket/.test(
    text
  );
}

export type CombatShockwaveKind = 'synergy' | 'guard_break' | 'execution';

export interface CombatShockwavePalette {
  ringColor: number;
  innerColor: number;
  particleColors: readonly number[];
  maxRadiusPx: number;
  durationSec: number;
}

export function getCombatShockwavePalette(kind: CombatShockwaveKind): CombatShockwavePalette {
  if (kind === 'guard_break') {
    return {
      ringColor: 0x38bdf8,
      innerColor: 0xe0f2fe,
      particleColors: [0x7dd3fc, 0x38bdf8, 0xe2e8f0],
      maxRadiusPx: 50,
      durationSec: 0.38
    };
  }
  if (kind === 'execution') {
    return {
      ringColor: 0xef4444,
      innerColor: 0xfca5a5,
      particleColors: [0xef4444, 0xf97316, 0xfef08a],
      maxRadiusPx: 64,
      durationSec: 0.48
    };
  }
  return {
    ringColor: 0xf59e0b,
    innerColor: 0xfef08a,
    particleColors: [0xfde047, 0xf59e0b, 0xfffbeb],
    maxRadiusPx: 54,
    durationSec: 0.42
  };
}

export function getTelegraphThreatTiles(
  originX: number,
  originY: number,
  intent: string,
  mapW: number,
  mapH: number
): Array<{ x: number; y: number }> {
  const tiles: Array<{ x: number; y: number }> = [];
  const radius =
    intent === 'predator_leap'
      ? 3
      : intent === 'terror_howl' || intent === 'bog_surge' || intent === 'astral_rift'
        ? 2
        : 1;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx === 0 && dy === 0) continue;
      if (radius >= 2 && Math.abs(dx) + Math.abs(dy) > radius) continue;
      const nx = originX + dx;
      const ny = originY + dy;
      if (nx >= 0 && nx < mapW && ny >= 0 && ny < mapH) {
        tiles.push({ x: nx, y: ny });
      }
    }
  }
  return tiles;
}

/**
 * Classifies whether a WorldMap is an outdoor environment (grass/dirt/mud/water or trees)
 * vs an indoor/underground dungeon/crypt, so ambient leaves, fireflies, and dawn mist
 * never appear inside mines or crypts.
 */
const EXPLICIT_OUTDOOR_MAP_HINTS = [
  'wir_lysa_skala',
  'wir na łysej skale',
  'przystan_jarnowo',
  'przystań jarnowo',
  'stocznia',
  'wrakowisko',
  'wraki floty',
  'rafy wraków',
  'plac_wiece',
  'brama_wschodnia',
  'ulfgrod',
  'oboz_',
  'obóz '
];

const OUTDOOR_STRUCTURE_PROPS: ReadonlySet<PropKind> = new Set<PropKind>([
  'ancient_oak',
  'pine_tree',
  'dead_tree',
  'slavic_cottage',
  'watchtower',
  'ranger_tent',
  'market_stall',
  'slavic_well',
  'travel_signpost'
]);

export function clampCameraOffsetToMapBounds(
  cameraOffsetX: number,
  cameraOffsetY: number,
  mapWidth: number,
  mapHeight: number,
  maxElevation: number,
  rotation: CameraRotation,
  zoom: number,
  viewportW: number,
  viewportH: number
): { x: number; y: number } {
  const { width: rotW, height: rotH } = getRotatedDimensions(mapWidth, mapHeight, rotation);
  const top = gridToScreen(0, 0, maxElevation);
  const bottom = gridToScreen(rotW, rotH, 0);
  const left = gridToScreen(0, rotH, 0);
  const right = gridToScreen(rotW, 0, 0);

  const safeZoom = Math.max(0.25, zoom);
  const padX = Math.max(220, viewportW * 0.22);
  const padY = Math.max(180, viewportH * 0.22);

  const minOffsetX = viewportW * 0.5 - (right.x * safeZoom + padX);
  const maxOffsetX = viewportW * 0.5 - (left.x * safeZoom - padX);
  const minOffsetY = viewportH * 0.5 - (bottom.y * safeZoom + padY);
  const maxOffsetY = viewportH * 0.5 - (top.y * safeZoom - padY);

  const clampedX =
    minOffsetX <= maxOffsetX
      ? Math.max(minOffsetX, Math.min(maxOffsetX, cameraOffsetX))
      : (minOffsetX + maxOffsetX) * 0.5;
  const clampedY =
    minOffsetY <= maxOffsetY
      ? Math.max(minOffsetY, Math.min(maxOffsetY, cameraOffsetY))
      : (minOffsetY + maxOffsetY) * 0.5;

  return { x: clampedX, y: clampedY };
}

export function isOutdoorMap(map: {
  id?: string;
  name?: string;
  width: number;
  height: number;
  tiles: { terrain: TileTerrainType }[][];
  props: { kind: PropKind }[];
}): boolean {
  const idAndName = `${map.id ?? ''} ${map.name ?? ''}`.toLowerCase();
  if (idAndName.trim() && EXPLICIT_OUTDOOR_MAP_HINTS.some((hint) => idAndName.includes(hint))) {
    return true;
  }
  if (map.props.some((p) => OUTDOOR_STRUCTURE_PROPS.has(p.kind))) {
    return true;
  }
  let outdoorCount = 0;
  let totalCount = 0;
  for (let y = 0; y < map.height; y++) {
    const row = map.tiles[y];
    if (!row) continue;
    for (let x = 0; x < map.width; x++) {
      const tile = row[x];
      if (!tile) continue;
      totalCount++;
      if (
        tile.terrain === 'forest_grass' ||
        tile.terrain === 'dirt_path' ||
        tile.terrain === 'forest_soil' ||
        tile.terrain === 'abyss_water' ||
        tile.terrain === 'ash_glass' ||
        tile.terrain === 'crater_metal' ||
        tile.terrain === 'war_mud' ||
        tile.terrain === 'scorched_earth' ||
        tile.terrain === 'capital_cobble' ||
        tile.terrain === 'coastal_sand' ||
        tile.terrain === 'black_glass'
      ) {
        outdoorCount++;
      }
    }
  }
  return totalCount > 0 && outdoorCount / totalCount >= 0.2;
}

const TALL_OCCLUDABLE_PROP_KINDS: ReadonlySet<PropKind> = new Set<PropKind>([
  'wall_block',
  'pillar',
  'pine_tree',
  'ancient_oak',
  'dead_tree',
  'ranger_tent',
  'slavic_cottage',
  'market_stall',
  'slavic_shrine',
  'slavic_well',
  'watchtower',
  'rock_cliff',
  'dungeon_support',
  'dungeon_column',
  'school_banner'
]);

/**
 * Returns true if the prop kind is tall enough to meaningfully occlude an actor behind it
 * (trees, buildings, gates, towers, pillars, cliffs, wagons, tents).
 */
export function isTallOccludablePropKind(kind: PropKind): boolean {
  return TALL_OCCLUDABLE_PROP_KINDS.has(kind);
}

/**
 * Returns true if the prop emits soft hearth/chimney smoke or steam
 * (cottages, taverns, smithies, lit campfires, and Act III–V industrial/smoldering landmarks).
 */
export function isSmokeEmittingProp(prop: { id?: string; kind: PropKind; isOpen?: boolean }): boolean {
  if (prop.kind === 'slavic_cottage') return true;
  if (prop.kind === 'campfire') return prop.isOpen !== false;
  if (prop.id && /^(kuz_kowadlo|rl_kadlub|obs_altar_kuznia|wr_szpital)$/i.test(prop.id)) {
    return true;
  }
  return false;
}

/**
 * Returns true for water terrains that should receive animated surface ripples,
 * shoreline foam, and warm light reflections.
 */
export function isAnimatedWaterTerrain(terrain: TileTerrainType | undefined): boolean {
  return terrain === 'abyss_water' || terrain === 'sewer_water';
}

/**
 * Returns true when walking over this terrain leaves subtle fading footprints
 * (mud, sand, ash/glass dust, scorched earth, forest soil, or rain-soaked dirt/grass).
 */
export function isSoftFootprintTerrain(
  terrain: TileTerrainType | undefined,
  weather: WeatherMode
): boolean {
  if (!terrain) return false;
  if (
    terrain === 'war_mud' ||
    terrain === 'coastal_sand' ||
    terrain === 'ash_glass' ||
    terrain === 'scorched_earth' ||
    terrain === 'forest_soil'
  ) {
    return true;
  }
  if (weather === 'rain' && (terrain === 'dirt_path' || terrain === 'forest_grass')) {
    return true;
  }
  return false;
}

/**
 * Returns true when gliding dark ravens/birds should cross outdoor skies (dawn/day/dusk, non-stormy).
 */
export function shouldSpawnAmbientRavens(
  isOutdoor: boolean,
  timeOfDay: AmbientTimeOfDay,
  weather: WeatherMode
): boolean {
  if (!isOutdoor) return false;
  if (timeOfDay === 'noc') return false;
  return weather !== 'rain' && weather !== 'spark_storm';
}

/**
 * Returns true when nocturnal moths should flutter around lit campfires, torches, and lanterns.
 */
export function shouldSpawnNocturnalMoths(
  timeOfDay: AmbientTimeOfDay,
  weather: WeatherMode
): boolean {
  if (weather === 'rain') return false;
  return timeOfDay === 'noc' || timeOfDay === 'zmierzch';
}

export interface CombatTargetLineVisual {
  tone: 'clear' | 'warning' | 'blocked';
  color: number;
  label: string;
}

export interface CombatMoveTilePreview {
  apCost: number;
  remainingAp: number;
  canAffordMove: boolean;
  canAttackAfterMove: boolean;
  reachableEnemyIds: string[];
  contextIcons: string[];
  summaryLabel: string;
  tone: 'attack_ok' | 'move_only' | 'cannot_afford';
}

export interface CombatEnemyHoverPreview {
  inRange: boolean;
  canAfford: boolean;
  approachTile: { x: number; y: number } | null;
  canApproachAndAttack: boolean;
  badgeText: string;
  tone: 'ready' | 'approach_attack' | 'approach_only' | 'blocked';
}

export type CombatHudActionPreview =
  | {
      kind: 'attack_mode';
      mode: CombatAttackMode;
      targetId: string;
    }
  | {
      kind: 'maneuver';
      targetId: string;
      label: string;
      apCost: number;
      inRange: boolean;
      canUse: boolean;
      secondaryTargetId?: string | null;
      knockbackTile?: { x: number; y: number } | null;
      badgeText: string;
    }
  | {
      kind: 'barrel';
      barrelId: string;
      barrelX: number;
      barrelY: number;
      radiusTiles: number;
      affectedEnemyIds: string[];
      affectedAllyIds: string[];
      playerAffected: boolean;
    };

/**
 * Pure tactical targeting line classification for 2.5D combat hover preview.
 */
export function classifyCombatTargetLine(params: {
  inRange: boolean;
  hasEnoughAp: boolean;
  hasCover: boolean;
  isRanged: boolean;
  flankingActive: boolean;
}): CombatTargetLineVisual {
  if (!params.inRange) {
    return { tone: 'blocked', color: 0xff453a, label: 'Poza zasięgiem' };
  }
  if (!params.hasEnoughAp) {
    return { tone: 'blocked', color: 0xff453a, label: 'Za mało PA' };
  }
  if (params.isRanged && params.hasCover) {
    return { tone: 'warning', color: 0xf59e0b, label: 'Osłona (-20%)' };
  }
  if (params.flankingActive) {
    return { tone: 'clear', color: 0xfacc15, label: 'Flanka (+15%)' };
  }
  return { tone: 'clear', color: 0x34d399, label: 'Czysty zasięg' };
}

const ALT_HIGHLIGHT_PROP_KINDS: ReadonlySet<PropKind> = new Set<PropKind>([
  'chest',
  'ground_loot',
  'slavic_well',
  'slavic_shrine',
  'runic_altar',
  'sarcophagus',
  'door',
  'market_stall',
  'wildflower_patch',
  'berry_bush',
  'training_dummy',
  'arcane_crystal',
  'travel_signpost',
  'campfire',
  'exit_path'
]);

/**
 * Returns true if the prop should be highlighted with a golden ground halo and label
 * when the player holds [Alt] (classic Baldur's Gate / Pillars of Eternity ergonomics).
 */
export function isPropHighlightableOnAlt(prop: {
  interactive?: boolean;
  kind: PropKind;
  isOpen?: boolean;
}): boolean {
  if (prop.kind === 'ground_loot' && prop.isOpen) return false;
  return Boolean(prop.interactive) || ALT_HIGHLIGHT_PROP_KINDS.has(prop.kind);
}

/**
 * Screen-space occlusion check: returns true only when a prop is drawn in front of the actor
 * (propOrderIndex > actorOrderIndex in topological DAG order) AND its sprite bounds overlap
 * the actor's vertical body silhouette.
 */
export function doesPropSpriteOccludeActor(
  propRect: { left: number; right: number; top: number; bottom: number },
  actorScreen: { x: number; y: number },
  propOrderIndex: number,
  actorOrderIndex: number
): boolean {
  if (propOrderIndex <= actorOrderIndex) return false;
  const actorLeft = actorScreen.x - 16;
  const actorRight = actorScreen.x + 16;
  const actorTop = actorScreen.y - 68;
  const actorBottom = actorScreen.y - 6;
  return (
    propRect.left < actorRight &&
    propRect.right > actorLeft &&
    propRect.top < actorBottom &&
    propRect.bottom > actorTop
  );
}

/**
 * Smooth frame-rate independent alpha transition for tall-prop occlusion fade.
 */
export function stepOcclusionAlpha(
  currentAlpha: number,
  occluded: boolean,
  dt: number,
  occludedAlpha = 0.36
): number {
  const target = occluded ? occludedAlpha : 1.0;
  if (Math.abs(target - currentAlpha) < 0.005) return target;
  const lerp = 1.0 - Math.exp(-10.0 * Math.max(0.001, dt));
  return currentAlpha + (target - currentAlpha) * lerp;
}

/**
 * Returns true if a screen-space point falls outside the comfortable central deadzone
 * of the viewport (used to decide whether combat camera should pan toward an active enemy).
 */
export function isScreenPointOutsideCameraDeadzone(
  screenX: number,
  screenY: number,
  viewportW: number,
  viewportH: number
): boolean {
  const cx = viewportW * 0.5;
  const cy = viewportH * 0.53;
  return Math.abs(screenX - cx) > viewportW * 0.28 || Math.abs(screenY - cy) > viewportH * 0.25;
}

export type CombatAttackVfxKind = 'slash' | 'thrust' | 'claw' | 'projectile';
export type GroundDecalKind = 'blood' | 'ichor' | 'ash' | 'footprint' | 'scorch' | 'glass_crack';

/**
 * Determines the weapon/creature attack VFX style from attacker equipment, creature type, and distance.
 */
export function resolveCombatAttackVfxKind(
  attacker: { id?: string; name?: string; mainHand?: string | null; x: number; y: number },
  target: { x: number; y: number }
): CombatAttackVfxKind {
  const weapon = (attacker.mainHand ?? '').toLowerCase();
  const dist = Math.hypot(target.x - attacker.x, target.y - attacker.y);
  if (/bow|kusza|luk|łuk|sling/.test(weapon) || dist > 1.85) {
    return 'projectile';
  }
  if (/staff|spear|wloczn|włóczn|pike|halberd/.test(weapon)) {
    return 'thrust';
  }
  const identity = `${attacker.id ?? ''} ${attacker.name ?? ''}`.toLowerCase();
  if (/wilk|basior|pies|ogar|dzik|odyniec|zmija|żmij|utopiec|skrzat|biesek/.test(identity)) {
    return 'claw';
  }
  return 'slash';
}

/**
 * Selects grounded dark-Slavic battle decal type for an actor (blood, swamp ichor, spectral ash,
 * or shattered star-glass for Act III/VI astral constructs).
 */
export function resolveActorDecalKind(actor: { id?: string; name?: string }): GroundDecalKind {
  const identity = `${actor.id ?? ''} ${actor.name ?? ''}`.toLowerCase();
  if (/pełnomocnik|pelnomocnik|strażnik.*szkł|straznik.*szkl|sługa wiru|sluga wiru|kustosz|szeptacz|istot/.test(identity)) {
    return 'glass_crack';
  }
  if (/upior|upiór|zmora|zjawa|widmo|blednik|błędnik|ognik/.test(identity)) {
    return 'ash';
  }
  if (/utopiec|topielec|wodnik|zmija|żmij/.test(identity)) {
    return 'ichor';
  }
  return 'blood';
}

/**
 * Computes screen-space position and tangent angle along a subtle ballistic arrow arc.
 */
export function computeProjectileArcPoint(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  progress: number,
  arcHeightPx = 18
): { x: number; y: number; angle: number } {
  const t = Math.max(0, Math.min(1, progress));
  const x = startX + (endX - startX) * t;
  const linearY = startY + (endY - startY) * t;
  const y = linearY - 4 * arcHeightPx * t * (1 - t);
  const dx = endX - startX;
  const dy = (endY - startY) - 4 * arcHeightPx * (1 - 2 * t);
  return { x, y, angle: Math.atan2(dy, dx) };
}

/**
 * Pure mapping from active weather, indoor/outdoor biome, swamp presence, and ambient light
 * to atmospheric post-filter uniforms (mist density, drifting cloud shadows, god-rays, flashes).
 */
export function computeAtmosphericShaderParams(opts: {
  weather: WeatherMode;
  isOutdoor: boolean;
  isSwamp: boolean;
  ambient: number;
  lightningFlash: number;
}): {
  mistDensity: number;
  cloudShadowStrength: number;
  godRayStrength: number;
  lightningFlash: number;
  lightningWarm: number;
} {
  if (!opts.isOutdoor) {
    return {
      mistDensity: 0.03,
      cloudShadowStrength: 0.0,
      godRayStrength: 0.0,
      lightningFlash: 0.0,
      lightningWarm: 0.0
    };
  }
  const mistBase = opts.isSwamp ? 0.068 : 0.035;
  const mistDensity =
    opts.weather === 'fog'
      ? Math.max(0.095, mistBase + 0.035)
      : opts.weather === 'rain'
        ? Math.max(0.058, mistBase + 0.015)
        : mistBase;
  const isDayOrDawn = opts.ambient >= 0.48;
  const cloudShadowStrength =
    opts.weather === 'clear' && isDayOrDawn ? 0.07 : opts.weather === 'fog' && isDayOrDawn ? 0.035 : 0.0;
  const godRayStrength =
    opts.weather === 'clear' && opts.ambient >= 0.52 ? 0.055 : 0.0;
  const lightningFlash =
    opts.weather === 'rain' || opts.weather === 'spark_storm'
      ? Math.max(0, Math.min(0.18, opts.lightningFlash))
      : 0.0;
  const lightningWarm = opts.weather === 'spark_storm' ? 1.0 : 0.0;
  return {
    mistDensity,
    cloudShadowStrength,
    godRayStrength,
    lightningFlash,
    lightningWarm
  };
}

interface FloatingParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  color: number;
  size: number;
  kind?: 'ember' | 'mote' | 'leaf' | 'firefly' | 'mist' | 'dust' | 'smoke' | 'moth' | 'blood' | 'blood_mist' | 'feather' | 'snow';
  phase?: number;
  groundZ?: number;
  rot?: number;
  rotSpeed?: number;
  screenDx?: number;
  variant?: number;
}

interface AmbientBird {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  wingPhase: number;
  wingSpeed: number;
  scale: number;
  life: number;
  maxLife: number;
}

interface SlashArcVfx {
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  life: number;
  maxLife: number;
  color: number;
  widthScale?: number;
  style?: 'slash' | 'thrust' | 'claw';
}

interface ProjectileVfx {
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  life: number;
  flightDuration: number;
  stickDuration: number;
  color: number;
  stuckAngle?: number;
  isFirearm?: boolean;
}

interface CombatShockwaveVfx {
  x: number;
  y: number;
  z: number;
  life: number;
  maxLife: number;
  kind: CombatShockwaveKind;
}

interface GroundDecalVfx {
  x: number;
  y: number;
  z: number;
  kind: GroundDecalKind;
  radius: number;
  alpha: number;
  seed: number;
  life?: number;
  maxLife?: number;
}

interface ShockwaveRingVfx {
  x: number;
  y: number;
  z: number;
  life: number;
  maxLife: number;
  maxRadius: number;
  color: number;
}

function rgbaBufferToTexture(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const imgData = new ImageData(new Uint8ClampedArray(rgba), width, height);
    ctx.putImageData(imgData, 0, 0);
  }
  const tex = Texture.from(canvas);
  tex.source.scaleMode = 'linear';
  return tex;
}

/**
 * Per-frame display-object pool. The scene is redrawn every ticker frame, so instead of
 * allocating (and leaking) thousands of Sprites / Graphics / Text objects per second we
 * recycle them. Text objects are cached by (style + content) because re-rasterizing text
 * into a canvas and uploading it to the GPU every frame is the most expensive operation.
 */
class FrameDisplayPool {
  private readonly sprites: Sprite[] = [];
  private spriteCursor = 0;
  private readonly graphicsList: Graphics[] = [];
  private graphicsCursor = 0;
  private readonly texts = new Map<string, { text: Text; lastUsedFrame: number }>();
  private readonly textOccurrences = new Map<string, number>();
  private readonly styles = new Map<string, TextStyle>();
  private frame = 0;

  public beginFrame(): void {
    this.frame++;
    this.spriteCursor = 0;
    this.graphicsCursor = 0;
    this.textOccurrences.clear();
  }

  public sprite(texture: Texture): Sprite {
    let sp = this.sprites[this.spriteCursor];
    if (!sp) {
      sp = new Sprite(texture);
      this.sprites.push(sp);
    } else if (sp.texture !== texture) {
      sp.texture = texture;
    }
    this.spriteCursor++;
    sp.alpha = 1;
    sp.tint = 0xffffff;
    sp.scale.set(1, 1);
    sp.skew.set(0, 0);
    sp.rotation = 0;
    sp.anchor.set(0, 0);
    sp.blendMode = 'normal';
    sp.visible = true;
    return sp;
  }

  public graphics(): Graphics {
    let g = this.graphicsList[this.graphicsCursor];
    if (!g) {
      g = new Graphics();
      this.graphicsList.push(g);
    } else {
      g.clear();
    }
    this.graphicsCursor++;
    g.alpha = 1;
    g.position.set(0, 0);
    g.scale.set(1, 1);
    g.rotation = 0;
    g.zIndex = 0;
    g.visible = true;
    return g;
  }

  public text(
    content: string,
    styleKey: string,
    styleFactory: () => ConstructorParameters<typeof TextStyle>[0]
  ): Text {
    const baseKey = `${styleKey}\u0000${content}`;
    const occurrence = this.textOccurrences.get(baseKey) ?? 0;
    this.textOccurrences.set(baseKey, occurrence + 1);
    const key = `${baseKey}\u0000${occurrence}`;

    let entry = this.texts.get(key);
    if (!entry) {
      let style = this.styles.get(styleKey);
      if (!style) {
        style = new TextStyle(styleFactory());
        this.styles.set(styleKey, style);
      }
      entry = { text: new Text({ text: content, style }), lastUsedFrame: this.frame };
      this.texts.set(key, entry);
    }
    entry.lastUsedFrame = this.frame;
    entry.text.alpha = 1;
    entry.text.scale.set(1, 1);
    entry.text.zIndex = 0;
    return entry.text;
  }

  /** Releases GPU resources of objects that have not been used for a while. */
  public endFrame(): void {
    if (this.frame % 60 !== 0) return;
    for (const [key, entry] of this.texts) {
      if (this.frame - entry.lastUsedFrame > 120) {
        entry.text.destroy({ texture: true, textureSource: true });
        this.texts.delete(key);
      }
    }
    const keepSprites = Math.max(256, this.spriteCursor * 2);
    while (this.sprites.length > keepSprites) {
      this.sprites.pop()?.destroy();
    }
    const keepGraphics = Math.max(64, this.graphicsCursor * 2);
    while (this.graphicsList.length > keepGraphics) {
      this.graphicsList.pop()?.destroy();
    }
  }

  public destroy(): void {
    for (const sp of this.sprites) {
      if (!sp.destroyed) sp.destroy();
    }
    this.sprites.length = 0;
    for (const g of this.graphicsList) {
      if (!g.destroyed) g.destroy();
    }
    this.graphicsList.length = 0;
    for (const entry of this.texts.values()) {
      if (!entry.text.destroyed) {
        entry.text.destroy({ texture: true, textureSource: true });
      }
    }
    this.texts.clear();
    this.textOccurrences.clear();
    this.styles.clear();
  }
}

export class IsoSceneView {
  public readonly app: Application;
  public readonly game: CrpgGameState;
  public rotation: CameraRotation = 0;
  private _bufferMode: RenderBufferMode = 'final_pbr';
  public get bufferMode(): RenderBufferMode {
    return this._bufferMode;
  }
  public set bufferMode(mode: RenderBufferMode) {
    if (this._bufferMode === mode) return;
    this._bufferMode = mode;
    if (mode === 'normal_map') {
      this.invalidateAliasedNormalTextures();
    }
  }
  public activeTool: InspectorToolMode = 'interact';
  public editorTerrainType: TileTerrainType = 'forest_grass';
  public editorTerrainWalkable = true;
  public editorBrushSize: 1 | 3 = 1;
  public editorTargetElevation = 0;
  public editorPropKind: PropKind = 'pine_tree';
  public editorPropVariant = 0;
  public editorRandomizeVariant = true;
  public editorPropOrientation: EditorPropOrientation = '1x1';
  public editorEnemyDifficulty: EnemyDifficultyTier = 'normal';
  public zoom = 1.0;
  public organicTerrainBlending = true;
  public showGridInExploration = false;
  public cameraOffsetX = 0;
  public cameraOffsetY = 140;
  public edgePanEnabled = true;
  public edgePanMarginPx = 24;
  public edgePanSpeed = 580;
  public activeEdgeDirection: EdgePanDirection | null = null;
  public forcedEdgeDirection: EdgePanDirection | null = null;
  public targetZoom = 1.0;
  private zoomAnchorX: number | null = null;
  private zoomAnchorY: number | null = null;
  private dialogueFocusActorId: string | null = null;
  private preDialogueZoom: number | null = null;
  private combatFocusActorId: string | null = null;
  private combatZoomPunchBase: number | null = null;
  private combatZoomPunchRestoreTimer = 0;
  private lastFrameDt = 1 / 60;
  private readonly propOcclusionAlpha = new Map<string, number>();
  private frameOcclusionTargets: Array<{ x: number; y: number; orderIndex: number }> = [];
  private cameraVelX = 0;
  private cameraVelY = 0;
  private isManualCameraPanning = false;
  private currentAppliedCursor = '';
  public hoveredWorldTile: { x: number; y: number; z: number } | null = null;
  public isHighlightAltHeld = false;
  public isHighlightPinned = false;
  private isMobilePerfProfile = false;
  private pendingTouchCombatPreview: {
    x: number;
    y: number;
    clientX: number;
    clientY: number;
    label: string;
    detail?: string;
    enemyId?: string;
    isHostile: boolean;
    canAfford?: boolean;
  } | null = null;
  private touchCombatExecutor: ((clientX: number, clientY: number) => void) | null = null;
  private touchTapRipples: Array<{
    x: number;
    y: number;
    z: number;
    life: number;
    maxLife: number;
    color: number;
  }> = [];

  public getCombatMoveTilePreview?: (
    destX: number,
    destY: number,
    moveApCost: number
  ) => CombatMoveTilePreview | null;
  public getCombatEnemyHoverPreview?: (
    enemyId: string,
    modeOverride?: CombatAttackMode
  ) => CombatEnemyHoverPreview | null;
  public onCombatEnemyHoverChange?: (enemyId: string | null) => void;
  private combatHudActionPreview: CombatHudActionPreview | null = null;
  private lastHoveredCombatEnemyId: string | null = null;
  private cachedApproachPathKey = '';
  private cachedApproachPath: PathStepNode[] = [];

  public setCombatHudActionPreview(preview: CombatHudActionPreview | null): void {
    this.combatHudActionPreview = preview;
  }

  public isInteractiveHighlightActive(): boolean {
    return this.isHighlightAltHeld || this.isHighlightPinned;
  }

  public getPendingTouchCombatPreview(): {
    x: number;
    y: number;
    label: string;
    detail?: string;
    isHostile: boolean;
    canAfford?: boolean;
  } | null {
    if (!this.pendingTouchCombatPreview || !this.game.combatState.active) return null;
    const { x, y, label, detail, isHostile, canAfford } = this.pendingTouchCombatPreview;
    return { x, y, label, detail, isHostile, canAfford };
  }

  public confirmPendingTouchCombatPreview(): void {
    if (!this.pendingTouchCombatPreview || !this.game.combatState.active) return;
    const isPlayerTurn =
      this.game.combatState.activeTurnActorId === this.game.player.id &&
      !this.game.isSequentialEnemyTurnActive;
    if (!isPlayerTurn) {
      this.cancelPendingTouchCombatPreview();
      return;
    }
    const { x, y, enemyId, isHostile } = this.pendingTouchCombatPreview;
    this.pendingTouchCombatPreview = null;
    this.onCombatEnemyHoverChange?.(null);

    if (isHostile && enemyId) {
      const targetEnemy = this.game.npcs.find(
        (n) => n.id === enemyId && n.combat?.isHostile && n.combat.isAlive
      );
      if (!targetEnemy) {
        this.onUiStateChange?.();
        return;
      }
      const z = this.game.map.tiles[targetEnemy.tileY]?.[targetEnemy.tileX]?.z ?? 0;
      this.spawnTouchTapRipple(targetEnemy.tileX, targetEnemy.tileY, z, 0xef4444);
      this.game.commandTalkToNpc(targetEnemy.id);
      this.onUiStateChange?.();
      return;
    }

    const z = this.game.map.tiles[y]?.[x]?.z ?? 0;
    this.spawnTouchTapRipple(x, y, z, 0xf5c451);
    this.game.commandPlayerMoveTo(x, y, false);
    this.onUiStateChange?.();
  }

  public cancelPendingTouchCombatPreview(): void {
    if (!this.pendingTouchCombatPreview) return;
    this.pendingTouchCombatPreview = null;
    this.hoveredWorldTile = null;
    this.onCombatEnemyHoverChange?.(null);
    this.onUiStateChange?.();
  }

  public spawnTouchTapRipple(x: number, y: number, z: number, color = 0xf5c451): void {
    this.touchTapRipples.push({ x, y, z, life: 0, maxLife: 0.48, color });
    if (this.touchTapRipples.length > 8) {
      this.touchTapRipples.shift();
    }
  }
  public lastBakeDurationMs = 1.2;
  public fps = 60;

  private readonly worldContainer = new Container();
  private readonly floorLayer = new Container();
  private readonly floorStaticLayer = new Container();
  private readonly floorDynamicLayer = new Container();
  private readonly cursorAndPathGraphics = new Graphics();
  private readonly groundShadowsGraphics = new Graphics();
  private readonly sortedObjectLayer = new Container();
  private readonly lightingOverlayGraphics = new Graphics();
  private readonly smokeLayer = new Container();
  private smokeTextures: Texture[] = [];
  private warmGlowTexture: Texture | null = null;
  private snowflakeTexture: Texture | null = null;
  private smokeSpritePool: Sprite[] = [];
  private smokeEmitAcc = 0;
  private readonly debugOverlayContainer = new Container();
  private cachedFloorStaticKey = '';
  private cachedWaterTiles: Array<{ rx: number; ry: number; sx: number; sy: number }> = [];

  private readonly tileTextureCache = new LruTextureCache<string, DualPbrTexturePair>(
    512,
    disposeDualPbrTexturePair
  );
  private readonly transitionTextureCache = new LruTextureCache<string, DualPbrTexturePair>(
    512,
    disposeDualPbrTexturePair
  );
  private readonly microFoliageTextureCache = new LruTextureCache<number, DualPbrTexturePair>(
    8,
    disposeDualPbrTexturePair
  );
  private readonly propTextureCache = new LruTextureCache<string, DualPbrTexturePair>(
    128,
    disposeDualPbrTexturePair
  );
  private readonly customPropImageCache = new LruTextureCache<string, DualPbrTexturePair>(
    128,
    disposeDualPbrTexturePair
  );
  private readonly customPropLoadingUrls = new Set<string>();
  private readonly customActorImageCache = new LruTextureCache<
    string,
    {
      walkFrames: DualPbrTexturePair[];
      idleFrames: DualPbrTexturePair[];
      attackWindup: DualPbrTexturePair;
      attackStrike: DualPbrTexturePair;
      attackFollowThrough: DualPbrTexturePair;
      hitRecoil: DualPbrTexturePair;
    }
  >(64, (atlas) => {
    const seen = new Set<DualPbrTexturePair>();
    for (const pair of [
      ...atlas.walkFrames,
      ...atlas.idleFrames,
      atlas.attackWindup,
      atlas.attackStrike,
      atlas.attackFollowThrough,
      atlas.hitRecoil
    ]) {
      if (seen.has(pair)) continue;
      seen.add(pair);
      disposeDualPbrTexturePair(pair);
    }
  });
  private readonly renderNodePool = new RenderNodePool();
  private readonly frameRenderables: PooledRenderableNode[] = [];
  private readonly sortedFrameRenderables: PooledRenderableNode[] = [];
  private readonly popupTileSlots = new Map<string, number>();
  private readonly customActorLoadingUrls = new Set<string>();
  private readonly spriteSheet3DClipCache = new Map<
    string,
    {
      albedoBase: Texture;
      normalBase: Texture | null;
      albedoFrames: Texture[][];
      normalFrames: Texture[][] | null;
      /** Ratio applied when downscaling oversized 4K sheets for low-end GPU VRAM budget (1.0 = full). */
      texDownscale: number;
    }
  >();
  private readonly spriteSheet3DLoadingKeys = new Set<string>();
  private readonly actorTotalDist = new Map<string, number>();
  private readonly actorIdleSinceSec = new Map<string, number>();
  private readonly actorVisualDir3D = new Map<string, { dir: Direction8; stepCooldown: number }>();
  private readonly customTerrainLoading = new Set<TileTerrainType>();
  public explorationAttackMode = false;
  public hitStopTimer = 0;
  private readonly characterTextureCache = new Map<string, CharacterDualFrameTextures>();
  private readonly displayPool = new FrameDisplayPool();
  private readonly scratchPbrLit = { r: 0, g: 0, b: 0, specular: 0 };
  private readonly scratchSurface = { nx: 0, ny: 0, roughness: 0, metallic: 0 };
  private readonly scratchGroundMod = { r: 1, g: 1, b: 1 };
  private readonly scratchMicroFoliage: MicroFoliagePlacement = {
    variant: 0,
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    alpha: 1
  };
  private readonly scratchNeighbor: NeighborTileInfo = { terrain: 'forest_grass', z: 0 };
  private cachedTransitionsKey = '';
  private cachedTransitionsByTile: TerrainTransitionOverlay[][] = [];
  private readonly scratchCombatPoly: number[] = [0, 0, 0, 0, 0, 0, 0, 0];
  private readonly combatEnemyTileSet = new Set<number>();
  private readonly cachedCombatReachSet = new Set<number>();
  private cachedCombatReachKey = '';
  private cachedHoverPathKey = '';
  private cachedHoverPath: PathStepNode[] = [];
  private readonly particles: FloatingParticle[] = [];
  private readonly slashArcs: SlashArcVfx[] = [];
  private readonly projectiles: ProjectileVfx[] = [];
  private readonly combatShockwaves: CombatShockwaveVfx[] = [];
  private statusAuraSpawnTimer = 0;
  private readonly groundDecals: GroundDecalVfx[] = [];
  private readonly rainRipples: Array<{
    x: number;
    y: number;
    z: number;
    life: number;
    maxLife: number;
  }> = [];
  private lightningFlashIntensity = 0;
  private nextLightningCooldown = 10.5;
  private readonly shockwaves: ShockwaveRingVfx[] = [];
  private readonly hitFlashTimers = new Map<
    string,
    { life: number; maxLife: number; color: number }
  >();
  private readonly footstepDustCooldowns = new Map<string, number>();
  private readonly actorVisualMotion = new Map<
    string,
    {
      locomotionBlend: number;
      wasMoving: boolean;
      movingDurationSec: number;
      stopSettleElapsedSec: number;
      lastMoveScreenDirX: number;
      lastOrientationKey: string;
      pendingOrientationKey: string;
      orientationHoldSec: number;
      turnPivotElapsedSec: number;
      lastStepHalfCycle: number;
      lastWalkFrameIdx: number;
    }
  >();
  private readonly propReactions = new Map<
    string,
    { kind: PropReactionKind; life: number; maxLife: number }
  >();
  private readonly knownOpenChestIds = new Set<string>();
  private readonly deathCollapseTimers = new Map<string, number>();
  private readonly dodgeTimers = new Map<
    string,
    { life: number; maxLife: number; dirX: number; dirY: number }
  >();
  private readonly lastActorPos = new Map<string, { x: number; y: number; distAccum: number }>();
  private statusParticleTimer = 0;
  private screenShakeTimer = 0;
  private screenShakeMaxTimer = 0.15;
  private screenShakeIntensity = 0;
  private postFilter: Filter | null = null;

  private elapsedSeconds = 0;
  private isDraggingCamera = false;
  private isPaintingWithBrush = false;
  private lastPaintedTileKey = '';
  private dragLastX = 0;
  private dragLastY = 0;
  private pointerClientX = 0;
  private pointerClientY = 0;
  private isPointerInsideViewport = false;
  private isPointerOverUi = false;
  private readonly keysDown = new Set<string>();
  private inputAbortController: AbortController | null = null;
  private unsubscribeCombatAttack: (() => void) | null = null;
  private unsubscribeCombatSwing: (() => void) | null = null;
  private isDestroyed = false;
  private lastRenderedMapId = '';
  private lastRenderedSceneNonce = -1;
  private cachedFloorTintKey = '';
  private cachedFloorStaticTintEntries: Array<{
    sprite: Sprite;
    worldX: number;
    worldY: number;
    scrX: number;
    scrY: number;
  }> = [];
  private lastCursorKey = '';
  private lastHoverActionKey = '';
  public onHoverActionChange?: (
    info: { name: string; action: string; clientX: number; clientY: number } | null
  ) => void;
  private cachedParticleMapRef: unknown = null;
  private cachedParticlePropsLen = -1;
  private cachedFireProps: WorldPropEntity[] = [];
  private cachedArcaneProps: WorldPropEntity[] = [];
  private cachedTreeProps: WorldPropEntity[] = [];
  private cachedSmokeProps: WorldPropEntity[] = [];
  private cachedAbyssWaterTiles: Array<{
    x: number;
    y: number;
    z: number;
    kind: 'abyss_water' | 'sewer_water';
    shoreMask: number;
  }> = [];
  private cachedAbyssWaterMapRef: unknown = null;
  private cachedAbyssWaterMapRev = -1;
  private cachedBiomeProfile: BiomeColorGrade = BIOME_COLOR_GRADES.woodland;
  private readonly ambientBirds: AmbientBird[] = [];
  private ambientBirdCooldown = 2.5;
  private perchedCrows: PerchedCrow[] = [];
  private perchedCrowsMapKey = '';
  private ambientFauna: AmbientFaunaEntity[] = [];
  private cachedIsOutdoor = true;
  public timeOfDay: AmbientTimeOfDay = 'dzien';
  public getTelegraphedIntent?: (actorId: string) => string | null;
  public doesTelegraphBreakGuard?: (actorId: string) => boolean;
  public getActorStatusIcons?: (actorId: string) => string[];
  private readonly actorGhostHpRatios = new Map<string, number>();
  private lastHpBarElapsedSec = 0;
  public getActorStatuses?: (actorId: string) => readonly string[];
  public onWeatherFlash?: (kind: 'thunder' | 'spark') => void;
  public onCrowSpooked?: () => void;
  public onFaunaSpooked?: (kind: AmbientFaunaKind) => void;
  private readonly reducedMotion: boolean =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private onUiStateChange?: () => void;

  constructor(game: CrpgGameState, onUiStateChange?: () => void) {
    this.app = new Application();
    this.game = game;
    this.onUiStateChange = onUiStateChange;

    this.unsubscribeCombatSwing = this.game.addCombatSwingListener((evt) => {
      if (!evt.isProjectile) return;
      const firearm = isFirearmAttacker({
        id: evt.attacker.id,
        name: evt.attacker.recipe?.name,
        mainHand: evt.attacker.recipe?.equipment?.mainHand
      });
      const missOffsetX = evt.isMiss ? (Math.random() - 0.5) * 0.55 : 0;
      const missOffsetY = evt.isMiss ? (Math.random() - 0.5) * 0.55 : 0;
      this.spawnProjectileVfx(
        evt.attacker.x,
        evt.attacker.y,
        evt.attacker.z,
        evt.target.x + missOffsetX,
        evt.target.y + missOffsetY,
        evt.target.z,
        evt.isMiss ? 0x94a3b8 : evt.isHeavy ? 0xf5c451 : 0xdbe4ee,
        evt.isMiss && !firearm ? 4.0 : 0,
        firearm
      );
    });

    this.unsubscribeCombatAttack = this.game.addCombatAttackListener((evt) => {
      const impact = classifyCombatImpact(evt.outcome);
      const vfxKind = resolveCombatAttackVfxKind(
        {
          id: evt.attacker.id,
          name: evt.attacker.recipe?.name,
          mainHand: evt.attacker.recipe?.equipment?.mainHand,
          x: evt.attacker.x,
          y: evt.attacker.y
        },
        { x: evt.target.x, y: evt.target.y }
      );
      const emitAttackStrike = (color: number, widthScale: number, isMiss: boolean): void => {
        if (vfxKind === 'projectile') {
          if (evt.projectileLaunchedAtSwing) {
            return;
          }
          const firearm = isFirearmAttacker({
            id: evt.attacker.id,
            name: evt.attacker.recipe?.name,
            mainHand: evt.attacker.recipe?.equipment?.mainHand
          });
          const missOffsetX = isMiss ? (Math.random() - 0.5) * 0.55 : 0;
          const missOffsetY = isMiss ? (Math.random() - 0.5) * 0.55 : 0;
          this.spawnProjectileVfx(
            evt.attacker.x,
            evt.attacker.y,
            evt.attacker.z,
            evt.target.x + missOffsetX,
            evt.target.y + missOffsetY,
            evt.target.z,
            color,
            isMiss && !firearm ? 4.0 : 0,
            firearm
          );
        } else {
          this.spawnSlashArc(
            evt.attacker.x,
            evt.attacker.y,
            evt.target.x,
            evt.target.y,
            color,
            evt.attacker.z,
            evt.target.z,
            widthScale,
            vfxKind
          );
        }
      };

      if (impact === 'dodge') {
        this.triggerDodgeSidestep(
          evt.target.id,
          evt.target.x - evt.attacker.x,
          evt.target.y - evt.attacker.y
        );
        emitAttackStrike(0x94a3b8, 0.65, true);
        return;
      }

      if (impact === 'parry') {
        if (!this.reducedMotion) {
          this.hitStopTimer = Math.max(this.hitStopTimer, 0.055);
        }
        this.triggerScreenShake(95, 2.2);
        this.spawnParrySparks(evt.target.x, evt.target.y, evt.target.z + 0.85);
        this.spawnShockwaveRing(evt.target.x, evt.target.y, evt.target.z, 24, 0xd4af37);
        this.hitFlashTimers.set(evt.target.id, { life: 0, maxLife: 0.11, color: 0xdbeafe });
        emitAttackStrike(0xe2c275, 0.95, false);
        return;
      }

      const targetDead = evt.target.combat ? !evt.target.combat.isAlive : false;
      const decalKind = resolveActorDecalKind({
        id: evt.target.id,
        name: evt.target.recipe?.name
      });

      if (impact === 'critical' || targetDead) {
        if (!this.reducedMotion) {
          this.hitStopTimer = Math.max(this.hitStopTimer, 0.11);
          this.triggerCombatZoomPunch(0.04, 0.24);
        }
        this.triggerScreenShake(targetDead ? 245 : 220, targetDead ? 5.4 : 4.8);
        this.spawnCombatHitVfx(
          evt.target.x,
          evt.target.y,
          evt.target.z + 0.8,
          true,
          evt.outcome.mitigatedByArmor > 0,
          evt.target.x - evt.attacker.x,
          evt.target.y - evt.attacker.y
        );
        this.spawnGroundDecal(evt.target.x, evt.target.y, evt.target.z, decalKind, targetDead ? 1.18 : 0.85);
        this.hitFlashTimers.set(evt.target.id, { life: 0, maxLife: 0.14, color: 0xffe08a });
        this.spawnShockwaveRing(evt.target.x, evt.target.y, evt.target.z, targetDead ? 38 : 34, 0xd97706);
        if (!this.reducedMotion) {
          this.spawnShockwaveRing(evt.target.x, evt.target.y, evt.target.z, targetDead ? 24 : 20, 0xfef08a);
          if (!this.isMobilePerfProfile) {
            this.spawnParrySparks(evt.target.x, evt.target.y, evt.target.z + 0.85);
          }
        }
        emitAttackStrike(0xf5c451, 1.45, false);
        return;
      }

      // Standard hit — grounded Slavic weight
      if (!this.reducedMotion) {
        this.hitStopTimer = Math.max(this.hitStopTimer, 0.045);
      }
      this.triggerScreenShake(115, 2.7);
      this.spawnCombatHitVfx(
        evt.target.x,
        evt.target.y,
        evt.target.z + 0.8,
        false,
        evt.outcome.mitigatedByArmor > 0,
        evt.target.x - evt.attacker.x,
        evt.target.y - evt.attacker.y
      );
      if (evt.outcome.damageDealt >= 6) {
        this.spawnGroundDecal(evt.target.x, evt.target.y, evt.target.z, decalKind, 0.65);
      }
      this.hitFlashTimers.set(evt.target.id, { life: 0, maxLife: 0.1, color: 0xfff2e0 });
      emitAttackStrike(0xdbe4ee, 1.0, false);
    });
  }

  public async mount(containerEl: HTMLElement): Promise<void> {
    await preloadGlionoxForestAssets();
    if (this.isDestroyed) return;
    this.clearCachedTextures();
    clearTerrainTransitionCache();

    const cappedResolution = Math.min(window.devicePixelRatio || 1, 1.5);
    try {
      await this.app.init({
        preference: 'webgl',
        resizeTo: containerEl,
        backgroundColor: 0x0b0e14,
        antialias: true,
        resolution: cappedResolution,
        autoDensity: true
      });
    } catch {
      await this.app.init({
        preference: 'canvas',
        resizeTo: containerEl,
        backgroundColor: 0x0b0e14,
        resolution: cappedResolution,
        autoDensity: true
      });
    }
    if (this.isDestroyed) return;

    containerEl.innerHTML = '';
    containerEl.appendChild(this.app.canvas);

    const minViewportSide = Math.min(
      containerEl.clientWidth || window.innerWidth || 1280,
      containerEl.clientHeight || window.innerHeight || 720
    );
    const isCoarsePointer =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches || (navigator?.maxTouchPoints ?? 0) > 0);
    this.isMobilePerfProfile = minViewportSide <= 500 || isCoarsePointer;
    if (minViewportSide <= 500) {
      this.zoom = 1.05;
      this.targetZoom = 1.05;
    }
    if (isCoarsePointer) {
      this.isHighlightPinned = true;
    }

    this.centerCameraOnPlayer();

    this.floorLayer.addChild(this.floorStaticLayer, this.floorDynamicLayer);
    this.worldContainer.addChild(
      this.floorLayer,
      this.cursorAndPathGraphics,
      this.groundShadowsGraphics,
      this.sortedObjectLayer,
      this.smokeLayer,
      this.lightingOverlayGraphics,
      this.debugOverlayContainer
    );
    this.app.stage.addChild(this.worldContainer);

    if (!this.isMobilePerfProfile) {
      this.postFilter = createAtmosphericPostFilter();
      if (this.postFilter) {
        this.app.stage.filters = [this.postFilter];
      }
    }

    this.bindInputEvents(this.app.canvas);

    this.app.ticker.add((ticker) => {
      try {
        const dt = Math.min(0.1, ticker.deltaMS / 1000);
        this.fps = Math.round(ticker.FPS);
        if (this.hitStopTimer > 0) {
          this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
          if (!this.reducedMotion && this.screenShakeIntensity > 0) {
            const vibX = (Math.random() - 0.5) * 1.4 * this.screenShakeIntensity;
            const vibY = (Math.random() - 0.5) * 1.4 * this.screenShakeIntensity;
            this.worldContainer.position.set(this.cameraOffsetX + vibX, this.cameraOffsetY + vibY);
          }
          return;
        }
        this.elapsedSeconds += dt;
        if (this.screenShakeTimer > 0) {
          this.screenShakeTimer = Math.max(0, this.screenShakeTimer - dt);
        }
        if (this.touchTapRipples.length > 0) {
          for (let i = this.touchTapRipples.length - 1; i >= 0; i -= 1) {
            this.touchTapRipples[i].life += dt;
            if (this.touchTapRipples[i].life >= this.touchTapRipples[i].maxLife) {
              this.touchTapRipples.splice(i, 1);
            }
          }
        }
        if (this.game.combatState.active && !this.lastCombatWarmupActive) {
          this.lastCombatWarmupActive = true;
          this.scheduleCombat3DWarmup({ immediate: true });
        } else if (!this.game.combatState.active && this.lastCombatWarmupActive) {
          this.lastCombatWarmupActive = false;
        }
        if (!this.game.combatState.active && this.pendingTouchCombatPreview) {
          this.pendingTouchCombatPreview = null;
          this.onCombatEnemyHoverChange?.(null);
          this.onUiStateChange?.();
        }
        this.lastFrameDt = dt;
        const viewportW = this.app.screen?.width || window.innerWidth || 1280;
        const viewportH = this.app.screen?.height || window.innerHeight || 720;

        // Restore temporary cinematic combat zoom punch (+4% on crits/kills)
        if (this.combatZoomPunchRestoreTimer > 0) {
          this.combatZoomPunchRestoreTimer -= dt;
          if (this.combatZoomPunchRestoreTimer <= 0 && this.combatZoomPunchBase !== null) {
            if (!this.dialogueFocusActorId) {
              this.targetZoom = this.combatZoomPunchBase;
            }
            this.combatZoomPunchBase = null;
          }
        }

        // Smooth frame-rate independent zoom transition anchored under mouse cursor (or screen center)
        if (Math.abs(this.targetZoom - this.zoom) > 0.001) {
          const prevZoom = this.zoom;
          const zoomLerp = 1.0 - Math.exp(-12.0 * dt);
          this.zoom += (this.targetZoom - this.zoom) * zoomLerp;
          const zoomRatio = this.zoom / prevZoom;
          const cx = this.zoomAnchorX ?? viewportW * 0.5;
          const cy = this.zoomAnchorY ?? viewportH * 0.53;
          this.cameraOffsetX = cx - (cx - this.cameraOffsetX) * zoomRatio;
          this.cameraOffsetY = cy - (cy - this.cameraOffsetY) * zoomRatio;
        } else if (this.zoomAnchorX !== null || this.zoomAnchorY !== null) {
          this.zoomAnchorX = null;
          this.zoomAnchorY = null;
        }

        const prevMapId = this.game.map.id;
        const prevSceneNonce = this.game.sceneLoadNonce;
        const prevTopLog = this.game.logs[0];
        const prevTopCombatLog = this.game.combatLogs[0];
        const prevTurnActorId = this.game.combatState.activeTurnActorId;
        const prevRound = this.game.combatState.round;
        const prevPlayerHp = this.game.player.combat?.hp;
        const prevPlayerAp = this.game.player.combat?.ap;
        const prevDialogue = this.game.activeDialogue;
        const prevCombatActive = this.game.combatState.active;
        const prevPendingCombatConfirm = this.game.pendingCombatConfirmation;
        const prevStealthActive = this.game.isStealthActive;
        const prevAnimLocked = this.game.isCombatAnimationLocked();

        // 1. Update game simulation first so render uses fresh actor positions
        this.game.update(dt);

        if (this.game.map.id !== prevMapId || this.game.sceneLoadNonce !== prevSceneNonce) {
          this.prepareForMapTransition();
          this.centerCameraOnPlayer();
          this.onUiStateChange?.();
        } else if (
          this.game.logs[0] !== prevTopLog ||
          this.game.combatLogs[0] !== prevTopCombatLog ||
          this.game.combatState.activeTurnActorId !== prevTurnActorId ||
          this.game.combatState.round !== prevRound ||
          this.game.player.combat?.hp !== prevPlayerHp ||
          this.game.player.combat?.ap !== prevPlayerAp ||
          this.game.activeDialogue !== prevDialogue ||
          this.game.combatState.active !== prevCombatActive ||
          this.game.pendingCombatConfirmation !== prevPendingCombatConfirm ||
          this.game.isStealthActive !== prevStealthActive ||
          this.game.isCombatAnimationLocked() !== prevAnimLocked
        ) {
          this.onUiStateChange?.();
        }

        // 2. Handle manual camera controls (keyboard & edge panning)
        this.handleKeyboardCameraPan(dt);
        this.stepCameraEdgePan(dt, viewportW, viewportH);

        // 3. Smooth camera follow lerp (dialogue focus → active combat enemy with deadzone → player hero)
        if (
          !this.isDraggingCamera &&
          !this.activeEdgeDirection &&
          this.keysDown.size === 0 &&
          !this.isManualCameraPanning
        ) {
          const { width: mapW, height: mapH } = this.game.map;
          const pRot = toRotatedContinuous(
            this.game.player.x,
            this.game.player.y,
            mapW,
            mapH,
            this.rotation
          );
          const pScr = gridToScreen(pRot.rx, pRot.ry, this.game.player.z);
          let focusWorldX = pScr.x;
          let focusWorldY = pScr.y;
          let focusScreenYOffset = 0;
          let followSpeed = this.game.player.isMoving ? 9.0 : 6.5;

          // Priority 1: Dialogue camera focus (midpoint between hero and speaker, lifted slightly above dialogue bar)
          if (this.dialogueFocusActorId) {
            const partner = this.game.npcs.find((a) => a.id === this.dialogueFocusActorId);
            if (partner) {
              const nRot = toRotatedContinuous(partner.x, partner.y, mapW, mapH, this.rotation);
              const nScr = gridToScreen(nRot.rx, nRot.ry, partner.z);
              focusWorldX = (pScr.x + nScr.x) * 0.5;
              focusWorldY = (pScr.y + nScr.y) * 0.5;
              focusScreenYOffset = -viewportH * 0.05;
              followSpeed = 5.5;
            }
          } else if (
            this.game.combatState.active &&
            this.game.combatState.activeTurnActorId &&
            this.game.combatState.activeTurnActorId !== this.game.player.id
          ) {
            // Priority 2: Turn-based combat enemy focus (only when enemy is outside central safe deadzone)
            const activeEnemy = this.game.npcs.find(
              (a) => a.id === this.game.combatState.activeTurnActorId
            );
            if (activeEnemy) {
              const eRot = toRotatedContinuous(
                activeEnemy.x,
                activeEnemy.y,
                mapW,
                mapH,
                this.rotation
              );
              const eScr = gridToScreen(eRot.rx, eRot.ry, activeEnemy.z);
              const enemyScreenX = this.cameraOffsetX + eScr.x * this.zoom;
              const enemyScreenY = this.cameraOffsetY + eScr.y * this.zoom;
              if (
                this.combatFocusActorId === activeEnemy.id ||
                isScreenPointOutsideCameraDeadzone(enemyScreenX, enemyScreenY, viewportW, viewportH)
              ) {
                this.combatFocusActorId = activeEnemy.id;
                focusWorldX = eScr.x;
                focusWorldY = eScr.y;
                followSpeed = 5.5;
              }
            }
          } else if (this.combatFocusActorId !== null) {
            this.combatFocusActorId = null;
          }

          const targetCamX = viewportW * 0.5 - focusWorldX * this.zoom;
          const targetCamY = viewportH * 0.53 + focusScreenYOffset - focusWorldY * this.zoom;

          const dist = Math.hypot(targetCamX - this.cameraOffsetX, targetCamY - this.cameraOffsetY);
          if (dist > 0.6) {
            const followLerp = 1.0 - Math.exp(-followSpeed * dt);
            this.cameraOffsetX += (targetCamX - this.cameraOffsetX) * followLerp;
            this.cameraOffsetY += (targetCamY - this.cameraOffsetY) * followLerp;
          } else if (dist > 0) {
            this.cameraOffsetX = targetCamX;
            this.cameraOffsetY = targetCamY;
          }
        }

        const clampedCam = clampCameraOffsetToMapBounds(
          this.cameraOffsetX,
          this.cameraOffsetY,
          this.game.map.width,
          this.game.map.height,
          this.game.map.maxElevation,
          this.rotation,
          this.zoom,
          viewportW,
          viewportH
        );
        this.cameraOffsetX = clampedCam.x;
        this.cameraOffsetY = clampedCam.y;

        this.updateParticles(dt);
        this.renderFrame();
      } catch (err) {
        console.error('Błąd w pętli renderowania klatki IsoSceneView:', err);
        if (this.app.stage.filters && this.app.stage.filters.length > 0) {
          console.warn('Wyłączam post-filter z powodu błędu, aby scena pozostała widoczna.');
          this.app.stage.filters = [];
          this.postFilter = null;
        }
      }
    });
  }

  /**
   * Smoothly focuses camera on the midpoint between the hero and a dialogue speaker
   * with a subtle +12% zoom-in, then restores the player's previous zoom when cleared (null).
   */
  public setDialogueCameraFocus(actorIdOrSpeaker: string | null): void {
    if (!actorIdOrSpeaker) {
      this.dialogueFocusActorId = null;
      if (this.preDialogueZoom !== null) {
        this.zoomAnchorX = null;
        this.zoomAnchorY = null;
        this.targetZoom = this.preDialogueZoom;
        this.preDialogueZoom = null;
      }
      return;
    }

    const query = actorIdOrSpeaker.trim().toLowerCase();
    const matched =
      this.game.npcs.find((a) => a.id.toLowerCase() === query) ??
      this.game.npcs.find((a) => {
        const name = (a.recipe?.name ?? '').toLowerCase();
        return name.length > 0 && (name === query || name.includes(query) || query.includes(name));
      });

    if (!matched || matched.id === this.game.player.id) {
      return;
    }

    if (this.preDialogueZoom === null) {
      this.preDialogueZoom = this.targetZoom;
    }
    this.dialogueFocusActorId = matched.id;
    this.zoomAnchorX = null;
    this.zoomAnchorY = null;
    this.isManualCameraPanning = false;
    this.targetZoom = Math.min(1.85, Number((this.preDialogueZoom * 1.12).toFixed(2)));
  }

  public rotateCamera(deltaSteps: 1 | -1): void {
    this.cancelPendingTouchCombatPreview();
    this.rotation = (((this.rotation + deltaSteps) % 4 + 4) % 4) as CameraRotation;
    this.centerCameraOnPlayer();
    this.game.addLog(
      `Obrócono kamerę izometryczną 2.5D do kąta ${this.rotation * 90}° (${['N', 'E', 'S', 'W'][this.rotation]}).`
    );
    this.onUiStateChange?.();
  }

  public setRotation(rot: CameraRotation): void {
    this.rotation = rot;
    this.centerCameraOnPlayer();
    this.onUiStateChange?.();
  }

  /** Resets rotation, zoom, and position to the initial isometric view centered on the player. */
  public resetCameraToDefault(): void {
    this.rotation = 0;
    this.zoom = 1.0;
    this.targetZoom = 1.0;
    this.centerCameraOnPlayer();
    this.onUiStateChange?.();
  }

  public applyEditorToolAtTile(centerX: number, centerY: number): void {
    const map = this.game.map;
    if (centerX < 0 || centerX >= map.width || centerY < 0 || centerY >= map.height) {
      return;
    }

    const radius = this.editorBrushSize === 3 ? 1 : 0;
    const affectedCoords: Array<{ x: number; y: number }> = [];
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const tx = centerX + dx;
        const ty = centerY + dy;
        if (tx >= 0 && tx < map.width && ty >= 0 && ty < map.height) {
          affectedCoords.push({ x: tx, y: ty });
        }
      }
    }

    if (this.activeTool === 'paint_terrain') {
      for (const c of affectedCoords) {
        map.tiles[c.y][c.x].terrain = this.editorTerrainType;
        map.tiles[c.y][c.x].walkable =
          this.editorTerrainType === 'abyss_water' ? false : this.editorTerrainWalkable;
      }
      this.game.bumpMapRevision();
      this.game.recomputeFov();
      this.game.addLog(
        `[Edytor] Pomalowano teren (${centerX}, ${centerY}) pędzlem ${this.editorBrushSize}×${this.editorBrushSize}: ${this.editorTerrainType}.`
      );
      return;
    }

    const syncEntitiesElevationAtCoords = (): void => {
      for (const c of affectedCoords) {
        const tz = map.tiles[c.y][c.x].z;
        if (tz > map.maxElevation) {
          map.maxElevation = tz;
        }
        for (const prop of map.props) {
          if (prop.x === c.x && prop.y === c.y) {
            prop.z = tz;
          }
        }
        for (const npc of this.game.npcs) {
          if (npc.tileX === c.x && npc.tileY === c.y) {
            npc.z = tz;
          }
        }
        if (this.game.player.tileX === c.x && this.game.player.tileY === c.y) {
          this.game.player.z = tz;
        }
      }
      this.game.bumpMapRevision();
    };

    if (this.activeTool === 'raise_elevation') {
      for (const c of affectedCoords) {
        map.tiles[c.y][c.x].z = Math.min(4, map.tiles[c.y][c.x].z + 1);
      }
      syncEntitiesElevationAtCoords();
      this.game.addLog(
        `[Edytor] Podniesiono wysokość kafla (${centerX}, ${centerY}) do Z=${map.tiles[centerY][centerX].z}.`
      );
      return;
    }

    if (this.activeTool === 'lower_elevation') {
      for (const c of affectedCoords) {
        map.tiles[c.y][c.x].z = Math.max(0, map.tiles[c.y][c.x].z - 1);
      }
      syncEntitiesElevationAtCoords();
      this.game.addLog(
        `[Edytor] Obniżono wysokość kafla (${centerX}, ${centerY}) do Z=${map.tiles[centerY][centerX].z}.`
      );
      return;
    }

    if (this.activeTool === 'flatten_elevation') {
      const targetZ = Math.max(0, Math.min(4, Math.round(this.editorTargetElevation)));
      for (const c of affectedCoords) {
        map.tiles[c.y][c.x].z = targetZ;
      }
      syncEntitiesElevationAtCoords();
      this.game.addLog(
        `[Edytor] Wyrównano wysokość (${centerX}, ${centerY}) do Z=${targetZ}.`
      );
      return;
    }

    if (this.activeTool === 'remove_prop') {
      const existing = this.game.getPropAtTile(centerX, centerY);
      if (existing) {
        const idx = map.props.findIndex((p) => p.id === existing.id);
        if (idx >= 0) {
          map.props.splice(idx, 1);
        }
        if (existing.linkedLightId) {
          const lIdx = map.lights.findIndex((l) => l.id === existing.linkedLightId);
          if (lIdx >= 0) map.lights.splice(lIdx, 1);
        }
        this.game.rebuildPropGrid();
        this.game.bumpMapRevision();
        this.game.recomputeFov();
        this.game.addLog(`[Edytor] Usunięto obiekt „${existing.name}” z (${centerX}, ${centerY}).`);
        return;
      }
      const npcIdx = this.game.npcs.findIndex(
        (n) => n.tileX === centerX && n.tileY === centerY
      );
      if (npcIdx >= 0) {
        const removedNpc = this.game.npcs.splice(npcIdx, 1)[0];
        this.game.addLog(`[Edytor] Usunięto postać „${removedNpc.recipe.name}” z (${centerX}, ${centerY}).`);
      }
      return;
    }

    if (this.activeTool === 'place_prop') {
      const kind = this.editorPropKind;
      const multiTileKinds: ReadonlyArray<PropKind> = [
        'slavic_cottage',
        'market_stall',
        'ranger_tent',
        'runic_altar',
        'sarcophagus',
        'fallen_log'
      ];
      let sizeX = 1;
      let sizeY = 1;
      if (multiTileKinds.includes(kind)) {
        if (this.editorPropOrientation === '2x1') {
          sizeX = 2;
          sizeY = 1;
        } else if (this.editorPropOrientation === '1x2') {
          sizeX = 1;
          sizeY = 2;
        }
      }

      // Remove any overlapping prop in footprint
      for (let dy = 0; dy < sizeY; dy++) {
        for (let dx = 0; dx < sizeX; dx++) {
          const overlap = this.game.getPropAtTile(centerX + dx, centerY + dy);
          if (overlap) {
            const idx = map.props.findIndex((p) => p.id === overlap.id);
            if (idx >= 0) map.props.splice(idx, 1);
          }
        }
      }

      const passableKinds: ReadonlyArray<PropKind> = [
        'wildflower_patch',
        'ground_loot',
        'exit_path',
        'watermill_wheel',
        'perched_crow'
      ];
      const sightBlockingKinds: ReadonlyArray<PropKind> = [
        'wall_block',
        'pillar',
        'dungeon_column',
        'door',
        'pine_tree',
        'ancient_oak',
        'dead_tree',
        'slavic_cottage',
        'watchtower',
        'rock_cliff'
      ];
      const interactiveKinds: ReadonlyArray<PropKind> = [
        'door',
        'torch_sconce',
        'arcane_crystal',
        'chest',
        'sarcophagus',
        'campfire',
        'ground_loot',
        'exit_path',
        'market_stall',
        'slavic_shrine',
        'slavic_well',
        'watermill_wheel',
        'perched_crow',
        'travel_signpost',
        'watchtower',
        'dungeon_barrel',
        'dungeon_crate'
      ];

      const z = map.tiles[centerY][centerX].z;
      const propId = `editor_prop_${kind}_${centerX}_${centerY}_${Date.now()}`;
      let linkedLightId: string | undefined;

      if (kind === 'campfire' || kind === 'torch_sconce' || kind === 'arcane_crystal') {
        linkedLightId = `light_${propId}`;
        const isArcane = kind === 'arcane_crystal';
        map.lights.push({
          id: linkedLightId,
          x: centerX,
          y: centerY,
          z: z + 1.4,
          color: isArcane ? { r: 72, g: 224, b: 255 } : { r: 255, g: 164, b: 64 },
          intensity: 1.5,
          radius: 6.5,
          flickerSpeed: isArcane ? 1.8 : 4.2,
          enabled: true
        });
      }

      map.props.push({
        id: propId,
        name: `${kind} (#${this.editorPropVariant})`,
        kind,
        variant: this.editorPropVariant,
        x: centerX,
        y: centerY,
        z,
        sizeX,
        sizeY,
        heightZ: sightBlockingKinds.includes(kind) ? 2.6 : 1.2,
        blocksMovement: !passableKinds.includes(kind),
        blocksSight: sightBlockingKinds.includes(kind),
        interactive: interactiveKinds.includes(kind),
        isOpen: false,
        lootItems:
          kind === 'chest' ||
          kind === 'sarcophagus' ||
          kind === 'market_stall' ||
          kind === 'ground_loot' ||
          kind === 'dungeon_barrel' ||
          kind === 'dungeon_crate'
            ? ['item_raw_sausage']
            : undefined,
        linkedLightId
      });

      this.game.rebuildPropGrid();
      this.game.bumpMapRevision();
      this.game.recomputeFov();
      this.game.addLog(
        `[Edytor] Postawiono obiekt „${kind}” (wariant #${this.editorPropVariant}, ${sizeX}×${sizeY}) na (${centerX}, ${centerY}).`
      );
      return;
    }

    if (this.activeTool === 'place_torch_light' || this.activeTool === 'place_arcane_light') {
      const isArcane = this.activeTool === 'place_arcane_light';
      const z = map.tiles[centerY][centerX].z + 1.5;
      map.lights.push({
        id: `custom_light_${Date.now()}_${Math.random()}`,
        x: centerX,
        y: centerY,
        z,
        color: isArcane ? { r: 68, g: 228, b: 255 } : { r: 255, g: 168, b: 64 },
        intensity: 1.45,
        radius: 6.2,
        flickerSpeed: isArcane ? 1.8 : 4.2,
        enabled: true
      });
      this.game.addLog(
        `[Edytor] Dodano źródło światła PBR (${isArcane ? 'Eteryczny Kryształ' : 'Płomień Pochodni'}) na (${centerX}, ${centerY}).`
      );
      return;
    }

    if (this.activeTool === 'remove_light') {
      let nearestIdx = -1;
      let nearestDist = 2.5;
      map.lights.forEach((l, idx) => {
        const d = Math.hypot(l.x - centerX, l.y - centerY);
        if (d <= nearestDist) {
          nearestDist = d;
          nearestIdx = idx;
        }
      });
      if (nearestIdx >= 0) {
        const removed = map.lights.splice(nearestIdx, 1)[0];
        this.game.addLog(`[Edytor] Usunięto źródło światła PBR (${removed.id}) w pobliżu (${centerX}, ${centerY}).`);
      }
      return;
    }

    if (this.activeTool === 'spawn_npc') {
      const seed = Math.floor(Math.random() * 89000) + 1000;
      const recipe = generateRandomCharacterRecipe(seed);
      const z = map.tiles[centerY][centerX].z;
      this.game.npcs.push({
        id: `npc_editor_${seed}_${Date.now()}`,
        recipe,
        x: centerX + 0.5,
        y: centerY + 0.5,
        z,
        tileX: centerX,
        tileY: centerY,
        direction: 4,
        isMoving: false,
        animFrame: 0,
        animTimer: 0,
        path: [],
        dialogueId: 'npc_dobromir'
      });
      this.game.addLog(`[Edytor] Umieszczono NPC „${recipe.name}” na kaflu (${centerX}, ${centerY}).`);
      return;
    }

    if (this.activeTool === 'spawn_enemy') {
      const diff = this.editorEnemyDifficulty;
      const seed = Math.floor(Math.random() * 89000) + 2000;
      const recipe = generateRandomCharacterRecipe(seed);
      const z = map.tiles[centerY][centerX].z;

      const tierConfig =
        diff === 'easy'
          ? {
              name: 'Zdziczały Maruder Szlaku',
              label: '🟢 ŁATWY',
              hp: 48,
              ap: 8,
              skill: 56,
              armorBonus: -2,
              dmgBonus: -4
            }
          : diff === 'very_hard'
            ? {
                name: 'Upadły Czempion Pogranicza',
                label: '🔴 BARDZO TRUDNY',
                hp: 168,
                ap: 11,
                skill: 92,
                armorBonus: 18,
                dmgBonus: 8
              }
            : {
                name: 'Najemny Wiarus z Jaru',
                label: '🟡 NORMALNY',
                hp: 96,
                ap: 10,
                skill: 74,
                armorBonus: 4,
                dmgBonus: 2
              };

      recipe.name = tierConfig.name;
      recipe.title = `${tierConfig.label} Przeciwnik`;

      this.game.npcs.push({
        id: `enemy_editor_${diff}_${Date.now()}`,
        recipe,
        x: centerX + 0.5,
        y: centerY + 0.5,
        z,
        tileX: centerX,
        tileY: centerY,
        direction: 4,
        isMoving: false,
        animFrame: 0,
        animTimer: 0,
        path: [],
        combat: {
          isHostile: true,
          difficulty: diff,
          difficultyLabel: tierConfig.label,
          aggroRadius: 3.5,
          hp: tierConfig.hp,
          maxHp: tierConfig.hp,
          ap: tierConfig.ap,
          maxAp: tierConfig.ap,
          proficiencies: createDefaultProficiencies({ blades: tierConfig.skill }),
          defending: false,
          dazedHeadTurns: 0,
          crippledLegsTurns: 0,
          xpReward: 6,
          lootTable: ['item_raw_sausage'],
          isAlive: true,
          customArmorBonus: tierConfig.armorBonus,
          customDamageBonus: tierConfig.dmgBonus
        }
      });
      this.game.addLog(
        `[Edytor] Umieszczono przeciwnika (${tierConfig.label}) na kaflu (${centerX}, ${centerY}).`
      );
    }
  }

  public exportMapToJson(): string {
    return JSON.stringify(this.game.map, null, 2);
  }

  public importMapFromJson(jsonText: string): boolean {
    try {
      const parsed = JSON.parse(jsonText);
      if (
        !parsed ||
        typeof parsed.width !== 'number' ||
        typeof parsed.height !== 'number' ||
        !Array.isArray(parsed.tiles) ||
        !Array.isArray(parsed.props)
      ) {
        this.game.addLog('[Edytor] Błąd importu: nieprawidłowy format JSON mapy.');
        return false;
      }
      this.game.map.width = parsed.width;
      this.game.map.height = parsed.height;
      this.game.map.name = parsed.name || this.game.map.name;
      this.game.map.subtitle = parsed.subtitle || this.game.map.subtitle;
      this.game.map.tiles = parsed.tiles;
      this.game.map.props = parsed.props;
      this.game.map.lights = Array.isArray(parsed.lights) ? parsed.lights : [];
      this.game.rebuildPropGrid();
      this.game.bumpMapRevision();
      this.game.recomputeFov();
      this.game.addLog(`[Edytor] Wczytano mapę „${this.game.map.name}” (${parsed.width}×${parsed.height}) z pliku JSON.`);
      this.onUiStateChange?.();
      return true;
    } catch {
      this.game.addLog('[Edytor] Błąd parsowania pliku JSON mapy.');
      return false;
    }
  }

  public fillMapTerrain(
    terrain: TileTerrainType = this.editorTerrainType,
    walkable = this.editorTerrainWalkable
  ): void {
    const map = this.game.map;
    const isWalkable = terrain === 'abyss_water' ? false : walkable;
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        map.tiles[y][x].terrain = terrain;
        map.tiles[y][x].walkable = isWalkable;
      }
    }
    this.game.bumpMapRevision();
    this.game.recomputeFov();
    this.game.addLog(`[Edytor] Wypełniono całą mapę (${map.width}×${map.height}) terenem: ${terrain}.`);
    this.onUiStateChange?.();
  }

  public flattenAllMapElevation(targetZ = 0): void {
    const map = this.game.map;
    const clampedZ = Math.max(0, Math.min(4, Math.round(targetZ)));
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        map.tiles[y][x].z = clampedZ;
      }
    }
    for (const p of map.props) {
      p.z = clampedZ;
    }
    for (const n of this.game.npcs) {
      n.z = clampedZ;
    }
    this.game.player.z = clampedZ;
    map.maxElevation = Math.max(map.maxElevation, clampedZ);
    this.game.bumpMapRevision();
    this.game.addLog(`[Edytor] Wyrównano wysokość całej mapy do poziomu Z=${clampedZ}.`);
    this.onUiStateChange?.();
  }

  public clearMapEntities(): void {
    this.game.map.props.length = 0;
    this.game.map.lights.length = 0;
    this.game.npcs.length = 0;
    this.game.rebuildPropGrid();
    this.game.bumpMapRevision();
    this.game.recomputeFov();
    this.game.addLog('[Edytor] Wyczyszczono wszystkie obiekty, światła i NPC z mapy (czysta makieta).');
    this.onUiStateChange?.();
  }

  public resetCurrentMap(): void {
    this.game.loadMap(this.game.map.id);
    this.centerCameraOnPlayer();
    this.onUiStateChange?.();
  }

  public centerCameraOnTile(tx: number, ty: number, z = 0, manualPan = true): void {
    const { width: mapW, height: mapH } = this.game.map;
    const tRot = toRotatedContinuous(tx, ty, mapW, mapH, this.rotation);
    const tScr = gridToScreen(tRot.rx, tRot.ry, z);
    const screenW =
      (this.app.renderer ? this.app.screen.width : 0) ||
      (typeof window !== 'undefined' ? window.innerWidth : 0) ||
      1280;
    const screenH =
      (this.app.renderer ? this.app.screen.height : 0) ||
      (typeof window !== 'undefined' ? window.innerHeight : 0) ||
      720;
    this.cameraOffsetX = screenW * 0.5 - tScr.x * this.zoom;
    this.cameraOffsetY = screenH * 0.53 - tScr.y * this.zoom;
    this.isManualCameraPanning = manualPan;
    this.cameraVelX = 0;
    this.cameraVelY = 0;
    this.targetZoom = this.zoom;
  }

  /**
   * Centers the camera on an NPC or world prop by its ID (e.g. from the objective tracker).
   * Returns true if a matching target was found in the current scene.
   */
  public focusCameraOnTarget(targetId: string): boolean {
    if (!targetId) return false;
    const npc = this.game.npcs.find((n) => n.id === targetId);
    if (npc) {
      this.centerCameraOnTile(npc.x, npc.y, npc.z, true);
      return true;
    }
    const prop = this.game.map.props.find((p) => p.id === targetId);
    if (prop) {
      this.centerCameraOnTile(prop.x, prop.y, 0, true);
      return true;
    }
    return false;
  }

  public centerCameraOnPlayer(): void {
    this.cancelPendingTouchCombatPreview();
    this.centerCameraOnTile(this.game.player.x, this.game.player.y, this.game.player.z, false);
  }

  public getCharacterTextures(actor: ActorEntity): CharacterDualFrameTextures {
    const fastHash = computeCharacterRecipeHash(actor.recipe);
    const cached = this.characterTextureCache.get(fastHash);
    if (cached) {
      // Refresh insertion order for true LRU eviction
      this.characterTextureCache.delete(fastHash);
      this.characterTextureCache.set(fastHash, cached);
      return cached;
    }

    const t0 = performance.now();
    const baked: BakedCharacterBuffers = bakeCharacterBuffers(actor.recipe);

    if (typeof document === 'undefined') {
      const headlessEntry: CharacterDualFrameTextures = {
        recipeHash: baked.recipeHash,
        albedoFrames: [],
        normalFrames: [],
        portraitDataUrl: 'data:image/png;base64,',
        bakeDurationMs: 0.5,
        baseScale: 64 / Math.max(1, baked.frameWidth),
        anchorY: baked.anchorY ?? 82 / 96
      };
      this.characterTextureCache.set(fastHash, headlessEntry);
      return headlessEntry;
    }

    const baseAlbedo = rgbaBufferToTexture(
      baked.albedoRGBA,
      baked.sheetWidth,
      baked.sheetHeight
    );
    const needNormalTex = this._bufferMode === 'normal_map';
    const baseNormal = needNormalTex
      ? rgbaBufferToTexture(baked.normalMaterialRGBA, baked.sheetWidth, baked.sheetHeight)
      : baseAlbedo;

    const albedoFrames: Texture[][] = [];
    const normalFrames: Texture[][] = needNormalTex ? [] : albedoFrames;

    for (let dir = 0; dir < baked.directions; dir++) {
      const dirAlbedo: Texture[] = [];
      const dirNormal: Texture[] | null = needNormalTex ? [] : null;
      for (let frame = 0; frame < baked.framesPerDirection; frame++) {
        const rect = new Rectangle(
          frame * baked.frameWidth,
          dir * baked.frameHeight,
          baked.frameWidth,
          baked.frameHeight
        );
        dirAlbedo.push(
          new Texture({
            source: baseAlbedo.source,
            frame: rect
          })
        );
        if (dirNormal) {
          dirNormal.push(
            new Texture({
              source: baseNormal.source,
              frame: rect
            })
          );
        }
      }
      albedoFrames.push(dirAlbedo);
      if (dirNormal) {
        normalFrames.push(dirNormal);
      }
    }

    // Extract South-West (dir 3) idle frame as crisp UI Paperdoll Portrait DataURL
    const portraitCanvas = document.createElement('canvas');
    portraitCanvas.width = baked.frameWidth;
    portraitCanvas.height = baked.frameHeight;
    const pCtx = portraitCanvas.getContext('2d');
    if (pCtx) {
      const fullCanvas = document.createElement('canvas');
      fullCanvas.width = baked.sheetWidth;
      fullCanvas.height = baked.sheetHeight;
      const fCtx = fullCanvas.getContext('2d');
      if (fCtx) {
        fCtx.putImageData(
          new ImageData(new Uint8ClampedArray(baked.albedoRGBA), baked.sheetWidth, baked.sheetHeight),
          0,
          0
        );
        pCtx.drawImage(
          fullCanvas,
          0,
          3 * baked.frameHeight,
          baked.frameWidth,
          baked.frameHeight,
          0,
          0,
          baked.frameWidth,
          baked.frameHeight
        );
      }
    }

    const bakeDurationMs = Math.max(0.4, Number((performance.now() - t0).toFixed(2)));
    this.lastBakeDurationMs = bakeDurationMs;

    const portraitDataUrl = portraitCanvas.toDataURL();
    portraitCanvas.width = 0;
    portraitCanvas.height = 0;

    const entry: CharacterDualFrameTextures = {
      recipeHash: baked.recipeHash,
      albedoFrames,
      normalFrames,
      portraitDataUrl,
      bakeDurationMs,
      baseScale: 64 / Math.max(1, baked.frameWidth),
      anchorY: baked.anchorY ?? 82 / 96
    };

    if (this.characterTextureCache.size >= 64) {
      const oldestKey = this.characterTextureCache.keys().next().value;
      if (oldestKey !== undefined) {
        const oldest = this.characterTextureCache.get(oldestKey);
        if (oldest) this.disposeCharacterTextureEntry(oldest);
        this.characterTextureCache.delete(oldestKey);
      }
    }
    this.characterTextureCache.set(fastHash, entry);
    return entry;
  }

  private ensureCustomTerrainTextureLoaded(terrain: TileTerrainType): void {
    if (getCustomTerrainBuffer(terrain) || this.customTerrainLoading.has(terrain)) {
      return;
    }
    const url = resolveCustomTerrainTextureUrl(terrain);
    if (!url || typeof Image === 'undefined' || typeof document === 'undefined') {
      return;
    }
    this.customTerrainLoading.add(terrain);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        if (this.isDestroyed) return;
        const size = Math.max(64, Math.min(512, img.naturalWidth || 512));
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, size, size);
        const imgData = ctx.getImageData(0, 0, size, size);
        setCustomTerrainBuffer(terrain, imgData.data, size, size);

        clearProceduralTileCache();
        clearTerrainTransitionCache();
        for (const pair of this.tileTextureCache.values()) {
          pair.albedo.destroy(true);
          pair.normalMat.destroy(true);
        }
        this.tileTextureCache.clear();
        for (const pair of this.transitionTextureCache.values()) {
          pair.albedo.destroy(true);
          pair.normalMat.destroy(true);
        }
        this.transitionTextureCache.clear();
        this.cachedFloorStaticKey = '';
      } finally {
        this.customTerrainLoading.delete(terrain);
      }
    };
    img.onerror = () => {
      this.customTerrainLoading.delete(terrain);
    };
    img.src = url;
  }

  private getTileTexturePair(
    terrain: TileTerrainType,
    z: number,
    variant = 0
  ): DualPbrTexturePair {
    this.ensureCustomTerrainTextureLoaded(terrain);
    const hasCustom = Boolean(getCustomTerrainBuffer(terrain));
    const key = `${terrain}_z${z}_v${variant}_ct${hasCustom ? 1 : 0}`;
    const existing = this.tileTextureCache.get(key);
    if (existing) return existing;

    const synth: SynthesizedPbrBufferPair = generateTilePbrBuffers(terrain, z, variant);
    const albedo = rgbaBufferToTexture(synth.albedoRGBA, synth.width, synth.height);
    const pair: DualPbrTexturePair = {
      albedo,
      normalMat:
        this._bufferMode === 'normal_map'
          ? rgbaBufferToTexture(synth.normalMaterialRGBA, synth.width, synth.height)
          : albedo,
      anchorX: synth.anchorX,
      anchorY: synth.anchorY
    };
    this.tileTextureCache.set(key, pair);
    return pair;
  }

  private getTransitionTexturePair(
    terrain: TileTerrainType,
    slot: TerrainEdgeSlot,
    kind: TerrainTransitionKind,
    variant = 0
  ): DualPbrTexturePair {
    this.ensureCustomTerrainTextureLoaded(terrain);
    const hasCustom = Boolean(getCustomTerrainBuffer(terrain));
    const key = `${terrain}_${slot}_${kind}_v${variant}_ct${hasCustom ? 1 : 0}`;
    const existing = this.transitionTextureCache.get(key);
    if (existing) return existing;

    const synth = generateTerrainTransitionPbr(terrain, slot, kind, variant);
    const albedo = rgbaBufferToTexture(synth.albedoRGBA, synth.width, synth.height);
    const pair: DualPbrTexturePair = {
      albedo,
      normalMat:
        this._bufferMode === 'normal_map'
          ? rgbaBufferToTexture(synth.normalMaterialRGBA, synth.width, synth.height)
          : albedo,
      anchorX: synth.anchorX,
      anchorY: synth.anchorY
    };
    this.transitionTextureCache.set(key, pair);
    return pair;
  }

  private getMicroFoliageTexturePair(variant: number): DualPbrTexturePair | null {
    const vNorm = ((variant % 8) + 8) % 8;
    const existing = this.microFoliageTextureCache.get(vNorm);
    if (existing) return existing;

    const synth = getOgaGroundMicroTuftPbr(vNorm);
    if (!synth) return null;

    const albedo = rgbaBufferToTexture(synth.albedoRGBA, synth.width, synth.height);
    const pair: DualPbrTexturePair = {
      albedo,
      normalMat:
        this._bufferMode === 'normal_map'
          ? rgbaBufferToTexture(synth.normalMaterialRGBA, synth.width, synth.height)
          : albedo,
      anchorX: synth.anchorX,
      anchorY: synth.anchorY
    };
    this.microFoliageTextureCache.set(vNorm, pair);
    return pair;
  }

  private loadCustomActorImageTexture(
    url: string,
    targetHeightPx: number,
    anchorX: number,
    anchorY: number,
    keyOutWhiteBackground: boolean,
    archetype: ActorMotionArchetype
  ): void {
    const cacheKey = `${url}|${targetHeightPx}|${anchorX}|${anchorY}|${archetype}`;
    if (this.customActorImageCache.has(cacheKey) || this.customActorLoadingUrls.has(cacheKey)) {
      return;
    }
    if (typeof Image === 'undefined' || typeof document === 'undefined') {
      return;
    }
    this.customActorLoadingUrls.add(cacheKey);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (this.isDestroyed) {
        this.customActorLoadingUrls.delete(cacheKey);
        return;
      }
      try {
        const targetH = Math.max(48, Math.min(320, Math.round(targetHeightPx)));
        const aspect = (img.naturalWidth || targetH) / Math.max(1, img.naturalHeight || targetH);
        const targetW = Math.max(48, Math.round(targetH * aspect));

        // Add generous transparent margin around the sprite so swinging paws, boots, and tails
        // NEVER clip against texture borders during 8-frame articulated limb rotation.
        const padX = Math.max(8, Math.round(targetW * 0.14));
        const padY = Math.max(6, Math.round(targetH * 0.12));
        const paddedW = targetW + padX * 2;
        const paddedH = targetH + padY * 2;
        const paddedAnchorX = (padX + anchorX * targetW) / paddedW;
        const paddedAnchorY = (padY + anchorY * targetH) / paddedH;

        const canvas = document.createElement('canvas');
        canvas.width = paddedW;
        canvas.height = paddedH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, padX, padY, targetW, targetH);

        const imgData = ctx.getImageData(0, 0, paddedW, paddedH);
        const px = imgData.data;
        if (keyOutWhiteBackground) {
          keyOutWhiteBackgroundRgba(px, paddedW, paddedH);
        }

        // Synthesize full multi-layer cut-out skeletal atlas:
        // 12 walk/gallop frames + 4 living-idle frames + combat wind-up / strike / recoil poses.
        const atlas = synthesizeArticulatedActorAtlas(px, paddedW, paddedH, archetype);
        const bakePair = (frameRgba: Uint8ClampedArray): DualPbrTexturePair => {
          const albedo = rgbaBufferToTexture(frameRgba, paddedW, paddedH);
          const normalMat =
            this.bufferMode === 'normal_map'
              ? rgbaBufferToTexture(synthesizeSpriteNormalMap(frameRgba, paddedW, paddedH), paddedW, paddedH)
              : albedo;
          return {
            albedo,
            normalMat,
            anchorX: paddedAnchorX,
            anchorY: paddedAnchorY
          };
        };

        const walkFrames = atlas.walkFrames.map(bakePair);
        // Reuse frame 0 texture for idleFrames[0] (identical untouched source pixels)
        const idleFrames = [walkFrames[0], ...atlas.idleFrames.slice(1).map(bakePair)];

        this.customActorImageCache.set(cacheKey, {
          walkFrames,
          idleFrames,
          attackWindup: bakePair(atlas.attackWindup),
          attackStrike: bakePair(atlas.attackStrike),
          attackFollowThrough: bakePair(atlas.attackFollowThrough),
          hitRecoil: bakePair(atlas.hitRecoil)
        });
      } finally {
        this.customActorLoadingUrls.delete(cacheKey);
      }
    };
    img.onerror = () => {
      this.customActorLoadingUrls.delete(cacheKey);
    };
    img.src = url;
  }

  private readonly spriteSheet3DPreloadQueue: Array<{ cacheKey: string; clip: SpriteSheet3DClipSpec }> = [];
  private readonly spriteSheet3DInFlightPromises = new Map<string, Promise<void>>();
  private spriteSheet3DPreloadTimer: ReturnType<typeof setTimeout> | null = null;
  private spriteSheet3DLoadEpoch = 0;
  private lastCombatWarmupActive = false;

  private getMax3DSpriteSheetBudget(): number {
    return this.isMobilePerfProfile ? 24 : 56;
  }

  private isSaveDataConnection(): boolean {
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } })?.connection;
    if (!conn) return false;
    return Boolean(conn.saveData || conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g');
  }

  private buildCurrentMap3DPreloadPlan() {
    const player = this.game.player;
    return selectMap3DPreloadClips(
      {
        id: player.id,
        name: player.recipe?.name,
        title: player.recipe?.title,
        isPlayer: true,
        mainHand: player.recipe?.equipment?.mainHand ?? undefined,
        tileX: player.tileX,
        tileY: player.tileY,
        isAlive: true
      },
      this.game.npcs.map((npc) => ({
        id: npc.id,
        name: npc.recipe?.name,
        title: npc.recipe?.title,
        isPlayer: false,
        mainHand: npc.recipe?.equipment?.mainHand ?? undefined,
        tileX: npc.tileX,
        tileY: npc.tileY,
        isHostile: Boolean(npc.combat?.isHostile),
        isAlive: !npc.combat || npc.combat.isAlive
      })),
      { isMobilePerfProfile: this.isMobilePerfProfile }
    );
  }

  /**
   * Synchronizes map-transition cleanup (off-map 3D sheet eviction & transient VFX reset)
   * BEFORE Stage-1 preloading starts, preventing renderFrame() from bumping spriteSheet3DLoadEpoch
   * mid-preload and discarding freshly loaded 3D clips.
   */
  public prepareForMapTransition(): void {
    const mapChanged =
      this.game.map.id !== this.lastRenderedMapId ||
      this.game.sceneLoadNonce !== this.lastRenderedSceneNonce;
    if (!mapChanged) return;
    if (this.lastRenderedMapId !== '') {
      this.evictOffMap3DSpriteSheets();
      this.evictOffMap2DTextureCaches();
      this.clearTransientSceneVfx();
    }
    this.lastRenderedMapId = this.game.map.id;
    this.lastRenderedSceneNonce = this.game.sceneLoadNonce;
  }

  private clearFloorStaticLayer(): void {
    const prevStatic = this.floorStaticLayer.removeChildren();
    for (const ch of prevStatic) ch.destroy();
    this.cachedFloorStaticKey = '';
    this.cachedFloorTintKey = '';
    this.cachedFloorStaticTintEntries = [];
    this.cachedWaterTiles = [];
  }

  private invalidateAliasedNormalTextures(): void {
    // Always detach & destroy floorStaticLayer sprites BEFORE destroying textures they reference
    this.clearFloorStaticLayer();
    this.tileTextureCache.evictMatching((pair) => pair.normalMat === pair.albedo);
    this.transitionTextureCache.evictMatching((pair) => pair.normalMat === pair.albedo);
    this.microFoliageTextureCache.evictMatching((pair) => pair.normalMat === pair.albedo);
    this.propTextureCache.evictMatching((pair) => pair.normalMat === pair.albedo);
    this.customPropImageCache.evictMatching((pair) => pair.normalMat === pair.albedo);
    this.customActorImageCache.evictMatching(
      (atlas) =>
        atlas.idleFrames.length > 0 && atlas.idleFrames[0].normalMat === atlas.idleFrames[0].albedo
    );
    for (const [key, clip] of Array.from(this.spriteSheet3DClipCache.entries())) {
      if (!clip.normalFrames) {
        for (const dir of clip.albedoFrames) {
          for (const t of dir) t.destroy(false);
        }
        clip.albedoBase.destroy(true);
        this.spriteSheet3DClipCache.delete(key);
      }
    }
    for (const [key, charTex] of Array.from(this.characterTextureCache.entries())) {
      if (charTex.normalFrames === charTex.albedoFrames) {
        this.disposeCharacterTextureEntry(charTex);
        this.characterTextureCache.delete(key);
      }
    }
  }

  private evictOffMap2DTextureCaches(): void {
    // Detach floorStaticLayer sprites BEFORE destroying transition/tile textures so PixiJS never renders a destroyed TextureSource
    this.clearFloorStaticLayer();
    // Always clear transition textures on map change (biome transitions are cheap to rebuild)
    this.transitionTextureCache.clear();
    clearTerrainTransitionCache();

    const propBudget = this.isMobilePerfProfile ? 64 : 128;
    const actorBudget = this.isMobilePerfProfile ? 32 : 64;

    if (this.customPropImageCache.size > propBudget) {
      const keepPropKeys = new Set<string>();
      for (const prop of this.game.map.props) {
        const spec = resolveCustomPropSprite({
          id: prop.id,
          kind: prop.kind,
          isOpen: prop.isOpen
        });
        if (spec) {
          keepPropKeys.add(
            `${spec.url}|${spec.targetWidthPx ?? 0}|${spec.anchorX ?? 0.5}|${spec.anchorY ?? 0.86}|${spec.allowMirrorX ? 1 : 0}`
          );
        }
      }
      this.customPropImageCache.evictOldestOutsideSet(keepPropKeys, propBudget);
    }

    if (this.propTextureCache.size > propBudget) {
      this.propTextureCache.evictOldestOutsideSet(new Set<string>(), propBudget);
    }

    if (this.customActorImageCache.size > actorBudget) {
      const keepActorKeys = new Set<string>();
      const actors = [this.game.player, ...this.game.npcs];
      for (const actor of actors) {
        const spec = resolveCustomActorSprite({
          id: actor.id,
          name: actor.recipe?.name,
          title: actor.recipe?.title,
          isPlayer: actor.id === this.game.player.id,
          mainHand: actor.recipe?.equipment?.mainHand ?? undefined
        });
        if (spec) {
          const th = spec.targetHeightPx ?? 84;
          const ax = spec.anchorX ?? 0.5;
          const ay = spec.anchorY ?? 0.88;
          const ko = spec.keyOutWhiteBackground ? 1 : 0;
          keepActorKeys.add(`${spec.frontUrl}|${th}|${ax}|${ay}|${ko}`);
          if (spec.backUrl) {
            keepActorKeys.add(`${spec.backUrl}|${th}|${ax}|${ay}|${ko}`);
          }
        }
      }
      this.customActorImageCache.evictOldestOutsideSet(keepActorKeys, actorBudget);
    }
  }

  private touchSpriteSheet3DCache(cacheKey: string) {
    const entry = this.spriteSheet3DClipCache.get(cacheKey);
    if (!entry) return undefined;
    // Promote to MRU (end of Map iteration order) so active hero/NPC clips are never evicted first
    this.spriteSheet3DClipCache.delete(cacheKey);
    this.spriteSheet3DClipCache.set(cacheKey, entry);
    return entry;
  }

  /**
   * Stage 1 (curtain blocking): preloads essential Idle + Walk 3D clips for the current map
   * with a safety timeout and real progress callback so actors never pop in when the curtain lifts.
   */
  public async preloadMapEssential3DClips(opts?: {
    timeoutMs?: number;
    onProgress?: (loaded: number, total: number) => void;
  }): Promise<{ loaded: number; total: number; timedOut: boolean }> {
    this.prepareForMapTransition();
    const plan = this.buildCurrentMap3DPreloadPlan();
    const total = plan.essential.length;
    if (total === 0 || typeof Image === 'undefined') {
      opts?.onProgress?.(total, total);
      return { loaded: total, total, timedOut: false };
    }

    let loaded = 0;
    const tasks = plan.essential.map(({ cacheKey, clip }) =>
      this.loadSpriteSheet3DClip(cacheKey, clip).finally(() => {
        loaded += 1;
        opts?.onProgress?.(loaded, total);
      })
    );

    const timeoutMs = opts?.timeoutMs ?? 2500;
    let timedOut = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    try {
      await Promise.race([
        Promise.all(tasks),
        new Promise<void>((resolve) => {
          timeoutId = setTimeout(() => {
            timedOut = true;
            resolve();
          }, timeoutMs);
        })
      ]);
    } finally {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    }

    return { loaded, total, timedOut };
  }

  /**
   * Stage 2 (background idle queue or immediate on combat start): warms up Run + Attack + Hit + Death
   * clips for the hero and nearest hostile actors while strictly respecting the mobile VRAM budget.
   */
  public scheduleCombat3DWarmup(opts?: { immediate?: boolean }): void {
    const immediate = Boolean(opts?.immediate);
    if (!immediate && this.isSaveDataConnection()) {
      return;
    }
    const plan = this.buildCurrentMap3DPreloadPlan();
    const maxBudget = this.getMax3DSpriteSheetBudget();

    for (const { cacheKey, clip } of plan.combatWarmup) {
      if (this.spriteSheet3DClipCache.has(cacheKey) || this.spriteSheet3DLoadingKeys.has(cacheKey)) {
        continue;
      }
      const projectedCount =
        this.spriteSheet3DClipCache.size +
        this.spriteSheet3DLoadingKeys.size +
        this.spriteSheet3DPreloadQueue.length;
      if (projectedCount >= maxBudget) {
        break;
      }
      if (immediate) {
        void this.loadSpriteSheet3DClip(cacheKey, clip);
      } else {
        this.enqueueSpriteSheet3DPreload(cacheKey, clip);
      }
    }
  }

  private enqueueSpriteSheet3DPreload(cacheKey: string, clip: SpriteSheet3DClipSpec): void {
    if (
      this.spriteSheet3DClipCache.has(cacheKey) ||
      this.spriteSheet3DLoadingKeys.has(cacheKey) ||
      this.spriteSheet3DPreloadQueue.some((item) => item.cacheKey === cacheKey)
    ) {
      return;
    }
    if (
      this.spriteSheet3DClipCache.size +
        this.spriteSheet3DLoadingKeys.size +
        this.spriteSheet3DPreloadQueue.length >=
      this.getMax3DSpriteSheetBudget()
    ) {
      return;
    }
    this.spriteSheet3DPreloadQueue.push({ cacheKey, clip });
    this.pumpSpriteSheet3DPreloadQueue();
  }

  private pumpSpriteSheet3DPreloadQueue(): void {
    if (this.spriteSheet3DPreloadTimer !== null || this.spriteSheet3DPreloadQueue.length === 0) {
      return;
    }
    this.spriteSheet3DPreloadTimer = setTimeout(() => {
      this.spriteSheet3DPreloadTimer = null;
      const next = this.spriteSheet3DPreloadQueue.shift();
      if (next) {
        void this.loadSpriteSheet3DClip(next.cacheKey, next.clip);
      }
      if (this.spriteSheet3DPreloadQueue.length > 0) {
        this.pumpSpriteSheet3DPreloadQueue();
      }
    }, 95);
  }

  private loadSpriteSheet3DClip(cacheKey: string, clip: SpriteSheet3DClipSpec): Promise<void> {
    if (this.spriteSheet3DClipCache.has(cacheKey)) {
      return Promise.resolve();
    }
    const existing = this.spriteSheet3DInFlightPromises.get(cacheKey);
    if (existing) {
      return existing;
    }
    if (typeof Image === 'undefined') return Promise.resolve();
    this.spriteSheet3DLoadingKeys.add(cacheKey);

    const sliceSheet = (baseTex: Texture, scaleRatio: number): Texture[][] => {
      const dirs: Texture[][] = [];
      const dirCount = Math.max(1, clip.directions.length);
      const cellW = clip.frameW * scaleRatio;
      const cellH = clip.frameH * scaleRatio;
      for (let d = 0; d < dirCount; d++) {
        const frames: Texture[] = [];
        for (let f = 0; f < clip.frames; f++) {
          const row = d * clip.rowsPerDirection + Math.floor(f / clip.columns);
          const col = f % clip.columns;
          const rect = new Rectangle(col * cellW, row * cellH, cellW, cellH);
          frames.push(new Texture({ source: baseTex.source, frame: rect }));
        }
        dirs.push(frames);
      }
      return dirs;
    };

    const loadImg = (url: string): Promise<HTMLImageElement> =>
      new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.decoding = 'async';
        img.onload = () => {
          if (typeof img.decode === 'function') {
            void img.decode().catch(() => undefined).finally(() => resolve(img));
          } else {
            resolve(img);
          }
        };
        img.onerror = () => reject(new Error(`Failed to load 3D sprite sheet: ${url}`));
        img.src = url;
      });

    const uploadToGpu = (tex: Texture): void => {
      try {
        const renderer = this.app?.renderer as
          | { texture?: { initSource?: (src: unknown) => void } }
          | undefined;
        renderer?.texture?.initSource?.(tex.source);
      } catch {
        // Headless / test environment without WebGL context
      }
    };

    const loadEpoch = this.spriteSheet3DLoadEpoch;
    const loadPromise = loadImg(clip.albedoUrl)
      .then(async (albedoImg) => {
        if (this.isDestroyed || loadEpoch !== this.spriteSheet3DLoadEpoch) return;
        // Downscale oversized 4096x4096 sheets off-main-thread so low-end GPUs use ~25 MB instead of 64 MB per clip
        let scaleRatio = 1.0;
        let texSource: HTMLImageElement | ImageBitmap = albedoImg;
        const natW = albedoImg.naturalWidth || 0;
        const natH = albedoImg.naturalHeight || 0;
        const maxSheetDim = this.isMobilePerfProfile ? 2048 : 2560;
        if (Math.max(natW, natH) > maxSheetDim && typeof createImageBitmap === 'function') {
          scaleRatio = this.isMobilePerfProfile ? 0.5 : 0.625;
          const rw = Math.max(64, Math.round(natW * scaleRatio));
          const rh = Math.max(64, Math.round(natH * scaleRatio));
          try {
            texSource = await createImageBitmap(albedoImg, {
              resizeWidth: rw,
              resizeHeight: rh,
              resizeQuality: 'high'
            });
          } catch {
            scaleRatio = 1.0;
            texSource = albedoImg;
          }
        }
        if (this.isDestroyed || loadEpoch !== this.spriteSheet3DLoadEpoch) {
          if (typeof ImageBitmap !== 'undefined' && texSource instanceof ImageBitmap) {
            texSource.close();
          }
          return;
        }
        const albedoBase = Texture.from(texSource);
        uploadToGpu(albedoBase);
        const albedoFrames = sliceSheet(albedoBase, scaleRatio);

        // Normal maps are only rendered in debug 'normal_map' buffer mode; skip 50% VRAM overhead in normal gameplay!
        let normalBase: Texture | null = null;
        let normalFrames: Texture[][] | null = null;
        if (clip.normalUrl && this.bufferMode === 'normal_map') {
          try {
            const normalImg = await loadImg(clip.normalUrl);
            if (this.isDestroyed || loadEpoch !== this.spriteSheet3DLoadEpoch) {
              for (const dir of albedoFrames) {
                for (const t of dir) t.destroy(false);
              }
              albedoBase.destroy(true);
              return;
            }
            let normalSource: HTMLImageElement | ImageBitmap = normalImg;
            let normalScaleRatio = 1.0;
            if (scaleRatio < 1.0 && typeof createImageBitmap === 'function') {
              const nw = normalImg.naturalWidth || 0;
              const nh = normalImg.naturalHeight || 0;
              if (nw > 0 && nh > 0) {
                try {
                  normalSource = await createImageBitmap(normalImg, {
                    resizeWidth: Math.max(64, Math.round(nw * scaleRatio)),
                    resizeHeight: Math.max(64, Math.round(nh * scaleRatio)),
                    resizeQuality: 'high'
                  });
                  normalScaleRatio = scaleRatio;
                } catch {
                  normalSource = normalImg;
                  normalScaleRatio = 1.0;
                }
              }
            }
            if (this.isDestroyed || loadEpoch !== this.spriteSheet3DLoadEpoch) {
              if (typeof ImageBitmap !== 'undefined' && normalSource instanceof ImageBitmap) {
                normalSource.close();
              }
              for (const dir of albedoFrames) {
                for (const t of dir) t.destroy(false);
              }
              albedoBase.destroy(true);
              return;
            }
            normalBase = Texture.from(normalSource);
            uploadToGpu(normalBase);
            normalFrames = sliceSheet(normalBase, normalScaleRatio);
          } catch {
            // Optional normal map failed; albedo still renders cleanly
          }
        }
        this.spriteSheet3DClipCache.set(cacheKey, {
          albedoBase,
          normalBase,
          albedoFrames,
          normalFrames,
          texDownscale: scaleRatio
        });
        // Enforce hard LRU VRAM budget (protecting active player hero clips from eviction)
        const maxBudget = this.getMax3DSpriteSheetBudget();
        if (this.spriteSheet3DClipCache.size > maxBudget) {
          const protectedKeys = new Set<string>([cacheKey]);
          const playerSpec = resolveCustomActorSprite({
            id: this.game.player.id,
            name: this.game.player.recipe?.name,
            title: this.game.player.recipe?.title,
            isPlayer: true,
            mainHand: this.game.player.recipe?.equipment?.mainHand ?? undefined
          });
          if (playerSpec?.spriteSheet3D) {
            for (const c of Object.values(playerSpec.spriteSheet3D.clips)) {
              if (c) protectedKeys.add(c.albedoUrl);
            }
          }
          for (const candidateKey of Array.from(this.spriteSheet3DClipCache.keys())) {
            if (this.spriteSheet3DClipCache.size <= maxBudget) break;
            if (protectedKeys.has(candidateKey)) continue;
            const oldEntry = this.spriteSheet3DClipCache.get(candidateKey);
            if (oldEntry) {
              for (const dir of oldEntry.albedoFrames) {
                for (const t of dir) t.destroy(false);
              }
              oldEntry.albedoBase.destroy(true);
              if (oldEntry.normalFrames) {
                for (const dir of oldEntry.normalFrames) {
                  for (const t of dir) t.destroy(false);
                }
              }
              oldEntry.normalBase?.destroy(true);
            }
            this.spriteSheet3DClipCache.delete(candidateKey);
          }
        }
      })
      .catch(() => {
        // Ignore transient load failure
      })
      .finally(() => {
        this.spriteSheet3DLoadingKeys.delete(cacheKey);
        this.spriteSheet3DInFlightPromises.delete(cacheKey);
      });

    this.spriteSheet3DInFlightPromises.set(cacheKey, loadPromise);
    return loadPromise;
  }

  private getCustomActorTexturePair(
    actor: ActorEntity,
    rotDir: Direction8,
    archetype: ActorMotionArchetype,
    pose:
      | { kind: 'walk'; frameIdx: number }
      | { kind: 'idle'; frameIdx: number }
      | { kind: 'attackWindup' }
      | { kind: 'attackStrike' }
      | { kind: 'attackFollowThrough' }
      | { kind: 'hitRecoil' },
    isDead = false
  ): { pair: DualPbrTexturePair; mirrorX: boolean; texScale?: number; isNative3D?: boolean } | null {
    const spec = resolveCustomActorSprite({
      id: actor.id,
      name: actor.recipe?.name,
      title: actor.recipe?.title,
      isPlayer: actor.id === this.game.player.id,
      mainHand: actor.recipe?.equipment?.mainHand ?? undefined
    });
    if (!spec) return null;

    if (spec.spriteSheet3D) {
      const sheetSpec = spec.spriteSheet3D;
      const isMovingNow = Boolean(actor.isMoving && actor.path && actor.path.length > 0);
      const isPlayerActor = actor.id === this.game.player.id;
      const wantsRun =
        isMovingNow &&
        ((isPlayerActor && this.game.isPlayerRunning) ||
          Boolean(actor.combat?.isHostile) ||
          this.game.combatState.active ||
          /galop|bieg|run/i.test(`${actor.id} ${actor.recipe?.name ?? ''}`));

      const isStealthActive = isPlayerActor && Boolean(this.game.isStealthActive);

      let desiredRole: SpriteSheet3DClipRole = 'idle';
      if (isDead) {
        desiredRole = 'death';
      } else if (actor.hitRecoilTimer && actor.hitRecoilTimer > 0) {
        desiredRole = 'hit';
      } else if (actor.attackAnimTimer && actor.attackAnimTimer > 0) {
        if (actor.attackVariant === 1 && sheetSpec.clips.attack_2) {
          desiredRole = 'attack_2';
        } else if (actor.attackVariant === 2 && sheetSpec.clips.attack_3) {
          desiredRole = 'attack_3';
        } else {
          desiredRole = 'attack';
        }
      } else if (isStealthActive && sheetSpec.clips.stealth_walk) {
        desiredRole = 'stealth_walk';
      } else if (wantsRun && sheetSpec.clips.run) {
        desiredRole = 'run';
      } else if (isMovingNow) {
        desiredRole = 'walk';
      } else if (this.game.combatState.active && sheetSpec.clips.idle_combat) {
        desiredRole = 'idle_combat';
      }

      let fidgetProgress: number | null = null;
      let isRestlessAfk = false;
      if (desiredRole !== 'idle') {
        this.actorIdleSinceSec.set(actor.id, this.elapsedSeconds);
      } else if (sheetSpec.clips.idle_fidget) {
        if (!this.actorIdleSinceSec.has(actor.id)) {
          this.actorIdleSinceSec.set(actor.id, this.elapsedSeconds);
        }
        const idleDur = Math.max(0, this.elapsedSeconds - (this.actorIdleSinceSec.get(actor.id) ?? this.elapsedSeconds));
        const fidgetClip = sheetSpec.clips.idle_fidget;
        const gentleDur = Math.max(1.8, fidgetClip.frames / Math.max(1, fidgetClip.fps));
        if (idleDur >= 180) {
          desiredRole = 'idle_fidget';
          isRestlessAfk = true;
        } else if (idleDur >= 5) {
          const cyclePos = (idleDur - 5) % (10 + gentleDur);
          if (cyclePos < gentleDur) {
            desiredRole = 'idle_fidget';
            fidgetProgress = Math.min(0.999, cyclePos / gentleDur);
          }
        }
      }

      const clip =
        sheetSpec.clips[desiredRole] ??
        sheetSpec.clips.walk ??
        sheetSpec.clips.idle;

      // Load the active clip immediately; stagger secondary clips 1-by-1 in background so startup never hitches.
      // For non-player NPCs outside combat, only preload idle/walk to keep VRAM tiny in crowded 3D hubs!
      if (clip) {
        this.loadSpriteSheet3DClip(clip.albedoUrl, clip);
      }
      const inCombat = this.game.combatState.active;
      for (const [roleKey, roleClip] of Object.entries(sheetSpec.clips)) {
        if (!roleClip || roleClip === clip) continue;
        if (
          !isPlayerActor &&
          !inCombat &&
          roleKey !== 'idle' &&
          roleKey !== 'walk' &&
          roleKey !== 'idle_fidget'
        ) {
          continue;
        }
        this.enqueueSpriteSheet3DPreload(roleClip.albedoUrl, roleClip);
      }

      if (clip) {
        const loadedClip = this.touchSpriteSheet3DCache(clip.albedoUrl);
        if (loadedClip && loadedClip.albedoFrames.length > 0) {
          const smoothVisDir =
            desiredRole !== 'death' && !this.reducedMotion
              ? this.actorVisualDir3D.get(actor.id)?.dir
              : undefined;
          const effectiveRotDir =
            smoothVisDir !== undefined ? rotateDirection8(smoothVisDir, this.rotation) : rotDir;
          let blenderDir = mapIsoDirection8ToBlenderDir(effectiveRotDir);
          if (desiredRole === 'death') {
            // Snap straight-on (front/back) death poses to clear side-profile angles
            // so defeated beasts are always unmistakably lying on their side ("od boku")
            if (blenderDir === 2) blenderDir = 1;
            else if (blenderDir === 3) blenderDir = 4;
            else if (blenderDir === 6) blenderDir = 5;
            else if (blenderDir === 7) blenderDir = 0;
          }
          const dirIdx = Math.min(loadedClip.albedoFrames.length - 1, Math.max(0, blenderDir));
          const dirFrames = loadedClip.albedoFrames[dirIdx];
          const frameCount = Math.max(1, dirFrames.length);
          let frameIdx = 0;

          if (desiredRole === 'death') {
            if (actor.isFallenCorpse) {
              frameIdx = frameCount - 1;
            } else {
              const deathDur = Math.max(DEATH_COLLAPSE_DURATION_SEC, frameCount / Math.max(1, clip.fps));
              const collapseElapsed = this.deathCollapseTimers.get(actor.id) ?? deathDur;
              const t = Math.min(1, Math.max(0, collapseElapsed / deathDur));
              frameIdx = Math.min(frameCount - 1, Math.floor(t * (frameCount - 1)));
            }
          } else if (desiredRole === 'hit' && actor.hitRecoilTimer && actor.hitRecoilTimer > 0) {
            const maxT = actor.hitRecoilMaxTimer || 0.5;
            const progress = Math.min(1, Math.max(0, 1 - actor.hitRecoilTimer / maxT));
            frameIdx = Math.min(frameCount - 1, Math.floor(progress * frameCount));
          } else if (
            (desiredRole === 'attack' || desiredRole === 'attack_2' || desiredRole === 'attack_3') &&
            actor.attackAnimTimer &&
            actor.attackAnimTimer > 0
          ) {
            const maxT = actor.attackAnimMaxTimer || 0.833;
            const progress = Math.min(1, Math.max(0, 1 - actor.attackAnimTimer / maxT));
            frameIdx = Math.min(frameCount - 1, Math.floor(progress * frameCount));
          } else if (desiredRole === 'stealth_walk' && !isMovingNow) {
            // Immediately crouch in place when stealth is toggled on (even before moving)
            frameIdx = 0;
          } else if (desiredRole === 'walk' || desiredRole === 'stealth_walk' || desiredRole === 'run') {
            // Distance-locked 3D gait phase: eliminates foot-sliding / ice-skating at any move speed!
            const totalDist = this.actorTotalDist.get(actor.id) ?? 0;
            const tilesPerCycle =
              desiredRole === 'run'
                ? (sheetSpec.runTilesPerCycle ?? 1.82)
                : desiredRole === 'stealth_walk'
                  ? (sheetSpec.walkTilesPerCycle ?? 0.92) * 0.85
                  : (sheetSpec.walkTilesPerCycle ?? 0.68);
            const phase = (totalDist / tilesPerCycle) % 1;
            frameIdx = ((Math.floor(phase * frameCount) % frameCount) + frameCount) % frameCount;
          } else if (desiredRole === 'idle_fidget' && fidgetProgress !== null) {
            frameIdx = Math.min(frameCount - 1, Math.floor(fidgetProgress * frameCount));
          } else if (desiredRole === 'idle_fidget' && isRestlessAfk) {
            const restlessFps = Math.max(18, clip.fps * 2.2);
            frameIdx =
              ((Math.floor(this.elapsedSeconds * restlessFps) % frameCount) + frameCount) %
              frameCount;
          } else {
            const seedOffset = (actor.id.charCodeAt(actor.id.length - 1) || 0) * 0.29;
            frameIdx =
              ((Math.floor((this.elapsedSeconds + seedOffset) * clip.fps) % frameCount) + frameCount) %
              frameCount;
          }

          const albedo = dirFrames[frameIdx];
          const normalMat = loadedClip.normalFrames?.[dirIdx]?.[frameIdx] ?? albedo;
          const dirAnchorY = sheetSpec.anchorYByDir?.[dirIdx] ?? sheetSpec.anchorY;
          return {
            pair: {
              albedo,
              normalMat,
              anchorX: sheetSpec.anchorX,
              anchorY: dirAnchorY
            },
            mirrorX: false,
            texScale: sheetSpec.frameScale / (loadedClip.texDownscale || 1),
            isNative3D: true
          };
        }
      }
    }
    const prevMotion = this.actorVisualMotion.get(actor.id);
    const fallbackMirrorX = prevMotion
      ? (spec.defaultFacing ?? 'right') === 'right'
        ? prevMotion.lastMoveScreenDirX < 0
        : prevMotion.lastMoveScreenDirX > 0
      : false;
    const orientation = resolveActorSpriteOrientation(
      rotDir,
      spec.defaultFacing ?? 'right',
      fallbackMirrorX
    );
    const url = orientation.view === 'back' && spec.backUrl ? spec.backUrl : spec.frontUrl;
    const targetH = spec.targetHeightPx ?? 84;
    const anchorX = spec.anchorX ?? 0.5;
    const anchorY = spec.anchorY ?? 0.88;
    const cacheKey = `${url}|${targetH}|${anchorX}|${anchorY}|${archetype}`;
    const loaded = this.customActorImageCache.get(cacheKey);
    if (loaded && loaded.walkFrames.length > 0) {
      let pair: DualPbrTexturePair;
      if (pose.kind === 'hitRecoil') {
        pair = loaded.hitRecoil;
      } else if (pose.kind === 'attackWindup') {
        pair = loaded.attackWindup;
      } else if (pose.kind === 'attackStrike') {
        pair = loaded.attackStrike;
      } else if (pose.kind === 'attackFollowThrough') {
        pair = loaded.attackFollowThrough;
      } else if (pose.kind === 'idle') {
        const idx =
          ((pose.frameIdx % loaded.idleFrames.length) + loaded.idleFrames.length) %
          loaded.idleFrames.length;
        pair = loaded.idleFrames[idx];
      } else {
        const idx =
          ((pose.frameIdx % loaded.walkFrames.length) + loaded.walkFrames.length) %
          loaded.walkFrames.length;
        pair = loaded.walkFrames[idx];
      }
      return { pair, mirrorX: orientation.mirrorX };
    }
    this.loadCustomActorImageTexture(
      url,
      targetH,
      anchorX,
      anchorY,
      spec.keyOutWhiteBackground === true,
      archetype
    );
    return null;
  }

  private loadCustomPropImageTexture(spec: CustomPropSpriteSpec): void {
    const cacheKey = `${spec.url}|${spec.targetWidthPx ?? 0}|${spec.anchorX ?? 0.5}|${spec.anchorY ?? 0.86}|${spec.allowMirrorX ? 1 : 0}`;
    if (this.customPropImageCache.has(cacheKey) || this.customPropLoadingUrls.has(cacheKey)) {
      return;
    }
    if (typeof Image === 'undefined' || typeof document === 'undefined') {
      return;
    }
    this.customPropLoadingUrls.add(cacheKey);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (this.isDestroyed) {
        this.customPropLoadingUrls.delete(cacheKey);
        return;
      }
      try {
        const targetW = Math.max(
          48,
          Math.min(512, Math.round(spec.targetWidthPx ?? Math.min(240, img.naturalWidth || 200)))
        );
        const aspect = (img.naturalHeight || targetW) / Math.max(1, img.naturalWidth || targetW);
        const targetH = Math.max(48, Math.round(targetW * aspect));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Key out white backgrounds at higher working resolution (up to 512px) BEFORE
        // downscaling to targetW x targetH so narrow slits (e.g. wattle weave, thin twigs)
        // never blur with white background into grey artifacts, and edges anti-alias cleanly.
        if (spec.keyOutWhiteBackground !== false) {
          const workW = Math.max(targetW, Math.min(512, img.naturalWidth || targetW));
          const workH = Math.max(targetH, Math.round(workW * aspect));
          const workCanvas = document.createElement('canvas');
          workCanvas.width = workW;
          workCanvas.height = workH;
          const workCtx = workCanvas.getContext('2d');
          if (workCtx) {
            workCtx.drawImage(img, 0, 0, workW, workH);
            const workData = workCtx.getImageData(0, 0, workW, workH);
            keyOutWhiteBackgroundRgba(workData.data, workW, workH);
            workCtx.putImageData(workData, 0, 0);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(workCanvas, 0, 0, targetW, targetH);
          } else {
            ctx.drawImage(img, 0, 0, targetW, targetH);
          }
        } else {
          ctx.drawImage(img, 0, 0, targetW, targetH);
        }

        let albedoTex: Texture;
        let normalTex: Texture;
        if (spec.keyOutWhiteBackground === false && this.bufferMode !== 'normal_map') {
          // Fast zero-readback path for pre-baked transparent WebP props (avoids main-thread getImageData + Sobel!)
          albedoTex = Texture.from(canvas);
          normalTex = albedoTex;
        } else {
          const imgData = ctx.getImageData(0, 0, targetW, targetH);
          const px = imgData.data;
          albedoTex = rgbaBufferToTexture(px, targetW, targetH);

          if (this.bufferMode === 'normal_map') {
            // Synthesize lightweight Sobel luminance normal map only when normal_map debug buffer is active
            const normalRGBA = new Uint8ClampedArray(targetW * targetH * 4);
            const lum = new Float32Array(targetW * targetH);
            for (let i = 0; i < targetW * targetH; i++) {
              lum[i] = (px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114) / 255;
            }
            for (let y = 0; y < targetH; y++) {
              for (let x = 0; x < targetW; x++) {
                const i = y * targetW + x;
                const i4 = i * 4;
                if (px[i4 + 3] < 10) {
                  normalRGBA[i4 + 3] = 0;
                  continue;
                }
                const lL = lum[y * targetW + Math.max(0, x - 1)];
                const lR = lum[y * targetW + Math.min(targetW - 1, x + 1)];
                const lU = lum[Math.max(0, y - 1) * targetW + x];
                const lD = lum[Math.min(targetH - 1, y + 1) * targetW + x];
                const nx = Math.max(-1, Math.min(1, (lL - lR) * 2.2));
                const ny = Math.max(-1, Math.min(1, (lU - lD) * 2.2 - 0.18));
                normalRGBA[i4] = Math.round((nx * 0.5 + 0.5) * 255);
                normalRGBA[i4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
                normalRGBA[i4 + 2] = 205;
                normalRGBA[i4 + 3] = px[i4 + 3];
              }
            }
            normalTex = rgbaBufferToTexture(normalRGBA, targetW, targetH);
          } else {
            normalTex = albedoTex;
          }
        }

        const pair: DualPbrTexturePair = {
          albedo: albedoTex,
          normalMat: normalTex,
          anchorX: spec.anchorX ?? 0.5,
          anchorY: spec.anchorY ?? 0.86,
          allowMirrorX: spec.allowMirrorX
        };
        this.customPropImageCache.set(cacheKey, pair);
      } finally {
        this.customPropLoadingUrls.delete(cacheKey);
      }
    };
    img.onerror = () => {
      this.customPropLoadingUrls.delete(cacheKey);
    };
    img.src = spec.url;
  }

  private getPropTexturePair(
    kind: PropKind,
    isOpen: boolean,
    rotW: number,
    rotH: number,
    variant = 0,
    propId?: string
  ): DualPbrTexturePair {
    const customSpec = resolveCustomPropSprite({ id: propId, kind, isOpen });
    if (customSpec) {
      const customKey = `${customSpec.url}|${customSpec.targetWidthPx ?? 0}|${customSpec.anchorX ?? 0.5}|${customSpec.anchorY ?? 0.86}|${customSpec.allowMirrorX ? 1 : 0}`;
      const loaded = this.customPropImageCache.get(customKey);
      if (loaded) return loaded;
      this.loadCustomPropImageTexture(customSpec);
    }

    const key = `${kind}_${isOpen ? 'open' : 'closed'}_${rotW}x${rotH}_v${variant}`;
    const existing = this.propTextureCache.get(key);
    if (existing) return existing;

    const synth = generatePropPbrBuffers(kind, isOpen, rotW, rotH, variant);
    const albedo = rgbaBufferToTexture(synth.albedoRGBA, synth.width, synth.height);
    const pair: DualPbrTexturePair = {
      albedo,
      normalMat:
        this._bufferMode === 'normal_map'
          ? rgbaBufferToTexture(synth.normalMaterialRGBA, synth.width, synth.height)
          : albedo,
      anchorX: synth.anchorX,
      anchorY: synth.anchorY
    };
    this.propTextureCache.set(key, pair);
    return pair;
  }

  /**
   * Frees GPU VRAM of 3D actor sprite sheets that belong only to NPCs from previous maps
   * (always retains the player hero and any actors present on the current map).
   */
  private evictOffMap3DSpriteSheets(): void {
    this.spriteSheet3DLoadEpoch += 1;
    if (this.spriteSheet3DClipCache.size === 0) return;
    const keepUrls = new Set<string>();
    const actors = [this.game.player, ...this.game.npcs];
    for (const actor of actors) {
      const spec = resolveCustomActorSprite({
        id: actor.id,
        name: actor.recipe?.name,
        title: actor.recipe?.title,
        isPlayer: actor.id === this.game.player.id,
        mainHand: actor.recipe?.equipment?.mainHand ?? undefined
      });
      if (spec?.spriteSheet3D) {
        for (const c of Object.values(spec.spriteSheet3D.clips)) {
          if (c) keepUrls.add(c.albedoUrl);
        }
      }
    }
    const crowSpec = getAmbientCrow3DSpec();
    if (crowSpec) {
      for (const c of Object.values(crowSpec.clips)) {
        if (c) keepUrls.add(c.albedoUrl);
      }
    }
    for (const faunaKind of ['deer', 'chicken', 'rat'] as const) {
      const fSpec = getAmbientFauna3DSpec(faunaKind);
      if (fSpec) {
        for (const c of Object.values(fSpec.clips)) {
          if (c) keepUrls.add(c.albedoUrl);
        }
      }
    }
    // Also drop queued preloads for off-map actors
    for (let i = this.spriteSheet3DPreloadQueue.length - 1; i >= 0; i -= 1) {
      if (!keepUrls.has(this.spriteSheet3DPreloadQueue[i].cacheKey)) {
        this.spriteSheet3DPreloadQueue.splice(i, 1);
      }
    }
    for (const [key, entry] of this.spriteSheet3DClipCache.entries()) {
      if (keepUrls.has(key)) continue;
      for (const dir of entry.albedoFrames) {
        for (const t of dir) t.destroy(false);
      }
      entry.albedoBase.destroy(true);
      if (entry.normalFrames) {
        for (const dir of entry.normalFrames) {
          for (const t of dir) t.destroy(false);
        }
      }
      entry.normalBase?.destroy(true);
      this.spriteSheet3DClipCache.delete(key);
    }
  }

  private clearCachedTextures(): void {
    this.tileTextureCache.clear();
    this.transitionTextureCache.clear();
    this.microFoliageTextureCache.clear();
    this.propTextureCache.clear();
    this.customPropImageCache.clear();
    this.customPropLoadingUrls.clear();
    this.customActorImageCache.clear();
    this.customActorLoadingUrls.clear();
    clearProceduralPropCache();
    clearGlionoxCaches();
    for (const clip of this.spriteSheet3DClipCache.values()) {
      for (const dir of clip.albedoFrames) {
        for (const t of dir) t.destroy(false);
      }
      if (clip.normalFrames) {
        for (const dir of clip.normalFrames) {
          for (const t of dir) t.destroy(false);
        }
      }
      clip.albedoBase.destroy(true);
      clip.normalBase?.destroy(true);
    }
    this.spriteSheet3DClipCache.clear();
    this.spriteSheet3DLoadingKeys.clear();
    this.customTerrainLoading.clear();
    const prevStatic = this.floorStaticLayer.removeChildren();
    for (const ch of prevStatic) ch.destroy();
    this.cachedFloorStaticKey = '';
    this.cachedFloorTintKey = '';
    this.cachedFloorStaticTintEntries = [];
    this.cachedWaterTiles = [];
  }

  private clearTransientSceneVfx(): void {
    this.particles.length = 0;
    this.smokeEmitAcc = 0;
    for (const sp of this.smokeSpritePool) {
      sp.visible = false;
    }
    this.ambientBirds.length = 0;
    this.ambientBirdCooldown = 2.5;
    this.perchedCrows.length = 0;
    this.perchedCrowsMapKey = '';
    this.ambientFauna.length = 0;
    this.actorGhostHpRatios.clear();
    this.lastHpBarElapsedSec = this.elapsedSeconds;
    this.slashArcs.length = 0;
    this.projectiles.length = 0;
    this.combatShockwaves.length = 0;
    this.groundDecals.length = 0;
    this.rainRipples.length = 0;
    this.lightningFlashIntensity = 0;
    this.shockwaves.length = 0;
    this.hitFlashTimers.clear();
    this.footstepDustCooldowns.clear();
    this.actorVisualMotion.clear();
    this.propReactions.clear();
    this.propOcclusionAlpha.clear();
    this.combatFocusActorId = null;
    this.dialogueFocusActorId = null;
    this.preDialogueZoom = null;
    this.combatZoomPunchBase = null;
    this.combatZoomPunchRestoreTimer = 0;
    this.pendingTouchCombatPreview = null;
    this.explorationAttackMode = false;
    this.knownOpenChestIds.clear();
    this.deathCollapseTimers.clear();
    this.actorTotalDist.clear();
    this.actorIdleSinceSec.clear();
    this.actorVisualDir3D.clear();
    this.dodgeTimers.clear();
    this.lastActorPos.clear();
    this.cachedCombatReachKey = '';
    this.cachedHoverPathKey = '';
    this.cachedHoverPath = [];
  }

  private disposeCharacterTextureEntry(charTex: CharacterDualFrameTextures): void {
    const destroyedSources = new Set<unknown>();
    const disposeGrid = (grid: Texture[][]): void => {
      for (const row of grid) {
        for (const t of row) {
          if (t === Texture.EMPTY) continue;
          const src = t.source;
          t.destroy(false);
          if (src && !destroyedSources.has(src)) {
            destroyedSources.add(src);
            src.destroy();
          }
        }
      }
    };
    disposeGrid(charTex.albedoFrames);
    if (charTex.normalFrames !== charTex.albedoFrames) {
      disposeGrid(charTex.normalFrames);
    }
  }

  public destroy(): void {
    this.isDestroyed = true;
    if (this.spriteSheet3DPreloadTimer !== null) {
      clearTimeout(this.spriteSheet3DPreloadTimer);
      this.spriteSheet3DPreloadTimer = null;
    }
    this.spriteSheet3DPreloadQueue.length = 0;
    this.unsubscribeCombatAttack?.();
    this.unsubscribeCombatAttack = null;
    this.unsubscribeCombatSwing?.();
    this.unsubscribeCombatSwing = null;
    this.inputAbortController?.abort();
    this.inputAbortController = null;

    this.clearTransientSceneVfx();
    this.clearCachedTextures();

    for (const charTex of this.characterTextureCache.values()) {
      this.disposeCharacterTextureEntry(charTex);
    }
    this.characterTextureCache.clear();
    this.displayPool.destroy();
    for (const sp of this.smokeSpritePool) {
      if (!sp.destroyed) sp.destroy();
    }
    this.smokeSpritePool.length = 0;
    for (const tex of this.smokeTextures) {
      tex.destroy(true);
    }
    this.smokeTextures.length = 0;
    if (this.warmGlowTexture) {
      this.warmGlowTexture.destroy(true);
      this.warmGlowTexture = null;
    }
    if (this.snowflakeTexture) {
      this.snowflakeTexture.destroy(true);
      this.snowflakeTexture = null;
    }

    if (this.postFilter) {
      this.postFilter.destroy();
      this.postFilter = null;
    }

    try {
      this.app.destroy(true, { children: true, texture: true });
    } catch {
      // Ignore if Pixi app was never mounted/initialized
    }
  }

  private bindInputEvents(canvas: HTMLCanvasElement): void {
    this.inputAbortController?.abort();
    this.inputAbortController = new AbortController();
    const { signal } = this.inputAbortController;

    window.addEventListener('keydown', (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (document.querySelector(BLOCKING_MODAL_SELECTOR)) {
        this.keysDown.clear();
        this.isHighlightAltHeld = false;
        return;
      }
      if (e.key === 'Alt') {
        e.preventDefault();
        this.isHighlightAltHeld = true;
        return;
      }
      const k = e.key.toLowerCase();
      this.keysDown.add(k);
      if (k === 'q') {
        this.rotateCamera(-1);
      } else if (k === 'e') {
        this.rotateCamera(1);
      } else if (k === 'home' || k === 'f') {
        this.centerCameraOnPlayer();
      } else if (k === 'r' && this.activeTool === 'place_prop') {
        this.editorPropOrientation =
          this.editorPropOrientation === '1x1'
            ? '2x1'
            : this.editorPropOrientation === '2x1'
              ? '1x2'
              : '1x1';
        this.onUiStateChange?.();
      }
    }, { signal });

    window.addEventListener('keyup', (e) => {
      if (e.key === 'Alt') {
        this.isHighlightAltHeld = false;
      }
      this.keysDown.delete(e.key.toLowerCase());
    }, { signal });

    window.addEventListener('blur', () => {
      this.isHighlightAltHeld = false;
      this.keysDown.clear();
    }, { signal });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });

    canvas.addEventListener(
      'wheel',
      (e) => {
        if (document.querySelector(BLOCKING_MODAL_SELECTOR)) return;
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        this.zoomAnchorX = e.clientX - rect.left;
        this.zoomAnchorY = e.clientY - rect.top;
        const factor = e.deltaY < 0 ? 1.15 : 0.87;
        this.targetZoom = Math.min(1.85, Math.max(0.55, Number((this.targetZoom * factor).toFixed(2))));
        if (this.activeTool !== 'interact') {
          this.onUiStateChange?.();
        }
      },
      { passive: false, signal }
    );

    canvas.style.touchAction = 'none';

    const TOUCH_DRAG_THRESHOLD_PX = 12;
    const TOUCH_LONG_PRESS_MS = 450;
    const TOUCH_DOUBLE_TAP_MS = 380;
    const TOUCH_DOUBLE_TAP_RADIUS_PX = 56;
    const activeTouchPointers = new Map<number, { x: number; y: number }>();
    let touchTapCandidate: {
      pointerId: number;
      startX: number;
      startY: number;
      lastX: number;
      lastY: number;
      dragged: boolean;
      longPressed: boolean;
    } | null = null;
    let touchLongPressTimer: number | null = null;
    let touchInspectClearTimer: number | null = null;
    let lastTouchTapMs = 0;
    let lastTouchTapX = 0;
    let lastTouchTapY = 0;
    let pinchLastDist: number | null = null;
    let pinchLastMid: { x: number; y: number } | null = null;

    const clearTouchLongPressTimer = (): void => {
      if (touchLongPressTimer !== null) {
        window.clearTimeout(touchLongPressTimer);
        touchLongPressTimer = null;
      }
    };

    const clearTouchInspectPill = (): void => {
      if (touchInspectClearTimer !== null) {
        window.clearTimeout(touchInspectClearTimer);
        touchInspectClearTimer = null;
      }
    };

    signal.addEventListener('abort', () => {
      clearTouchLongPressTimer();
      clearTouchInspectPill();
    });

    const findTouchTargetNearScreenPoint = (
      clientX: number,
      clientY: number
    ): {
      hostileNpcId?: string;
      npcId?: string;
      corpseId?: string;
      propId?: string;
    } => {
      const rect = canvas.getBoundingClientRect();
      const tapX = clientX - rect.left;
      const tapY = clientY - rect.top;
      const mapW = this.game.map.width;
      const mapH = this.game.map.height;

      const toCanvasPoint = (wx: number, wy: number, wz: number) => {
        const rot = toRotatedContinuous(wx, wy, mapW, mapH, this.rotation);
        const scr = gridToScreen(rot.rx, rot.ry, wz);
        return {
          x: scr.x * this.zoom + this.cameraOffsetX,
          y: scr.y * this.zoom + this.cameraOffsetY
        };
      };

      const npcHitRadiusX = Math.max(46, 48 * this.zoom);
      const npcHitRadiusY = Math.max(58, 62 * this.zoom);
      let bestHostile: { id: string; score: number } | null = null;
      let bestNpc: { id: string; score: number } | null = null;
      let bestCorpse: { id: string; score: number } | null = null;

      for (const npc of this.game.npcs) {
        const isAlive = !npc.combat || npc.combat.isAlive;
        const pt = toCanvasPoint(npc.x, npc.y, npc.z);
        const centerY = isAlive ? pt.y - 26 * this.zoom : pt.y - 10 * this.zoom;
        const dx = (tapX - pt.x) / npcHitRadiusX;
        const dy = (tapY - centerY) / (isAlive ? npcHitRadiusY : Math.max(42, 44 * this.zoom));
        const distSq = dx * dx + dy * dy;
        if (distSq > 1) continue;

        if (isAlive) {
          if (npc.combat?.isHostile && (!bestHostile || distSq < bestHostile.score)) {
            bestHostile = { id: npc.id, score: distSq };
          }
          if (!bestNpc || distSq < bestNpc.score) {
            bestNpc = { id: npc.id, score: distSq };
          }
        } else if (!bestCorpse || distSq < bestCorpse.score) {
          bestCorpse = { id: npc.id, score: distSq };
        }
      }

      if (bestHostile || bestNpc || bestCorpse) {
        return {
          hostileNpcId: bestHostile?.id,
          npcId: bestNpc?.id,
          corpseId: bestCorpse?.id
        };
      }

      const propHitRadiusX = Math.max(44, 46 * this.zoom);
      const propHitRadiusY = Math.max(44, 46 * this.zoom);
      let bestProp: { id: string; score: number } | null = null;
      for (const prop of this.game.map.props) {
        if (!prop.interactive) continue;
        const cx = prop.x + prop.sizeX * 0.5;
        const cy = prop.y + prop.sizeY * 0.5;
        const pt = toCanvasPoint(cx, cy, prop.z);
        const dx = (tapX - pt.x) / propHitRadiusX;
        const dy = (tapY - (pt.y - 14 * this.zoom)) / propHitRadiusY;
        const distSq = dx * dx + dy * dy;
        if (distSq <= 1 && (!bestProp || distSq < bestProp.score)) {
          bestProp = { id: prop.id, score: distSq };
        }
      }

      return { propId: bestProp?.id };
    };

    let lastLeftClickMs = 0;
    let lastLeftClickX = 0;
    let lastLeftClickY = 0;

    const executePrimaryInteractAt = (
      clientX: number,
      clientY: number,
      isTouch = false,
      isDoubleClick = false
    ): void => {
      this.isManualCameraPanning = false;
      this.updateHoveredTileFromPointer(clientX, clientY);
      const touchFallback =
        isTouch && this.activeTool === 'interact'
          ? findTouchTargetNearScreenPoint(clientX, clientY)
          : null;

      if (!this.hoveredWorldTile && !touchFallback) return;
      const x = this.hoveredWorldTile?.x ?? -999;
      const y = this.hoveredWorldTile?.y ?? -999;

      if (this.activeTool !== 'interact') {
        if (!this.hoveredWorldTile) return;
        const isContinuousTool =
          this.activeTool === 'paint_terrain' ||
          this.activeTool === 'raise_elevation' ||
          this.activeTool === 'lower_elevation' ||
          this.activeTool === 'flatten_elevation' ||
          this.activeTool === 'remove_prop';
        if (isContinuousTool) {
          this.isPaintingWithBrush = true;
          this.lastPaintedTileKey = `${x},${y}`;
        }
        this.applyEditorToolAtTile(x, y);
        this.onUiStateChange?.();
        return;
      }

      if (this.explorationAttackMode && !this.game.combatState.active) {
        const hostileAtTile =
          this.game.npcs.find(
            (n) =>
              n.tileX === x &&
              n.tileY === y &&
              n.combat?.isHostile &&
              n.combat.isAlive
          ) ??
          (touchFallback?.hostileNpcId
            ? this.game.npcs.find((n) => n.id === touchFallback.hostileNpcId)
            : undefined);
        this.explorationAttackMode = false;
        if (hostileAtTile) {
          this.game.commandAttackEnemyFromExploration(hostileAtTile.id);
        } else {
          this.game.addLog('Anulowano celowanie — kliknij przeciwnika, aby rozpocząć walkę.', 'info');
        }
        this.onUiStateChange?.();
        return;
      }

      // Standard cRPG interaction / movement (prefer hostile targets during active combat)
      const npcAtTile = this.game.combatState.active
        ? this.game.npcs.find(
            (n) => n.tileX === x && n.tileY === y && n.combat?.isHostile && n.combat.isAlive
          ) ??
          (touchFallback?.hostileNpcId
            ? this.game.npcs.find((n) => n.id === touchFallback.hostileNpcId && n.combat?.isAlive)
            : undefined) ??
          this.game.npcs.find(
            (n) => n.tileX === x && n.tileY === y && (!n.combat || n.combat.isAlive)
          ) ??
          (touchFallback?.npcId
            ? this.game.npcs.find((n) => n.id === touchFallback.npcId)
            : undefined)
        : this.game.npcs.find(
            (n) => n.tileX === x && n.tileY === y && (!n.combat || n.combat.isAlive)
          ) ??
          (touchFallback?.npcId
            ? this.game.npcs.find((n) => n.id === touchFallback.npcId)
            : undefined);
      if (npcAtTile) {
        this.game.commandTalkToNpc(npcAtTile.id);
        this.onUiStateChange?.();
        return;
      }

      const deadNpcAtTile =
        this.game.npcs.find(
          (n) => n.tileX === x && n.tileY === y && n.combat && !n.combat.isAlive
        ) ??
        (touchFallback?.corpseId
          ? this.game.npcs.find((n) => n.id === touchFallback.corpseId)
          : undefined);
      if (deadNpcAtTile) {
        this.game.commandLootCorpse(deadNpcAtTile.id);
        this.onUiStateChange?.();
        return;
      }

      const propAtTile =
        (this.hoveredWorldTile ? this.game.getPropAtTile(x, y) : undefined) ??
        (touchFallback?.propId
          ? this.game.map.props.find((p) => p.id === touchFallback.propId)
          : undefined);
      if (propAtTile && propAtTile.interactive) {
        const prevMapId = this.game.map.id;
        this.game.commandInteractWithProp(propAtTile.id);
        if (this.game.map.id !== prevMapId) {
          this.centerCameraOnPlayer();
        }
        this.onUiStateChange?.();
        return;
      }

      if (!this.hoveredWorldTile) return;
      this.game.commandPlayerMoveTo(x, y, isDoubleClick);
    };

    this.touchCombatExecutor = (cx, cy) => executePrimaryInteractAt(cx, cy, true);

    canvas.addEventListener('pointerdown', (e) => {
      if (document.querySelector(BLOCKING_MODAL_SELECTOR)) {
        return;
      }

      if (e.pointerType === 'touch') {
        activeTouchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activeTouchPointers.size === 1) {
          clearTouchLongPressTimer();
          clearTouchInspectPill();
          const startX = e.clientX;
          const startY = e.clientY;
          touchTapCandidate = {
            pointerId: e.pointerId,
            startX,
            startY,
            lastX: startX,
            lastY: startY,
            dragged: false,
            longPressed: false
          };
          pinchLastDist = null;
          pinchLastMid = null;
          touchLongPressTimer = window.setTimeout(() => {
            touchLongPressTimer = null;
            if (
              !touchTapCandidate ||
              touchTapCandidate.pointerId !== e.pointerId ||
              touchTapCandidate.dragged ||
              activeTouchPointers.size !== 1 ||
              document.querySelector(BLOCKING_MODAL_SELECTOR)
            ) {
              return;
            }
            touchTapCandidate.longPressed = true;
            this.updateHoveredTileFromPointer(startX, startY);
            const hit = findTouchTargetNearScreenPoint(startX, startY);
            const hostileNpc = hit.hostileNpcId
              ? this.game.npcs.find((n) => n.id === hit.hostileNpcId)
              : undefined;
            const anyNpc = hit.npcId
              ? this.game.npcs.find((n) => n.id === hit.npcId)
              : undefined;
            const corpseNpc = hit.corpseId
              ? this.game.npcs.find((n) => n.id === hit.corpseId)
              : undefined;
            const prop = hit.propId
              ? this.game.map.props.find((p) => p.id === hit.propId)
              : undefined;

            if (hostileNpc) {
              const hpText = hostileNpc.combat
                ? `${hostileNpc.combat.hp}/${hostileNpc.combat.maxHp} PŻ`
                : 'Wróg';
              if (this.game.combatState.active) {
                this.onCombatEnemyHoverChange?.(hostileNpc.id);
                const preview = this.getCombatEnemyHoverPreview?.(hostileNpc.id);
                this.onHoverActionChange?.({
                  name: `${hostileNpc.recipe.name} (${hpText})`,
                  action: preview?.badgeText || 'Wróg w walce',
                  clientX: startX,
                  clientY: startY
                });
              } else {
                this.onHoverActionChange?.({
                  name: `${hostileNpc.recipe.name} (${hpText})`,
                  action: 'Wróg · Tapnij, aby zaatakować',
                  clientX: startX,
                  clientY: startY
                });
              }
              this.spawnTouchTapRipple(hostileNpc.tileX, hostileNpc.tileY, hostileNpc.z, 0x38bdf8);
            } else if (anyNpc) {
              this.onHoverActionChange?.({
                name: anyNpc.recipe.name,
                action: 'Porozmawiaj',
                clientX: startX,
                clientY: startY
              });
              this.spawnTouchTapRipple(anyNpc.tileX, anyNpc.tileY, anyNpc.z, 0x38bdf8);
            } else if (corpseNpc) {
              this.onHoverActionChange?.({
                name: corpseNpc.recipe.name,
                action: 'Przeszukaj zwłoki',
                clientX: startX,
                clientY: startY
              });
              this.spawnTouchTapRipple(corpseNpc.tileX, corpseNpc.tileY, corpseNpc.z, 0x38bdf8);
            } else if (prop) {
              this.onHoverActionChange?.({
                name: prop.name || prop.kind || 'Obiekt',
                action: 'Zbadaj / Użyj',
                clientX: startX,
                clientY: startY
              });
              this.spawnTouchTapRipple(prop.x, prop.y, prop.z, 0x38bdf8);
            } else if (this.hoveredWorldTile) {
              this.onHoverActionChange?.({
                name: `Pole (${this.hoveredWorldTile.x}, ${this.hoveredWorldTile.y})`,
                action: 'Teren · 2× tapnij, aby biec',
                clientX: startX,
                clientY: startY
              });
              this.spawnTouchTapRipple(
                this.hoveredWorldTile.x,
                this.hoveredWorldTile.y,
                this.hoveredWorldTile.z,
                0x38bdf8
              );
            }

            touchInspectClearTimer = window.setTimeout(() => {
              touchInspectClearTimer = null;
              this.onHoverActionChange?.(null);
            }, 2800);
          }, TOUCH_LONG_PRESS_MS);
        } else if (activeTouchPointers.size === 2) {
          // 2-finger pinch-to-zoom & pan cancels any pending 1-finger tap, preview or long-press
          clearTouchLongPressTimer();
          touchTapCandidate = null;
          this.cancelPendingTouchCombatPreview();
          const pts = Array.from(activeTouchPointers.values());
          pinchLastDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          pinchLastMid = {
            x: (pts[0].x + pts[1].x) * 0.5,
            y: (pts[0].y + pts[1].y) * 0.5
          };
          this.isManualCameraPanning = true;
        }
        return;
      }

      if (e.button === 2 && !this.game.combatState.active && this.activeTool === 'interact') {
        this.updateHoveredTileFromPointer(e.clientX, e.clientY);
        if (this.hoveredWorldTile) {
          const { x, y } = this.hoveredWorldTile;
          const hostileAtTile = this.game.npcs.find(
            (n) =>
              n.tileX === x &&
              n.tileY === y &&
              n.combat?.isHostile &&
              n.combat.isAlive
          );
          if (hostileAtTile) {
            this.explorationAttackMode = false;
            this.game.commandAttackEnemyFromExploration(hostileAtTile.id);
            this.onUiStateChange?.();
            return;
          }
        }
      }

      if (e.button === 1 || e.button === 2) {
        this.isDraggingCamera = true;
        this.isManualCameraPanning = true;
        this.dragLastX = e.clientX;
        this.dragLastY = e.clientY;
        return;
      }

      if (e.button === 0) {
        const now = performance.now();
        const isDoubleClick =
          now - lastLeftClickMs <= 360 &&
          Math.hypot(e.clientX - lastLeftClickX, e.clientY - lastLeftClickY) <= 40;
        lastLeftClickMs = isDoubleClick ? 0 : now;
        lastLeftClickX = e.clientX;
        lastLeftClickY = e.clientY;
        executePrimaryInteractAt(e.clientX, e.clientY, false, isDoubleClick);
      }
    }, { signal });

    const onPointerOrMouseMove = (e: MouseEvent | PointerEvent): void => {
      if ('pointerType' in e && e.pointerType === 'touch') {
        if (!activeTouchPointers.has(e.pointerId)) return;
        activeTouchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (activeTouchPointers.size === 2) {
          const pts = Array.from(activeTouchPointers.values());
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          const mid = {
            x: (pts[0].x + pts[1].x) * 0.5,
            y: (pts[0].y + pts[1].y) * 0.5
          };
          const rect = canvas.getBoundingClientRect();
          const anchorX = mid.x - rect.left;
          const anchorY = mid.y - rect.top;
          if (pinchLastDist !== null && pinchLastDist > 8) {
            const scaleRatio = dist / pinchLastDist;
            const nextZoom = Math.min(1.85, Math.max(0.55, this.zoom * scaleRatio));
            const appliedRatio = nextZoom / this.zoom;
            this.zoom = nextZoom;
            this.targetZoom = nextZoom;
            this.zoomAnchorX = null;
            this.zoomAnchorY = null;
            this.cameraOffsetX = anchorX - (anchorX - this.cameraOffsetX) * appliedRatio;
            this.cameraOffsetY = anchorY - (anchorY - this.cameraOffsetY) * appliedRatio;
          }
          if (pinchLastMid !== null) {
            this.cameraOffsetX += mid.x - pinchLastMid.x;
            this.cameraOffsetY += mid.y - pinchLastMid.y;
          }
          pinchLastDist = dist;
          pinchLastMid = mid;
          this.isManualCameraPanning = true;
          return;
        }

        if (touchTapCandidate && touchTapCandidate.pointerId === e.pointerId) {
          const totalMoved = Math.hypot(
            e.clientX - touchTapCandidate.startX,
            e.clientY - touchTapCandidate.startY
          );
          if (!touchTapCandidate.dragged && totalMoved >= TOUCH_DRAG_THRESHOLD_PX) {
            clearTouchLongPressTimer();
            touchTapCandidate.dragged = true;
            this.isManualCameraPanning = true;
          }
          if (touchTapCandidate.dragged) {
            this.cameraOffsetX += e.clientX - touchTapCandidate.lastX;
            this.cameraOffsetY += e.clientY - touchTapCandidate.lastY;
          }
          touchTapCandidate.lastX = e.clientX;
          touchTapCandidate.lastY = e.clientY;
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      const isBlockingModalOpen = Boolean(document.querySelector(BLOCKING_MODAL_SELECTOR));
      if (isBlockingModalOpen) {
        this.isDraggingCamera = false;
        this.isPaintingWithBrush = false;
        this.hoveredWorldTile = null;
        this.updateEdgePanPointerState(e.clientX, e.clientY, true, true);
        if (canvas.style.cursor !== 'default') {
          canvas.style.cursor = 'default';
        }
        return;
      }
      const overUi = Boolean(
        target?.closest(
          '.top-bar, .top-bar button, .hero-card, .chronicle-log.expanded, .chronicle-log .chronicle-toggle-btn, .chronicle-log .combat-tab-btn, .chronicle-log .combat-report-tag-btn, .combat-top-banner, .combat-unified-dock, .combat-tactical-bar, .combat-live-log, .combat-confirm-backdrop, .combat-report-modal-backdrop, .item-details-backdrop, .character-backdrop, .character-drawer, .credits-modal-backdrop, .credits-modal-window, .inventory-drawer, .inspector-card, .inspector-expand-btn, .dialogue-modal, .ostrze-overlay'
        )
      );
      this.updateEdgePanPointerState(e.clientX, e.clientY, true, overUi);

      if (this.isDraggingCamera) {
        const dx = e.clientX - this.dragLastX;
        const dy = e.clientY - this.dragLastY;
        this.dragLastX = e.clientX;
        this.dragLastY = e.clientY;
        this.cameraOffsetX += dx;
        this.cameraOffsetY += dy;
        return;
      }
      if (overUi) {
        this.hoveredWorldTile = null;
        return;
      }
      this.updateHoveredTileFromPointer(e.clientX, e.clientY);
      if (this.isPaintingWithBrush && this.hoveredWorldTile && !overUi) {
        const key = `${this.hoveredWorldTile.x},${this.hoveredWorldTile.y}`;
        if (key !== this.lastPaintedTileKey) {
          this.lastPaintedTileKey = key;
          this.applyEditorToolAtTile(this.hoveredWorldTile.x, this.hoveredWorldTile.y);
          this.onUiStateChange?.();
        }
      }
    };

    if (typeof window !== 'undefined') {
      const hasPointer = 'PointerEvent' in (window as object);
      if (hasPointer) {
        window.addEventListener('pointermove', onPointerOrMouseMove, { passive: true, signal });
      } else {
        window.addEventListener('mousemove', onPointerOrMouseMove, { passive: true, signal });
      }
    }

    const handleTouchPointerEnd = (e: PointerEvent, isCancel: boolean): void => {
      if (e.pointerType !== 'touch') return;
      activeTouchPointers.delete(e.pointerId);
      if (activeTouchPointers.size < 2) {
        pinchLastDist = null;
        pinchLastMid = null;
      }
      if (touchTapCandidate && touchTapCandidate.pointerId === e.pointerId) {
        clearTouchLongPressTimer();
        const shouldTap =
          !isCancel &&
          !touchTapCandidate.dragged &&
          !touchTapCandidate.longPressed &&
          !document.querySelector(BLOCKING_MODAL_SELECTOR);
        const tapX = e.clientX;
        const tapY = e.clientY;
        touchTapCandidate = null;
        if (shouldTap) {
          this.onHoverActionChange?.(null);
          if (this.game.combatState.active && this.activeTool === 'interact') {
            this.updateHoveredTileFromPointer(tapX, tapY);
            const fallback = findTouchTargetNearScreenPoint(tapX, tapY);
            const matchedHostile = fallback.hostileNpcId
              ? this.game.npcs.find((n) => n.id === fallback.hostileNpcId)
              : undefined;
            const previewX = matchedHostile?.tileX ?? this.hoveredWorldTile?.x;
            const previewY = matchedHostile?.tileY ?? this.hoveredWorldTile?.y;
            const previewZ = matchedHostile?.z ?? this.hoveredWorldTile?.z ?? 0;

            if (previewX !== undefined && previewY !== undefined) {
              this.hoveredWorldTile = { x: previewX, y: previewY, z: previewZ };
              const sameAsPending =
                this.pendingTouchCombatPreview &&
                this.pendingTouchCombatPreview.x === previewX &&
                this.pendingTouchCombatPreview.y === previewY;
              if (sameAsPending) {
                this.pendingTouchCombatPreview = null;
                this.onCombatEnemyHoverChange?.(null);
                this.spawnTouchTapRipple(previewX, previewY, previewZ, matchedHostile ? 0xef4444 : 0xf5c451);
                executePrimaryInteractAt(tapX, tapY, true);
              } else {
                let label = matchedHostile
                  ? `Atakuj: ${matchedHostile.recipe.name}`
                  : `Idź (${previewX}, ${previewY})`;
                let detail: string | undefined;
                let canAfford = true;

                if (matchedHostile) {
                  this.onCombatEnemyHoverChange?.(matchedHostile.id);
                  const enemyPreview = this.getCombatEnemyHoverPreview?.(matchedHostile.id);
                  if (enemyPreview) {
                    detail = enemyPreview.badgeText;
                    canAfford = enemyPreview.canAfford || enemyPreview.canApproachAndAttack;
                  }
                } else {
                  this.onCombatEnemyHoverChange?.(null);
                  const path = findPathAStar3D(
                    {
                      width: this.game.map.width,
                      height: this.game.map.height,
                      isWalkable: (tx, ty) => this.game.isTileWalkable(tx, ty, this.game.player.id),
                      getElevation: (tx, ty) => this.game.map.tiles[ty][tx].z
                    },
                    { x: this.game.player.tileX, y: this.game.player.tileY },
                    { x: previewX, y: previewY }
                  ).slice(1);
                  const apPerStep =
                    this.game.player.combat && this.game.player.combat.crippledLegsTurns > 0 ? 2 : 1;
                  const moveApCost = path.length * apPerStep;
                  const movePreview =
                    path.length > 0
                      ? this.getCombatMoveTilePreview?.(previewX, previewY, moveApCost) ?? null
                      : null;
                  if (movePreview) {
                    detail = movePreview.summaryLabel || `${movePreview.apCost} AP`;
                    canAfford = movePreview.canAffordMove;
                  } else if (moveApCost > 0) {
                    const availAp = this.game.player.combat?.ap ?? 0;
                    detail = `${moveApCost} AP`;
                    canAfford = moveApCost <= availAp;
                  }
                }

                this.pendingTouchCombatPreview = {
                  x: previewX,
                  y: previewY,
                  clientX: tapX,
                  clientY: tapY,
                  label,
                  detail,
                  enemyId: matchedHostile?.id,
                  isHostile: Boolean(matchedHostile),
                  canAfford
                };
                this.spawnTouchTapRipple(previewX, previewY, previewZ, 0x38bdf8);
                this.onUiStateChange?.();
              }
            }
          } else {
            this.pendingTouchCombatPreview = null;
            const now = performance.now();
            const isDoubleTap =
              now - lastTouchTapMs <= TOUCH_DOUBLE_TAP_MS &&
              Math.hypot(tapX - lastTouchTapX, tapY - lastTouchTapY) <= TOUCH_DOUBLE_TAP_RADIUS_PX;
            lastTouchTapMs = isDoubleTap ? 0 : now;
            lastTouchTapX = tapX;
            lastTouchTapY = tapY;
            executePrimaryInteractAt(tapX, tapY, true, isDoubleTap);
            if (this.hoveredWorldTile) {
              this.spawnTouchTapRipple(
                this.hoveredWorldTile.x,
                this.hoveredWorldTile.y,
                this.hoveredWorldTile.z,
                isDoubleTap ? 0x38bdf8 : 0xf5c451
              );
            }
          }
        } else if (touchTapCandidate === null && !isCancel) {
          if (this.pendingTouchCombatPreview) {
            this.pendingTouchCombatPreview = null;
            this.onCombatEnemyHoverChange?.(null);
            this.onUiStateChange?.();
          }
        }
      }
    };

    window.addEventListener('resize', () => {
      if (!this.isManualCameraPanning) {
        requestAnimationFrame(() => {
          if (!this.isManualCameraPanning) {
            this.centerCameraOnPlayer();
          }
        });
      }
    }, { signal });

    window.addEventListener('pointerup', (e) => {
      handleTouchPointerEnd(e, false);
      this.isDraggingCamera = false;
      this.isPaintingWithBrush = false;
      this.lastPaintedTileKey = '';
      this.updateCanvasCursor();
    }, { signal });

    window.addEventListener('pointercancel', (e) => {
      handleTouchPointerEnd(e, true);
      this.isDraggingCamera = false;
      this.isPaintingWithBrush = false;
      this.lastPaintedTileKey = '';
    }, { signal });

    document.documentElement.addEventListener('mouseleave', () => {
      this.isPointerInsideViewport = false;
      this.forcedEdgeDirection = null;
    }, { signal });

    window.addEventListener('blur', () => {
      this.isPointerInsideViewport = false;
      this.forcedEdgeDirection = null;
      this.keysDown.clear();
      this.isHighlightAltHeld = false;
      this.isDraggingCamera = false;
      this.isPaintingWithBrush = false;
      this.lastPaintedTileKey = '';
      activeTouchPointers.clear();
      touchTapCandidate = null;
      pinchLastDist = null;
      pinchLastMid = null;
    }, { signal });
  }

  public updateEdgePanPointerState(
    clientX: number,
    clientY: number,
    isInside: boolean,
    isOverUi: boolean
  ): void {
    this.pointerClientX = clientX;
    this.pointerClientY = clientY;
    this.isPointerInsideViewport = isInside;
    this.isPointerOverUi = isOverUi;
  }

  public setForcedEdgeDirection(dir: EdgePanDirection | null): void {
    this.forcedEdgeDirection = dir;
  }

  public stepCameraEdgePan(dt: number, viewportW: number, viewportH: number): void {
    const modalOpen =
      typeof document !== 'undefined' && Boolean(document.querySelector(BLOCKING_MODAL_SELECTOR));
    if (
      this.isDraggingCamera ||
      this.game.combatState.active ||
      this.game.pendingCombatConfirmation ||
      this.game.activeDialogue ||
      modalOpen
    ) {
      if (this.activeEdgeDirection !== null) {
        this.activeEdgeDirection = null;
        this.syncEdgeIndicatorDom();
      }
      return;
    }

    const res = computeEdgePanState({
      pointerX: this.pointerClientX,
      pointerY: this.pointerClientY,
      viewportWidth: viewportW,
      viewportHeight: viewportH,
      marginPx: this.edgePanMarginPx,
      enabled: this.edgePanEnabled,
      isPointerInside: this.isPointerInsideViewport,
      isOverUi: this.isPointerOverUi,
      forcedDirection: this.forcedEdgeDirection
    });

    const prevDir = this.activeEdgeDirection;
    this.activeEdgeDirection = res.direction;
    if (prevDir !== this.activeEdgeDirection) {
      this.syncEdgeIndicatorDom();
    }

    if (res.direction) {
      this.isManualCameraPanning = true;
      const step = this.edgePanSpeed * dt;
      this.cameraOffsetX += res.offsetDeltaX * step;
      this.cameraOffsetY += res.offsetDeltaY * step;

      if (this.app.renderer?.canvas && this.isPointerInsideViewport && !this.isPointerOverUi) {
        this.updateHoveredTileFromPointer(this.pointerClientX, this.pointerClientY);
      }
    }
  }

  private syncEdgeIndicatorDom(): void {
    if (typeof document === 'undefined') return;
    const arrows = document.querySelectorAll<HTMLElement>('.edge-pan-arrow');
    arrows.forEach((el) => {
      const dir = el.dataset.edgeDir as EdgePanDirection | undefined;
      el.classList.toggle('active', Boolean(dir && dir === this.activeEdgeDirection));
    });

    this.updateCanvasCursor();
  }

  public updateCanvasCursor(): void {
    const canvas = this.app.renderer?.canvas;
    if (!canvas) return;

    if (this.isDraggingCamera) {
      if (this.currentAppliedCursor !== 'grabbing') {
        this.currentAppliedCursor = 'grabbing';
        canvas.style.cursor = 'grabbing';
      }
      return;
    }

    if (this.activeEdgeDirection) {
      const cursorMap: Record<EdgePanDirection, string> = {
        N: 'n-resize',
        NE: 'ne-resize',
        E: 'e-resize',
        SE: 'se-resize',
        S: 's-resize',
        SW: 'sw-resize',
        W: 'w-resize',
        NW: 'nw-resize'
      };
      const edgeCursor = cursorMap[this.activeEdgeDirection] || 'default';
      if (this.currentAppliedCursor !== edgeCursor) {
        this.currentAppliedCursor = edgeCursor;
        canvas.style.cursor = edgeCursor;
      }
      return;
    }

    if (this.isPointerOverUi || !this.isPointerInsideViewport) {
      if (this.currentAppliedCursor !== 'default') {
        this.currentAppliedCursor = 'default';
        canvas.style.cursor = 'default';
      }
      return;
    }

    let hoveredNpc = null;
    let hoveredProp = null;
    let hoveredNpcEntity: ActorEntity | undefined;
    let hoveredPropEntity: ReturnType<CrpgGameState['getPropAtTile']>;
    let isWalkable = false;

    if (this.hoveredWorldTile) {
      const { x, y } = this.hoveredWorldTile;
      isWalkable = this.game.isTileWalkable(x, y);

      const npc = this.game.npcs.find((n) => n.tileX === x && n.tileY === y);
      if (npc) {
        hoveredNpcEntity = npc;
        hoveredNpc = {
          id: npc.id,
          isAlive: Boolean(!npc.combat || npc.combat.isAlive),
          isHostile: Boolean(npc.combat?.isHostile),
          isLooted: Boolean(npc.isLooted),
          hasDialogue: Boolean(npc.dialogueId)
        };
      }

      const prop = this.game.getPropAtTile(x, y);
      if (prop) {
        hoveredPropEntity = prop;
        hoveredProp = {
          id: prop.id,
          kind: prop.kind,
          interactive: Boolean(prop.interactive),
          isOpen: Boolean(prop.isOpen),
          lootItems: prop.lootItems
        };
      }
    }

    const action = determineActionCursor({
      hasActiveEdgePan: Boolean(this.activeEdgeDirection),
      hoveredWorldTile: this.hoveredWorldTile,
      isTileWalkable: isWalkable,
      hoveredNpc,
      hoveredProp,
      activeTool: this.activeTool
    });

    const targetCss = getCursorCss(action);
    if (this.currentAppliedCursor !== targetCss) {
      this.currentAppliedCursor = targetCss;
      canvas.style.cursor = targetCss;
    }

    if (this.onHoverActionChange) {
      let hoverInfo: { name: string; action: string; clientX: number; clientY: number } | null = null;
      if (!this.isPointerOverUi && this.isPointerInsideViewport) {
        if (hoveredNpcEntity) {
          const isAlive = !hoveredNpcEntity.combat || hoveredNpcEntity.combat.isAlive;
          const isHostile = Boolean(hoveredNpcEntity.combat?.isHostile);
          const verb = !isAlive
            ? hoveredNpcEntity.isLooted
              ? ''
              : 'Przeszukaj'
            : isHostile
              ? 'Atakuj'
              : 'Rozmawiaj';
          if (verb) {
            hoverInfo = {
              name: hoveredNpcEntity.recipe.name || hoveredNpcEntity.id,
              action: verb,
              clientX: this.pointerClientX,
              clientY: this.pointerClientY
            };
          }
        } else if (hoveredPropEntity && hoveredPropEntity.interactive) {
          const verb =
            hoveredPropEntity.kind === 'chest' || hoveredPropEntity.kind === 'door'
              ? hoveredPropEntity.isOpen
                ? 'Zbadaj'
                : 'Otwórz'
              : 'Użyj';
          hoverInfo = {
            name: hoveredPropEntity.name || hoveredPropEntity.id,
            action: verb,
            clientX: this.pointerClientX,
            clientY: this.pointerClientY
          };
        }
      }
      const nextKey = hoverInfo
        ? `${hoverInfo.name}|${hoverInfo.action}|${Math.round(hoverInfo.clientX / 4)}|${Math.round(hoverInfo.clientY / 4)}`
        : '';
      if (nextKey !== this.lastHoverActionKey) {
        this.lastHoverActionKey = nextKey;
        this.onHoverActionChange(hoverInfo);
      }
    }
  }

  private handleKeyboardCameraPan(dt: number): void {
    let targetVx = 0;
    let targetVy = 0;
    const speed = 540;

    if (this.keysDown.has('w') || this.keysDown.has('arrowup')) targetVy += speed;
    if (this.keysDown.has('s') || this.keysDown.has('arrowdown')) targetVy -= speed;
    if (this.keysDown.has('a') || this.keysDown.has('arrowleft')) targetVx += speed;
    if (this.keysDown.has('d') || this.keysDown.has('arrowright')) targetVx -= speed;

    if (targetVx !== 0 || targetVy !== 0) {
      this.isManualCameraPanning = true;
      if (targetVx !== 0 && targetVy !== 0) {
        targetVx *= 0.7071;
        targetVy *= 0.7071;
      }
    }

    const accel = 16.0;
    const panLerp = 1.0 - Math.exp(-accel * dt);
    this.cameraVelX += (targetVx - this.cameraVelX) * panLerp;
    this.cameraVelY += (targetVy - this.cameraVelY) * panLerp;

    if (Math.abs(this.cameraVelX) > 0.05 || Math.abs(this.cameraVelY) > 0.05) {
      this.cameraOffsetX += this.cameraVelX * dt;
      this.cameraOffsetY += this.cameraVelY * dt;
      if (this.app.renderer?.canvas && this.isPointerInsideViewport && !this.isPointerOverUi) {
        this.updateHoveredTileFromPointer(this.pointerClientX, this.pointerClientY);
      }
    }
  }

  private updateHoveredTileFromPointer(clientX: number, clientY: number): void {
    const rect = this.app.canvas.getBoundingClientRect();
    const localX = (clientX - rect.left - this.cameraOffsetX) / this.zoom;
    const localY = (clientY - rect.top - this.cameraOffsetY) / this.zoom;

    const { width: rotW, height: rotH } = getRotatedDimensions(
      this.game.map.width,
      this.game.map.height,
      this.rotation
    );

    const picked = pickGridTileAtScreen(
      localX,
      localY,
      rotW,
      rotH,
      this.game.map.maxElevation,
      (rx, ry) => {
        const w = toWorldGrid(rx, ry, this.game.map.width, this.game.map.height, this.rotation);
        return this.game.map.tiles[w.y]?.[w.x]?.z ?? 0;
      }
    );

    if (!picked) {
      this.hoveredWorldTile = null;
      this.updateCanvasCursor();
      return;
    }

    const worldPt = toWorldGrid(
      picked.rx,
      picked.ry,
      this.game.map.width,
      this.game.map.height,
      this.rotation
    );
    this.hoveredWorldTile = {
      x: worldPt.x,
      y: worldPt.y,
      z: picked.z
    };
    this.updateCanvasCursor();
  }

  private updateParticles(dt: number): void {
    // Always refresh biome/outdoor profile and cached prop lists on map change (even under prefers-reduced-motion)
    if (
      this.cachedParticleMapRef !== this.game.map ||
      this.cachedParticlePropsLen !== this.game.map.props.length
    ) {
      this.cachedParticleMapRef = this.game.map;
      this.cachedParticlePropsLen = this.game.map.props.length;
      this.cachedFireProps = this.game.map.props.filter(
        (p) => p.kind === 'campfire' || p.kind === 'torch_sconce'
      );
      this.cachedArcaneProps = this.game.map.props.filter(
        (p) =>
          p.kind === 'arcane_crystal' ||
          p.kind === 'slavic_shrine' ||
          p.kind === 'runic_altar'
      );
      this.cachedTreeProps = this.game.map.props.filter(
        (p) => p.kind === 'ancient_oak' || p.kind === 'pine_tree'
      );
      this.cachedSmokeProps = this.game.map.props.filter((p) => isSmokeEmittingProp(p));
      this.cachedIsOutdoor = isOutdoorMap(this.game.map);
      this.cachedBiomeProfile = resolveBiomeAtmosphereProfile(this.game.map);
    }

    // Dedicated continuous painterly chimney & campfire smoke plume emitter
    if (!this.reducedMotion) {

      const smokeInterval = this.isMobilePerfProfile ? 0.42 : 0.24;
      this.smokeEmitAcc += dt;
      if (this.cachedSmokeProps.length > 0 && this.smokeEmitAcc >= smokeInterval) {
        this.smokeEmitAcc = Math.min(smokeInterval, this.smokeEmitAcc - smokeInterval);
        const smokeBudget = this.isMobilePerfProfile ? 36 : 110;
        let currentSmoke = 0;
        for (const p of this.particles) {
          if (p.kind === 'smoke') currentSmoke += 1;
        }
        const breezeAngle = 0.28 + Math.sin(this.elapsedSeconds * 0.17) * 0.22;
        const breezeVx = Math.cos(breezeAngle) * 0.28;
        const breezeVy = Math.sin(breezeAngle) * -0.14;
        const smokeColor =
          this.timeOfDay === 'noc'
            ? 0x6b7688
            : this.timeOfDay === 'swit' || this.timeOfDay === 'zmierzch'
              ? 0xc9b9a9
              : 0xcfcfca;

        for (const sp of this.cachedSmokeProps) {
          if (currentSmoke >= smokeBudget) break;
          if (!isSmokeEmittingProp(sp)) continue;
          const isCampfire = sp.kind === 'campfire';
          // Anchor on the true footprint center (matches 1x1, 2x1, 2x2, 3x2, 4x2 buildings!)
          const centerX = sp.x + (sp.sizeX ?? 1) * 0.5;
          const centerY = sp.y + (sp.sizeY ?? 1) * 0.5;
          this.particles.push({
            x: centerX + (Math.random() - 0.5) * (isCampfire ? 0.14 : 0.08),
            y: centerY + (Math.random() - 0.5) * (isCampfire ? 0.14 : 0.08),
            // chata_lesna.webp stone chimney mouth sits ~151px above prop anchor (151 / 24 = 6.29)
            z: sp.z + (isCampfire ? 0.56 : 6.28),
            vx: breezeVx + (Math.random() - 0.5) * 0.06,
            vy: breezeVy + (Math.random() - 0.5) * 0.05,
            vz: isCampfire ? 0.46 + Math.random() * 0.18 : 0.56 + Math.random() * 0.2,
            life: 0,
            maxLife: isCampfire ? 2.8 + Math.random() * 1.2 : 4.2 + Math.random() * 1.6,
            color: isCampfire && this.timeOfDay === 'noc' ? 0x8f7d72 : smokeColor,
            size: isCampfire ? 18 + Math.random() * 7 : 22 + Math.random() * 9,
            kind: 'smoke',
            phase: Math.random() * Math.PI * 2,
            rot: Math.random() * Math.PI * 2,
            rotSpeed: (Math.random() - 0.5) * 0.45,
            screenDx: isCampfire ? 0 : 7,
            variant: Math.floor(Math.random() * 3)
          });
          currentSmoke += 1;
        }
      }
    }

    // Spawn restrained, atmospheric ambient particles (strict per-kind caps for a clean, readable Slavic CRPG view)
    const maxParticles = this.isMobilePerfProfile ? 55 : 165;
    if (!this.reducedMotion && this.particles.length < maxParticles && Math.random() < 0.28) {
      const fireProps = this.cachedFireProps;
      const treeProps = this.cachedTreeProps;
      const px = this.game.player.x;
      const py = this.game.player.y;
      const mapW = this.game.map.width;
      const mapH = this.game.map.height;

      let leafCount = 0;
      let emberCount = 0;
      let fireflyCount = 0;
      let mothCount = 0;
      let mistCount = 0;
      let dustCount = 0;
      let moteCount = 0;
      for (const existing of this.particles) {
        if (existing.kind === 'leaf') leafCount += 1;
        else if (existing.kind === 'ember') emberCount += 1;
        else if (existing.kind === 'firefly') fireflyCount += 1;
        else if (existing.kind === 'moth') mothCount += 1;
        else if (existing.kind === 'mist') mistCount += 1;
        else if (existing.kind === 'dust') dustCount += 1;
        else if (existing.kind === 'mote') moteCount += 1;
      }
      const biomeKind = this.cachedBiomeProfile.kind;

      const roll = Math.random();
      if (
        fireProps.length > 0 &&
        mothCount < 5 &&
        shouldSpawnNocturnalMoths(this.timeOfDay, this.game.activeWeather) &&
        roll < 0.12
      ) {
        // Tiny nocturnal moths fluttering softly around lit campfires & torches
        const fp = fireProps[Math.floor(Math.random() * fireProps.length)];
        if (fp.isOpen) {
          const ang = Math.random() * Math.PI * 2;
          const rad = 0.25 + Math.random() * 0.55;
          this.particles.push({
            x: fp.x + 0.5 + Math.cos(ang) * rad,
            y: fp.y + 0.5 + Math.sin(ang) * rad,
            z: fp.z + (fp.kind === 'campfire' ? 0.65 : 2.35) + (Math.random() - 0.5) * 0.3,
            vx: (Math.random() - 0.5) * 0.4,
            vy: (Math.random() - 0.5) * 0.4,
            vz: (Math.random() - 0.5) * 0.16,
            life: 0,
            maxLife: 2.2 + Math.random() * 1.6,
            color: 0xfef3c7,
            size: 1.3 + Math.random() * 0.5,
            kind: 'moth',
            phase: Math.random() * Math.PI * 2
          });
        }
      } else if (fireProps.length > 0 && emberCount < (this.isMobilePerfProfile ? 6 : 12) && roll < 0.38) {
        // Delicate crackling sparks rising ONLY from lit campfires & torches
        const p = fireProps[Math.floor(Math.random() * fireProps.length)];
        if (p.isOpen) {
          const isCampfire = p.kind === 'campfire';
          const sparkColors = [0xffd166, 0xff9f1c, 0xf77f00, 0xe85d04];
          this.particles.push({
            x: p.x + 0.5 + (Math.random() - 0.5) * (isCampfire ? 0.35 : 0.16),
            y: p.y + 0.5 + (Math.random() - 0.5) * (isCampfire ? 0.35 : 0.16),
            z: p.z + (isCampfire ? 0.35 : 2.5),
            vx: (Math.random() - 0.5) * 0.28,
            vy: (Math.random() - 0.5) * 0.28,
            vz: 0.75 + Math.random() * 0.65,
            life: 0,
            maxLife: 0.7 + Math.random() * 0.7,
            color: sparkColors[Math.floor(Math.random() * sparkColors.length)],
            size: 1.0 + Math.random() * 0.6,
            kind: 'ember'
          });
        }
      } else if (
        this.cachedIsOutdoor &&
        treeProps.length > 0 &&
        leafCount < (this.isMobilePerfProfile ? 4 : 7) &&
        (this.timeOfDay === 'dzien' || this.timeOfDay === 'swit' || this.timeOfDay === 'zmierzch') &&
        roll < 0.56
      ) {
        // Solitary autumn birch/oak leaves drifting lazily from tree canopies (never cluttered)
        const t = treeProps[Math.floor(Math.random() * treeProps.length)];
        const leafColors = [0xc28a36, 0x9e5f24, 0x738234, 0xad6d2b];
        this.particles.push({
          x: t.x + 0.5 + (Math.random() - 0.5) * 1.4,
          y: t.y + 0.5 + (Math.random() - 0.5) * 1.4,
          z: t.z + 2.0 + Math.random() * 1.1,
          vx: 0.24 + Math.random() * 0.18,
          vy: 0.06 + (Math.random() - 0.5) * 0.14,
          vz: -(0.32 + Math.random() * 0.18),
          life: 0,
          maxLife: 4.0 + Math.random() * 2.2,
          color: leafColors[Math.floor(Math.random() * leafColors.length)],
          size: 3.6 + Math.random() * 1.4,
          kind: 'leaf',
          phase: Math.random() * Math.PI * 2,
          rot: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 2.6
        });
      } else if (
        this.cachedIsOutdoor &&
        fireflyCount < (this.isMobilePerfProfile ? 5 : 10) &&
        (this.timeOfDay === 'zmierzch' || this.timeOfDay === 'noc') &&
        roll < 0.7
      ) {
        // Sparse, delicate warm fireflies bobbing lazily at dusk & night
        const fx = Math.max(1, Math.min(mapW - 2, px + (Math.random() - 0.5) * 14));
        const fy = Math.max(1, Math.min(mapH - 2, py + (Math.random() - 0.5) * 14));
        const fz = this.game.map.tiles[Math.floor(fy)]?.[Math.floor(fx)]?.z ?? 0;
        const fireflyColors = [0xd9f99d, 0xfef08a, 0xbef264];
        this.particles.push({
          x: fx,
          y: fy,
          z: fz + 0.35 + Math.random() * 0.85,
          vx: (Math.random() - 0.5) * 0.26,
          vy: (Math.random() - 0.5) * 0.26,
          vz: (Math.random() - 0.5) * 0.1,
          life: 0,
          maxLife: 3.5 + Math.random() * 2.5,
          color: fireflyColors[Math.floor(Math.random() * fireflyColors.length)],
          size: 1.3 + Math.random() * 0.5,
          kind: 'firefly',
          phase: Math.random() * Math.PI * 2
        });
      } else if (this.cachedIsOutdoor && mistCount < 10 && this.timeOfDay === 'swit' && roll < 0.8) {
        // Subtle low-lying dawn ground mist wisps
        const mx = Math.max(1, Math.min(mapW - 2, px + (Math.random() - 0.5) * 16));
        const my = Math.max(1, Math.min(mapH - 2, py + (Math.random() - 0.5) * 16));
        const mz = this.game.map.tiles[Math.floor(my)]?.[Math.floor(mx)]?.z ?? 0;
        this.particles.push({
          x: mx,
          y: my,
          z: mz + 0.18,
          vx: 0.22 + Math.random() * 0.14,
          vy: (Math.random() - 0.5) * 0.08,
          vz: 0.02,
          life: 0,
          maxLife: 5.5 + Math.random() * 2.5,
          color: 0xdbeafe,
          size: 26 + Math.random() * 16,
          kind: 'mist',
          phase: Math.random() * Math.PI * 2,
          variant: Math.floor(Math.random() * 3)
        });
      } else if (
        biomeKind === 'war_front' &&
        emberCount < (this.isMobilePerfProfile ? 7 : 15) &&
        roll < 0.92
      ) {
        // Drifting warm battlefield ash & smoldering embers on Act IVa Front & scorched maps
        const ax = Math.max(1, Math.min(mapW - 2, px + (Math.random() - 0.5) * 16));
        const ay = Math.max(1, Math.min(mapH - 2, py + (Math.random() - 0.5) * 16));
        const az = this.game.map.tiles[Math.floor(ay)]?.[Math.floor(ax)]?.z ?? 0;
        const isWarmEmber = Math.random() < 0.42;
        this.particles.push({
          x: ax,
          y: ay,
          z: az + 0.25 + Math.random() * 1.4,
          vx: 0.34 + Math.random() * 0.24,
          vy: (Math.random() - 0.5) * 0.16,
          vz: isWarmEmber ? 0.22 + Math.random() * 0.24 : -0.06 + Math.random() * 0.14,
          life: 0,
          maxLife: 2.2 + Math.random() * 1.8,
          color: isWarmEmber ? 0xf97316 : 0x78716c,
          size: isWarmEmber ? 1.3 + Math.random() * 0.6 : 1.8 + Math.random() * 0.9,
          kind: 'ember'
        });
      } else if (
        (biomeKind === 'astral_glass' || biomeKind === 'void_vortex') &&
        moteCount < (this.isMobilePerfProfile ? 6 : 14) &&
        roll < 0.94
      ) {
        // Luminous cyan/violet astral motes drifting gently upward in Act III Gwiazdy & Act VI Wir
        const mx = Math.max(1, Math.min(mapW - 2, px + (Math.random() - 0.5) * 16));
        const my = Math.max(1, Math.min(mapH - 2, py + (Math.random() - 0.5) * 16));
        const mz = this.game.map.tiles[Math.floor(my)]?.[Math.floor(mx)]?.z ?? 0;
        const astralPalette =
          biomeKind === 'void_vortex'
            ? [0xc084fc, 0x38bdf8, 0xe879f9]
            : [0x7dd3fc, 0xa5f3fc, 0xc4b5fd];
        this.particles.push({
          x: mx,
          y: my,
          z: mz + 0.3 + Math.random() * 1.3,
          vx: (Math.random() - 0.5) * 0.16,
          vy: (Math.random() - 0.5) * 0.16,
          vz: 0.16 + Math.random() * 0.22,
          life: 0,
          maxLife: 2.8 + Math.random() * 2.0,
          color: astralPalette[Math.floor(Math.random() * astralPalette.length)],
          size: 1.4 + Math.random() * 0.7,
          kind: 'mote',
          phase: Math.random() * Math.PI * 2
        });
      } else if (
        biomeKind === 'sea_harbor' &&
        mistCount < (this.isMobilePerfProfile ? 5 : 10) &&
        roll < 0.9
      ) {
        // Light salty sea-spray mist wisps drifting across Act V Jarnowo harbor & coast
        const sx = Math.max(1, Math.min(mapW - 2, px + (Math.random() - 0.5) * 16));
        const sy = Math.max(1, Math.min(mapH - 2, py + (Math.random() - 0.5) * 16));
        const sz = this.game.map.tiles[Math.floor(sy)]?.[Math.floor(sx)]?.z ?? 0;
        this.particles.push({
          x: sx,
          y: sy,
          z: sz + 0.22,
          vx: 0.32 + Math.random() * 0.18,
          vy: -0.06 + (Math.random() - 0.5) * 0.1,
          vz: 0.03,
          life: 0,
          maxLife: 4.0 + Math.random() * 2.0,
          color: 0xe0f2fe,
          size: 22 + Math.random() * 14,
          kind: 'mist',
          phase: Math.random() * Math.PI * 2,
          variant: Math.floor(Math.random() * 3)
        });
      } else if (
        this.cachedIsOutdoor &&
        biomeKind === 'woodland' &&
        (this.timeOfDay === 'dzien' || this.timeOfDay === 'swit') &&
        moteCount < (this.isMobilePerfProfile ? 5 : 11) &&
        roll < 0.88
      ) {
        // Sunlit golden woodland pollen & floating seeds across Prologue & Act I–II wilds/hubs
        const wx = Math.max(1, Math.min(mapW - 2, px + (Math.random() - 0.5) * 16));
        const wy = Math.max(1, Math.min(mapH - 2, py + (Math.random() - 0.5) * 16));
        const wz = this.game.map.tiles[Math.floor(wy)]?.[Math.floor(wx)]?.z ?? 0;
        const pollenColors = [0xfef3c7, 0xfde68a, 0xe7e5e4];
        this.particles.push({
          x: wx,
          y: wy,
          z: wz + 0.35 + Math.random() * 1.4,
          vx: 0.14 + Math.random() * 0.14,
          vy: (Math.random() - 0.5) * 0.12,
          vz: 0.04 + Math.random() * 0.08,
          life: 0,
          maxLife: 3.6 + Math.random() * 2.4,
          color: pollenColors[Math.floor(Math.random() * pollenColors.length)],
          size: 1.1 + Math.random() * 0.6,
          kind: 'mote',
          phase: Math.random() * Math.PI * 2
        });
      } else if (!this.cachedIsOutdoor && dustCount < 12 && roll < 0.72) {
        // Subtle subterranean dust specks in crypts & mines
        const dx = Math.max(1, Math.min(mapW - 2, px + (Math.random() - 0.5) * 12));
        const dy = Math.max(1, Math.min(mapH - 2, py + (Math.random() - 0.5) * 12));
        const dz = this.game.map.tiles[Math.floor(dy)]?.[Math.floor(dx)]?.z ?? 0;
        this.particles.push({
          x: dx,
          y: dy,
          z: dz + 0.4 + Math.random() * 1.4,
          vx: (Math.random() - 0.5) * 0.1,
          vy: (Math.random() - 0.5) * 0.1,
          vz: 0.03 + (Math.random() - 0.5) * 0.06,
          life: 0,
          maxLife: 4.2 + Math.random() * 2.5,
          color: 0xcbd5e1,
          size: 1.0 + Math.random() * 0.4,
          kind: 'dust',
          phase: Math.random() * Math.PI * 2
        });
      }
    }

    for (let i = this.groundDecals.length - 1; i >= 0; i--) {
      const d = this.groundDecals[i];
      if (d.maxLife !== undefined) {
        d.life = (d.life ?? 0) + dt;
        if (d.life >= d.maxLife) {
          this.groundDecals.splice(i, 1);
        }
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      if (p.kind === 'leaf') {
        const ph = (p.phase ?? 0) + p.life * 2.4;
        p.x += (p.vx + Math.sin(ph) * 0.32) * dt;
        p.y += (p.vy + Math.cos(ph * 0.75) * 0.18) * dt;
        p.z = Math.max(0.05, p.z + p.vz * dt);
        p.rot = (p.rot ?? 0) + (p.rotSpeed ?? 1.4) * dt;
      } else if (p.kind === 'firefly') {
        const ph = (p.phase ?? 0) + p.life * 2.1;
        p.x += (p.vx + Math.sin(ph) * 0.22) * dt;
        p.y += (p.vy + Math.cos(ph * 1.15) * 0.22) * dt;
        p.z += (p.vz + Math.sin(ph * 1.6) * 0.14) * dt;
      } else if (p.kind === 'mist' || p.kind === 'dust') {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
      } else if (p.kind === 'smoke') {
        const lifeRatio = Math.min(1, p.life / Math.max(0.1, p.maxLife));
        const ph = (p.phase ?? 0) + p.life * 1.15;
        // Smoke curls more freely and slows its vertical rise as it cools and disperses into the breeze
        const windBoost = 1 + lifeRatio * 1.45;
        p.x += (p.vx * windBoost + Math.sin(ph) * (0.09 + lifeRatio * 0.14)) * dt;
        p.y += (p.vy * windBoost + Math.cos(ph * 0.8) * (0.06 + lifeRatio * 0.08)) * dt;
        p.z += p.vz * (1 - lifeRatio * 0.35) * dt;
        p.rot = (p.rot ?? 0) + (p.rotSpeed ?? 0.2) * dt;
      } else if (p.kind === 'blood') {
        // Real ballistic arc with gravity & air drag — droplets arc cleanly across torso and drop to ground
        const drag = Math.max(0, 1 - 1.5 * dt);
        p.vx *= drag;
        p.vy *= drag;
        p.vz -= 7.2 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const floorZ = p.groundZ ?? 0;
        if (p.z <= floorZ) {
          p.z = floorZ;
          this.particles.splice(i, 1);
          continue;
        }
      } else if (p.kind === 'blood_mist') {
        // Short-lived impact aerosol mist that quickly decelerates and dissipates
        const drag = Math.max(0, 1 - 5.5 * dt);
        p.vx *= drag;
        p.vy *= drag;
        p.vz = p.vz * drag - 1.2 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z = Math.max(p.groundZ ?? 0, p.z + p.vz * dt);
      } else if (p.kind === 'feather') {
        const ph = (p.phase ?? 0) + p.life * 4.2;
        p.x += (p.vx + Math.sin(ph) * 0.35) * dt;
        p.y += (p.vy + Math.cos(ph * 0.8) * 0.25) * dt;
        p.z = Math.max(p.groundZ ?? 0, p.z + (p.vz + Math.sin(ph * 1.5) * 0.08) * dt);
      } else if (p.kind === 'moth') {
        const ph = (p.phase ?? 0) + p.life * 6.4;
        p.x += (p.vx + Math.cos(ph) * 0.55) * dt;
        p.y += (p.vy + Math.sin(ph * 1.2) * 0.55) * dt;
        p.z += (p.vz + Math.sin(ph * 1.7) * 0.22) * dt;
      } else {
        p.vx += Math.sin(p.life * 7.5 + p.y * 2.5) * 0.06 * dt;
        p.vy += Math.cos(p.life * 7.5 + p.x * 2.5) * 0.06 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
      }
    }

    // Perched crows on outdoor fences/signposts/pillars that take flight when the player walks near
    const crowMapKey = `${this.game.map.id}:${this.game.map.name ?? ''}:${this.game.map.width}x${this.game.map.height}:${this.game.map.props.length}:${this.cachedIsOutdoor ? '1' : '0'}`;
    if (this.perchedCrowsMapKey !== crowMapKey) {
      this.perchedCrowsMapKey = crowMapKey;
      const seed = this.game.map.width * 73 + this.game.map.height * 31 + this.game.map.props.length * 17;
      const maxCrowsForMap = this.game.map.width >= 34 ? 7 : 5;
      this.perchedCrows = spawnPerchedCrowsForMap(
        this.game.map.props,
        this.cachedIsOutdoor,
        seed,
        maxCrowsForMap
      );
      this.ambientFauna = spawnAmbientFaunaForMap(
        {
          id: this.game.map.id,
          name: this.game.map.name,
          width: this.game.map.width,
          height: this.game.map.height,
          tiles: this.game.map.tiles,
          props: this.game.map.props,
          spawnX: this.game.player.x,
          spawnY: this.game.player.y
        },
        this.cachedIsOutdoor,
        seed + 99
      );
    }
    if (this.ambientFauna.length > 0 && !this.reducedMotion) {
      const isStormy =
        this.game.activeWeather === 'rain' || this.game.activeWeather === 'spark_storm';
      const faunaSpooks = updateAmbientFauna(
        this.ambientFauna,
        dt,
        this.game.player.x,
        this.game.player.y,
        Boolean(this.game.isStealthActive),
        {
          width: this.game.map.width,
          height: this.game.map.height,
          tiles: this.game.map.tiles
        },
        {
          timeOfDay: this.timeOfDay,
          isStormy
        }
      );
      for (const ev of faunaSpooks) {
        this.onFaunaSpooked?.(ev.kind);
      }
    }
    if (this.perchedCrows.length > 0) {
      const spookEvents = updatePerchedCrows(
        this.perchedCrows,
        this.game.player.x,
        this.game.player.y,
        Boolean(this.game.isStealthActive),
        dt,
        this.game.map.width,
        this.game.map.height,
        this.reducedMotion
      );
      for (const ev of spookEvents) {
        this.onCrowSpooked?.();
        if (!this.reducedMotion) {
          for (let f = 0; f < 3; f++) {
            this.particles.push({
              x: ev.crow.x + (Math.random() - 0.5) * 0.22,
              y: ev.crow.y + (Math.random() - 0.5) * 0.22,
              z: ev.crow.z + 0.65 + Math.random() * 0.25,
              vx: (Math.random() - 0.5) * 0.45,
              vy: (Math.random() - 0.5) * 0.45,
              vz: -0.28 - Math.random() * 0.14,
              life: 0,
              maxLife: 1.5 + Math.random() * 0.7,
              color: 0x161922,
              size: 2.3 + Math.random() * 0.8,
              kind: 'feather',
              phase: Math.random() * Math.PI * 2,
              groundZ: ev.crow.baseZ
            });
          }
        }
      }
    }

    // Gliding dark ravens/birds crossing outdoor skies during dawn/day/dusk
    if (!this.reducedMotion) {
      const canSpawnBirds = shouldSpawnAmbientRavens(
        this.cachedIsOutdoor,
        this.timeOfDay,
        this.game.activeWeather
      );
      if (canSpawnBirds && this.ambientBirds.length < 3) {
        this.ambientBirdCooldown -= dt;
        if (this.ambientBirdCooldown <= 0) {
          this.ambientBirdCooldown = 5.5 + Math.random() * 6.5;
          const mapW = this.game.map.width;
          const mapH = this.game.map.height;
          const fromLeft = Math.random() < 0.5;
          const startX = fromLeft ? -1.5 : mapW + 1.5;
          const startY = Math.max(1, Math.min(mapH - 2, this.game.player.y + (Math.random() - 0.5) * 14));
          const speed = 1.85 + Math.random() * 0.95;
          const angle = (fromLeft ? 0 : Math.PI) + (Math.random() - 0.5) * 0.45;
          this.ambientBirds.push({
            x: startX,
            y: startY,
            z: 4.8 + Math.random() * 1.8,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            wingPhase: Math.random() * Math.PI * 2,
            wingSpeed: 5.5 + Math.random() * 2.2,
            scale: 0.85 + Math.random() * 0.35,
            life: 0,
            maxLife: 16 + Math.random() * 6
          });
        }
      }
      for (let i = this.ambientBirds.length - 1; i >= 0; i--) {
        const b = this.ambientBirds[i];
        b.life += dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.wingPhase += b.wingSpeed * dt;
        if (
          b.life >= b.maxLife ||
          b.x < -4 ||
          b.x > this.game.map.width + 4 ||
          b.y < -4 ||
          b.y > this.game.map.height + 4
        ) {
          this.ambientBirds.splice(i, 1);
        }
      }
    }

    for (let i = this.slashArcs.length - 1; i >= 0; i--) {
      const arc = this.slashArcs[i];
      arc.life += dt;
      if (arc.life >= arc.maxLife) {
        this.slashArcs.splice(i, 1);
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life += dt;
      if (sw.life >= sw.maxLife) {
        this.shockwaves.splice(i, 1);
      }
    }

    for (const [propId, reaction] of this.propReactions) {
      reaction.life += dt;
      if (reaction.life >= reaction.maxLife) {
        this.propReactions.delete(propId);
      }
    }

    for (const [actorId, dodge] of this.dodgeTimers) {
      dodge.life += dt;
      if (dodge.life >= dodge.maxLife) {
        this.dodgeTimers.delete(actorId);
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life += dt;
      if (pr.life >= pr.flightDuration + pr.stickDuration) {
        this.projectiles.splice(i, 1);
      }
    }

    for (let i = this.combatShockwaves.length - 1; i >= 0; i--) {
      const sw = this.combatShockwaves[i];
      sw.life += dt;
      if (sw.life >= sw.maxLife) {
        this.combatShockwaves.splice(i, 1);
      }
    }

    // Organic status aura particles on combat actors (bleed, poison, burn, stun, blind)
    if (this.game.combatState.active && !this.reducedMotion && this.getActorStatuses) {
      this.statusAuraSpawnTimer += dt;
      const auraInterval = this.isMobilePerfProfile ? 0.65 : 0.44;
      if (this.statusAuraSpawnTimer >= auraInterval) {
        this.statusAuraSpawnTimer = 0;
        const maxParticles = this.isMobilePerfProfile ? 65 : 130;
        if (this.particles.length < maxParticles) {
          const combatActors = [this.game.player, ...this.game.npcs];
          for (const actor of combatActors) {
            if (!actor.combat?.isAlive) continue;
            const statuses = this.getActorStatuses(actor.id);
            if (!statuses || statuses.length === 0) continue;
            const picked = statuses[Math.floor(Math.random() * statuses.length)].toLowerCase();
            if (picked.includes('krwaw')) {
              this.particles.push({
                x: actor.x + (Math.random() - 0.5) * 0.36,
                y: actor.y + (Math.random() - 0.5) * 0.36,
                z: actor.z + 0.55 + Math.random() * 0.45,
                vx: (Math.random() - 0.5) * 0.25,
                vy: (Math.random() - 0.5) * 0.25,
                vz: -(0.75 + Math.random() * 0.45),
                life: 0,
                maxLife: 0.48 + Math.random() * 0.25,
                color: 0xdc2626,
                size: 1.5 + Math.random() * 0.6,
                kind: 'blood'
              });
            } else if (picked.includes('truciz') || picked.includes('jad')) {
              this.particles.push({
                x: actor.x + (Math.random() - 0.5) * 0.42,
                y: actor.y + (Math.random() - 0.5) * 0.42,
                z: actor.z + 0.4 + Math.random() * 0.5,
                vx: (Math.random() - 0.5) * 0.16,
                vy: (Math.random() - 0.5) * 0.16,
                vz: 0.38 + Math.random() * 0.26,
                life: 0,
                maxLife: 0.85 + Math.random() * 0.45,
                color: 0x84cc16,
                size: 1.8 + Math.random() * 0.8,
                kind: 'mote',
                phase: Math.random() * Math.PI * 2
              });
            } else if (picked.includes('podpal') || picked.includes('ogien') || picked.includes('ogień')) {
              this.particles.push({
                x: actor.x + (Math.random() - 0.5) * 0.38,
                y: actor.y + (Math.random() - 0.5) * 0.38,
                z: actor.z + 0.45 + Math.random() * 0.55,
                vx: (Math.random() - 0.5) * 0.28,
                vy: (Math.random() - 0.5) * 0.28,
                vz: 0.85 + Math.random() * 0.5,
                life: 0,
                maxLife: 0.52 + Math.random() * 0.3,
                color: Math.random() < 0.5 ? 0xf97316 : 0xfacc15,
                size: 1.4 + Math.random() * 0.7,
                kind: 'ember'
              });
            } else if (picked.includes('oglus') || picked.includes('ogłus')) {
              const ang = Math.random() * Math.PI * 2;
              this.particles.push({
                x: actor.x + Math.cos(ang) * 0.28,
                y: actor.y + Math.sin(ang) * 0.28,
                z: actor.z + 1.35 + Math.random() * 0.2,
                vx: -Math.sin(ang) * 0.55,
                vy: Math.cos(ang) * 0.55,
                vz: 0.04,
                life: 0,
                maxLife: 0.6 + Math.random() * 0.25,
                color: 0xfef08a,
                size: 1.6 + Math.random() * 0.5,
                kind: 'ember'
              });
            } else if (picked.includes('oslep') || picked.includes('oślep')) {
              this.particles.push({
                x: actor.x + (Math.random() - 0.5) * 0.32,
                y: actor.y + (Math.random() - 0.5) * 0.32,
                z: actor.z + 1.05 + Math.random() * 0.25,
                vx: (Math.random() - 0.5) * 0.14,
                vy: (Math.random() - 0.5) * 0.14,
                vz: 0.16 + Math.random() * 0.12,
                life: 0,
                maxLife: 0.9 + Math.random() * 0.4,
                color: 0x475569,
                size: 5.5 + Math.random() * 3.0,
                kind: 'smoke'
              });
            }
          }
        }
      }
    }

    for (const [actorId, flash] of this.hitFlashTimers) {
      flash.life += dt;
      if (flash.life >= flash.maxLife) {
        this.hitFlashTimers.delete(actorId);
      }
    }

    // Weather particles: rain ripples, gentle storm lightning, spark storm embers & swamp mist
    for (let i = this.rainRipples.length - 1; i >= 0; i--) {
      this.rainRipples[i].life += dt;
      if (this.rainRipples[i].life >= this.rainRipples[i].maxLife) {
        this.rainRipples.splice(i, 1);
      }
    }
    if (this.lightningFlashIntensity > 0) {
      this.lightningFlashIntensity = Math.max(0, this.lightningFlashIntensity - dt * 0.55);
    }
    const weather = this.game.activeWeather;
    if (this.cachedIsOutdoor && !this.reducedMotion) {
      if (weather === 'rain' || weather === 'spark_storm') {
        this.nextLightningCooldown -= dt;
        if (this.nextLightningCooldown <= 0) {
          this.lightningFlashIntensity = weather === 'rain' ? 0.16 : 0.14;
          this.nextLightningCooldown = 8.0 + Math.random() * 8.0;
          this.onWeatherFlash?.(weather === 'rain' ? 'thunder' : 'spark');
        }
      }
      if (weather === 'rain' && this.rainRipples.length < 18 && Math.random() < dt * 22) {
        const rx = this.game.player.x + (Math.random() - 0.5) * 14;
        const ry = this.game.player.y + (Math.random() - 0.5) * 14;
        const tile = this.game.map.tiles[Math.floor(ry)]?.[Math.floor(rx)];
        if (tile) {
          this.rainRipples.push({
            x: rx,
            y: ry,
            z: tile.z,
            life: 0,
            maxLife: 0.34 + Math.random() * 0.18
          });
        }
      } else if (weather === 'spark_storm' && this.particles.length < 110 && Math.random() < dt * 16) {
        const sx = this.game.player.x + (Math.random() - 0.5) * 16;
        const sy = this.game.player.y + (Math.random() - 0.5) * 16;
        const sparkCols = [0xfde68a, 0xfbbf24, 0xf59e0b, 0xe2e8f0];
        this.particles.push({
          x: sx,
          y: sy,
          z: this.game.player.z + 3.2 + Math.random() * 1.8,
          vx: -0.55 + (Math.random() - 0.5) * 0.3,
          vy: 0.25 + (Math.random() - 0.5) * 0.2,
          vz: -1.1 - Math.random() * 0.6,
          life: 0,
          maxLife: 1.4 + Math.random() * 1.0,
          color: sparkCols[Math.floor(Math.random() * sparkCols.length)],
          size: 1.8 + Math.random() * 1.3,
          kind: 'ember'
        });
      }
      const isSwamp = /bagn|moczar|trzesaw/i.test(`${this.game.map.id} ${this.game.map.name ?? ''}`);
      if ((weather === 'fog' || isSwamp) && this.particles.length < 100 && Math.random() < dt * 4.5) {
        const mx = this.game.player.x + (Math.random() - 0.5) * 15;
        const my = this.game.player.y + (Math.random() - 0.5) * 15;
        this.particles.push({
          x: mx,
          y: my,
          z: this.game.player.z + 0.25,
          vx: 0.22 + Math.random() * 0.18,
          vy: (Math.random() - 0.5) * 0.12,
          vz: 0.03,
          life: 0,
          maxLife: 2.8 + Math.random() * 1.6,
          color: 0xcbd5e1,
          size: 7.5 + Math.random() * 5.0,
          kind: 'mist'
        });
      }
    }

    // Per-actor smooth locomotion state (walk/idle blend, turn pivot, stop settle, footplant-synced dust)
    {
      const movingActors = [this.game.player, ...this.game.npcs];
      const { width: mapW, height: mapH } = this.game.map;
      const dirLerp = 1 - Math.exp(-14 * dt);

      for (const actor of movingActors) {
        const isAlive = !actor.combat || actor.combat.isAlive;
        const isMoving = isAlive && Boolean(actor.isMoving && actor.path && actor.path.length > 0);
        const isPlayerActor = actor.id === this.game.player.id;
        const isStealth = isPlayerActor && this.game.isStealthActive;
        const archetype = resolveActorMotionArchetype(actor.id, actor.recipe.name, {
          isBossOrElite: actor.combat?.difficulty === 'very_hard',
          title: actor.recipe.title
        });
        const isSilentGround = archetype === 'hover' || archetype === 'slither';
        const rotDir = rotateDirection8(actor.direction, this.rotation);
        const existingMotion = this.actorVisualMotion.get(actor.id);
        const fallbackMirrorX = existingMotion ? existingMotion.lastMoveScreenDirX < 0 : false;
        const orient = resolveActorSpriteOrientation(rotDir, 'right', fallbackMirrorX);
        const orientKey = `${orient.view}|${orient.mirrorX ? 1 : 0}`;
        const defaultFacingX = orient.mirrorX ? -0.65 : 0.65;

        let motion = existingMotion;
        if (!motion) {
          motion = {
            locomotionBlend: isMoving ? 1 : 0,
            wasMoving: isMoving,
            movingDurationSec: 0,
            stopSettleElapsedSec: STOP_SETTLE_DURATION_SEC,
            lastMoveScreenDirX: defaultFacingX,
            lastOrientationKey: orientKey,
            pendingOrientationKey: orientKey,
            orientationHoldSec: 0,
            turnPivotElapsedSec: TURN_PIVOT_DURATION_SEC,
            lastStepHalfCycle: Math.floor(actor.animTimer * 0.5),
            lastWalkFrameIdx: 0
          };
          this.actorVisualMotion.set(actor.id, motion);
        }

        if (isMoving) {
          motion.locomotionBlend = Math.min(1, motion.locomotionBlend + dt * 9.5);
          motion.movingDurationSec += dt;
          motion.stopSettleElapsedSec = STOP_SETTLE_DURATION_SEC;
          motion.lastWalkFrameIdx = Math.floor(actor.animTimer * 3.0) % ARTICULATED_FRAME_COUNT;

          if (actor.moveDirX || actor.moveDirY) {
            const p0 = toRotatedContinuous(actor.x, actor.y, mapW, mapH, this.rotation);
            const p1 = toRotatedContinuous(
              actor.x + (actor.moveDirX ?? 0),
              actor.y + (actor.moveDirY ?? 0),
              mapW,
              mapH,
              this.rotation
            );
            const s0 = gridToScreen(p0.rx, p0.ry, actor.z);
            const s1 = gridToScreen(p1.rx, p1.ry, actor.z);
            const sdx = s1.x - s0.x;
            const sdy = s1.y - s0.y;
            const slen = Math.hypot(sdx, sdy);
            const rawTargetDirX = slen > 0.01 ? sdx / slen : defaultFacingX;
            // Directional deadband prevents left/right ping-pong on near-vertical N/S isometric steps
            if (Math.abs(rawTargetDirX) >= 0.14) {
              motion.lastMoveScreenDirX += (rawTargetDirX - motion.lastMoveScreenDirX) * dirLerp;
            }
          } else {
            motion.lastMoveScreenDirX += (defaultFacingX - motion.lastMoveScreenDirX) * dirLerp;
          }

          // Footplant-synced dust puffs on each stride step (skipped for hovering spirits & slithering snakes)
          const stepHalfCycle = Math.floor(actor.animTimer * 0.5);
          if (stepHalfCycle !== motion.lastStepHalfCycle) {
            motion.lastStepHalfCycle = stepHalfCycle;
            if (!this.reducedMotion && !isSilentGround && !isStealth) {
              const dustCount =
                archetype === 'heavy_boss'
                  ? 3
                  : isPlayerActor || archetype === 'quadruped'
                    ? 2
                    : 1;
              this.spawnFootstepDust(actor.x, actor.y, actor.z, dustCount);
            }
          }
        } else {
          motion.locomotionBlend = Math.max(0, motion.locomotionBlend - dt * 8.5);
          if (motion.wasMoving) {
            if (motion.movingDurationSec > 0.08 && isAlive && archetype !== 'hover') {
              motion.stopSettleElapsedSec = 0.001;
              if (
                !this.reducedMotion &&
                !isSilentGround &&
                !isStealth &&
                (isPlayerActor || archetype === 'heavy_boss' || archetype === 'quadruped')
              ) {
                this.spawnFootstepDust(
                  actor.x,
                  actor.y,
                  actor.z,
                  archetype === 'heavy_boss' ? 3 : 2
                );
              }
            }
            motion.movingDurationSec = 0;
          } else if (motion.stopSettleElapsedSec < STOP_SETTLE_DURATION_SEC) {
            motion.stopSettleElapsedSec = Math.min(
              STOP_SETTLE_DURATION_SEC,
              motion.stopSettleElapsedSec + dt
            );
          }
          // Smoothly guide remaining walk frame toward nearest planted neutral frame (0 or 6)
          if (motion.locomotionBlend > 0.05 && motion.lastWalkFrameIdx !== 0) {
            const f = motion.lastWalkFrameIdx;
            if (f <= 3) {
              motion.lastWalkFrameIdx = Math.max(0, f - 1);
            } else if (f >= 9) {
              motion.lastWalkFrameIdx = (f + 1) % ARTICULATED_FRAME_COUNT;
            } else if (f < 6) {
              motion.lastWalkFrameIdx = f + 1;
            } else if (f > 6) {
              motion.lastWalkFrameIdx = f - 1;
            } else {
              motion.lastWalkFrameIdx = 0;
            }
          }
          motion.lastStepHalfCycle = Math.floor(actor.animTimer * 0.5);
        }

        motion.wasMoving = isMoving;

        if (motion.turnPivotElapsedSec < TURN_PIVOT_DURATION_SEC) {
          motion.turnPivotElapsedSec = Math.min(
            TURN_PIVOT_DURATION_SEC,
            motion.turnPivotElapsedSec + dt
          );
        }
        // Directional hysteresis: require 45ms stability before firing a new shoulder turn-pivot
        if (isAlive && motion.lastOrientationKey !== orientKey) {
          if (motion.pendingOrientationKey === orientKey) {
            motion.orientationHoldSec += dt;
            if (motion.orientationHoldSec >= 0.045 || !isMoving) {
              motion.turnPivotElapsedSec = 0;
              motion.lastOrientationKey = orientKey;
              motion.orientationHoldSec = 0;
            }
          } else {
            motion.pendingOrientationKey = orientKey;
            motion.orientationHoldSec = dt;
          }
        } else {
          motion.pendingOrientationKey = orientKey;
          motion.orientationHoldSec = 0;
        }
      }
    }

    // Track chest openings for automatic 'pop' reaction & clear stale map caches
    for (const prop of this.game.map.props) {
      if (prop.kind === 'chest') {
        if (prop.isOpen) {
          if (!this.knownOpenChestIds.has(prop.id)) {
            this.knownOpenChestIds.add(prop.id);
            this.triggerPropReaction(prop.id, 'pop', 0.34);
          }
        } else {
          this.knownOpenChestIds.delete(prop.id);
        }
      }
    }

    // Track actor movement for footstep dust puffs, death collapse timers, and status auras
    const allActors: ActorEntity[] = [this.game.player, ...this.game.npcs];
    this.statusParticleTimer += dt;
    const emitStatusNow = !this.reducedMotion && this.statusParticleTimer >= 0.28;
    if (emitStatusNow) {
      this.statusParticleTimer = 0;
    }

    const MAX_DEATH_TIMER_SEC = Math.max(DEATH_COLLAPSE_DURATION_SEC, 1.0);
    for (const actor of allActors) {
      const isDead = Boolean((actor.combat && !actor.combat.isAlive) || actor.isFallenCorpse);
      if (isDead) {
        if (actor.isFallenCorpse) {
          this.deathCollapseTimers.set(actor.id, MAX_DEATH_TIMER_SEC);
        } else {
          const cur = this.deathCollapseTimers.get(actor.id) ?? 0;
          if (cur < MAX_DEATH_TIMER_SEC) {
            this.deathCollapseTimers.set(
              actor.id,
              Math.min(MAX_DEATH_TIMER_SEC, cur + dt)
            );
          }
        }
        continue;
      } else if (this.deathCollapseTimers.has(actor.id)) {
        this.deathCollapseTimers.delete(actor.id);
      }

      const visDir = this.actorVisualDir3D.get(actor.id);
      if (!visDir) {
        this.actorVisualDir3D.set(actor.id, { dir: actor.direction, stepCooldown: 0 });
      } else if (visDir.dir !== actor.direction) {
        visDir.stepCooldown -= dt;
        if (visDir.stepCooldown <= 0) {
          const diff = ((actor.direction - visDir.dir + 12) % 8) - 4;
          const step = diff >= 0 ? 1 : -1;
          visDir.dir = (((visDir.dir + step) % 8) + 8) % 8 as Direction8;
          visDir.stepCooldown = 0.045;
        }
      } else {
        visDir.stepCooldown = 0;
      }

      const prev = this.lastActorPos.get(actor.id);
      if (!prev) {
        this.lastActorPos.set(actor.id, { x: actor.x, y: actor.y, distAccum: 0 });
      } else {
        const moved = Math.hypot(actor.x - prev.x, actor.y - prev.y);
        prev.x = actor.x;
        prev.y = actor.y;
        if (moved > 0.0005 && moved < 2.5) {
          this.actorTotalDist.set(actor.id, (this.actorTotalDist.get(actor.id) ?? 0) + moved);
        }
        const moveArchetype = resolveActorMotionArchetype(actor.id, actor.recipe.name, {
          isBossOrElite: actor.combat?.difficulty === 'very_hard',
          title: actor.recipe.title
        });
        const isStealthPlayer = actor.id === this.game.player.id && this.game.isStealthActive;
        if (
          !this.reducedMotion &&
          !isStealthPlayer &&
          moved > 0.002 &&
          moved < 2.5 &&
          moveArchetype !== 'hover' &&
          moveArchetype !== 'slither'
        ) {
          prev.distAccum += moved;
          if (prev.distAccum >= 0.65 && this.particles.length < 130) {
            prev.distAccum = 0;
            this.particles.push({
              x: actor.x + (Math.random() - 0.5) * 0.18,
              y: actor.y + (Math.random() - 0.5) * 0.18,
              z: actor.z + 0.06,
              vx: (Math.random() - 0.5) * 0.18,
              vy: (Math.random() - 0.5) * 0.18,
              vz: 0.16 + Math.random() * 0.12,
              life: 0,
              maxLife: 0.42 + Math.random() * 0.18,
              color: 0xb8ad9a,
              size: 2.2 + Math.random() * 1.1,
              kind: 'dust'
            });
          }
        }
      }

      if (emitStatusNow && this.getActorStatuses && this.particles.length < 135) {
        const statuses = this.getActorStatuses(actor.id);
        for (const st of statuses) {
          if (st === 'krwawienie') {
            this.particles.push({
              x: actor.x + (Math.random() - 0.5) * 0.24,
              y: actor.y + (Math.random() - 0.5) * 0.24,
              z: actor.z + 0.75 + Math.random() * 0.35,
              vx: (Math.random() - 0.5) * 0.08,
              vy: (Math.random() - 0.5) * 0.08,
              vz: -0.55 - Math.random() * 0.25,
              life: 0,
              maxLife: 0.55 + Math.random() * 0.2,
              color: 0x991b1b,
              size: 2.1 + Math.random() * 0.9
            });
          } else if (st === 'zatrucie') {
            this.particles.push({
              x: actor.x + (Math.random() - 0.5) * 0.32,
              y: actor.y + (Math.random() - 0.5) * 0.32,
              z: actor.z + 0.35 + Math.random() * 0.4,
              vx: (Math.random() - 0.5) * 0.14,
              vy: (Math.random() - 0.5) * 0.14,
              vz: 0.32 + Math.random() * 0.18,
              life: 0,
              maxLife: 0.85 + Math.random() * 0.3,
              color: 0x65a30d,
              size: 2.6 + Math.random() * 1.2,
              kind: 'dust'
            });
          } else if (st === 'strach') {
            this.particles.push({
              x: actor.x + (Math.random() - 0.5) * 0.3,
              y: actor.y + (Math.random() - 0.5) * 0.3,
              z: actor.z + 0.65 + Math.random() * 0.5,
              vx: (Math.random() - 0.5) * 0.16,
              vy: (Math.random() - 0.5) * 0.16,
              vz: 0.24 + Math.random() * 0.14,
              life: 0,
              maxLife: 0.75 + Math.random() * 0.25,
              color: 0x475569,
              size: 2.8 + Math.random() * 1.2,
              kind: 'dust'
            });
          } else if (st === 'podpalenie') {
            this.particles.push({
              x: actor.x + (Math.random() - 0.5) * 0.26,
              y: actor.y + (Math.random() - 0.5) * 0.26,
              z: actor.z + 0.45 + Math.random() * 0.4,
              vx: (Math.random() - 0.5) * 0.15,
              vy: (Math.random() - 0.5) * 0.15,
              vz: 0.55 + Math.random() * 0.3,
              life: 0,
              maxLife: 0.5 + Math.random() * 0.25,
              color: 0xea580c,
              size: 2.2 + Math.random() * 0.9,
              kind: 'ember'
            });
          }
        }
      }
    }
  }

  public triggerPropReaction(
    propId: string,
    kind: PropReactionKind,
    durationSec = kind === 'rock' ? 0.55 : 0.34
  ): void {
    if (this.reducedMotion) return;
    this.propReactions.set(propId, { kind, life: 0, maxLife: durationSec });
  }

  public triggerDodgeSidestep(actorId: string, dirX: number, dirY: number): void {
    if (this.reducedMotion) return;
    this.dodgeTimers.set(actorId, {
      life: 0,
      maxLife: DODGE_ANIM_DURATION_SEC,
      dirX,
      dirY
    });
    const actor =
      actorId === this.game.player.id
        ? this.game.player
        : this.game.npcs.find((a) => a.id === actorId);
    if (actor) {
      this.spawnFootstepDust(actor.x, actor.y, actor.z, 5);
    }
  }

  public spawnProjectileVfx(
    fromX: number,
    fromY: number,
    startZ: number,
    toX: number,
    toY: number,
    targetZ: number,
    color = 0xe2e8f0,
    stickDuration = 0,
    isFirearm = false
  ): void {
    this.projectiles.push({
      startX: fromX,
      startY: fromY,
      startZ,
      targetX: toX,
      targetY: toY,
      targetZ,
      life: 0,
      flightDuration: isFirearm ? 0.09 : 0.18,
      stickDuration: isFirearm ? 0 : stickDuration,
      color: isFirearm ? 0xf97316 : color,
      isFirearm
    });

    if (isFirearm && !this.reducedMotion) {
      const dx = toX - fromX;
      const dy = toY - fromY;
      const dist = Math.max(0.01, Math.hypot(dx, dy));
      const nx = dx / dist;
      const ny = dy / dist;
      const muzzleX = fromX + nx * 0.35;
      const muzzleY = fromY + ny * 0.35;
      // Crisp muzzle flash sparks
      const flashCount = this.isMobilePerfProfile ? 3 : 5;
      const flashColors = [0xffffff, 0xfef08a, 0xf97316];
      for (let i = 0; i < flashCount; i++) {
        this.particles.push({
          x: muzzleX + (Math.random() - 0.5) * 0.12,
          y: muzzleY + (Math.random() - 0.5) * 0.12,
          z: startZ + 0.92 + (Math.random() - 0.5) * 0.14,
          vx: nx * (1.2 + Math.random() * 1.4) + (Math.random() - 0.5) * 0.7,
          vy: ny * (1.2 + Math.random() * 1.4) + (Math.random() - 0.5) * 0.7,
          vz: (Math.random() - 0.3) * 0.5,
          life: 0,
          maxLife: 0.14 + Math.random() * 0.1,
          color: flashColors[i % flashColors.length],
          size: 2.2 + Math.random() * 1.2,
          kind: 'ember'
        });
      }
      // Billowing white-grey black-powder smoke cloud drifting away from barrel
      const smokeCount = this.isMobilePerfProfile ? 4 : 7;
      for (let i = 0; i < smokeCount; i++) {
        this.particles.push({
          x: muzzleX + nx * (i * 0.09) + (Math.random() - 0.5) * 0.22,
          y: muzzleY + ny * (i * 0.09) + (Math.random() - 0.5) * 0.22,
          z: startZ + 0.88 + Math.random() * 0.25,
          vx: nx * (0.35 + Math.random() * 0.45) + (Math.random() - 0.5) * 0.25,
          vy: ny * (0.35 + Math.random() * 0.45) + (Math.random() - 0.5) * 0.25,
          vz: 0.32 + Math.random() * 0.28,
          life: 0,
          maxLife: 0.95 + Math.random() * 0.75,
          color: i % 2 === 0 ? 0xe2e8f0 : 0xcbd5e1,
          size: 7 + Math.random() * 6,
          kind: 'smoke'
        });
      }
    }
  }

  /**
   * Spawns an expanding isometric shockwave ring + themed particle burst on synergy, Guard Break, or Execution.
   */
  public spawnCombatShockwave(
    worldX: number,
    worldY: number,
    worldZ: number,
    kind: CombatShockwaveKind
  ): void {
    const palette = getCombatShockwavePalette(kind);
    this.combatShockwaves.push({
      x: worldX,
      y: worldY,
      z: worldZ,
      life: 0,
      maxLife: palette.durationSec,
      kind
    });
    if (this.reducedMotion) return;
    const count = this.isMobilePerfProfile ? 5 : 10;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const spd = 1.2 + Math.random() * 1.4;
      this.particles.push({
        x: worldX,
        y: worldY,
        z: worldZ + 0.45 + Math.random() * 0.35,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        vz: 0.75 + Math.random() * 0.95,
        life: 0,
        maxLife: 0.32 + Math.random() * 0.24,
        color: palette.particleColors[i % palette.particleColors.length],
        size: 1.8 + Math.random() * 1.0,
        kind: 'ember'
      });
    }
  }

  public spawnGroundDecal(
    worldX: number,
    worldY: number,
    worldZ: number,
    kind: GroundDecalKind,
    scale = 1.0
  ): void {
    const isFootprint = kind === 'footprint';
    if (isFootprint) {
      let fpCount = 0;
      for (const existing of this.groundDecals) {
        if (existing.kind === 'footprint') fpCount += 1;
      }
      const maxFootprints = this.isMobilePerfProfile ? 12 : 24;
      if (fpCount >= maxFootprints) {
        const oldestFpIdx = this.groundDecals.findIndex((d) => d.kind === 'footprint');
        if (oldestFpIdx >= 0) this.groundDecals.splice(oldestFpIdx, 1);
      }
    }
    this.groundDecals.push({
      x: isFootprint ? worldX : worldX + (Math.random() - 0.5) * 0.42,
      y: isFootprint ? worldY : worldY + (Math.random() - 0.5) * 0.42,
      z: worldZ,
      kind,
      radius:
        kind === 'footprint'
          ? 2.8 * scale
          : kind === 'scorch'
            ? (16 + Math.random() * 5) * scale
            : kind === 'glass_crack'
              ? (11 + Math.random() * 4) * scale
              : (kind === 'blood' ? 5.5 + Math.random() * 3.5 : 10 + Math.random() * 5) * scale,
      alpha:
        kind === 'footprint'
          ? 0.34
          : kind === 'scorch'
            ? 0.58
            : kind === 'glass_crack'
              ? 0.52
              : kind === 'ash'
                ? 0.34
                : kind === 'blood'
                  ? 0.46 + Math.random() * 0.14
                  : 0.48 + Math.random() * 0.14,
      seed: Math.random() * 100,
      ...(isFootprint ? { life: 0, maxLife: 9.0 } : {})
    });
    if (this.groundDecals.length > 85) {
      this.groundDecals.shift();
    }
  }

  private spawnFootstepDust(worldX: number, worldY: number, worldZ: number, count: number): void {
    const tx = Math.floor(worldX);
    const ty = Math.floor(worldY);
    const tile = this.game.map.tiles[ty]?.[tx];
    const isWater = isAnimatedWaterTerrain(tile?.terrain);
    const isStone =
      tile?.terrain === 'mossy_cobble' ||
      tile?.terrain === 'capital_cobble' ||
      tile?.terrain === 'dungeon_stone' ||
      tile?.terrain === 'sanctum_marble';
    const color = isWater ? 0xa5d8ff : isStone ? 0x9ca3af : 0x9c8b73;
    if (!this.reducedMotion && isSoftFootprintTerrain(tile?.terrain, this.game.activeWeather)) {
      this.spawnGroundDecal(worldX, worldY, worldZ, 'footprint', 1.0);
    }
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: worldX + (Math.random() - 0.5) * 0.28,
        y: worldY + (Math.random() - 0.5) * 0.28,
        z: worldZ + 0.05,
        vx: (Math.random() - 0.5) * 0.65,
        vy: (Math.random() - 0.5) * 0.65,
        vz: 0.25 + Math.random() * 0.35,
        life: 0,
        maxLife: 0.32 + Math.random() * 0.18,
        color,
        size: isWater ? 1.8 : 2.2 + Math.random() * 1.4,
        kind: 'dust'
      });
    }
  }

  public spawnShockwaveRing(
    worldX: number,
    worldY: number,
    worldZ: number,
    maxRadius = 30,
    color = 0xd97706
  ): void {
    if (this.reducedMotion) return;
    this.shockwaves.push({
      x: worldX,
      y: worldY,
      z: worldZ,
      life: 0,
      maxLife: 0.28,
      maxRadius,
      color
    });
  }

  public spawnParrySparks(worldX: number, worldY: number, worldZ: number): void {
    const parryColors = [0xfef08a, 0xeab308, 0xd97706, 0xf8fafc];
    for (let i = 0; i < 12; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.1 + Math.random() * 1.9;
      this.particles.push({
        x: worldX + (Math.random() - 0.5) * 0.2,
        y: worldY + (Math.random() - 0.5) * 0.2,
        z: worldZ + (Math.random() - 0.5) * 0.25,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        vz: 1.0 + Math.random() * 0.9,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.22,
        color: parryColors[Math.floor(Math.random() * parryColors.length)],
        size: 1.7 + Math.random() * 1.1
      });
    }
  }

  public triggerCombatZoomPunch(deltaZoom = 0.04, durationSec = 0.24): void {
    if (this.reducedMotion || this.dialogueFocusActorId || deltaZoom <= 0) return;
    if (this.combatZoomPunchBase === null) {
      this.combatZoomPunchBase = this.targetZoom;
    }
    this.targetZoom = Math.min(1.65, Math.max(this.targetZoom, this.combatZoomPunchBase + deltaZoom));
    this.combatZoomPunchRestoreTimer = Math.max(this.combatZoomPunchRestoreTimer, durationSec);
  }

  public triggerScreenShake(durationMs = 150, intensityPx = 3.2): void {
    if (this.reducedMotion) return;
    const durSec = Math.max(0.02, durationMs / 1000);
    if (intensityPx >= this.screenShakeIntensity || this.screenShakeTimer <= 0) {
      this.screenShakeIntensity = intensityPx;
      this.screenShakeMaxTimer = durSec;
      this.screenShakeTimer = durSec;
    } else {
      this.screenShakeTimer = Math.max(this.screenShakeTimer, durSec);
      this.screenShakeMaxTimer = Math.max(this.screenShakeMaxTimer, this.screenShakeTimer);
    }
  }

  public spawnCombatHitVfx(
    worldX: number,
    worldY: number,
    worldZ: number,
    isCritical: boolean,
    isArmored: boolean,
    impactDirX = 0,
    impactDirY = 0
  ): void {
    // Desaturated dark cRPG blood palette (deep oxblood/maroon — stays realistic under atmospheric postFilter)
    const bloodColors = [0x450b0b, 0x330808, 0x570f0f, 0x260606, 0x631313];
    const mistColors = [0x3b0909, 0x4d0d0d, 0x2b0707];
    const sparkColors = [0xffea00, 0xffd600, 0xff9100, 0xffffff];

    const hasDir = Math.hypot(impactDirX, impactDirY) > 0.01;
    const baseAngle = hasDir ? Math.atan2(impactDirY, impactDirX) : Math.random() * Math.PI * 2;
    const floorZ = Math.max(0, Math.floor(worldZ));

    // Layer 1: Subtle dark blood mist burst right at the wound site
    const mistCount = isCritical ? 5 : 3;
    for (let i = 0; i < mistCount; i++) {
      const spread = hasDir ? (Math.random() - 0.5) * 1.05 : Math.random() * Math.PI * 2;
      const ang = baseAngle + spread;
      const spd = 0.45 + Math.random() * 0.95;
      this.particles.push({
        x: worldX + (Math.random() - 0.5) * 0.12,
        y: worldY + (Math.random() - 0.5) * 0.12,
        z: worldZ + (Math.random() - 0.5) * 0.12,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        vz: 0.35 + Math.random() * 0.45,
        life: 0,
        maxLife: 0.18 + Math.random() * 0.12,
        color: mistColors[Math.floor(Math.random() * mistColors.length)],
        size: (isCritical ? 5.2 : 4.0) + Math.random() * 2.6,
        kind: 'blood_mist',
        groundZ: floorZ
      });
    }

    // Layer 2: Directional ballistic blood droplets & streaks arcing downward with gravity
    const dropCount = isCritical ? 24 : 15;
    for (let i = 0; i < dropCount; i++) {
      const isBackSpray = Math.random() < 0.2;
      const coneSpread = isBackSpray
        ? Math.PI + (Math.random() - 0.5) * 1.3
        : hasDir
          ? (Math.random() - 0.5) * 0.85
          : Math.random() * Math.PI * 2;
      const angle = baseAngle + coneSpread;
      const speed = (isBackSpray ? 0.6 : isCritical ? 1.8 : 1.35) + Math.random() * (isCritical ? 2.4 : 1.85);
      const isSpark = isArmored && Math.random() < 0.38;

      if (isSpark) {
        this.particles.push({
          x: worldX + (Math.random() - 0.5) * 0.16,
          y: worldY + (Math.random() - 0.5) * 0.16,
          z: worldZ + (Math.random() - 0.5) * 0.16,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          vz: 1.2 + Math.random() * 1.1,
          life: 0,
          maxLife: 0.24 + Math.random() * 0.18,
          color: sparkColors[Math.floor(Math.random() * sparkColors.length)],
          size: 1.7 + Math.random() * 1.0
        });
      } else {
        this.particles.push({
          x: worldX + (Math.random() - 0.5) * 0.14,
          y: worldY + (Math.random() - 0.5) * 0.14,
          z: worldZ + (Math.random() - 0.5) * 0.14,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          vz: (isCritical ? 2.1 : 1.65) + Math.random() * 1.55,
          life: 0,
          maxLife: 0.32 + Math.random() * 0.24,
          color: bloodColors[Math.floor(Math.random() * bloodColors.length)],
          size: 1.2 + Math.random() * 1.4,
          kind: 'blood',
          groundZ: floorZ
        });
      }
    }
  }

  public spawnSlashArc(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    color = 0xedf2f7,
    startZ = 0,
    targetZ = 0,
    widthScale = 1,
    style: 'slash' | 'thrust' | 'claw' = 'slash'
  ): void {
    this.slashArcs.push({
      startX: fromX,
      startY: fromY,
      startZ,
      targetX: toX,
      targetY: toY,
      targetZ,
      life: 0,
      maxLife: style === 'thrust' ? 0.15 : 0.18,
      color,
      widthScale,
      style
    });
  }

  private buildScreenSpaceLights(): ScreenSpacePointLight[] {
    const result: ScreenSpacePointLight[] = [];
    const { width: mapW, height: mapH } = this.game.map;

    for (const l of this.game.map.lights) {
      if (!l.enabled) continue;
      const rot = toRotatedContinuous(l.x + 0.5, l.y + 0.5, mapW, mapH, this.rotation);
      const scr = gridToScreen(rot.rx, rot.ry, l.z);
      const flicker =
        1.0 +
        Math.sin(this.elapsedSeconds * l.flickerSpeed + l.x * 1.7) * 0.09 +
        Math.cos(this.elapsedSeconds * l.flickerSpeed * 1.6 + l.y) * 0.05;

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

    // Add player's dynamic light (Torch / Astral Staff or subtle Hero Key Light)
    const playerOffhand = this.game.player.recipe.equipment.offHand;
    const playerMainhand = this.game.player.recipe.equipment.mainHand;
    const pRot = toRotatedContinuous(
      this.game.player.x,
      this.game.player.y,
      mapW,
      mapH,
      this.rotation
    );
    const pScr = gridToScreen(pRot.rx, pRot.ry, this.game.player.z + 1.4);

    if (playerOffhand === 'offhand_torch' || playerMainhand === 'weapon_astral_staff') {
      const isStaff = playerMainhand === 'weapon_astral_staff';
      result.push({
        screenX: pScr.x,
        screenY: pScr.y,
        zHeightPx: 46,
        r: isStaff ? 0.35 : 1.0,
        g: isStaff ? 0.88 : 0.68,
        b: isStaff ? 1.0 : 0.28,
        intensity: 1.45 + Math.sin(this.elapsedSeconds * 5.0) * 0.08,
        radiusPx: 5.8 * (TILE_WIDTH * 0.5)
      });
    }

    return result;
  }

  private computeRgbTintForScreenPoint(
    sx: number,
    sy: number,
    nx: number,
    ny: number,
    roughness: number,
    metallic: number,
    fovFactor: number,
    lights: ReadonlyArray<ScreenSpacePointLight>
  ): number {
    if (this.bufferMode !== 'final_pbr') {
      return 0xffffff;
    }

    this.scratchSurface.nx = nx;
    this.scratchSurface.ny = ny;
    this.scratchSurface.roughness = roughness;
    this.scratchSurface.metallic = metallic;

    // Keep night moonlight readable near the hero (distant areas fade into night fog-of-war in GLSL)
    const effectiveAmbient = Math.max(0.42, this.game.ambientLightIntensity);
    const lit = evaluateDeferredPbrLightAtPoint(
      sx,
      sy,
      this.scratchSurface,
      lights,
      effectiveAmbient,
      this.scratchPbrLit
    );

    // Softly compress tint into [0..240] so sprites never blow out when combined with the GLSL shader
    const compress = (v: number): number => v / (1.0 + v * 0.55);
    const r = Math.min(242, Math.max(18, Math.round(compress(lit.r) * fovFactor * 245)));
    const g = Math.min(242, Math.max(20, Math.round(compress(lit.g) * fovFactor * 245)));
    const b = Math.min(246, Math.max(26, Math.round(compress(lit.b) * fovFactor * 250)));
    return (r << 16) | (g << 8) | b;
  }

  private renderFrame(): void {
    this.displayPool.beginFrame();
    const cursorKey = `${this.hoveredWorldTile?.x ?? -1},${this.hoveredWorldTile?.y ?? -1}|${this.activeTool}|${this.activeEdgeDirection ?? ''}|${this.isDraggingCamera ? 1 : 0}`;
    if (cursorKey !== this.lastCursorKey) {
      this.lastCursorKey = cursorKey;
      this.updateCanvasCursor();
    }

    let shakeX = 0;
    let shakeY = 0;
    if (this.screenShakeTimer > 0) {
      const decay = Math.pow(
        Math.max(0, Math.min(1, this.screenShakeTimer / Math.max(0.01, this.screenShakeMaxTimer))),
        1.4
      );
      const amp = this.screenShakeIntensity * decay;
      shakeX = (Math.random() - 0.5) * 2 * amp;
      shakeY = (Math.random() - 0.5) * 2 * amp;
    }
    const camPosX = Math.round(this.cameraOffsetX + shakeX);
    const camPosY = Math.round(this.cameraOffsetY + shakeY);
    this.worldContainer.position.set(camPosX, camPosY);
    this.worldContainer.scale.set(this.zoom);

    this.floorDynamicLayer.removeChildren();
    this.sortedObjectLayer.removeChildren();
    this.debugOverlayContainer.removeChildren();
    this.cursorAndPathGraphics.clear();
    this.groundShadowsGraphics.clear();
    this.lightingOverlayGraphics.clear();

    const { width: mapW, height: mapH } = this.game.map;

    // Touch tap ground ripple feedback (gold = move/interact, cyan = 1st-tap combat preview, red = attack)
    if (this.touchTapRipples.length > 0) {
      for (const r of this.touchTapRipples) {
        const rotR = toRotatedContinuous(r.x, r.y, mapW, mapH, this.rotation);
        const scrR = gridToScreen(rotR.rx, rotR.ry, r.z);
        const p = Math.max(0, Math.min(1, r.life / r.maxLife));
        const outerRad = 8 + p * 22;
        const innerRad = 4 + p * 12;
        const alpha = (1 - p) * 0.85;
        this.cursorAndPathGraphics
          .ellipse(scrR.x, scrR.y, outerRad, outerRad * 0.5)
          .stroke({ color: r.color, width: 2.2, alpha })
          .ellipse(scrR.x, scrR.y, innerRad, innerRad * 0.5)
          .stroke({ color: 0xfff8dc, width: 1.2, alpha: alpha * 0.65 });
      }
    }

    // Persistent dark-Slavic battle & terrain ground decals (blood, ichor, ash, scorch, glass_crack, fading footprints)
    if (this.bufferMode === 'final_pbr' && this.groundDecals.length > 0) {
      const decalGfx = this.groundDecals.length > 0 ? this.groundShadowsGraphics : this.groundShadowsGraphics;
      for (const d of this.groundDecals) {
        const rotD = toRotatedContinuous(d.x, d.y, mapW, mapH, this.rotation);
        const scrD = gridToScreen(rotD.rx, rotD.ry, d.z);
        const fadeFactor =
          d.maxLife !== undefined && d.maxLife > 0
            ? Math.max(0, 1 - (d.life ?? 0) / d.maxLife)
            : 1.0;
        const alpha = d.alpha * fadeFactor;
        if (alpha <= 0.01) continue;

        if (d.kind === 'footprint') {
          const offset = (d.seed % 2 >= 1 ? 1 : -1) * 2.2;
          decalGfx
            .ellipse(scrD.x - 2.2, scrD.y + offset * 0.35, d.radius * 0.85, d.radius * 0.42)
            .fill({ color: 0x1c1917, alpha: alpha * 0.85 })
            .ellipse(scrD.x + 2.4, scrD.y - offset * 0.35, d.radius * 0.85, d.radius * 0.42)
            .fill({ color: 0x1c1917, alpha: alpha * 0.72 });
          continue;
        }

        if (d.kind === 'scorch') {
          decalGfx
            .ellipse(scrD.x, scrD.y, d.radius, d.radius * 0.5)
            .fill({ color: 0x141210, alpha: alpha * 0.82 })
            .ellipse(scrD.x, scrD.y, d.radius * 0.62, d.radius * 0.31)
            .fill({ color: 0x292524, alpha: alpha * 0.65 })
            .ellipse(scrD.x, scrD.y, d.radius * 0.28, d.radius * 0.14)
            .fill({ color: 0x7c2d12, alpha: alpha * 0.42 });
          continue;
        }

        if (d.kind === 'glass_crack') {
          decalGfx
            .ellipse(scrD.x, scrD.y, d.radius * 0.75, d.radius * 0.36)
            .fill({ color: 0x0f172a, alpha: alpha * 0.55 });
          for (let ray = 0; ray < 5; ray++) {
            const ang = d.seed + ray * 1.26;
            const len = d.radius * (0.65 + (ray % 2) * 0.35);
            decalGfx
              .moveTo(scrD.x, scrD.y)
              .lineTo(scrD.x + Math.cos(ang) * len, scrD.y + Math.sin(ang) * len * 0.5)
              .stroke({ color: ray % 2 === 0 ? 0xbae6fd : 0xc4b5fd, width: 1.1, alpha: alpha * 0.8 });
          }
          continue;
        }

        const outerCol = d.kind === 'ichor' ? 0x244225 : d.kind === 'ash' ? 0x8ca4ba : 0x260808;
        const innerCol = d.kind === 'ichor' ? 0x162b17 : d.kind === 'ash' ? 0x5b6f82 : 0x170505;
        // Scatter irregular dark splatter flecks instead of a uniform oval puddle
        for (let k = 0; k < 6; k++) {
          const ang = d.seed * 1.9 + k * 1.18;
          const dist = k === 0 ? 0 : d.radius * (0.45 + (k % 3) * 0.42 + k * 0.1);
          const dropR = k === 0 ? d.radius * 0.48 : Math.max(1.1, d.radius * (0.28 - k * 0.032));
          decalGfx
            .ellipse(
              scrD.x + Math.cos(ang) * dist,
              scrD.y + Math.sin(ang) * dist * 0.5,
              dropR,
              dropR * 0.52
            )
            .fill({ color: k % 2 === 0 ? innerCol : outerCol, alpha: alpha * (k === 0 ? 0.72 : 0.62) });
        }
      }
    }

    // Raindrop ground/water splash ripples during rain
    if (this.bufferMode === 'final_pbr' && this.cachedIsOutdoor && this.rainRipples.length > 0) {
      const ripGfx = this.groundShadowsGraphics;
      for (const r of this.rainRipples) {
        const rotR = toRotatedContinuous(r.x, r.y, mapW, mapH, this.rotation);
        const scrR = gridToScreen(rotR.rx, rotR.ry, r.z);
        const p = Math.max(0, Math.min(1, r.life / r.maxLife));
        const rad = 2.5 + p * 8.5;
        ripGfx
          .ellipse(scrR.x, scrR.y, rad, rad * 0.48)
          .stroke({ color: 0xcbd5e1, width: 1.0, alpha: (1 - p) * 0.34 });
      }
    }
    const { width: rotW, height: rotH } = getRotatedDimensions(mapW, mapH, this.rotation);
    const useNormalTex = this.bufferMode === 'normal_map';
    const screenLights = this.buildScreenSpaceLights();

    const viewW =
      (this.app.renderer ? this.app.screen.width : 0) ||
      (typeof window !== 'undefined' ? window.innerWidth : 0) ||
      1280;
    const viewH =
      (this.app.renderer ? this.app.screen.height : 0) ||
      (typeof window !== 'undefined' ? window.innerHeight : 0) ||
      720;

    const isSwampMap = /bagn|moczar|trzesaw/i.test(`${this.game.map.id} ${this.game.map.name ?? ''}`);
    const atmosExtras = computeAtmosphericShaderParams({
      weather: this.game.activeWeather,
      isOutdoor: this.cachedIsOutdoor,
      isSwamp: isSwampMap,
      ambient: this.game.ambientLightIntensity,
      lightningFlash: this.reducedMotion ? 0 : this.lightningFlashIntensity
    });
    const pRotForFog = toRotatedContinuous(
      this.game.player.x,
      this.game.player.y,
      mapW,
      mapH,
      this.rotation
    );
    const pScrForFog = gridToScreen(pRotForFog.rx, pRotForFog.ry, this.game.player.z);
    const playerCanvasX = (this.cameraOffsetX + shakeX) + pScrForFog.x * this.zoom;
    const playerCanvasY = (this.cameraOffsetY + shakeY) + (pScrForFog.y - 24) * this.zoom;
    const nightFogStrength =
      this.timeOfDay === 'noc'
        ? 0.92
        : this.game.ambientLightIntensity < 0.38
          ? Math.min(0.92, (0.38 - this.game.ambientLightIntensity) / 0.16)
          : 0.0;
    updateAtmosphericFilterUniforms(
      this.postFilter,
      this.game.ambientLightIntensity,
      this.elapsedSeconds,
      this.bufferMode === 'final_pbr',
      this.cameraOffsetX + shakeX,
      this.cameraOffsetY + shakeY,
      this.zoom,
      screenLights,
      viewW * 0.5,
      viewH * 0.5,
      {
        ...atmosExtras,
        mistDensity: (atmosExtras.mistDensity ?? 0.035) + this.cachedBiomeProfile.mistBonus,
        gradeTint: this.cachedBiomeProfile.gradeTint,
        mistTint: this.cachedBiomeProfile.mistTint,
        saturation: this.cachedBiomeProfile.saturation,
        contrast: this.cachedBiomeProfile.contrast,
        playerScreenX: playerCanvasX,
        playerScreenY: playerCanvasY,
        nightFogStrength
      }
    );

    // When the WebGL per-pixel atmospheric post-filter is active, floor tiles MUST use a uniform
    // ambient tint so point lights and world dappling are evaluated smoothly per-pixel in GLSL
    // instead of creating flat-shaded diamond steps across the ground.
    const usePerPixelFloorLighting = this.postFilter !== null && this.bufferMode === 'final_pbr';
    const emptyLights: ReadonlyArray<ScreenSpacePointLight> = [];
    const uniformFloorAmbientTint =
      this.bufferMode === 'final_pbr'
        ? this.computeRgbTintForScreenPoint(0, 0, 0, -0.25, 0.6, 0.15, 1.0, emptyLights)
        : 0xffffff;
    const cullPad = 380;
    const minLocalX = (-this.cameraOffsetX - cullPad) / Math.max(0.25, this.zoom);
    const maxLocalX = (viewW - this.cameraOffsetX + cullPad) / Math.max(0.25, this.zoom);
    const minLocalY = (-this.cameraOffsetY - cullPad) / Math.max(0.25, this.zoom);
    const maxLocalY = (viewH - this.cameraOffsetY + cullPad) / Math.max(0.25, this.zoom);

    // Animated water ripples, shoreline foam & warm light reflections on abyss_water & sewer_water tiles (cached per map!)
    if (this.bufferMode === 'final_pbr' && !this.reducedMotion) {
      if (this.cachedAbyssWaterMapRef !== this.game.map || this.cachedAbyssWaterMapRev !== this.game.mapRevision) {
        this.cachedAbyssWaterMapRef = this.game.map;
        this.cachedAbyssWaterMapRev = this.game.mapRevision;
        this.cachedAbyssWaterTiles = [];
        for (let ty = 0; ty < mapH; ty++) {
          const row = this.game.map.tiles[ty];
          for (let tx = 0; tx < mapW; tx++) {
            const terrain = row[tx]?.terrain;
            if (terrain === 'abyss_water' || terrain === 'sewer_water') {
              let shoreMask = 0;
              if (ty > 0 && !isAnimatedWaterTerrain(this.game.map.tiles[ty - 1]?.[tx]?.terrain)) shoreMask |= 1;
              if (tx < mapW - 1 && !isAnimatedWaterTerrain(row[tx + 1]?.terrain)) shoreMask |= 2;
              if (ty < mapH - 1 && !isAnimatedWaterTerrain(this.game.map.tiles[ty + 1]?.[tx]?.terrain)) shoreMask |= 4;
              if (tx > 0 && !isAnimatedWaterTerrain(row[tx - 1]?.terrain)) shoreMask |= 8;
              this.cachedAbyssWaterTiles.push({ x: tx, y: ty, z: row[tx].z, kind: terrain, shoreMask });
            }
          }
        }
      }
      if (this.cachedAbyssWaterTiles.length > 0) {
        const waterGfx = this.groundShadowsGraphics;
        const seaShimmerCol = this.game.ambientLightIntensity >= 0.48 ? 0xe0f2fe : 0x93c5fd;
        const sewerShimmerCol = this.game.ambientLightIntensity >= 0.48 ? 0x6ee7b7 : 0x34d399;
        const tWater = this.elapsedSeconds;
        const reflectionLights = screenLights.slice(0, 6);
        for (const wt of this.cachedAbyssWaterTiles) {
          const rotW = toRotatedContinuous(wt.x + 0.5, wt.y + 0.5, mapW, mapH, this.rotation);
          const scrW = gridToScreen(rotW.rx, rotW.ry, wt.z);
          if (
            scrW.x < minLocalX - 64 ||
            scrW.x > maxLocalX + 64 ||
            scrW.y < minLocalY - 48 ||
            scrW.y > maxLocalY + 48
          ) {
            continue;
          }
          const isSewer = wt.kind === 'sewer_water';
          const shimmerCol = isSewer ? sewerShimmerCol : seaShimmerCol;
          const speed = isSewer ? 0.85 : 1.45;
          const phase = wt.x * 1.37 + wt.y * 2.13;
          const wave1 = Math.sin(tWater * speed + phase);
          const wave2 = Math.cos(tWater * (speed * 0.78) + phase * 1.6);
          const a1 = (isSewer ? 0.06 : 0.08) + (isSewer ? 0.05 : 0.08) * (wave1 * 0.5 + 0.5);
          const a2 = (isSewer ? 0.05 : 0.06) + (isSewer ? 0.04 : 0.06) * (wave2 * 0.5 + 0.5);
          waterGfx
            .moveTo(scrW.x - 10 + wave1 * 4, scrW.y - 3)
            .lineTo(scrW.x + 6 + wave1 * 4, scrW.y - 3)
            .stroke({ color: shimmerCol, width: 1.2, alpha: a1 })
            .moveTo(scrW.x - 6 - wave2 * 3.5, scrW.y + 4)
            .lineTo(scrW.x + 8 - wave2 * 3.5, scrW.y + 4)
            .stroke({ color: shimmerCol, width: 1.0, alpha: a2 });

          // Lapping shoreline foam along land-bordering water edges (Jarnowo harbor, rivers, canals)
          if (wt.shoreMask !== 0) {
            // Rotate 4-bit cardinal mask (1=N, 2=E, 4=S, 8=W) to match camera rotation
            const rotMask =
              this.rotation === 0
                ? wt.shoreMask
                : ((wt.shoreMask << this.rotation) | (wt.shoreMask >> (4 - this.rotation))) & 0xf;
            const foamAlpha = (isSewer ? 0.12 : 0.22) * (0.55 + 0.45 * Math.sin(tWater * 1.8 + phase));
            const foamCol = isSewer ? 0xa7f3d0 : 0xf0f9ff;
            const sway = Math.sin(tWater * 1.6 + phase) * 2.0;
            if (rotMask & 1) {
              waterGfx
                .moveTo(scrW.x - 2 + sway, scrW.y - 13)
                .lineTo(scrW.x + 14 + sway, scrW.y - 5)
                .stroke({ color: foamCol, width: 1.3, alpha: foamAlpha });
            }
            if (rotMask & 2) {
              waterGfx
                .moveTo(scrW.x + 14 - sway, scrW.y - 2)
                .lineTo(scrW.x + 2 - sway, scrW.y + 11)
                .stroke({ color: foamCol, width: 1.3, alpha: foamAlpha });
            }
            if (rotMask & 4) {
              waterGfx
                .moveTo(scrW.x - 14 + sway, scrW.y + 4)
                .lineTo(scrW.x - 2 + sway, scrW.y + 12)
                .stroke({ color: foamCol, width: 1.3, alpha: foamAlpha });
            }
            if (rotMask & 8) {
              waterGfx
                .moveTo(scrW.x - 14 - sway, scrW.y - 4)
                .lineTo(scrW.x - 2 - sway, scrW.y - 12)
                .stroke({ color: foamCol, width: 1.3, alpha: foamAlpha });
            }
          }

          // Warm torch/lantern light reflection glint on nearby water tiles
          for (const l of reflectionLights) {
            if (l.intensity <= 0.15) continue;
            const dx = l.screenX - scrW.x;
            const dy = l.screenY - scrW.y;
            const distSq = dx * dx + dy * dy;
            if (distSq > 26000) continue;
            const falloff = Math.max(0, 1 - distSq / 26000);
            const rCol =
              (Math.min(255, Math.round(l.r * 255)) << 16) |
              (Math.min(255, Math.round(l.g * 255)) << 8) |
              Math.min(255, Math.round(l.b * 255));
            waterGfx
              .moveTo(scrW.x - 7 + wave2 * 3, scrW.y + 1)
              .lineTo(scrW.x + 7 + wave2 * 3, scrW.y + 1)
              .stroke({ color: rCol, width: 1.5, alpha: Math.min(0.32, falloff * l.intensity * 0.24) });
            break;
          }
        }
      }
    }

    // Slanted rain streaks overlay across viewport during outdoor rain (ulewa) — scaled down on phones
    if (
      this.bufferMode === 'final_pbr' &&
      this.cachedIsOutdoor &&
      this.game.activeWeather === 'rain' &&
      !this.reducedMotion
    ) {
      const rainGfx = this.lightingOverlayGraphics;
      const spanW = Math.max(400, maxLocalX - minLocalX + 160);
      const spanH = Math.max(300, maxLocalY - minLocalY + 160);
      const tRain = this.elapsedSeconds;
      const rainCount = this.isMobilePerfProfile ? 34 : 58;
      for (let i = 0; i < rainCount; i++) {
        const seedX = ((i * 2654435761) >>> 0) / 4294967296;
        const seedY = (((i + 37) * 2246822519) >>> 0) / 4294967296;
        const speed = 520 + (i % 5) * 65;
        const rx = minLocalX - 80 + (((seedX * spanW - tRain * 125) % spanW) + spanW) % spanW;
        const ry = minLocalY - 80 + (((seedY * spanH + tRain * speed) % spanH) + spanH) % spanH;
        const len = 14 + (i % 4) * 4;
        rainGfx
          .moveTo(rx, ry)
          .lineTo(rx - len * 0.24, ry + len)
          .stroke({ color: 0xcbd5e1, width: 1.0, alpha: 0.22 + (i % 3) * 0.05 });
      }
    }

    // 1. Render Seamless Isometric Floor Tiles + Organic Terrain Transitions in Painter Order
    const showTacticalGrid =
      this.bufferMode !== 'walkability_fov' &&
      (this.game.combatState.active || this.showGridInExploration);
    const isPlayerCombatTurn =
      this.game.combatState.active &&
      this.game.combatState.activeTurnActorId === this.game.player.id;
    const combatApPerStep =
      this.game.player.combat && this.game.player.combat.crippledLegsTurns > 0 ? 2 : 1;
    const combatMaxReachSteps = isPlayerCombatTurn
      ? Math.floor((this.game.player.combat?.ap ?? 0) / combatApPerStep)
      : 0;

    if (showTacticalGrid) {
      this.combatEnemyTileSet.clear();
      let enemyPosSig = '';
      for (const npc of this.game.npcs) {
        if (npc.combat?.isHostile && npc.combat.isAlive) {
          this.combatEnemyTileSet.add(npc.tileY * mapW + npc.tileX);
          enemyPosSig += `${npc.tileX},${npc.tileY};`;
        }
      }

      if (isPlayerCombatTurn && combatMaxReachSteps > 0) {
        const reachKey = `${this.game.map.id}:${this.game.mapRevision}:${this.game.map.props.length}:${this.game.player.tileX},${this.game.player.tileY}:${combatMaxReachSteps}:${enemyPosSig}`;
        if (reachKey !== this.cachedCombatReachKey) {
          this.cachedCombatReachKey = reachKey;
          computeReachableTilesBfs(
            mapW,
            mapH,
            this.game.player.tileX,
            this.game.player.tileY,
            combatMaxReachSteps,
            (tx, ty) => this.game.isTileWalkable(tx, ty, this.game.player.id),
            (tx, ty) => this.game.map.tiles[ty][tx].z,
            1,
            this.cachedCombatReachSet
          );
        }
      } else {
        this.cachedCombatReachSet.clear();
        this.cachedCombatReachKey = '';
      }
    }

    if (this.organicTerrainBlending && this.bufferMode !== 'depth_dag') {
      const transitionsKey = `${this.game.map.id}:${this.game.mapRevision}:${this.rotation}:${rotW}x${rotH}`;
      if (transitionsKey !== this.cachedTransitionsKey) {
        this.cachedTransitionsKey = transitionsKey;
        const totalRotated = rotW * rotH;
        const cache = new Array<TerrainTransitionOverlay[]>(totalRotated);
        const getRotatedNeighborInfo = (nrx: number, nry: number): NeighborTileInfo | null => {
          if (nrx < 0 || nrx >= rotW || nry < 0 || nry >= rotH) return null;
          const nw = toWorldGrid(nrx, nry, mapW, mapH, this.rotation);
          const nCell = this.game.map.tiles[nw.y]?.[nw.x];
          if (!nCell) return null;
          this.scratchNeighbor.terrain = nCell.terrain;
          this.scratchNeighbor.z = nCell.z;
          return this.scratchNeighbor;
        };
        for (let cry = 0; cry < rotH; cry++) {
          for (let crx = 0; crx < rotW; crx++) {
            const cw = toWorldGrid(crx, cry, mapW, mapH, this.rotation);
            const cCell = this.game.map.tiles[cw.y][cw.x];
            cache[cry * rotW + crx] = computeTileTransitions(
              crx,
              cry,
              cCell.terrain,
              cCell.z,
              getRotatedNeighborInfo
            );
          }
        }
        this.cachedTransitionsByTile = cache;
      }
    }

    const waterCausticsGfx = this.bufferMode === 'final_pbr' ? this.displayPool.graphics() : null;
    let hasWaterCaustics = false;

    // Detect map switches or same-ID scene reloads initiated outside game.update(dt) (e.g. loadCustomScene)
    if (
      this.game.map.id !== this.lastRenderedMapId ||
      this.game.sceneLoadNonce !== this.lastRenderedSceneNonce
    ) {
      this.prepareForMapTransition();
    }

    // Cache static floor tiles/transitions/micro-foliage across frames in final_pbr mode
    // (both desktop WebGL postFilter and mobile perf profile without postFilter).
    // Geometry key is decoupled from per-step FOV/ambient tint so stepping never tears down sprites.
    const canCacheStaticFloor = this.bufferMode === 'final_pbr';
    const fovSig = this.game.fogOfWarEnabled
      ? `${this.game.player.tileX},${this.game.player.tileY}`
      : 'nofov';
    const floorStaticKey = canCacheStaticFloor
      ? `${this.game.map.id}:${this.game.mapRevision}:${this.game.map.props.length}:${this.rotation}:${this.organicTerrainBlending ? 1 : 0}`
      : '';
    const floorTintKey = canCacheStaticFloor ? `${uniformFloorAmbientTint}:${fovSig}` : '';

    const needsStaticRebuild =
      !canCacheStaticFloor || floorStaticKey !== this.cachedFloorStaticKey;
    if (needsStaticRebuild) {
      const prevStaticChildren = this.floorStaticLayer.removeChildren();
      for (const child of prevStaticChildren) {
        child.destroy();
      }
      this.cachedFloorStaticKey = floorStaticKey;
      this.cachedFloorTintKey = floorTintKey;
      this.cachedFloorStaticTintEntries = [];
      this.cachedWaterTiles = [];

      for (let sum = 0; sum <= rotW + rotH - 2; sum++) {
        for (let rx = 0; rx < rotW; rx++) {
          const ry = sum - rx;
          if (ry < 0 || ry >= rotH) continue;

          const worldCoord = toWorldGrid(rx, ry, mapW, mapH, this.rotation);
          const cell = this.game.map.tiles[worldCoord.y][worldCoord.x];
          const scr = gridToScreen(rx + 0.5, ry + 0.5, cell.z);

          if (cell.terrain === 'abyss_water') {
            this.cachedWaterTiles.push({ rx, ry, sx: scr.x, sy: scr.y });
          }

          if (
            !canCacheStaticFloor &&
            (scr.x < minLocalX || scr.x > maxLocalX || scr.y < minLocalY || scr.y > maxLocalY)
          ) {
            continue;
          }

          const hasCustomTerrain = Boolean(getCustomTerrainBuffer(cell.terrain));
          const variantCount =
            cell.terrain === 'forest_grass' ||
            cell.terrain === 'dirt_path' ||
            cell.terrain === 'forest_soil' ||
            cell.terrain === 'abyss_water'
              ? 8
              : 4;
          const tileVariant = hasCustomTerrain
            ? getCustomTerrainPatchIndex(cell.x, cell.y)
            : getWorldTileVariant(cell.x, cell.y, variantCount);
          const texPair = this.getTileTexturePair(cell.terrain, cell.z, tileVariant);
          const tileTex = useNormalTex ? texPair.normalMat : texPair.albedo;
          const sprite = canCacheStaticFloor ? new Sprite(tileTex) : this.displayPool.sprite(tileTex);
          sprite.anchor.set(texPair.anchorX, texPair.anchorY);
          sprite.position.set(scr.x, scr.y);
          // Subtle 1.5% overdraw prevents any hairline subpixel grid seams across zoom levels
          sprite.scale.set(1.015, 1.015);

          const fovFactor = this.game.fogOfWarEnabled
            ? this.game.fov.getLightFactor(cell.x, cell.y)
            : 1.0;

          let tileTint: number;
          if (usePerPixelFloorLighting) {
            tileTint =
              fovFactor >= 0.999
                ? uniformFloorAmbientTint
                : this.computeRgbTintForScreenPoint(
                    0,
                    0,
                    0,
                    -0.25,
                    0.6,
                    0.15,
                    fovFactor,
                    emptyLights
                  );
          } else {
            const baseTint = this.computeRgbTintForScreenPoint(
              scr.x,
              scr.y,
              0,
              -0.25,
              0.6,
              0.15,
              fovFactor,
              screenLights
            );
            tileTint = baseTint;
            if (this.bufferMode === 'final_pbr') {
              const mod = getWorldGroundColorMod(cell.x, cell.y, this.scratchGroundMod);
              const rMod = Math.min(255, Math.max(0, Math.round(((baseTint >> 16) & 0xff) * mod.r)));
              const gMod = Math.min(255, Math.max(0, Math.round(((baseTint >> 8) & 0xff) * mod.g)));
              const bMod = Math.min(255, Math.max(0, Math.round((baseTint & 0xff) * mod.b)));
              tileTint = (rMod << 16) | (gMod << 8) | bMod;
            }
          }

          sprite.tint = tileTint;
          if (canCacheStaticFloor) {
            this.floorStaticLayer.addChild(sprite);
            this.cachedFloorStaticTintEntries.push({
              sprite,
              worldX: cell.x,
              worldY: cell.y,
              scrX: scr.x,
              scrY: scr.y
            });
          } else {
            this.floorDynamicLayer.addChild(sprite);
          }

          // 1B. Organic Terrain Edge & Corner Transition Blending (cached per mapRevision & camera rotation)
          if (this.organicTerrainBlending && this.bufferMode !== 'depth_dag') {
            const transitions = this.cachedTransitionsByTile[ry * rotW + rx];
            if (transitions && transitions.length > 0) {
              const transVariantDefault = getWorldTileVariant(cell.x, cell.y, 4);
              const worldPatchIdx = getCustomTerrainPatchIndex(cell.x, cell.y);
              for (let ti = 0; ti < transitions.length; ti++) {
                const tr = transitions[ti];
                const trTex = this.getTransitionTexturePair(
                  tr.terrain,
                  tr.slot,
                  tr.kind,
                  getCustomTerrainBuffer(tr.terrain) ? worldPatchIdx : transVariantDefault
                );
                const trTexture = useNormalTex ? trTex.normalMat : trTex.albedo;
                const trSprite = canCacheStaticFloor
                  ? new Sprite(trTexture)
                  : this.displayPool.sprite(trTexture);
                trSprite.anchor.set(trTex.anchorX, trTex.anchorY);
                trSprite.position.set(scr.x, scr.y);
                trSprite.scale.set(1.015, 1.015);
                trSprite.tint = tileTint;
                if (canCacheStaticFloor) {
                  this.floorStaticLayer.addChild(trSprite);
                  this.cachedFloorStaticTintEntries.push({
                    sprite: trSprite,
                    worldX: cell.x,
                    worldY: cell.y,
                    scrX: scr.x,
                    scrY: scr.y
                  });
                } else {
                  this.floorDynamicLayer.addChild(trSprite);
                }
              }
            }
          }

          // 1C. Subtle Ground-Level Grass Tufts & Field Pebbles on open natural tiles
          if (
            this.organicTerrainBlending &&
            this.bufferMode === 'final_pbr' &&
            cell.walkable &&
            !this.game.getPropAtTile(cell.x, cell.y)
          ) {
            const mf = getMicroFoliagePlacement(
              cell.x,
              cell.y,
              cell.terrain,
              this.scratchMicroFoliage
            );
            if (mf) {
              const mfTex = this.getMicroFoliageTexturePair(mf.variant);
              if (mfTex) {
                const mfSprite = canCacheStaticFloor
                  ? new Sprite(mfTex.albedo)
                  : this.displayPool.sprite(mfTex.albedo);
                mfSprite.anchor.set(mfTex.anchorX, mfTex.anchorY);
                mfSprite.position.set(scr.x + mf.offsetX, scr.y + mf.offsetY);
                mfSprite.scale.set(mf.scale, mf.scale);
                mfSprite.alpha = mf.alpha;
                mfSprite.tint = tileTint;
                if (canCacheStaticFloor) {
                  this.floorStaticLayer.addChild(mfSprite);
                  this.cachedFloorStaticTintEntries.push({
                    sprite: mfSprite,
                    worldX: cell.x,
                    worldY: cell.y,
                    scrX: scr.x,
                    scrY: scr.y
                  });
                } else {
                  this.floorDynamicLayer.addChild(mfSprite);
                }
              }
            }
          }
        }
      }
    } else if (canCacheStaticFloor && floorTintKey !== this.cachedFloorTintKey) {
      // Fast in-place tint update on FOV / ambient change without rebuilding sprites
      // (works for both desktop WebGL postFilter and mobile/non-postFilter profiles).
      this.cachedFloorTintKey = floorTintKey;
      for (let i = 0; i < this.cachedFloorStaticTintEntries.length; i++) {
        const entry = this.cachedFloorStaticTintEntries[i];
        const fovFactor = this.game.fogOfWarEnabled
          ? this.game.fov.getLightFactor(entry.worldX, entry.worldY)
          : 1.0;
        if (usePerPixelFloorLighting) {
          entry.sprite.tint =
            fovFactor >= 0.999
              ? uniformFloorAmbientTint
              : this.computeRgbTintForScreenPoint(
                  0,
                  0,
                  0,
                  -0.25,
                  0.6,
                  0.15,
                  fovFactor,
                  emptyLights
                );
        } else {
          const baseTint = this.computeRgbTintForScreenPoint(
            entry.scrX,
            entry.scrY,
            0,
            -0.25,
            0.6,
            0.15,
            fovFactor,
            screenLights
          );
          const mod = getWorldGroundColorMod(entry.worldX, entry.worldY, this.scratchGroundMod);
          const rMod = Math.min(255, Math.max(0, Math.round(((baseTint >> 16) & 0xff) * mod.r)));
          const gMod = Math.min(255, Math.max(0, Math.round(((baseTint >> 8) & 0xff) * mod.g)));
          const bMod = Math.min(255, Math.max(0, Math.round((baseTint & 0xff) * mod.b)));
          entry.sprite.tint = (rMod << 16) | (gMod << 8) | bMod;
        }
      }
    }

    // Dynamic water caustics (only iterates cached water tiles, batched into 1 Graphics)
    if (waterCausticsGfx && this.cachedWaterTiles.length > 0) {
      for (let wi = 0; wi < this.cachedWaterTiles.length; wi++) {
        const wt = this.cachedWaterTiles[wi];
        if (wt.sx < minLocalX || wt.sx > maxLocalX || wt.sy < minLocalY || wt.sy > maxLocalY) {
          continue;
        }
        const wavePhase = this.elapsedSeconds * 2.2 + wt.rx * 1.5 + wt.ry * 2.1;
        const shimmerAlpha = 0.16 + Math.sin(wavePhase) * 0.12;
        if (shimmerAlpha > 0.06) {
          const caustW = TILE_WIDTH * 0.32;
          const caustH = TILE_HEIGHT * 0.2;
          const caustOffX = Math.sin(wavePhase * 0.8) * 6;
          const caustOffY = Math.cos(wavePhase * 0.9) * 3;
          waterCausticsGfx
            .ellipse(wt.sx + caustOffX, wt.sy + caustOffY, caustW, caustH)
            .stroke({ color: 0x90e0ef, width: 1.2, alpha: shimmerAlpha })
            .ellipse(wt.sx - caustOffX * 0.5, wt.sy - caustOffY * 0.5, caustW * 0.55, caustH * 0.45)
            .fill({ color: 0x00b4d8, alpha: shimmerAlpha * 0.35 });
          hasWaterCaustics = true;
        }
      }
    }

    if (waterCausticsGfx && hasWaterCaustics) {
      this.floorDynamicLayer.addChild(waterCausticsGfx);
    }

    // 1D. Tactical Isometric Ground Grid & Walkability/FoV overlay (only runs when active!)
    if (showTacticalGrid || this.bufferMode === 'walkability_fov') {
      for (let ry = 0; ry < rotH; ry++) {
        for (let rx = 0; rx < rotW; rx++) {
          const worldCoord = toWorldGrid(rx, ry, mapW, mapH, this.rotation);
          const cell = this.game.map.tiles[worldCoord.y][worldCoord.x];
          const scr = gridToScreen(rx + 0.5, ry + 0.5, cell.z);
          if (scr.x < minLocalX || scr.x > maxLocalX || scr.y < minLocalY || scr.y > maxLocalY) {
            continue;
          }

          if (showTacticalGrid) {
            const vis = this.game.fov.getVisibility(cell.x, cell.y);
            if (!this.game.fogOfWarEnabled || vis !== 'unexplored') {
              const cellIdx = cell.y * mapW + cell.x;
              const walkOk = this.game.isTileWalkable(cell.x, cell.y, this.game.player.id);
              const isPlayerTile =
                cell.x === this.game.player.tileX && cell.y === this.game.player.tileY;
              const hasHostileEnemy = this.combatEnemyTileSet.has(cellIdx);

              if (walkOk || isPlayerTile || hasHostileEnemy) {
                const poly = this.scratchCombatPoly;
                poly[0] = scr.x;
                poly[1] = scr.y - TILE_HEIGHT * 0.5;
                poly[2] = scr.x + TILE_WIDTH * 0.5;
                poly[3] = scr.y;
                poly[4] = scr.x;
                poly[5] = scr.y + TILE_HEIGHT * 0.5;
                poly[6] = scr.x - TILE_WIDTH * 0.5;
                poly[7] = scr.y;

                if (hasHostileEnemy) {
                  this.cursorAndPathGraphics
                    .poly(poly)
                    .fill({ color: 0xff453a, alpha: 0.08 })
                    .stroke({ color: 0xff453a, width: 1.35, alpha: 0.48 });
                } else if (isPlayerCombatTurn && walkOk && this.cachedCombatReachSet.has(cellIdx)) {
                  const inEnemyThreatZone = this.game.npcs.some(
                    (n) =>
                      n.combat?.isAlive &&
                      n.combat.isHostile &&
                      Math.hypot(n.tileX - cell.x, n.tileY - cell.y) <= 1.55
                  );
                  this.cursorAndPathGraphics
                    .poly(poly)
                    .fill({
                      color: inEnemyThreatZone ? 0xf97316 : 0x4deeea,
                      alpha: inEnemyThreatZone ? 0.08 : 0.055
                    })
                    .stroke({
                      color: inEnemyThreatZone ? 0xfb923c : 0x4deeea,
                      width: 1.35,
                      alpha: inEnemyThreatZone ? 0.54 : 0.48
                    });
                } else {
                  this.cursorAndPathGraphics
                    .poly(poly)
                    .stroke({ color: 0xdccaa4, width: 1.05, alpha: 0.30 });
                }
              }
            }
          }

          if (this.bufferMode === 'walkability_fov') {
            const walkOk = this.game.isTileWalkable(cell.x, cell.y);
            const vis = this.game.fov.getVisibility(cell.x, cell.y);
            const color = !walkOk
              ? 0xff3b30
              : vis === 'visible'
                ? 0x30d158
                : vis === 'explored'
                  ? 0x0a84ff
                  : 0x5e5ce6;
            this.cursorAndPathGraphics
              .poly([
                scr.x,
                scr.y - TILE_HEIGHT * 0.45,
                scr.x + TILE_WIDTH * 0.45,
                scr.y,
                scr.x,
                scr.y + TILE_HEIGHT * 0.45,
                scr.x - TILE_WIDTH * 0.45,
                scr.y
              ])
              .fill({ color, alpha: 0.28 })
              .stroke({ color, width: 1.2, alpha: 0.75 });
          }
        }
      }
    }

    // 1D. Stealth Mode: Enemy Vision Cones & Player Shadow Ring (BG3/DOS2 style)
    if (this.game.isStealthActive && !this.game.combatState.active) {
      const pRot = toRotatedContinuous(
        this.game.player.x,
        this.game.player.y,
        mapW,
        mapH,
        this.rotation
      );
      const pScr = gridToScreen(pRot.rx, pRot.ry, this.game.player.z);
      this.cursorAndPathGraphics
        .ellipse(pScr.x, pScr.y, 26, 13)
        .fill({ color: 0x312e81, alpha: 0.34 })
        .stroke({ color: 0x818cf8, width: 1.5, alpha: 0.78 });

      const halfAngle = (48 * Math.PI) / 180;
      const arcSteps = 7;
      for (const npc of this.game.npcs) {
        if (!npc.combat?.isHostile || !npc.combat.isAlive) continue;
        const coneRange = Math.min(5.5, (npc.combat.aggroRadius || 3.5) + 1.5);
        const fwd = direction8ToVector(npc.direction);
        const baseAngle = Math.atan2(fwd.y, fwd.x);
        const originRot = toRotatedContinuous(npc.x, npc.y, mapW, mapH, this.rotation);
        const originScr = gridToScreen(originRot.rx, originRot.ry, npc.z);

        const polyPts: number[] = [originScr.x, originScr.y];
        for (let i = 0; i <= arcSteps; i++) {
          const a = baseAngle - halfAngle + (2 * halfAngle * i) / arcSteps;
          const wx = npc.x + Math.cos(a) * coneRange;
          const wy = npc.y + Math.sin(a) * coneRange;
          const ptRot = toRotatedContinuous(wx, wy, mapW, mapH, this.rotation);
          const ptScr = gridToScreen(ptRot.rx, ptRot.ry, npc.z);
          polyPts.push(ptScr.x, ptScr.y);
        }

        this.cursorAndPathGraphics
          .poly(polyPts)
          .fill({ color: 0xef4444, alpha: 0.22 })
          .stroke({ color: 0xf87171, width: 1.4, alpha: 0.62 });
      }
    }

    // Sync hovered hostile enemy ID to game UI (temporary side-card preview)
    const hoveredHostileForUi =
      isPlayerCombatTurn && this.hoveredWorldTile
        ? (this.game.npcs.find(
            (n) =>
              n.tileX === this.hoveredWorldTile!.x &&
              n.tileY === this.hoveredWorldTile!.y &&
              n.combat?.isHostile &&
              n.combat.isAlive
          )?.id ?? null)
        : null;
    if (hoveredHostileForUi !== this.lastHoveredCombatEnemyId) {
      this.lastHoveredCombatEnemyId = hoveredHostileForUi;
      this.onCombatEnemyHoverChange?.(hoveredHostileForUi);
    }

    // Priority 1: Active HUD Action Spatial Preview ([R] Maneuver, [1]/[2] Attack Mode, Oil Barrel)
    const activeHudPreview = isPlayerCombatTurn ? this.combatHudActionPreview : null;
    if (activeHudPreview) {
      const playerRot = toRotatedContinuous(
        this.game.player.x,
        this.game.player.y,
        mapW,
        mapH,
        this.rotation
      );
      const playerScr = gridToScreen(playerRot.rx, playerRot.ry, this.game.player.z);

      if (activeHudPreview.kind === 'barrel') {
        const bZ = this.game.map.tiles[activeHudPreview.barrelY]?.[activeHudPreview.barrelX]?.z ?? 0;
        const bRot = toRotatedContinuous(
          activeHudPreview.barrelX + 0.5,
          activeHudPreview.barrelY + 0.5,
          mapW,
          mapH,
          this.rotation
        );
        const bScr = gridToScreen(bRot.rx, bRot.ry, bZ);
        const ringPts: number[] = [];
        const samples = 24;
        for (let i = 0; i < samples; i++) {
          const ang = (i / samples) * Math.PI * 2;
          const wx = activeHudPreview.barrelX + 0.5 + Math.cos(ang) * activeHudPreview.radiusTiles;
          const wy = activeHudPreview.barrelY + 0.5 + Math.sin(ang) * activeHudPreview.radiusTiles;
          const ptRot = toRotatedContinuous(wx, wy, mapW, mapH, this.rotation);
          const ptScr = gridToScreen(ptRot.rx, ptRot.ry, bZ);
          ringPts.push(ptScr.x, ptScr.y);
        }
        this.cursorAndPathGraphics
          .poly(ringPts)
          .fill({ color: 0xf97316, alpha: 0.14 })
          .stroke({ color: 0xfb923c, width: 2.0, alpha: 0.85 });

        for (const eid of activeHudPreview.affectedEnemyIds) {
          const e = this.game.npcs.find((n) => n.id === eid);
          if (!e) continue;
          const eRot = toRotatedContinuous(e.x, e.y, mapW, mapH, this.rotation);
          const eScr = gridToScreen(eRot.rx, eRot.ry, e.z);
          this.cursorAndPathGraphics
            .ellipse(eScr.x, eScr.y, 24, 12)
            .fill({ color: 0xef4444, alpha: 0.22 })
            .stroke({ color: 0xfca5a5, width: 2.0, alpha: 0.92 });
        }

        const friendlyPulse = 0.72 + Math.sin(this.elapsedSeconds * 8) * 0.25;
        for (const aid of activeHudPreview.affectedAllyIds) {
          const a = this.game.npcs.find((n) => n.id === aid);
          if (!a) continue;
          const aRot = toRotatedContinuous(a.x, a.y, mapW, mapH, this.rotation);
          const aScr = gridToScreen(aRot.rx, aRot.ry, a.z);
          this.cursorAndPathGraphics
            .ellipse(aScr.x, aScr.y, 26, 13)
            .fill({ color: 0xfef08a, alpha: 0.18 })
            .stroke({ color: 0xfacc15, width: 2.4, alpha: friendlyPulse });
        }
        if (activeHudPreview.playerAffected) {
          this.cursorAndPathGraphics
            .ellipse(playerScr.x, playerScr.y, 26, 13)
            .fill({ color: 0xfef08a, alpha: 0.18 })
            .stroke({ color: 0xfacc15, width: 2.4, alpha: friendlyPulse });
        }

        const warnFriendly =
          activeHudPreview.playerAffected || activeHudPreview.affectedAllyIds.length > 0;
        const barrelText = warnFriendly
          ? `🔥 Wybuch (${activeHudPreview.affectedEnemyIds.length} wrog.) · ⚠️ Sojusznik w zasięgu!`
          : `🔥 Wybuch (${activeHudPreview.affectedEnemyIds.length} wrog.) · 3 AP`;
        const bLabel = this.displayPool.text(barrelText, 'hud_barrel_preview', () => ({
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: 11,
          fontWeight: '700',
          fill: warnFriendly ? '#fde047' : '#fed7aa',
          stroke: { color: '#1c1008', width: 3.2 }
        }));
        bLabel.anchor.set(0.5, 1);
        bLabel.position.set(bScr.x, bScr.y - 34);
        this.debugOverlayContainer.addChild(bLabel);
      } else if (activeHudPreview.kind === 'maneuver') {
        const target = this.game.npcs.find(
          (n) => n.id === activeHudPreview.targetId && n.combat?.isAlive
        );
        if (target) {
          const tRot = toRotatedContinuous(target.x, target.y, mapW, mapH, this.rotation);
          const tScr = gridToScreen(tRot.rx, tRot.ry, target.z);
          const lineColor = activeHudPreview.canUse ? 0xf59e0b : 0xef4444;
          const sx = playerScr.x;
          const sy = playerScr.y - 26;
          const ex = tScr.x;
          const ey = tScr.y - 26;
          this.cursorAndPathGraphics
            .moveTo(sx, sy)
            .lineTo(ex, ey)
            .stroke({ color: lineColor, width: 2.4, alpha: 0.88 })
            .ellipse(tScr.x, tScr.y, 24, 12)
            .fill({ color: lineColor, alpha: 0.16 })
            .stroke({ color: lineColor, width: 2.0, alpha: 0.9 });

          const mLabel = this.displayPool.text(
            activeHudPreview.badgeText,
            'hud_maneuver_preview',
            () => ({
              fontFamily: 'Inter, system-ui, sans-serif',
              fontSize: 11,
              fontWeight: '700',
              fill: activeHudPreview.canUse ? '#fef3c7' : '#fecaca',
              stroke: { color: '#0f172a', width: 3.2 }
            })
          );
          mLabel.anchor.set(0.5, 1);
          mLabel.position.set((sx + ex) * 0.5, (sy + ey) * 0.5 - 12);
          this.debugOverlayContainer.addChild(mLabel);

          if (activeHudPreview.secondaryTargetId) {
            const sec = this.game.npcs.find(
              (n) => n.id === activeHudPreview.secondaryTargetId && n.combat?.isAlive
            );
            if (sec) {
              const sRot = toRotatedContinuous(sec.x, sec.y, mapW, mapH, this.rotation);
              const sScr = gridToScreen(sRot.rx, sRot.ry, sec.z);
              this.cursorAndPathGraphics
                .moveTo(sx, sy)
                .lineTo(sScr.x, sScr.y - 24)
                .stroke({ color: 0xfbbf24, width: 1.7, alpha: 0.65 })
                .ellipse(sScr.x, sScr.y, 22, 11)
                .fill({ color: 0xfbbf24, alpha: 0.16 })
                .stroke({ color: 0xfde047, width: 1.8, alpha: 0.85 });
              const secLabel = this.displayPool.text('+70% ⚔️', 'hud_cleave_sec', () => ({
                fontFamily: 'Inter, system-ui, sans-serif',
                fontSize: 10,
                fontWeight: '700',
                fill: '#fde047',
                stroke: { color: '#0f172a', width: 3 }
              }));
              secLabel.anchor.set(0.5, 1);
              secLabel.position.set(sScr.x, sScr.y - 46);
              this.debugOverlayContainer.addChild(secLabel);
            }
          }

          if (activeHudPreview.knockbackTile) {
            const kb = activeHudPreview.knockbackTile;
            const kbZ = this.game.map.tiles[kb.y]?.[kb.x]?.z ?? target.z;
            const kbRot = toRotatedGrid(kb.x, kb.y, mapW, mapH, this.rotation);
            const kbScr = gridToScreen(kbRot.rx + 0.5, kbRot.ry + 0.5, kbZ);
            this.cursorAndPathGraphics
              .moveTo(tScr.x, tScr.y)
              .lineTo(kbScr.x, kbScr.y)
              .stroke({ color: 0x38bdf8, width: 2.2, alpha: 0.9 })
              .poly([
                kbScr.x,
                kbScr.y - TILE_HEIGHT * 0.42,
                kbScr.x + TILE_WIDTH * 0.42,
                kbScr.y,
                kbScr.x,
                kbScr.y + TILE_HEIGHT * 0.42,
                kbScr.x - TILE_WIDTH * 0.42,
                kbScr.y
              ])
              .fill({ color: 0x38bdf8, alpha: 0.18 })
              .stroke({ color: 0x7dd3fc, width: 1.8, alpha: 0.9 });
            const kbLabel = this.displayPool.text('➜ Odepchnięcie', 'hud_kb_tile', () => ({
              fontFamily: 'Inter, system-ui, sans-serif',
              fontSize: 10,
              fontWeight: '700',
              fill: '#bae6fd',
              stroke: { color: '#0c1929', width: 3 }
            }));
            kbLabel.anchor.set(0.5, 1);
            kbLabel.position.set(kbScr.x, kbScr.y - 16);
            this.debugOverlayContainer.addChild(kbLabel);
          }
        }
      } else if (activeHudPreview.kind === 'attack_mode') {
        const target = this.game.npcs.find(
          (n) => n.id === activeHudPreview.targetId && n.combat?.isAlive
        );
        const modePreview = target
          ? this.getCombatEnemyHoverPreview?.(target.id, activeHudPreview.mode) ?? null
          : null;
        if (target && modePreview) {
          const tRot = toRotatedContinuous(target.x, target.y, mapW, mapH, this.rotation);
          const tScr = gridToScreen(tRot.rx, tRot.ry, target.z);
          const color =
            modePreview.tone === 'ready'
              ? 0x4deeea
              : modePreview.tone === 'approach_attack'
                ? 0xf59e0b
                : 0xff453a;
          this.cursorAndPathGraphics
            .moveTo(playerScr.x, playerScr.y - 26)
            .lineTo(tScr.x, tScr.y - 26)
            .stroke({ color, width: 2.2, alpha: 0.85 })
            .ellipse(tScr.x, tScr.y, 24, 12)
            .stroke({ color, width: 2.0, alpha: 0.88 });
          const modeLabel = this.displayPool.text(modePreview.badgeText, 'hud_mode_preview', () => ({
            fontFamily: 'Inter, system-ui, sans-serif',
            fontSize: 11,
            fontWeight: '700',
            fill: '#f8fafc',
            stroke: { color: '#0f172a', width: 3.2 }
          }));
          modeLabel.anchor.set(0.5, 1);
          modeLabel.position.set(
            (playerScr.x + tScr.x) * 0.5,
            (playerScr.y + tScr.y) * 0.5 - 38
          );
          this.debugOverlayContainer.addChild(modeLabel);
        }
      }
    }

    // 2. Render Hovered Tile Highlight & Active Player A* Path Preview (suppressed when HUD action preview is active)
    if (this.hoveredWorldTile && !activeHudPreview) {
      const { x: hx, y: hy, z: hz } = this.hoveredWorldTile;
      const rotHover = toRotatedGrid(hx, hy, mapW, mapH, this.rotation);
      const hScr = gridToScreen(rotHover.rx + 0.5, rotHover.ry + 0.5, hz);
      const propHover = this.game.getPropAtTile(hx, hy);
      const npcHover = this.game.npcs.find(
        (n) => n.tileX === hx && n.tileY === hy && (!n.combat || n.combat.isAlive)
      );

      const highlightColor =
        npcHover?.combat?.isHostile
          ? 0xff453a
          : npcHover || (propHover && propHover.interactive)
            ? 0xf5c451
            : this.game.isTileWalkable(hx, hy)
              ? 0x4deeea
              : 0xff453a;

      const useDiamondHover =
        this.game.combatState.active ||
        this.activeTool !== 'interact' ||
        this.showGridInExploration ||
        this.bufferMode === 'walkability_fov';

      if (useDiamondHover) {
        const oppWarning =
          isPlayerCombatTurn &&
          !npcHover &&
          this.game.isTileWalkable(hx, hy) &&
          this.game.getOpportunityAttackersForMove(hx, hy).length > 0;
        const hoverStrokeColor = oppWarning ? 0xff453a : highlightColor;
        this.cursorAndPathGraphics
          .poly([
            hScr.x,
            hScr.y - TILE_HEIGHT * 0.5,
            hScr.x + TILE_WIDTH * 0.5,
            hScr.y,
            hScr.x,
            hScr.y + TILE_HEIGHT * 0.5,
            hScr.x - TILE_WIDTH * 0.5,
            hScr.y
          ])
          .fill({ color: hoverStrokeColor, alpha: oppWarning ? 0.24 : 0.18 })
          .stroke({ color: hoverStrokeColor, width: oppWarning ? 2.6 : 2.2, alpha: 0.94 });

        if (oppWarning) {
          const warnLabel = this.displayPool.text(
            '⚠️ Cios okazyjny! (użyj Gardy)',
            'opp_attack_warn',
            () => ({
              fontFamily: 'Inter, system-ui, sans-serif',
              fontSize: 11,
              fontWeight: '700',
              fill: '#fecaca',
              stroke: { color: '#450a0a', width: 3 }
            })
          );
          warnLabel.anchor.set(0.5, 1);
          warnLabel.position.set(hScr.x, hScr.y - 38);
          this.debugOverlayContainer.addChild(warnLabel);
        }

        // Priority 2: Tactical Combat Enemy Hover (Flanking Wedge + Targeting Line / Approach+Attack Preview)
        if (isPlayerCombatTurn && npcHover?.combat?.isHostile && npcHover.combat.isAlive) {
          const enemyRot = toRotatedContinuous(npcHover.x, npcHover.y, mapW, mapH, this.rotation);
          const enemyScr = gridToScreen(enemyRot.rx, enemyRot.ry, npcHover.z);
          const playerRot = toRotatedContinuous(
            this.game.player.x,
            this.game.player.y,
            mapW,
            mapH,
            this.rotation
          );
          const playerScr = gridToScreen(playerRot.rx, playerRot.ry, this.game.player.z);

          // 1. Subtle golden flanking wedge behind the enemy (>110 deg opposite facing)
          const fwd = direction8ToVector(npcHover.direction);
          const backAngle = Math.atan2(-fwd.y, -fwd.x);
          const wedgeHalf = (55 * Math.PI) / 180;
          const wedgeRadius = 1.25;
          const wedgePts: number[] = [enemyScr.x, enemyScr.y];
          for (let i = 0; i <= 6; i++) {
            const a = backAngle - wedgeHalf + (2 * wedgeHalf * i) / 6;
            const wx = npcHover.x + Math.cos(a) * wedgeRadius;
            const wy = npcHover.y + Math.sin(a) * wedgeRadius;
            const ptRot = toRotatedContinuous(wx, wy, mapW, mapH, this.rotation);
            const ptScr = gridToScreen(ptRot.rx, ptRot.ry, npcHover.z);
            wedgePts.push(ptScr.x, ptScr.y);
          }
          this.cursorAndPathGraphics
            .poly(wedgePts)
            .fill({ color: 0xfacc15, alpha: 0.14 })
            .stroke({ color: 0xfde047, width: 1.2, alpha: 0.45 });

          // 2. Pre-click attack / approach+attack preview
          const customEnemyPreview = this.getCombatEnemyHoverPreview?.(npcHover.id) ?? null;
          const playerSnap = this.game.getActorCombatant(this.game.player);
          const dist = Math.hypot(
            npcHover.tileX - this.game.player.tileX,
            npcHover.tileY - this.game.player.tileY
          );
          const maxRange = playerSnap.derived.weaponProfile.maxRange;
          const isRanged = maxRange > 1.8;
          const inRange = customEnemyPreview ? customEnemyPreview.inRange : dist <= maxRange + 0.35;
          const hasEnoughAp = customEnemyPreview
            ? customEnemyPreview.canAfford
            : (this.game.player.combat?.ap ?? 0) >= playerSnap.derived.weaponProfile.baseApCost;
          const enemyHasCover = this.game.map.props.some(
            (p) =>
              p.blocksMovement &&
              Math.hypot(p.x - npcHover.tileX, p.y - npcHover.tileY) <= 1.5
          );
          const flank = this.game.evaluatePlayerFlanking(npcHover);
          const lineVisual = classifyCombatTargetLine({
            inRange,
            hasEnoughAp,
            hasCover: enemyHasCover,
            isRanged,
            flankingActive: flank.active
          });

          let lineStartX = playerScr.x;
          let lineStartY = playerScr.y - 26;
          let lineColor = lineVisual.color;

          // If out of range and approach tile is known, draw approach path dots first
          if (customEnemyPreview && !customEnemyPreview.inRange && customEnemyPreview.approachTile) {
            const apTile = customEnemyPreview.approachTile;
            const approachKey = `${this.game.map.id}:${this.game.player.tileX},${this.game.player.tileY}->${apTile.x},${apTile.y}`;
            if (approachKey !== this.cachedApproachPathKey) {
              this.cachedApproachPathKey = approachKey;
              this.cachedApproachPath = findPathAStar3D(
                {
                  width: mapW,
                  height: mapH,
                  isWalkable: (tx, ty) => this.game.isTileWalkable(tx, ty, this.game.player.id),
                  getElevation: (tx, ty) => this.game.map.tiles[ty][tx].z
                },
                { x: this.game.player.tileX, y: this.game.player.tileY },
                apTile
              ).slice(1);
            }
            const dotColor =
              customEnemyPreview.tone === 'approach_attack'
                ? 0x4deeea
                : customEnemyPreview.tone === 'approach_only'
                  ? 0xf59e0b
                  : 0xff453a;
            lineColor = dotColor;
            for (const step of this.cachedApproachPath) {
              const rStep = toRotatedGrid(step.x, step.y, mapW, mapH, this.rotation);
              const sPt = gridToScreen(rStep.rx + 0.5, rStep.ry + 0.5, step.z);
              this.cursorAndPathGraphics
                .circle(sPt.x, sPt.y, 4.5)
                .fill({ color: dotColor, alpha: 0.78 });
            }
            const apZ = this.game.map.tiles[apTile.y]?.[apTile.x]?.z ?? this.game.player.z;
            const apRot = toRotatedGrid(apTile.x, apTile.y, mapW, mapH, this.rotation);
            const apScr = gridToScreen(apRot.rx + 0.5, apRot.ry + 0.5, apZ);
            this.cursorAndPathGraphics
              .ellipse(apScr.x, apScr.y, 18, 9)
              .fill({ color: dotColor, alpha: 0.16 })
              .stroke({ color: dotColor, width: 1.6, alpha: 0.85 });
            lineStartX = apScr.x;
            lineStartY = apScr.y - 20;
          } else if (customEnemyPreview) {
            lineColor =
              customEnemyPreview.tone === 'ready'
                ? lineVisual.color
                : customEnemyPreview.tone === 'approach_only'
                  ? 0xf59e0b
                  : 0xff453a;
          }

          const sx = lineStartX;
          const sy = lineStartY;
          const ex = enemyScr.x;
          const ey = enemyScr.y - 26;
          const arcLift = isRanged ? Math.min(34, Math.hypot(ex - sx, ey - sy) * 0.14) : 4;
          const segs = 12;
          for (let i = 0; i < segs; i += 2) {
            const t0 = i / segs;
            const t1 = Math.min(1, (i + 1.15) / segs);
            const x0 = sx + (ex - sx) * t0;
            const y0 = sy + (ey - sy) * t0 - Math.sin(t0 * Math.PI) * arcLift;
            const x1 = sx + (ex - sx) * t1;
            const y1 = sy + (ey - sy) * t1 - Math.sin(t1 * Math.PI) * arcLift;
            this.cursorAndPathGraphics
              .moveTo(x0, y0)
              .lineTo(x1, y1)
              .stroke({ color: lineColor, width: 2.3, alpha: 0.88 });
          }
          this.cursorAndPathGraphics
            .circle(ex, ey, 5.5)
            .fill({ color: lineColor, alpha: 0.25 })
            .stroke({ color: lineColor, width: 1.8, alpha: 0.92 });

          const badgeContent = customEnemyPreview
            ? customEnemyPreview.badgeText
            : `${lineVisual.label} · ${dist.toFixed(1)}m`;
          const badgeFill =
            customEnemyPreview?.tone === 'approach_only'
              ? '#fde68a'
              : customEnemyPreview?.tone === 'blocked'
                ? '#fecaca'
                : '#f8fafc';
          const badgeText = this.displayPool.text(
            badgeContent,
            `combat_target_line_badge_${customEnemyPreview?.tone ?? 'default'}`,
            () => ({
              fontFamily: 'Inter, system-ui, sans-serif',
              fontSize: 11,
              fontWeight: '700',
              fill: badgeFill,
              stroke: { color: '#0f172a', width: 3.2 }
            })
          );
          badgeText.anchor.set(0.5, 1);
          badgeText.position.set((sx + ex) * 0.5, (sy + ey) * 0.5 - arcLift - 10);
          this.debugOverlayContainer.addChild(badgeText);
        }
      } else {
        // Organic circular/elliptical ground reticle during exploration (no blocky grid diamond)
        const pulse = 1.0 + Math.sin(this.elapsedSeconds * 5.0) * 0.06;
        this.cursorAndPathGraphics
          .ellipse(hScr.x, hScr.y, 26 * pulse, 13 * pulse)
          .fill({ color: highlightColor, alpha: 0.10 })
          .stroke({ color: highlightColor, width: 1.8, alpha: 0.72 })
          .ellipse(hScr.x, hScr.y, 11, 5.5)
          .stroke({ color: highlightColor, width: 1.1, alpha: 0.45 });
      }

      // Priority 3: Preview A* path if in interact mode and hovering walkable tile (and not hovering a hostile enemy)
      if (
        this.activeTool === 'interact' &&
        this.game.isTileWalkable(hx, hy) &&
        !(isPlayerCombatTurn && npcHover?.combat?.isHostile && npcHover.combat.isAlive)
      ) {
        let previewPath: PathStepNode[];
        if (this.game.player.path.length > 0) {
          previewPath = this.game.player.path;
        } else {
          const hoverKey = `${this.game.map.id}:${this.game.map.props.length}:${this.game.player.tileX},${this.game.player.tileY}->${hx},${hy}`;
          if (hoverKey !== this.cachedHoverPathKey) {
            this.cachedHoverPathKey = hoverKey;
            this.cachedHoverPath = findPathAStar3D(
              {
                width: mapW,
                height: mapH,
                isWalkable: (tx, ty) => this.game.isTileWalkable(tx, ty, this.game.player.id),
                getElevation: (tx, ty) => this.game.map.tiles[ty][tx].z
              },
              { x: this.game.player.tileX, y: this.game.player.tileY },
              { x: hx, y: hy }
            ).slice(1);
          }
          previewPath = this.cachedHoverPath;
        }

        const apPerStep =
          this.game.player.combat && this.game.player.combat.crippledLegsTurns > 0 ? 2 : 1;
        const availAp = this.game.player.combat?.ap ?? 99;
        const totalApCost = previewPath.length * apPerStep;
        const movePreview =
          isPlayerCombatTurn && previewPath.length > 0
            ? this.getCombatMoveTilePreview?.(hx, hy, totalApCost) ?? null
            : null;

        for (let i = 0; i < previewPath.length; i++) {
          const step = previewPath[i];
          const rStep = toRotatedGrid(step.x, step.y, mapW, mapH, this.rotation);
          const sPt = gridToScreen(rStep.rx + 0.5, rStep.ry + 0.5, step.z);
          const stepCost = (i + 1) * apPerStep;
          const canAffordStep = !this.game.combatState.active || stepCost <= availAp;
          const dotColor = !canAffordStep
            ? 0xff453a
            : movePreview?.tone === 'move_only'
              ? 0xf59e0b
              : 0x4deeea;
          this.cursorAndPathGraphics
            .circle(sPt.x, sPt.y, 4.8)
            .fill({ color: dotColor, alpha: 0.82 });
        }

        if (this.game.combatState.active && previewPath.length > 0) {
          // Thin translucent sightlines from destination tile to reachable enemies
          if (movePreview && movePreview.reachableEnemyIds.length > 0) {
            for (const eid of movePreview.reachableEnemyIds) {
              const enemy = this.game.npcs.find((n) => n.id === eid && n.combat?.isAlive);
              if (!enemy) continue;
              const eRot = toRotatedContinuous(enemy.x, enemy.y, mapW, mapH, this.rotation);
              const eScr = gridToScreen(eRot.rx, eRot.ry, enemy.z);
              const segs = 8;
              for (let s = 0; s < segs; s += 2) {
                const t0 = s / segs;
                const t1 = Math.min(1, (s + 1.1) / segs);
                this.cursorAndPathGraphics
                  .moveTo(hScr.x + (eScr.x - hScr.x) * t0, hScr.y - 14 + (eScr.y - 24 - (hScr.y - 14)) * t0)
                  .lineTo(hScr.x + (eScr.x - hScr.x) * t1, hScr.y - 14 + (eScr.y - 24 - (hScr.y - 14)) * t1)
                  .stroke({ color: 0xfde047, width: 1.5, alpha: 0.48 });
              }
              this.cursorAndPathGraphics
                .circle(eScr.x, eScr.y - 24, 3.8)
                .fill({ color: 0xfde047, alpha: 0.55 });
            }
          }

          const canAfford = totalApCost <= availAp;
          const labelText = movePreview ? movePreview.summaryLabel : `👣 Ruch: ${totalApCost} AP`;
          const labelFill =
            movePreview?.tone === 'cannot_afford' || !canAfford
              ? 0xff5252
              : movePreview?.tone === 'move_only'
                ? 0xfbbf24
                : 0x4deeea;
          const apLabel = this.displayPool.text(
            labelText,
            `ap_${movePreview?.tone ?? (canAfford ? 'ok' : 'low')}`,
            () => ({
              fontFamily: 'JetBrains Mono, monospace',
              fontSize: 11,
              fontWeight: '700',
              fill: labelFill,
              stroke: { color: 0x06080c, width: 3.2 }
            })
          );
          apLabel.anchor.set(0.5, 1);
          apLabel.position.set(hScr.x, hScr.y - 16);
          this.debugOverlayContainer.addChild(apLabel);

          if (movePreview && movePreview.contextIcons.length > 0) {
            const ctxLabel = this.displayPool.text(
              movePreview.contextIcons.join(' · '),
              'move_ctx_icons',
              () => ({
                fontFamily: 'Inter, system-ui, sans-serif',
                fontSize: 10,
                fontWeight: '700',
                fill: '#fef3c7',
                stroke: { color: '#06080c', width: 3 }
              })
            );
            ctxLabel.anchor.set(0.5, 1);
            ctxLabel.position.set(hScr.x, hScr.y - 31);
            this.debugOverlayContainer.addChild(ctxLabel);
          }
        }
      }
    }

    // 2b. Highlight exit_path travel zones directly on the ground across the entire exit footprint
    if (this.bufferMode !== 'depth_dag') {
      const pulse = 0.5 + 0.5 * Math.sin(this.elapsedSeconds * 3.4);
      for (const prop of this.game.map.props) {
        if (prop.kind !== 'exit_path') continue;
        const fp = rotateFootprint(prop.x, prop.y, prop.sizeX, prop.sizeY, mapW, mapH, this.rotation);

        // Soft antique-amber travel threshold beneath the painterly gateway (no harsh wireframe box)
        const gateCenter = gridToScreen(
          fp.rx + fp.width * 0.5,
          fp.ry + fp.height * 0.5,
          prop.z
        );
        this.cursorAndPathGraphics
          .ellipse(
            gateCenter.x,
            gateCenter.y,
            Math.max(38, fp.width * 28),
            Math.max(19, fp.height * 16)
          )
          .fill({ color: 0xc89a45, alpha: 0.07 + 0.04 * pulse })
          .stroke({ color: 0xd4a957, width: 1.2, alpha: 0.24 + 0.14 * pulse });

        // Subtle pulsing waypoint stepping rings on exit tiles
        for (let dy = 0; dy < fp.height; dy++) {
          for (let dx = 0; dx < fp.width; dx++) {
            const c = gridToScreen(fp.rx + dx + 0.5, fp.ry + dy + 0.5, prop.z);
            this.cursorAndPathGraphics
              .ellipse(c.x, c.y, 14 + pulse * 3.0, 7 + pulse * 1.5)
              .stroke({ color: 0xe2c275, width: 1.0, alpha: 0.2 + 0.14 * pulse });
          }
        }
      }
    }

    // 3. Build 3D Bounding Boxes for Props and Characters & Run Topological DAG Sorter
    const playerRot = toRotatedContinuous(
      this.game.player.x,
      this.game.player.y,
      mapW,
      mapH,
      this.rotation
    );
    const playerDepthBox: DepthBox3D = {
      id: this.game.player.id,
      rxMin: playerRot.rx - 0.32,
      rxMax: playerRot.rx + 0.32,
      ryMin: playerRot.ry - 0.32,
      ryMax: playerRot.ry + 0.32,
      zMin: this.game.player.z,
      zMax: this.game.player.z + 1.9
    };

    this.renderNodePool.reset();
    const renderables = this.frameRenderables;
    renderables.length = 0;
    const worldLabelBounds: LabelRect[] = [];
    const batchedHpBarsGfx = this.displayPool.graphics();
    let hasBatchedHpBars = false;

    const renderPropNode = (
      node: PooledRenderableNode,
      orderIndex: number,
      totalCount: number,
      pBox: DepthBox3D
    ): void => {
      const prop = node.propRef!;
      const fp = { rx: node.rotRx, ry: node.rotRy, width: node.rotW, height: node.rotH };
      const vt = resolvePropVisualTransform(prop);
      const scr = { x: node.scrX, y: node.scrY };
      const texPair = this.getPropTexturePair(
        prop.kind,
        Boolean(prop.isOpen),
        fp.width,
        fp.height,
        prop.variant ?? ((prop.x * 7 + prop.y * 13) % 9),
        prop.id
      );

          // Grounding Ambient Occlusion (AO) & Directional Penumbra Shadow for solid props
          if (this.bufferMode === 'final_pbr') {
            const isFloraOrNonSolid =
              prop.kind === 'wildflower_patch' ||
              prop.kind === 'ground_loot' ||
              prop.kind === 'exit_path';

            if (!isFloraOrNonSolid) {
              const baseRx = Math.max(16, (fp.width + fp.height) * 14 * vt.aoScale);
              const baseRy = Math.max(8, (fp.width + fp.height) * 7 * vt.aoScale);

              const aoGfx = this.groundShadowsGraphics;
              // Dense inner contact AO anchoring prop to ground
              aoGfx
                .ellipse(scr.x, scr.y, baseRx * 0.72, baseRy * 0.72)
                .fill({ color: 0x010204, alpha: 0.16 });
              // Soft feathered outer ambient occlusion
              aoGfx
                .ellipse(scr.x, scr.y, baseRx, baseRy)
                .fill({ color: 0x030508, alpha: 0.06 });

              // Directional penumbra cast shadow for tall structures
              const isTall =
                prop.kind === 'pine_tree' ||
                prop.kind === 'ancient_oak' ||
                prop.kind === 'pillar' ||
                prop.kind === 'dungeon_column' ||
                prop.kind === 'dungeon_support' ||
                prop.kind === 'dead_tree' ||
                prop.kind === 'watchtower' ||
                prop.kind === 'rock_cliff' ||
                prop.kind === 'slavic_cottage' ||
                prop.kind === 'wall_block' ||
                prop.kind === 'school_banner' ||
                prop.kind === 'travel_signpost' ||
                prop.kind === 'slavic_shrine' ||
                prop.kind === 'slavic_well' ||
                prop.kind === 'training_dummy';

              if (isTall) {
                let sdx = -16;
                let sdy = 8;
                if (screenLights.length > 0) {
                  let nearest = screenLights[0];
                  let bestDSq = Infinity;
                  for (const l of screenLights) {
                    const lx = scr.x - l.screenX;
                    const ly = scr.y - l.screenY;
                    const dSq = lx * lx + ly * ly;
                    if (dSq < bestDSq) {
                      bestDSq = dSq;
                      nearest = l;
                    }
                  }
                  const dx = scr.x - nearest.screenX;
                  const dy = scr.y - nearest.screenY;
                  const len = Math.max(1, Math.sqrt(bestDSq));
                  sdx = (dx / len) * 26;
                  sdy = (dy / len) * 13;
                }
                aoGfx
                  .ellipse(scr.x + sdx * 0.65, scr.y + sdy * 0.65, baseRx * 1.08, baseRy * 1.08)
                  .fill({ color: 0x020406, alpha: 0.14 });
              }
            }
          }

          const sp = this.displayPool.sprite(useNormalTex ? texPair.normalMat : texPair.albedo);
          sp.anchor.set(texPair.anchorX, texPair.anchorY);
          const windSkew = computeWindSwaySkew(
            prop.kind,
            prop.x,
            prop.y,
            this.elapsedSeconds,
            this.reducedMotion
          );
          const arcanePulse = computeArcanePulseScale(
            prop.kind,
            prop.x,
            prop.y,
            this.elapsedSeconds,
            this.reducedMotion
          );
          const reactionState = this.propReactions.get(prop.id);
          const reactionTx = reactionState
            ? computePropReactionTransform(
                reactionState.kind,
                reactionState.life / Math.max(0.01, reactionState.maxLife),
                this.reducedMotion
              )
            : null;
          let mirrorSign = texPair.allowMirrorX && ((prop.variant ?? 0) & 1) === 1 ? -1 : 1;
          if (prop.kind === 'exit_path') {
            // brama_szlaku.webp spans bottom-left -> top-right (screen Y axis) by default;
            // flip horizontally whenever the exit gate spans along screen X (North/South exits at rot 0/2)
            let spansScreenX: boolean;
            if (fp.width !== fp.height) {
              spansScreenX = fp.width > fp.height;
            } else {
              const distY = Math.min(prop.y, mapH - 1 - prop.y);
              const distX = Math.min(prop.x, mapW - 1 - prop.x);
              const isNorthSouthEdge = distY <= distX;
              spansScreenX = this.rotation % 2 === 0 ? isNorthSouthEdge : !isNorthSouthEdge;
            }
            mirrorSign = spansScreenX ? -1 : 1;
          } else if (prop.kind === 'wattle_fence' || prop.kind === 'graveyard_fence') {
            // plot_pleciony.webp & plot_cmentarny.webp span top-left -> bottom-right (screen X axis) by default;
            // flip horizontally whenever the fence footprint runs along screen Y (sizeY > sizeX or rotated 90°)
            if (fp.width !== fp.height) {
              mirrorSign = fp.height > fp.width ? -1 : 1;
            }
          }
          const finalScaleX =
            vt.scaleX * mirrorSign * arcanePulse.scale * (reactionTx ? reactionTx.scaleX : 1);
          const finalScaleY =
            vt.scaleY * arcanePulse.scale * (reactionTx ? reactionTx.scaleY : 1);
          sp.position.set(scr.x, scr.y + vt.offsetY + (reactionTx ? reactionTx.offsetY : 0));
          if (finalScaleX !== 1 || finalScaleY !== 1) {
            sp.scale.set(finalScaleX, finalScaleY);
          }
          const totalSkewX = windSkew + (reactionTx ? reactionTx.skewX : 0);
          if (totalSkewX !== 0) {
            sp.skew.x = totalSkewX;
          }

          // Apply smooth X-Ray Wall Cutaway & Tall-Prop Occluding Fade (trees, buildings, gates, towers)
          const selfBox: DepthBox3D = {
            id: prop.id,
            rxMin: fp.rx,
            rxMax: fp.rx + fp.width,
            ryMin: fp.ry,
            ryMax: fp.ry + fp.height,
            zMin: prop.z,
            zMax: prop.z + prop.heightZ,
            occludesVision: prop.blocksSight && (!prop.isOpen || prop.kind !== 'door')
          };

          const wallCutaway =
            this.game.wallCutawayEnabled && shouldApplyWallCutaway(selfBox, pBox);
          let tallPropOccludes = false;
          if (
            !wallCutaway &&
            this.frameOcclusionTargets.length > 0 &&
            isTallOccludablePropKind(prop.kind)
          ) {
            const sprW = texPair.albedo.width * Math.abs(finalScaleX);
            const sprH = texPair.albedo.height * Math.abs(finalScaleY);
            const propLeft = sp.position.x - sprW * texPair.anchorX;
            const propTop = sp.position.y - sprH * texPair.anchorY;
            const propRect = {
              left: propLeft,
              right: propLeft + sprW,
              top: propTop,
              bottom: propTop + sprH
            };
            for (const target of this.frameOcclusionTargets) {
              if (doesPropSpriteOccludeActor(propRect, target, orderIndex, target.orderIndex)) {
                tallPropOccludes = true;
                break;
              }
            }
          }

          const isOccluding = wallCutaway || tallPropOccludes;
          const prevOccAlpha = this.propOcclusionAlpha.get(prop.id) ?? 1.0;
          if (isOccluding || prevOccAlpha < 0.999) {
            const nextAlpha = stepOcclusionAlpha(prevOccAlpha, isOccluding, this.lastFrameDt, 0.36);
            if (nextAlpha >= 0.999 && !isOccluding) {
              this.propOcclusionAlpha.delete(prop.id);
              sp.alpha = 1.0;
            } else {
              this.propOcclusionAlpha.set(prop.id, nextAlpha);
              sp.alpha = nextAlpha;
            }
          }

          const fovFactor = this.game.fogOfWarEnabled
            ? this.game.fov.getLightFactor(prop.x, prop.y)
            : 1.0;
          if (this.bufferMode === 'depth_dag') {
            const t = orderIndex / Math.max(1, totalCount - 1);
            const r = Math.round(45 + t * 210);
            const g = Math.round(190 - Math.abs(t - 0.5) * 140);
            const b = Math.round(245 - t * 200);
            sp.tint = (r << 16) | (g << 8) | b;
          } else {
            let propTint = this.computeRgbTintForScreenPoint(
              scr.x,
              scr.y - 24,
              0.25,
              -0.35,
              0.45,
              0.3,
              fovFactor,
              screenLights
            );
            // Harmonize bright Kenney wood props ONLY when they do not use a custom painterly sprite
            const hasPainterlySprite = Boolean(
              resolveCustomPropSprite({
                id: prop.id,
                kind: prop.kind,
                isOpen: Boolean(prop.isOpen)
              })
            );
            if (
              !hasPainterlySprite &&
              (prop.kind === 'dungeon_crate' ||
                prop.kind === 'dungeon_barrel' ||
                prop.kind === 'dungeon_table' ||
                prop.kind === 'dungeon_support')
            ) {
              const tr = Math.round(((propTint >> 16) & 0xff) * 0.64);
              const tg = Math.round(((propTint >> 8) & 0xff) * 0.58);
              const tb = Math.round((propTint & 0xff) * 0.52);
              propTint = (tr << 16) | (tg << 8) | tb;
            }
            sp.tint = propTint;
          }

          this.sortedObjectLayer.addChild(sp);

          // Live animated painterly flame & warm ember glow on active campfire & torches
          if (
            this.bufferMode === 'final_pbr' &&
            (prop.isOpen || prop.kind === 'campfire') &&
            (prop.kind === 'campfire' || prop.kind === 'torch_sconce')
          ) {
            const isCampfire = prop.kind === 'campfire';
            const flameBaseY = isCampfire ? scr.y - 6 : scr.y - 59;
            const flameRadius = isCampfire ? 10.5 : 6.8;
            const phase = prop.x * 1.7 + prop.y * 2.3;
            const t = this.reducedMotion ? 0 : this.elapsedSeconds;
            const flicker1 = Math.sin(t * 9.5 + phase) * 2.6;
            const flicker2 = Math.cos(t * 13.0 + phase * 1.4) * 2.1;
            const pulse = 0.88 + 0.12 * Math.sin(t * 7.2 + phase);

            const glowTex = this.getWarmGlowTexture();
            if (glowTex) {
              // Soft Gaussian warm ember/torch glow sprite (zero hard vector edges; also gives warm ground light on phones!)
              const glowSp = this.displayPool.sprite(glowTex);
              glowSp.anchor.set(0.5, 0.5);
              glowSp.position.set(scr.x, flameBaseY + (isCampfire ? 4 : -4));
              const glowW = (isCampfire ? 1.55 : 0.95) * pulse;
              const glowH = (isCampfire ? 0.85 : 0.78) * pulse;
              glowSp.scale.set(glowW, glowH);
              glowSp.tint = isCampfire ? 0xff8a2b : 0xffa63d;
              glowSp.alpha = (this.timeOfDay === 'noc' ? 0.42 : 0.24) * pulse;
              glowSp.blendMode = 'add';
              this.sortedObjectLayer.addChild(glowSp);
            }

            const flameGfx = this.displayPool.graphics();

            if (prop.isOpen || !isCampfire) {
              // Outer organic flame tongue (quadratic curves instead of sharp triangles)
              flameGfx
                .moveTo(scr.x - flameRadius * 0.95, flameBaseY)
                .quadraticCurveTo(
                  scr.x - flameRadius * 0.65,
                  flameBaseY - flameRadius * 1.35,
                  scr.x + flicker1,
                  flameBaseY - flameRadius * 2.15 * pulse
                )
                .quadraticCurveTo(
                  scr.x + flameRadius * 0.65,
                  flameBaseY - flameRadius * 1.35,
                  scr.x + flameRadius * 0.95,
                  flameBaseY
                )
                .closePath()
                .fill({ color: 0xea580c, alpha: 0.68 })
                // Warm golden inner flame
                .moveTo(scr.x - flameRadius * 0.55, flameBaseY)
                .quadraticCurveTo(
                  scr.x - flameRadius * 0.35,
                  flameBaseY - flameRadius * 0.95,
                  scr.x - flicker2 * 0.8,
                  flameBaseY - flameRadius * 1.55 * pulse
                )
                .quadraticCurveTo(
                  scr.x + flameRadius * 0.35,
                  flameBaseY - flameRadius * 0.95,
                  scr.x + flameRadius * 0.55,
                  flameBaseY
                )
                .closePath()
                .fill({ color: 0xfef08a, alpha: 0.84 });
            } else {
              // Subtle smoldering ember flicker on idle painted campfire
              flameGfx
                .ellipse(scr.x + flicker2 * 0.25, flameBaseY - 1, flameRadius * 0.72 * pulse, flameRadius * 0.36 * pulse)
                .fill({ color: 0xff9800, alpha: 0.26 * pulse });
            }
            this.sortedObjectLayer.addChild(flameGfx);
          }

          const isPropHovered =
            this.hoveredWorldTile &&
            this.hoveredWorldTile.x >= prop.x &&
            this.hoveredWorldTile.x < prop.x + prop.sizeX &&
            this.hoveredWorldTile.y >= prop.y &&
            this.hoveredWorldTile.y < prop.y + prop.sizeY;

          const isAltHighlighted = this.isInteractiveHighlightActive() && isPropHighlightableOnAlt(prop);
          const showInteractiveHint =
            isPropHovered ||
            prop.kind === 'campfire' ||
            prop.kind === 'exit_path' ||
            prop.kind === 'travel_signpost' ||
            (prop.kind === 'market_stall' && !prop.isOpen) ||
            (prop.kind === 'ground_loot' && !prop.isOpen) ||
            isAltHighlighted;

          if (isAltHighlighted && this.bufferMode === 'final_pbr') {
            const pulse = 0.72 + 0.28 * Math.sin(this.elapsedSeconds * 5.0);
            this.groundShadowsGraphics
              .ellipse(scr.x, scr.y, 24, 12)
              .fill({ color: 0xf5c451, alpha: 0.14 * pulse })
              .stroke({ color: 0xfde68a, width: 1.5, alpha: 0.78 * pulse });
          }

          if (showInteractiveHint && this.bufferMode !== 'depth_dag') {
            if (prop.kind === 'travel_signpost' && isPropHovered) {
              const dest = resolveTravelSignpostDestination(prop.id, this.game.map.id);
              const textStr = `🧭 Transport do:\n${dest.label}`;
              const label = this.displayPool.text(textStr, 'prop_transport_hover', () => ({
                fontFamily: 'Inter, sans-serif',
                fontSize: 12,
                fontWeight: '700',
                align: 'center',
                fill: 0xfde68a,
                stroke: { color: 0x06080c, width: 3.5 }
              }));
              label.anchor.set(0.5, 1);
              const labelY = scr.y - 60;
              label.position.set(scr.x, labelY);

              const padX = 10;
              const padY = 6;
              const boxW = Math.max(170, label.width + padX * 2);
              const boxH = label.height + padY * 2;
              const pill = this.displayPool.graphics();
              pill
                .roundRect(scr.x - boxW * 0.5, labelY - label.height - padY, boxW, boxH, 6)
                .fill({ color: 0x0a0e16, alpha: 0.94 })
                .stroke({ color: 0xe5bd68, width: 1.6, alpha: 0.95 });
              pill.zIndex = 900;
              label.zIndex = 901;
              this.debugOverlayContainer.sortableChildren = true;
              this.debugOverlayContainer.addChild(pill);
              this.debugOverlayContainer.addChild(label);
            } else {
              const styleKey =
                prop.kind === 'campfire'
                  ? 'prop_campfire'
                  : prop.kind === 'exit_path'
                    ? 'prop_exit'
                    : 'prop_default';
              const label = this.displayPool.text(prop.name, styleKey, () => ({
                fontFamily: 'Inter, sans-serif',
                fontSize: prop.kind === 'exit_path' ? 13 : 11,
                fontWeight: prop.kind === 'exit_path' ? '700' : '600',
                fill:
                  prop.kind === 'campfire'
                    ? 0xffb74d
                    : prop.kind === 'exit_path'
                      ? 0xffe082
                      : 0xffe082,
                stroke: { color: 0x06080c, width: prop.kind === 'exit_path' ? 4.0 : 3.2 }
              }));
              label.anchor.set(0.5, 1);
              let baseLabelX = scr.x;
              let baseLabelY = scr.y;
              let propCandidates: Array<{ x: number; y: number }>;
              if (prop.kind === 'exit_path') {
                const centerScr = gridToScreen(
                  fp.rx + fp.width * 0.5,
                  fp.ry + fp.height * 0.5,
                  prop.z
                );
                baseLabelX = centerScr.x;
                baseLabelY = centerScr.y;
                propCandidates = [
                  { x: 0, y: -84 },
                  { x: 0, y: -106 },
                  { x: 0, y: -128 }
                ];
              } else if (prop.kind === 'campfire') {
                propCandidates = [
                  { x: 0, y: -42 },
                  { x: 0, y: -64 },
                  { x: 26, y: -42 },
                  { x: -26, y: -42 },
                  { x: 0, y: -86 }
                ];
              } else {
                const y0 = prop.kind === 'ground_loot' ? -28 : -54;
                propCandidates = [
                  { x: 0, y: y0 },
                  { x: 0, y: y0 - 22 },
                  { x: 0, y: y0 - 44 }
                ];
              }
              const placedPos = resolveNonOverlappingLabelPosition(
                baseLabelX,
                baseLabelY,
                label.width,
                label.height,
                propCandidates,
                worldLabelBounds
              );
              label.position.set(placedPos.x, placedPos.y);
              this.debugOverlayContainer.addChild(label);
            }
          }

          if (this.bufferMode === 'depth_dag') {
            const badge = this.displayPool.text(`#${orderIndex}`, 'dag_badge', () => ({
              fontFamily: 'JetBrains Mono, monospace',
              fontSize: 11,
              fill: 0xffffff,
              stroke: { color: 0x000000, width: 3 }
            }));
            badge.anchor.set(0.5);
            badge.position.set(scr.x, scr.y - 36);
            this.debugOverlayContainer.addChild(badge);
          }
    };

    for (const prop of this.game.map.props) {
      // Non-interactive perched_crow props on outdoor maps are rendered as living spookable 3D crows by AmbientCrowSystem
      if (prop.kind === 'perched_crow' && !prop.interactive && this.cachedIsOutdoor) {
        continue;
      }
      const vis = this.game.fov.getVisibility(prop.x, prop.y);
      if (vis === 'unexplored' && this.game.fogOfWarEnabled && this.bufferMode === 'final_pbr') {
        continue;
      }

      const fp = rotateFootprint(
        prop.x,
        prop.y,
        prop.sizeX,
        prop.sizeY,
        mapW,
        mapH,
        this.rotation
      );

      const vt = resolvePropVisualTransform(prop);
      const scr = vt.centerOnFootprint
        ? gridToScreen(fp.rx + fp.width * 0.5, fp.ry + fp.height * 0.5, prop.z)
        : gridToScreen(fp.rx + 0.5, fp.ry + 0.5, prop.z);
      if (
        scr.x < minLocalX - 500 ||
        scr.x > maxLocalX + 500 ||
        scr.y < minLocalY - 600 ||
        scr.y > maxLocalY + 500
      ) {
        continue;
      }

      const node = this.renderNodePool.acquire();
      node.id = prop.id;
      node.kind = 'prop';
      node.nodeKind = 'prop';
      node.propRef = prop;
      node.rxMin = fp.rx + 0.05;
      node.rxMax = fp.rx + fp.width - 0.05;
      node.ryMin = fp.ry + 0.05;
      node.ryMax = fp.ry + fp.height - 0.05;
      node.zMin = prop.z;
      node.zMax = prop.z + prop.heightZ;
      node.occludesVision = prop.blocksSight && (!prop.isOpen || prop.kind !== 'door');
      node.scrX = scr.x;
      node.scrY = scr.y;
      node.rotRx = fp.rx;
      node.rotRy = fp.ry;
      node.rotW = fp.width;
      node.rotH = fp.height;
      renderables.push(node);
    }

    const renderActorNode = (
      node: PooledRenderableNode,
      orderIndex: number,
      totalCount: number
    ): void => {
      const actor = node.actorRef!;
      const isDead = Boolean((actor.combat && !actor.combat.isAlive) || actor.isFallenCorpse);
      const isPlayer = node.isPlayer;
      const scr = { x: node.scrX, y: node.scrY };
      const rotDir = rotateDirection8(actor.direction, this.rotation);
          const archetype = resolveActorMotionArchetype(actor.id, actor.recipe.name, {
            isBossOrElite: actor.combat?.difficulty === 'very_hard',
            title: actor.recipe.title
          });
          const isHovering = archetype === 'hover';
          const isActorMovingNow = Boolean(actor.isMoving && actor.path && actor.path.length > 0);
          let customPose:
            | { kind: 'walk'; frameIdx: number }
            | { kind: 'idle'; frameIdx: number }
            | { kind: 'attackWindup' }
            | { kind: 'attackStrike' }
            | { kind: 'attackFollowThrough' }
            | { kind: 'hitRecoil' };

          const preMotion = this.actorVisualMotion.get(actor.id);
          if (isDead || this.reducedMotion) {
            customPose = { kind: 'walk', frameIdx: 0 };
          } else if (actor.hitRecoilTimer && actor.hitRecoilTimer > 0) {
            customPose = { kind: 'hitRecoil' };
          } else if (actor.attackAnimTimer && actor.attackAnimTimer > 0) {
            const maxT = actor.attackAnimMaxTimer || 0.22;
            const progress = 1 - Math.max(0, actor.attackAnimTimer) / maxT;
            customPose =
              progress < 0.24
                ? { kind: 'attackWindup' }
                : progress < 0.68
                  ? { kind: 'attackStrike' }
                  : progress < 0.92
                    ? { kind: 'attackFollowThrough' }
                    : { kind: 'idle', frameIdx: 0 };
          } else if (isHovering) {
            customPose = {
              kind: 'walk',
              frameIdx: Math.floor(this.elapsedSeconds * 12.0) % ARTICULATED_FRAME_COUNT
            };
          } else if (isActorMovingNow) {
            customPose = {
              kind: 'walk',
              frameIdx: Math.floor(actor.animTimer * 3.0) % ARTICULATED_FRAME_COUNT
            };
          } else if (preMotion && preMotion.locomotionBlend > 0.12 && preMotion.lastWalkFrameIdx !== 0) {
            // Smooth stride settle: plant feet cleanly toward neutral frame 0 before idle
            customPose = {
              kind: 'walk',
              frameIdx: preMotion.lastWalkFrameIdx
            };
          } else {
            // Subtle living idle (swishing tail / breathing chest with planted feet)
            const idleSeed = actor.id.charCodeAt(actor.id.length - 1) * 0.37;
            const idleFps = archetype === 'quadruped' ? 3.8 : 2.6;
            customPose = {
              kind: 'idle',
              frameIdx:
                Math.floor((this.elapsedSeconds + idleSeed) * idleFps) % IDLE_ALIVE_FRAME_COUNT
            };
          }
          const customActor = this.getCustomActorTexturePair(actor, rotDir, archetype, customPose, isDead);
          const isPainterly = Boolean(customActor);
          const isNative3D = Boolean(customActor?.isNative3D);
          const facingSign = customActor
            ? customActor.mirrorX
              ? -1
              : 1
            : rotDir >= 4 && rotDir <= 6
              ? -1
              : 1;

          let actorScrX = scr.x;
          let actorScrY = scr.y;
          let groundScrX = scr.x;
          let groundScrY = scr.y;
          let actorRotation = 0;
          let actorSkewX = 0;
          let actorScaleX = 1.0;
          let actorScaleY = 1.0;
          let bloodPoolScale = 1.0;
          let dodgeGhostAlpha = 0;
          const baseScrX = scr.x;
          const baseScrY = scr.y;
          const telegraphedIntent =
            !isDead && this.game.combatState.active && !isPlayer && actor.combat?.isHostile
              ? (this.getTelegraphedIntent?.(actor.id) ?? null)
              : null;

          if (isDead) {
            const collapseElapsed = this.deathCollapseTimers.get(actor.id) ?? DEATH_COLLAPSE_DURATION_SEC;
            const collapsePose = computeDeathCollapsePose(
              Math.min(1, collapseElapsed / DEATH_COLLAPSE_DURATION_SEC),
              this.reducedMotion
            );
            if (!isNative3D) {
              actorScrY += collapsePose.offsetY;
              actorScaleY = collapsePose.scaleY;
              actorRotation = collapsePose.rotation;
            }
            bloodPoolScale = collapsePose.bloodPoolScale;
          } else if (isNative3D) {
            // Native 3D sprite-sheet actors already have real skeletal breathing/walk/attack/recoil;
            // apply only subtle world-space lunge/knockback translation (zero 2D squash/skew/rotation!)
            if (actor.attackAnimTimer && actor.attackAnimTimer > 0) {
              const maxT = actor.attackAnimMaxTimer || 0.833;
              const progress = 1 - Math.max(0, actor.attackAnimTimer) / maxT;
              const lunge = computeAttackLungeTransform(progress, this.reducedMotion);
              // Native 3D clip already includes ~20px physical pounce; add a subtle 8px world-space bridge
              const lungeDist = lunge.distFactor * 8;
              const targetWorldX = actor.attackTargetX ?? actor.x;
              const targetWorldY = actor.attackTargetY ?? actor.y;
              const rotTarget = toRotatedContinuous(targetWorldX, targetWorldY, mapW, mapH, this.rotation);
              const scrTarget = gridToScreen(rotTarget.rx, rotTarget.ry, actor.z);
              const dx = scrTarget.x - scr.x;
              const dy = scrTarget.y - scr.y;
              const len = Math.hypot(dx, dy) || 1;
              const offX = (dx / len) * lungeDist;
              const offY = (dy / len) * lungeDist;
              actorScrX += offX;
              actorScrY += offY;
              groundScrX += offX;
              groundScrY += offY;
            }
            if (actor.hitRecoilTimer && actor.hitRecoilTimer > 0) {
              const maxT = actor.hitRecoilMaxTimer || 0.5;
              const progress = 1 - Math.max(0, actor.hitRecoilTimer) / maxT;
              const recoil = computeHitRecoilTransform(progress, this.reducedMotion);
              const recoilDist = recoil.distFactor * 7;
              const fromWorldX = actor.hitFromX ?? actor.x;
              const fromWorldY = actor.hitFromY ?? actor.y;
              const rotFrom = toRotatedContinuous(fromWorldX, fromWorldY, mapW, mapH, this.rotation);
              const scrFrom = gridToScreen(rotFrom.rx, rotFrom.ry, actor.z);
              const rx = scr.x - scrFrom.x;
              const ry = scr.y - scrFrom.y;
              const rlen = Math.hypot(rx, ry) || 1;
              const offX = (rx / rlen) * recoilDist;
              const offY = (ry / rlen) * recoilDist;
              actorScrX += offX;
              actorScrY += offY;
              groundScrX += offX;
              groundScrY += offY;
            }
            // Subtle fear tremble when afflicted by 'strach' (also for native 3D actors)
            const statuses3D = this.getActorStatuses?.(actor.id);
            if (statuses3D && statuses3D.includes('strach')) {
              actorScrX += computeFearTrembleOffset(
                actor.id,
                this.elapsedSeconds,
                this.reducedMotion
              );
            }
            // Dodge sidestep + afterimage ghost (also for native 3D actors)
            const dodgeState3D = this.dodgeTimers.get(actor.id);
            if (dodgeState3D) {
              const dodgeOff = computeDodgeGhostOffset(
                dodgeState3D.life / Math.max(0.01, dodgeState3D.maxLife),
                dodgeState3D.dirX,
                dodgeState3D.dirY,
                this.reducedMotion
              );
              actorScrX += dodgeOff.offsetX;
              actorScrY += dodgeOff.offsetY;
              groundScrX += dodgeOff.offsetX;
              groundScrY += dodgeOff.offsetY;
              dodgeGhostAlpha = dodgeOff.ghostAlpha;
            }
          } else {
            const isMoving = Boolean(actor.isMoving && actor.path && actor.path.length > 0);
            const isStealth = actor.id === this.game.player.id && this.game.isStealthActive;
            const motion = this.actorVisualMotion.get(actor.id);

            if (isHovering) {
              const hover = computeHoverFloatTransform(
                actor.id,
                this.elapsedSeconds,
                isMoving,
                this.reducedMotion,
                motion?.lastMoveScreenDirX ?? facingSign * 0.55
              );
              actorScrX += hover.offsetX;
              actorScrY += hover.offsetY;
              actorScaleX = hover.scaleX;
              actorScaleY = hover.scaleY;
              actorRotation = hover.rotation;
              actorSkewX = hover.skewX;
            } else {
              const blend = motion ? motion.locomotionBlend : isMoving ? 1 : 0;
              const idleW = 1 - blend;
              const breathElapsed =
                archetype === 'quadruped'
                  ? this.elapsedSeconds * 1.45
                  : archetype === 'heavy_boss'
                    ? this.elapsedSeconds * 0.72
                    : this.elapsedSeconds;
              const breath =
                archetype === 'slither'
                  ? { offsetY: 0, scaleX: 1, scaleY: 1 }
                  : computeIdleBreathingTransform(
                      actor.id,
                      breathElapsed,
                      this.game.combatState.active,
                      false,
                      isStealth,
                      this.reducedMotion
                    );
              const idleSway = computeIdleSecondarySway(
                actor.id,
                this.elapsedSeconds,
                this.game.combatState.active,
                isStealth,
                facingSign,
                this.reducedMotion,
                archetype
              );
              const loco = computeActorLocomotionPose(
                actor.animTimer,
                motion?.lastMoveScreenDirX ?? facingSign * 0.55,
                blend,
                isStealth,
                isPainterly,
                this.reducedMotion,
                archetype
              );

              actorScrX += loco.offsetX;
              actorScrY += breath.offsetY * idleW + loco.offsetY * blend;
              actorScaleX = (1 + (breath.scaleX - 1) * idleW) * loco.scaleX;
              actorScaleY = breath.scaleY * idleW + loco.scaleY * blend;
              actorRotation = idleSway.rotation * idleW + loco.rotation;
              actorSkewX = idleSway.skewX * idleW + loco.skewX;

              // Landing & inertia settle when stopping after a walk
              if (motion && motion.stopSettleElapsedSec < STOP_SETTLE_DURATION_SEC) {
                const settle = computeStopSettleTransform(
                  motion.stopSettleElapsedSec,
                  motion.lastMoveScreenDirX,
                  this.reducedMotion,
                  archetype
                );
                actorScrY += settle.offsetY;
                actorScaleX *= settle.scaleX;
                actorScaleY *= settle.scaleY;
                actorSkewX += settle.skewX;
              }
            }

            // Crisp physical shoulder turn-pivot squeeze when flipping facing or front/back view
            if (motion && motion.turnPivotElapsedSec < TURN_PIVOT_DURATION_SEC) {
              actorScaleX *= computeTurnPivotScaleX(motion.turnPivotElapsedSec, this.reducedMotion);
            }

            // Braced guard stance when actor is actively defending (Garda)
            if (actor.combat?.defending) {
              actorScaleX *= 1.04;
              actorScaleY *= 0.96;
              actorScrY += 1.2;
            }

            // Boss / elite telegraph anticipation posture (coiled cleave / swelling howl)
            if (telegraphedIntent) {
              const tPose = computeTelegraphAnticipationPose(
                telegraphedIntent,
                this.elapsedSeconds,
                this.reducedMotion
              );
              actorScrX += tPose.offsetX;
              actorScrY += tPose.offsetY;
              actorScaleX *= tPose.scaleX;
              actorScaleY *= tPose.scaleY;
              actorRotation += tPose.rotation;
            }

            // NPC aggro alert startle-hop when spotting the player
            if (
              !this.reducedMotion &&
              !isPlayer &&
              actor.aggroReactionTimer !== undefined &&
              actor.aggroReactionTimer > 0.42
            ) {
              const hopProgress = (0.65 - actor.aggroReactionTimer) / 0.23;
              const hop = Math.sin(Math.max(0, Math.min(1, hopProgress)) * Math.PI);
              actorScrY -= hop * 5.2;
              actorScaleY *= 1 + hop * 0.07;
              actorScaleX *= 1 - hop * 0.04;
            }

            // Subtle fear tremble when afflicted by 'strach'
            const statuses = this.getActorStatuses?.(actor.id);
            if (statuses && statuses.includes('strach')) {
              actorScrX += computeFearTrembleOffset(
                actor.id,
                this.elapsedSeconds,
                this.reducedMotion
              );
            }

            // Dodge sidestep + afterimage ghost (moves both body and ground shadow)
            const dodgeState = this.dodgeTimers.get(actor.id);
            if (dodgeState) {
              const dodgeOff = computeDodgeGhostOffset(
                dodgeState.life / Math.max(0.01, dodgeState.maxLife),
                dodgeState.dirX,
                dodgeState.dirY,
                this.reducedMotion
              );
              actorScrX += dodgeOff.offsetX;
              actorScrY += dodgeOff.offsetY;
              groundScrX += dodgeOff.offsetX;
              groundScrY += dodgeOff.offsetY;
              dodgeGhostAlpha = dodgeOff.ghostAlpha;
            }

            // Asymmetric Attack Lunge animation (wind-up -> explosive snap -> recovery)
            if (actor.attackAnimTimer && actor.attackAnimTimer > 0) {
              const maxT = actor.attackAnimMaxTimer || 0.22;
              const progress = 1 - Math.max(0, actor.attackAnimTimer) / maxT;
              const lunge = computeAttackLungeTransform(progress, this.reducedMotion);
              const lungeDist = lunge.distFactor * 16;
              const targetWorldX = actor.attackTargetX ?? actor.x;
              const targetWorldY = actor.attackTargetY ?? actor.y;
              const rotTarget = toRotatedContinuous(targetWorldX, targetWorldY, mapW, mapH, this.rotation);
              const scrTarget = gridToScreen(rotTarget.rx, rotTarget.ry, actor.z);
              const dx = scrTarget.x - scr.x;
              const dy = scrTarget.y - scr.y;
              const len = Math.hypot(dx, dy) || 1;
              const offX = (dx / len) * lungeDist;
              const offY = (dy / len) * lungeDist;
              actorScrX += offX;
              actorScrY += offY;
              groundScrX += offX;
              groundScrY += offY;
              actorScaleX *= lunge.scaleX;
              actorScaleY *= lunge.scaleY;
              actorRotation = (dx >= 0 ? 1 : -1) * lunge.leanRad;
              actorSkewX += (dx >= 0 ? -1 : 1) * lunge.leanRad * 0.65;
            }

            // Crisp Hit Recoil animation (instant knockback impulse + cushioned recovery)
            if (actor.hitRecoilTimer && actor.hitRecoilTimer > 0) {
              const maxT = actor.hitRecoilMaxTimer || 0.18;
              const progress = 1 - Math.max(0, actor.hitRecoilTimer) / maxT;
              const recoil = computeHitRecoilTransform(progress, this.reducedMotion);
              const recoilDist = recoil.distFactor * 12;
              const fromWorldX = actor.hitFromX ?? actor.x;
              const fromWorldY = actor.hitFromY ?? actor.y;
              const rotFrom = toRotatedContinuous(fromWorldX, fromWorldY, mapW, mapH, this.rotation);
              const scrFrom = gridToScreen(rotFrom.rx, rotFrom.ry, actor.z);
              const rx = scr.x - scrFrom.x;
              const ry = scr.y - scrFrom.y;
              const rlen = Math.hypot(rx, ry) || 1;
              const offX = (rx / rlen) * recoilDist;
              const offY = (ry / rlen) * recoilDist;
              actorScrX += offX;
              actorScrY += offY;
              groundScrX += offX;
              groundScrY += offY;
              actorScaleX *= recoil.scaleX;
              actorScaleY *= recoil.scaleY;
              actorRotation = (rx >= 0 ? 1 : -1) * recoil.leanRad;
              actorSkewX += (rx >= 0 ? -1 : 1) * recoil.leanRad * 0.55;
            }
          }

          // Render Dual-Layer Cast Shadow / Blood Pool / Combat Circle (batched in groundShadowsGraphics)
          if (this.bufferMode === 'final_pbr') {
            const shadowGfx = this.groundShadowsGraphics;
            if (isDead) {
              // Grounded dark dried-blood splatters tucked directly under the fallen body (desaturated oxblood)
              const seed = (actor.id.charCodeAt(actor.id.length - 1) || 7) * 1.37;
              const baseY = groundScrY - (isNative3D ? 4 : 0);
              // Soft dark contact shadow directly under the fallen body
              shadowGfx
                .ellipse(groundScrX, baseY, 20 * bloodPoolScale, 8 * bloodPoolScale)
                .fill({ color: 0x090404, alpha: 0.36 * bloodPoolScale });
              // Irregular, scattered dark dried-blood splatters & flecks (no large circular puddle)
              const splatters = [
                { ox: 2, oy: 1, rx: 6.5, ry: 3.1, c: 0x240808, al: 0.68 },
                { ox: -5, oy: 3, rx: 4.8, ry: 2.3, c: 0x1a0606, al: 0.74 },
                { ox: 9, oy: 4, rx: 4.2, ry: 2.0, c: 0x2b0a0a, al: 0.62 },
                { ox: -11, oy: -1, rx: 3.2, ry: 1.6, c: 0x220707, al: 0.6 },
                { ox: 14, oy: 2, rx: 2.8, ry: 1.4, c: 0x1e0606, al: 0.58 },
                { ox: -3, oy: 7, rx: 3.0, ry: 1.5, c: 0x290909, al: 0.62 },
                { ox: 6, oy: 8, rx: 2.1, ry: 1.1, c: 0x210707, al: 0.54 },
                { ox: -15, oy: 4, rx: 1.8, ry: 0.9, c: 0x240808, al: 0.5 },
                { ox: 18, oy: 6, rx: 1.5, ry: 0.8, c: 0x1c0606, al: 0.48 }
              ];
              const rotSin = Math.sin(seed * 0.4);
              const rotCos = Math.cos(seed * 0.4);
              for (const sp of splatters) {
                const rxPos = (sp.ox * rotCos - sp.oy * rotSin) * bloodPoolScale;
                const ryPos = (sp.ox * rotSin * 0.35 + sp.oy * rotCos) * bloodPoolScale;
                shadowGfx
                  .ellipse(
                    groundScrX + rxPos,
                    baseY + ryPos,
                    sp.rx * bloodPoolScale,
                    sp.ry * bloodPoolScale
                  )
                  .fill({ color: sp.c, alpha: sp.al * bloodPoolScale });
              }
            } else {
              const motionForShadow = this.actorVisualMotion.get(actor.id);
              const shadowBlend = motionForShadow ? motionForShadow.locomotionBlend : 0;
              let pounceAirLiftPx = 0;
              if (isNative3D && actor.attackAnimTimer && actor.attackAnimTimer > 0 && !this.reducedMotion) {
                const maxT = actor.attackAnimMaxTimer || 0.833;
                const p = 1 - Math.max(0, actor.attackAnimTimer) / maxT;
                if (p > 0.24 && p < 0.56) {
                  pounceAirLiftPx = Math.sin(((p - 0.24) / 0.32) * Math.PI) * 9.5;
                }
              }
              const strideAirLift =
                !this.reducedMotion && shadowBlend > 0.05 && archetype !== 'slither' && !isHovering
                  ? Math.abs(Math.sin(actor.animTimer * 1.5)) *
                    (archetype === 'quadruped' ? 4.2 : 2.0) *
                    shadowBlend
                  : 0;
              const verticalLiftPx = Math.max(0, groundScrY - actorScrY) + strideAirLift + pounceAirLiftPx;
              const shadowAirScale = Math.max(0.72, 1 - verticalLiftPx * 0.028);
              const strideShadowStretchX =
                1 + (archetype === 'quadruped' ? 0.14 : 0.06) * shadowBlend;
              let shadowOffsetX = -8;
              let shadowOffsetY = 4;
              if (screenLights.length > 0) {
                let nearest = screenLights[0];
                let bestDSq = Infinity;
                for (const l of screenLights) {
                  const lx = groundScrX - l.screenX;
                  const ly = groundScrY - l.screenY;
                  const dSq = lx * lx + ly * ly;
                  if (dSq < bestDSq) {
                    bestDSq = dSq;
                    nearest = l;
                  }
                }
                const dx = groundScrX - nearest.screenX;
                const dy = groundScrY - nearest.screenY;
                const len = Math.max(1, Math.sqrt(bestDSq));
                shadowOffsetX = (dx / len) * 14;
                shadowOffsetY = (dy / len) * 7;
              }

              // Layer 1: Dense tight contact shadow directly beneath feet/paws (elongated for quadrupeds)
              const isQuad = archetype === 'quadruped';
              const isSideFacing = rotDir === 1 || rotDir === 2 || rotDir === 4 || rotDir === 5;
              const baseShadowRx = isQuad ? (isSideFacing ? 24 : 16) : 13;
              const baseShadowRy = isQuad ? (isSideFacing ? 10 : 8.5) : 6.5;
              shadowGfx
                .ellipse(
                  groundScrX,
                  groundScrY + 1,
                  baseShadowRx * shadowAirScale * strideShadowStretchX,
                  baseShadowRy * shadowAirScale
                )
                .fill({ color: 0x010204, alpha: 0.44 * shadowAirScale });
              // Layer 2: Directional penumbra cast shadow away from light
              shadowGfx
                .ellipse(
                  groundScrX + shadowOffsetX * 0.55,
                  groundScrY + shadowOffsetY * 0.55,
                  20 * shadowAirScale * strideShadowStretchX,
                  10 * shadowAirScale
                )
                .fill({ color: 0x030509, alpha: 0.20 * shadowAirScale });

              // Tactical Combat Stance indicator ring, Selected Target Reticle & Boss Telegraph Danger Zone
              if (this.game.combatState.active) {
                const isActiveTurn = this.game.combatState.activeTurnActorId === actor.id;
                const isSelectedTarget =
                  !isPlayer &&
                  Boolean(actor.combat?.isHostile) &&
                  this.game.combatState.selectedTargetId === actor.id;
                const pulse = this.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(this.elapsedSeconds * 7.5);

                if (telegraphedIntent) {
                  // Draw pulsing themed danger diamonds on ground layer (beneath all actors & props)
                  const style = getTelegraphVisualStyle(telegraphedIntent);
                  const breaksGuard = Boolean(this.doesTelegraphBreakGuard?.(actor.id));
                  const threatTiles = getTelegraphThreatTiles(
                    actor.tileX,
                    actor.tileY,
                    telegraphedIntent,
                    mapW,
                    mapH
                  );
                  let playerThreatCenter: { x: number; y: number } | null = null;
                  for (const tt of threatTiles) {
                    const tileObj = this.game.map.tiles[tt.y]?.[tt.x];
                    if (!tileObj || !tileObj.walkable) continue;
                    const rotT = toRotatedContinuous(
                      tt.x + 0.5,
                      tt.y + 0.5,
                      mapW,
                      mapH,
                      this.rotation
                    );
                    const centerScr = gridToScreen(rotT.rx, rotT.ry, tileObj.z);
                    const isPlayerTile =
                      tt.x === this.game.player.tileX && tt.y === this.game.player.tileY;
                    if (isPlayerTile) {
                      playerThreatCenter = centerScr;
                    }
                    this.cursorAndPathGraphics
                      .poly([
                        centerScr.x,
                        centerScr.y - 16,
                        centerScr.x + 32,
                        centerScr.y,
                        centerScr.x,
                        centerScr.y + 16,
                        centerScr.x - 32,
                        centerScr.y
                      ])
                      .fill({
                        color: style.fillColor,
                        alpha: (isPlayerTile ? 0.28 : 0.14) + pulse * (isPlayerTile ? 0.18 : 0.14)
                      })
                      .stroke({
                        color: isPlayerTile ? 0xffffff : style.strokeColor,
                        width: isPlayerTile ? 2.4 : 1.5,
                        alpha: (isPlayerTile ? 0.72 : 0.45) + pulse * 0.28
                      });
                  }
                  if (playerThreatCenter) {
                    const badgeText = breaksGuard ? '💥 ŁAMIE GARDĘ!' : '⚠️ STREFA';
                    const warnBadge = this.displayPool.text(
                      badgeText,
                      `telegraph_player_warn_${actor.id}`,
                      () => ({
                        fontFamily: 'system-ui, -apple-system, sans-serif',
                        fontSize: 11,
                        fontWeight: '800',
                        fill: breaksGuard ? 0xfef08a : 0xffedd5,
                        stroke: { color: 0x1a0b0b, width: 3.2 }
                      })
                    );
                    warnBadge.anchor.set(0.5, 1);
                    warnBadge.x = playerThreatCenter.x;
                    warnBadge.y = playerThreatCenter.y - 68 - pulse * 3;
                    this.debugOverlayContainer.addChild(warnBadge);
                  }
                  // Double pulsing danger ring beneath the telegraphing enemy
                  const warnR = 25 + pulse * 3.5;
                  shadowGfx
                    .ellipse(groundScrX, groundScrY, warnR, warnR * 0.5)
                    .stroke({ color: style.ringColor, width: 2.8, alpha: 0.72 + pulse * 0.25 })
                    .ellipse(groundScrX, groundScrY, warnR + 4, (warnR + 4) * 0.5)
                    .stroke({ color: style.strokeColor, width: 1.4, alpha: 0.45 + pulse * 0.4 });
                }

                const ringRadius = isActiveTurn ? 24 + Math.sin(this.elapsedSeconds * 8) * 2.2 : 21;
                const ringColor = isPlayer
                  ? 0xf5c451
                  : actor.combat?.isHostile
                    ? (actor.combat.difficulty === 'very_hard' ? 0xff453a : 0xf5c451)
                    : 0x69f0ae;
                shadowGfx
                  .ellipse(groundScrX, groundScrY, ringRadius, ringRadius * 0.5)
                  .stroke({
                    color: ringColor,
                    width: isActiveTurn ? 2.6 : 1.4,
                    alpha: isActiveTurn ? 0.96 : 0.65
                  });

                if (isSelectedTarget) {
                  const retR = 26 + pulse * 2.0;
                  shadowGfx
                    .ellipse(groundScrX, groundScrY, retR, retR * 0.5)
                    .stroke({ color: 0xf5c451, width: 2.2, alpha: 0.92 })
                    .moveTo(groundScrX - retR - 5, groundScrY)
                    .lineTo(groundScrX - retR + 3, groundScrY)
                    .moveTo(groundScrX + retR - 3, groundScrY)
                    .lineTo(groundScrX + retR + 5, groundScrY)
                    .moveTo(groundScrX, groundScrY - retR * 0.5 - 4)
                    .lineTo(groundScrX, groundScrY - retR * 0.5 + 3)
                    .moveTo(groundScrX, groundScrY + retR * 0.5 - 3)
                    .lineTo(groundScrX, groundScrY + retR * 0.5 + 4)
                    .stroke({ color: 0xff5252, width: 2.0, alpha: 0.95 });
                }
              } else if (isPlayer) {
                // Subtle Pillars of Eternity-style playable character ground ring
                const stealthDim = this.game.isStealthActive ? 0.72 : 1;
                shadowGfx
                  .ellipse(groundScrX, groundScrY, 20.5, 10.25)
                  .fill({ color: 0x34a86e, alpha: 0.065 * stealthDim })
                  .stroke({ color: 0x0f3d26, width: 2.6, alpha: 0.22 * stealthDim })
                  .ellipse(groundScrX, groundScrY, 20.5, 10.25)
                  .stroke({ color: 0x6ee7a8, width: 1.25, alpha: 0.44 * stealthDim });
              } else if (actor.combat?.isHostile) {
                shadowGfx
                  .ellipse(groundScrX, groundScrY, 21, 10.5)
                  .fill({ color: 0x7f1d1d, alpha: 0.1 })
                  .stroke({ color: 0xc94a42, width: 1.6, alpha: 0.68 });
              }
            }
          }

          let tex: Texture;
          let texScale: number;
          let spriteAnchorX = 0.5;
          let spriteAnchorY: number;
          let customMirrorSign = 1;

          if (customActor) {
            tex = useNormalTex ? customActor.pair.normalMat : customActor.pair.albedo;
            texScale = customActor.texScale ?? 1;
            spriteAnchorX = customActor.pair.anchorX;
            spriteAnchorY = isDead && !isNative3D ? 0.65 : customActor.pair.anchorY;
            customMirrorSign = customActor.mirrorX ? -1 : 1;
          } else {
            const charTex = this.getCharacterTextures(actor);
            const frameIdx =
              isHovering && !isDead && !this.reducedMotion
                ? Math.floor(this.elapsedSeconds * 5.2) % 4
                : actor.animFrame % 4;
            tex = useNormalTex
              ? charTex.normalFrames[rotDir][frameIdx]
              : charTex.albedoFrames[rotDir][frameIdx];
            texScale = charTex.baseScale || 1;
            spriteAnchorY = isDead ? 0.65 : charTex.anchorY;
          }

          if (dodgeGhostAlpha > 0.03 && this.bufferMode === 'final_pbr') {
            const ghostSp = this.displayPool.sprite(tex);
            ghostSp.anchor.set(spriteAnchorX, spriteAnchorY);
            ghostSp.position.set(baseScrX, baseScrY);
            ghostSp.scale.set(actorScaleX * texScale * customMirrorSign, actorScaleY * texScale);
            ghostSp.rotation = actorRotation;
            ghostSp.skew.x = actorSkewX;
            ghostSp.alpha = dodgeGhostAlpha;
            ghostSp.tint = 0xcbd5e1;
            this.sortedObjectLayer.addChild(ghostSp);
          }

          const sp = this.displayPool.sprite(tex);
          sp.anchor.set(spriteAnchorX, spriteAnchorY);
          sp.position.set(actorScrX, actorScrY);
          sp.scale.set(actorScaleX * texScale * customMirrorSign, actorScaleY * texScale);
          sp.rotation = actorRotation;
          sp.skew.x = actorSkewX;

          const activeFlash = this.hitFlashTimers.get(actor.id);
          if (this.bufferMode === 'depth_dag') {
            const t = orderIndex / Math.max(1, totalCount - 1);
            sp.tint = ((Math.round(55 + t * 200) << 16) | (220 << 8) | 120);
          } else if (isDead) {
            sp.tint = 0x6e7683;
          } else if (activeFlash) {
            sp.tint = activeFlash.color;
          } else if (
            actor.hitRecoilTimer &&
            actor.hitRecoilTimer > (actor.hitRecoilMaxTimer || 0.18) * 0.45
          ) {
            // Crisp warm-white impact peak flash before crimson damage tint
            sp.tint = 0xfff2e0;
          } else if (actor.damageFlashTimer && actor.damageFlashTimer > 0) {
            sp.tint = 0xff3b30;
          } else {
            sp.tint = this.computeRgbTintForScreenPoint(
              actorScrX,
              actorScrY - 32,
              0,
              -0.2,
              0.32,
              0.65,
              1.0,
              screenLights
            );
          }

          this.sortedObjectLayer.addChild(sp);

          // Render HP Bar & Status Badges above Hostile Enemies & Player in Combat
          const showHpBar =
            !isDead &&
            actor.combat &&
            (actor.combat.isHostile ||
              this.game.combatState.active ||
              actor.combat.hp < actor.combat.maxHp);

          if (showHpBar && actor.combat && this.bufferMode !== 'depth_dag') {
            const barW = 46;
            const barH = 5;
            const barX = Math.round(groundScrX - barW * 0.5);
            const barY = Math.round(groundScrY - 72);
            const hpRatio = Math.max(0, Math.min(1, actor.combat.hp / Math.max(1, actor.combat.maxHp)));
            const ghostDt = Math.min(0.1, Math.max(0.008, this.elapsedSeconds - this.lastHpBarElapsedSec));
            const prevGhost = this.actorGhostHpRatios.get(actor.id) ?? hpRatio;
            const nextGhost = advanceGhostHpRatio(prevGhost, hpRatio, ghostDt, this.reducedMotion);
            this.actorGhostHpRatios.set(actor.id, nextGhost);

            const barFillCol =
              actor.id === this.game.player.id
                ? 0x38ef7d
                : actor.combat.difficulty === 'easy'
                  ? 0x4cd964
                  : actor.combat.difficulty === 'normal'
                    ? 0xf5c451
                    : 0xff453a;

            batchedHpBarsGfx
              .roundRect(barX - 1, barY - 1, barW + 2, barH + 2, 3)
              .fill({ color: 0x06080c, alpha: 0.88 });
            if (nextGhost > hpRatio + 0.005) {
              batchedHpBarsGfx
                .roundRect(barX, barY, Math.max(2, barW * nextGhost), barH, 2)
                .fill({ color: 0xfef3c7, alpha: 0.9 });
            }
            batchedHpBarsGfx
              .roundRect(barX, barY, Math.max(2, barW * hpRatio), barH, 2)
              .fill({ color: barFillCol, alpha: 0.95 });
            hasBatchedHpBars = true;

            let overheadCursorY = barY - 4;

            // Compact overhead Guard & Status icons strip (🛡️ / 💫 / 🦿 / 🩸 / ☠️ / 🔥)
            if (this.game.combatState.active) {
              const statusStrip = formatActorCombatStatusStrip({
                defending: actor.combat.defending,
                dazedHeadTurns: actor.combat.dazedHeadTurns,
                crippledLegsTurns: actor.combat.crippledLegsTurns,
                extraIcons: this.getActorStatusIcons?.(actor.id)
              });
              if (statusStrip) {
                const statusLabel = this.displayPool.text(statusStrip, 'combat_status_strip', () => ({
                  fontFamily: 'Inter, system-ui, sans-serif',
                  fontSize: 11,
                  fontWeight: '700',
                  fill: '#f8fafc',
                  stroke: { color: '#05070b', width: 2.5 }
                }));
                statusLabel.anchor.set(0.5, 1);
                statusLabel.position.set(actorScrX, overheadCursorY);
                this.debugOverlayContainer.addChild(statusLabel);
                overheadCursorY -= 15;
              }
            }

            // Overhead ⚠️ warning pill when this hostile enemy has a telegraphed attack pending
            if (this.game.combatState.active && !isPlayer && actor.combat.isHostile) {
              const intent = this.getTelegraphedIntent?.(actor.id) ?? null;
              if (intent) {
                const labelText =
                  intent === 'heavy_cleave'
                    ? '⚠️ POTĘŻNY ZAMACH'
                    : intent === 'terror_howl'
                      ? '⚠️ WYCIE GROZY'
                      : '⚠️ ATAK SPECJALNY';
                const bob = this.reducedMotion ? 0 : Math.sin(this.elapsedSeconds * 7) * 2.5;
                const warnLabel = this.displayPool.text(labelText, 'telegraph_warn', () => ({
                  fontFamily: 'Inter, system-ui, sans-serif',
                  fontSize: 10.5,
                  fontWeight: '800',
                  fill: '#fef08a',
                  stroke: { color: '#450a0a', width: 2.5 }
                }));
                const pillW = Math.max(92, warnLabel.width + 14);
                const pillH = 18;
                const pillY = Math.round(overheadCursorY - pillH - 2 + bob);
                batchedHpBarsGfx
                  .roundRect(Math.round(actorScrX - pillW * 0.5), pillY, pillW, pillH, 9)
                  .fill({ color: 0x1a090c, alpha: 0.92 })
                  .stroke({ color: 0xef4444, width: 1.4, alpha: 0.95 });
                warnLabel.anchor.set(0.5, 0.5);
                warnLabel.position.set(actorScrX, pillY + pillH * 0.5);
                this.debugOverlayContainer.addChild(warnLabel);
                overheadCursorY = pillY - 3;
              }
            }

            // Active-turn enemy chevron indicator (▼) so player immediately tracks who is acting
            if (
              this.game.combatState.active &&
              !isPlayer &&
              actor.combat.isHostile &&
              this.game.combatState.activeTurnActorId === actor.id
            ) {
              const chevBob = this.reducedMotion ? 0 : Math.sin(this.elapsedSeconds * 8) * 2.5;
              const cy = Math.round(overheadCursorY - 2 + chevBob);
              batchedHpBarsGfx
                .moveTo(actorScrX - 6, cy - 8)
                .lineTo(actorScrX + 6, cy - 8)
                .lineTo(actorScrX, cy)
                .closePath()
                .fill({ color: 0xf5c451, alpha: 0.96 })
                .stroke({ color: 0x1c1408, width: 1.4, alpha: 0.95 });
            }
          }

          // Floating nameplate for story NPCs, Hostile Enemies, Dead Corpses, and Player
          const isHovered =
            this.hoveredWorldTile?.x === actor.tileX && this.hoveredWorldTile?.y === actor.tileY;
          const nameAlreadyShownInMarker = isNpcNameCoveredBySpeechMarker(
            actor.speechBubbleText,
            actor.recipe.name
          );

          if (isDead) {
            if (isHovered && this.bufferMode !== 'depth_dag') {
              const corpseLabel = actor.isFallenCorpse
                ? `🕯️ ${actor.recipe.name} (${actor.recipe.title || 'Zbadaj ciało'})`
                : actor.isLooted
                  ? `💀 ${actor.recipe.name} (Przeszukano)`
                  : `💰 ${actor.recipe.name} (Kliknij, aby przeszukać)`;
              const corpseTag = this.displayPool.text(
                corpseLabel,
                `corpse_${actor.id}_${actor.isFallenCorpse ? 'story' : actor.isLooted ? 'looted' : 'loot'}`,
                () => ({
                  fontFamily: 'Cinzel, serif',
                  fontSize: 11,
                  fontWeight: '700',
                  fill: actor.isLooted ? 0x94a3b8 : 0xf6df92,
                  stroke: { color: 0x05070b, width: 3.5 }
                })
              );
              corpseTag.anchor.set(0.5, 1);
              corpseTag.position.set(actorScrX, actorScrY - 24);
              this.debugOverlayContainer.addChild(corpseTag);
            }
          } else if (
            isHovered ||
            this.isInteractiveHighlightActive() ||
            (actor.dialogueId && !nameAlreadyShownInMarker) ||
            actor.combat?.isHostile ||
            this.bufferMode === 'depth_dag'
          ) {
            const statusIcons = [
              actor.combat?.defending ? '🛡️' : '',
              (actor.combat?.dazedHeadTurns ?? 0) > 0 ? '💀' : '',
              (actor.combat?.crippledLegsTurns ?? 0) > 0 ? '🦵' : ''
            ]
              .filter(Boolean)
              .join('');

            const diffPrefix = actor.combat?.difficultyLabel
              ? `${actor.combat.difficultyLabel} • `
              : '';
            const hpSuffix = actor.combat?.isHostile
              ? ` (${actor.combat.hp}/${actor.combat.maxHp} HP)${statusIcons ? ' ' + statusIcons : ''}`
              : statusIcons
                ? ` ${statusIcons}`
                : '';

            const isMerchantActor =
              Boolean(actor.isMerchant) || MERCHANT_ACTOR_IDS.includes(actor.id);
            const merchantSpec = isMerchantActor ? getMerchantSpecialty(actor.id) : null;

            const labelText =
              this.bufferMode === 'depth_dag'
                ? `#${orderIndex} ${actor.recipe.name}`
                : merchantSpec
                  ? `${merchantSpec.icon} ${actor.recipe.name}`
                  : `${diffPrefix}${actor.recipe.name}${hpSuffix}`;

            const nameFill =
              actor.id === this.game.player.id
                ? 0x69f0ae
                : actor.combat?.isHostile
                  ? actor.combat.difficulty === 'easy'
                    ? 0x81c784
                    : actor.combat.difficulty === 'normal'
                      ? 0xffd54f
                      : 0xff6e6e
                  : merchantSpec
                    ? 0xffe082
                    : 0xf5d77f;

            const nameTag = this.displayPool.text(
              labelText,
              `name_${nameFill.toString(16)}`,
              () => ({
                fontFamily: 'Cinzel, serif',
                fontSize: 11.5,
                fontWeight: '700',
                fill: nameFill,
                stroke: { color: 0x080a0f, width: 3.5 }
              })
            );
            nameTag.anchor.set(0.5, 1);
            const candidateOffsets = [
              { x: 0, y: -79 },
              { x: 0, y: -105 },
              { x: -28, y: -80 },
              { x: 28, y: -80 },
              { x: 0, y: -131 },
              { x: -38, y: -106 },
              { x: 38, y: -106 },
              { x: 0, y: -157 }
            ];
            const labelPosition = resolveNonOverlappingLabelPosition(
              scr.x,
              scr.y,
              nameTag.width,
              nameTag.height,
              candidateOffsets,
              worldLabelBounds
            );
            nameTag.position.set(Math.round(labelPosition.x), Math.round(labelPosition.y));
            this.debugOverlayContainer.addChild(nameTag);

            // Overhead specialization icon badge visible from afar for every vendor
            if (merchantSpec && this.bufferMode !== 'depth_dag') {
              const badgeText = this.displayPool.text(
                merchantSpec.icon,
                'merchant_icon_badge',
                () => ({
                  fontFamily: 'Inter, sans-serif',
                  fontSize: 15,
                  fontWeight: '800',
                  fill: 0xfff6d6,
                  stroke: { color: 0x080a0f, width: 3.5 }
                })
              );
              badgeText.anchor.set(0.5, 0.5);
              const pillW = Math.max(36, badgeText.width + 14);
              const pillH = 22;
              const pillX = scr.x;
              const pillY = scr.y - 108;

              const badgeBg = this.displayPool.graphics();
              badgeBg
                .roundRect(pillX - pillW * 0.5, pillY - pillH * 0.5, pillW, pillH, 9)
                .fill({ color: 0x101520, alpha: 0.88 })
                .stroke({ color: 0xe5bd68, width: 1.6, alpha: 0.95 });
              badgeText.position.set(pillX, pillY);
              this.debugOverlayContainer.addChild(badgeBg, badgeText);
            }

            // Tactical Hit Chance & Damage Preview when hovering a Hostile Enemy
            if (isHovered && actor.combat?.isHostile && this.bufferMode !== 'depth_dag') {
              const pSnap = this.game.getActorCombatant(this.game.player);
              const eSnap = this.game.getActorCombatant(actor);
              const dist = Math.hypot(
                actor.tileX - this.game.player.tileX,
                actor.tileY - this.game.player.tileY
              );
              const preview = computeAttackPreview(
                pSnap,
                eSnap,
                dist,
                this.game.combatState.selectedAttackMode
              );
              const previewTag = this.displayPool.text(
                `🎯 Szansa: ${preview.hitChancePct}% | ⚔️ ${preview.estimatedMinDamage}-${preview.estimatedMaxDamage} obr. | ⚡ ${preview.apCost} AP${preview.inRange ? '' : ' (Podejdź)'}`,
                preview.inRange ? 'aim_in' : 'aim_out',
                () => ({
                  fontFamily: 'JetBrains Mono, monospace',
                  fontSize: 11,
                  fontWeight: '700',
                  fill: preview.inRange ? 0xfff176 : 0xffab40,
                  stroke: { color: 0x05070b, width: 3.5 }
                })
              );
              previewTag.anchor.set(0.5, 1);
              previewTag.position.set(scr.x, scr.y - 95);
              this.debugOverlayContainer.addChild(previewTag);
            }
          }

          // Render Floating cRPG Speech Bubble (e.g. "Jeszcze nie czas iść dalej...") or Quest/Role Badge
          if (actor.speechBubbleText) {
            const rawBubble = actor.speechBubbleText.trim();
            const isMarkerBadge =
              rawBubble.length <= 3 ||
              /^[❗❓⚔️🛡️🌿⚒️🍺💰🗣️💬⚖️📜🔥🪧⭐💀]/u.test(rawBubble);
            const displayBubbleText = isMarkerBadge ? rawBubble : `„${rawBubble}”`;
            const bubbleText = this.displayPool.text(
              displayBubbleText,
              'speech_bubble',
              () => ({
                fontFamily: 'Inter, sans-serif',
                fontSize: 13,
                fontWeight: '700',
                fill: 0xfff6d6,
                stroke: { color: 0x080a0f, width: 4 }
              })
            );
            bubbleText.anchor.set(0.5, 1);
            const padX = 12;
            const padY = 7;
            const bw = bubbleText.width + padX * 2;
            const bh = bubbleText.height + padY * 2;
            const safeZoom = Math.max(0.25, this.zoom);
            const viewLeft = -this.cameraOffsetX / safeZoom + 12;
            const viewRight = (viewW - this.cameraOffsetX) / safeZoom - 12;
            const viewTop = -this.cameraOffsetY / safeZoom + 60;
            const bx = Math.max(
              viewLeft + bw * 0.5,
              Math.min(viewRight - bw * 0.5, scr.x)
            );
            const by = Math.max(viewTop + bh, scr.y - 104);

            const bubbleBg = this.displayPool.graphics();
            bubbleBg
              .roundRect(bx - bw * 0.5, by - bh + 4, bw, bh, 7)
              .fill({ color: 0x101520, alpha: 0.92 })
              .stroke({ color: 0xe5bd68, width: 1.8, alpha: 0.95 });
            bubbleText.position.set(bx, by - padY + 4);

            this.debugOverlayContainer.addChild(bubbleBg, bubbleText);
          }
    };

    const allActors: ActorEntity[] = [this.game.player, ...this.game.npcs];
    for (const actor of allActors) {
      const isDead = Boolean((actor.combat && !actor.combat.isAlive) || actor.isFallenCorpse);
      const isPlayer = actor.id === this.game.player.id;
      const vis = this.game.fov.getVisibility(actor.tileX, actor.tileY);
      if (
        !isPlayer &&
        vis !== 'visible' &&
        this.game.fogOfWarEnabled &&
        this.bufferMode === 'final_pbr'
      ) {
        continue;
      }

      const rotPos = toRotatedContinuous(actor.x, actor.y, mapW, mapH, this.rotation);
      const scr = gridToScreen(rotPos.rx, rotPos.ry, actor.z);
      if (
        !isPlayer &&
        (scr.x < minLocalX - 120 ||
          scr.x > maxLocalX + 120 ||
          scr.y < minLocalY - 180 ||
          scr.y > maxLocalY + 120)
      ) {
        continue;
      }

      const node = this.renderNodePool.acquire();
      node.id = actor.id;
      node.kind = 'actor';
      node.nodeKind = 'actor';
      node.actorRef = actor;
      node.isPlayer = isPlayer;
      node.rxMin = rotPos.rx - 0.32;
      node.rxMax = rotPos.rx + 0.32;
      node.ryMin = rotPos.ry - 0.32;
      node.ryMax = rotPos.ry + 0.32;
      node.zMin = actor.z;
      node.zMax = isDead ? actor.z + 0.25 : actor.z + 1.9;
      node.occludesVision = false;
      node.scrX = scr.x;
      node.scrY = scr.y;
      renderables.push(node);
    }

    // Include living ambient fauna in the topological DAG so they depth-sort properly behind foreground props/actors
    const faunaDrawQueue: Array<{
      tex: Texture;
      anchorX: number;
      anchorY: number;
      scrX: number;
      scrY: number;
      scale: number;
      alpha: number;
    }> = [];
    if (this.bufferMode !== 'depth_dag') {
      for (let fi = 0; fi < this.ambientFauna.length; fi++) {
        const f = this.ambientFauna[fi];
        if (f.state === 'gone' || f.alpha <= 0.02) continue;
        const fTileX = Math.max(0, Math.min(mapW - 1, Math.floor(f.x)));
        const fTileY = Math.max(0, Math.min(mapH - 1, Math.floor(f.y)));
        if (this.game.fogOfWarEnabled && this.game.fov.getVisibility(fTileX, fTileY) !== 'visible') {
          continue;
        }
        const spec = getAmbientFauna3DSpec(f.kind);
        if (!spec) continue;
        const role: SpriteSheet3DClipRole =
          f.state === 'flee'
            ? 'run'
            : f.state === 'walk'
              ? 'walk'
              : f.state === 'alert'
                ? 'idle_fidget'
                : 'idle';
        const clip = spec.clips[role] ?? spec.clips.idle;
        if (!clip) continue;
        this.loadSpriteSheet3DClip(clip.albedoUrl, clip);
        const loaded = this.touchSpriteSheet3DCache(clip.albedoUrl);
        if (!loaded || loaded.albedoFrames.length === 0) continue;
        const rotF = toRotatedContinuous(f.x, f.y, mapW, mapH, this.rotation);
        const scrF = gridToScreen(rotF.rx, rotF.ry, f.z);
        const bDir = mapIsoDirection8ToBlenderDir(((f.dir3D + this.rotation * 2) % 8) as Direction8);
        const dirIdx = Math.max(0, clip.directions.indexOf(bDir));
        const frames = loaded.albedoFrames[dirIdx] ?? loaded.albedoFrames[0];
        if (!frames || frames.length === 0) continue;
        const rawIdx = Math.floor(f.stateTimer * clip.fps);
        const fIdx = clip.loop ? rawIdx % frames.length : Math.min(frames.length - 1, rawIdx);
        const shadowRx =
          f.kind === 'deer' ? 16 * f.scale : f.kind === 'chicken' ? 8 * f.scale : 7 * f.scale;
        this.groundShadowsGraphics
          .ellipse(scrF.x, scrF.y + 1, shadowRx, shadowRx * 0.42)
          .fill({ color: 0x050608, alpha: 0.34 * f.alpha });
        const dirAnchorY = spec.anchorYByDir?.[bDir] ?? spec.anchorY;
        const invDownscale = 1 / (loaded.texDownscale || 1);
        const drawIdx = faunaDrawQueue.length;
        faunaDrawQueue.push({
          tex: frames[fIdx],
          anchorX: spec.anchorX,
          anchorY: dirAnchorY,
          scrX: scrF.x,
          scrY: scrF.y,
          scale: spec.frameScale * f.scale * invDownscale,
          alpha: f.alpha
        });
        const node = this.renderNodePool.acquire();
        node.id = `fauna_${fi}_${f.kind}`;
        node.kind = 'actor';
        node.nodeKind = 'fauna';
        node.faunaIndex = drawIdx;
        node.rxMin = rotF.rx - 0.25;
        node.rxMax = rotF.rx + 0.25;
        node.ryMin = rotF.ry - 0.25;
        node.ryMax = rotF.ry + 0.25;
        node.zMin = f.z;
        node.zMax = f.z + (f.kind === 'deer' ? 1.1 : 0.6);
        node.occludesVision = false;
        renderables.push(node);
      }
    }

    const sortedNodes = sortEntitiesTopological(renderables, this.sortedFrameRenderables);
    // Collect DAG order & screen positions of actors that trigger tall-prop occluding fade (hero + active combatant)
    this.frameOcclusionTargets = [];
    const activeTurnId =
      this.game.combatState.active &&
      this.game.combatState.activeTurnActorId &&
      this.game.combatState.activeTurnActorId !== this.game.player.id
        ? this.game.combatState.activeTurnActorId
        : null;
    for (let i = 0; i < sortedNodes.length; i++) {
      const node = sortedNodes[i];
      if (node.id === this.game.player.id) {
        const pScrOcc = gridToScreen(playerRot.rx, playerRot.ry, this.game.player.z);
        this.frameOcclusionTargets.push({ x: pScrOcc.x, y: pScrOcc.y, orderIndex: i });
      } else if (activeTurnId && node.id === activeTurnId) {
        const activeActor = this.game.npcs.find((a) => a.id === activeTurnId);
        if (activeActor) {
          const aRot = toRotatedContinuous(activeActor.x, activeActor.y, mapW, mapH, this.rotation);
          const aScr = gridToScreen(aRot.rx, aRot.ry, activeActor.z);
          this.frameOcclusionTargets.push({ x: aScr.x, y: aScr.y, orderIndex: i });
        }
      }
    }
    for (let i = 0; i < sortedNodes.length; i++) {
      const node = sortedNodes[i];
      if (node.nodeKind === 'prop') {
        renderPropNode(node, i, sortedNodes.length, playerDepthBox);
      } else if (node.nodeKind === 'actor') {
        renderActorNode(node, i, sortedNodes.length);
      } else if (node.nodeKind === 'fauna') {
        const fd = faunaDrawQueue[node.faunaIndex];
        if (fd) {
          const sp = this.displayPool.sprite(fd.tex);
          sp.anchor.set(fd.anchorX, fd.anchorY);
          sp.position.set(fd.scrX, fd.scrY);
          sp.scale.set(fd.scale);
          sp.alpha = fd.alpha;
          this.sortedObjectLayer.addChild(sp);
        }
      }
    }
    if (hasBatchedHpBars) {
      this.debugOverlayContainer.addChildAt(batchedHpBarsGfx, 0);
    }
    this.lastHpBarElapsedSec = this.elapsedSeconds;

    // Render Floating Combat Popups (3-tier typography + deterministic anti-overlap stagger)
    if (this.game.combatState.floatingTexts.length > 0) {
      const popupTileSlots = this.popupTileSlots;
      popupTileSlots.clear();
      for (const ft of this.game.combatState.floatingTexts) {
        const rotFt = toRotatedContinuous(ft.x, ft.y, mapW, mapH, this.rotation);
        const scrFt = gridToScreen(rotFt.rx, rotFt.ry, ft.z);
        const tileSlotKey = `${Math.round(ft.x)},${Math.round(ft.y)}`;
        const slotIdx = popupTileSlots.get(tileSlotKey) ?? 0;
        popupTileSlots.set(tileSlotKey, slotIdx + 1);

        const popupStyle = classifyFloatingCombatPopup(ft.text);
        const stagger = computeFloatingPopupStagger(slotIdx);
        const motion = computeFloatingTextMotion(
          ft.elapsed,
          ft.duration,
          popupStyle.isCritical,
          this.reducedMotion
        );
        const popText = this.displayPool.text(
          ft.text,
          `pop_${popupStyle.tier}_${ft.colorHex.toString(16)}`,
          () => ({
            fontFamily: 'Inter, sans-serif',
            fontSize: popupStyle.fontSize,
            fontWeight: popupStyle.tier === 'subtle' ? '700' : '800',
            fill: ft.colorHex,
            stroke: { color: 0x05070b, width: popupStyle.strokeWidth }
          })
        );
        popText.anchor.set(0.5, 1);
        popText.position.set(
          scrFt.x + stagger.offsetX,
          scrFt.y - 68 + stagger.offsetY + motion.offsetY
        );
        popText.scale.set(motion.scale, motion.scale);
        popText.alpha = motion.alpha;
        this.debugOverlayContainer.addChild(popText);
      }
    }

    // 4. Render Atmospheric Ember, Spark, Leaf, Firefly, Mist, and Dust Particles in Final PBR Mode
    let activeSmokeSprites = 0;
    this.smokeLayer.visible = this.bufferMode === 'final_pbr';
    const smokeTexList = this.bufferMode === 'final_pbr' ? this.getSmokeTextures() : [];
    if (this.bufferMode === 'final_pbr') {
      for (const p of this.particles) {
        const rotP = toRotatedContinuous(p.x, p.y, mapW, mapH, this.rotation);
        const scrP = gridToScreen(rotP.rx, rotP.ry, p.z);
        const lifeRatio = p.life / p.maxLife;
        const envelope = Math.sin(lifeRatio * Math.PI);

        if (p.kind === 'leaf') {
          // Crisp tumbling pointed autumn leaf silhouette + stem/vein (never a flat oval blob!)
          const angle = p.rot ?? (p.phase ?? 0) + p.life * 2.2;
          const tumble = 0.38 + 0.62 * Math.abs(Math.cos((p.phase ?? 0) + p.life * 3.4));
          const len = p.size * 1.35;
          const wid = p.size * 0.62 * tumble;
          const cosA = Math.cos(angle);
          const sinA = Math.sin(angle);
          const tipX = scrP.x + cosA * len;
          const tipY = scrP.y + sinA * len;
          const baseX = scrP.x - cosA * len * 0.75;
          const baseY = scrP.y - sinA * len * 0.75;
          const ctrl1X = scrP.x - sinA * wid;
          const ctrl1Y = scrP.y + cosA * wid;
          const ctrl2X = scrP.x + sinA * wid;
          const ctrl2Y = scrP.y - cosA * wid;
          const leafAlpha = envelope * 0.88;
          this.lightingOverlayGraphics
            .moveTo(baseX, baseY)
            .quadraticCurveTo(ctrl1X, ctrl1Y, tipX, tipY)
            .quadraticCurveTo(ctrl2X, ctrl2Y, baseX, baseY)
            .closePath()
            .fill({ color: p.color, alpha: leafAlpha })
            .moveTo(baseX - cosA * 1.8, baseY - sinA * 1.8)
            .lineTo(tipX, tipY)
            .stroke({ color: 0x3b2612, width: 0.75, alpha: leafAlpha * 0.65 });
        } else if (p.kind === 'firefly') {
          const pulse = 0.35 + 0.65 * Math.abs(Math.sin((p.phase ?? 0) + p.life * 3.4));
          const alpha = envelope * pulse * 0.72;
          this.lightingOverlayGraphics
            .circle(scrP.x, scrP.y, p.size * 1.8)
            .fill({ color: p.color, alpha: alpha * 0.16 })
            .circle(scrP.x, scrP.y, p.size * 0.65)
            .fill({ color: 0xfefce8, alpha: alpha * 0.88 });
        } else if (p.kind === 'mist' && smokeTexList.length > 0) {
          let sprite = this.smokeSpritePool[activeSmokeSprites];
          if (!sprite) {
            sprite = new Sprite(smokeTexList[0]);
            sprite.anchor.set(0.5, 0.5);
            this.smokeLayer.addChild(sprite);
            this.smokeSpritePool.push(sprite);
          }
          const tex = smokeTexList[(p.variant ?? 0) % smokeTexList.length];
          if (sprite.texture !== tex) sprite.texture = tex;
          const drift = Math.sin((p.phase ?? 0) + p.life * 0.75) * 9;
          const baseScale = Math.max(0.45, p.size / 36);
          sprite.position.set(scrP.x + drift, scrP.y);
          sprite.scale.set(baseScale * 2.5, baseScale * 0.78);
          sprite.rotation = 0;
          sprite.tint = p.color;
          sprite.alpha = envelope * 0.065;
          sprite.visible = sprite.alpha > 0.003;
          activeSmokeSprites += 1;
        } else if (p.kind === 'dust') {
          this.lightingOverlayGraphics
            .circle(scrP.x, scrP.y, p.size)
            .fill({ color: p.color, alpha: envelope * 0.26 });
        } else if (p.kind === 'smoke' && smokeTexList.length > 0) {
          let sprite = this.smokeSpritePool[activeSmokeSprites];
          if (!sprite) {
            sprite = new Sprite(smokeTexList[0]);
            sprite.anchor.set(0.5, 0.5);
            this.smokeLayer.addChild(sprite);
            this.smokeSpritePool.push(sprite);
          }
          const tex = smokeTexList[(p.variant ?? 0) % smokeTexList.length];
          if (sprite.texture !== tex) sprite.texture = tex;
          // Smooth organic expansion: slender ribbon at chimney mouth -> soft dispersing cloud high up
          const scale = (p.size / 64) * (0.42 + lifeRatio * 1.75);
          const fadeIn = Math.min(1, lifeRatio / 0.14);
          const fadeOut = Math.pow(Math.max(0, 1 - lifeRatio), 1.45);
          const baseOpacity = this.timeOfDay === 'noc' ? 0.19 : 0.24;
          const curlX = Math.sin((p.phase ?? 0) + p.life * 1.35) * (2.5 + lifeRatio * 9);
          sprite.position.set(scrP.x + (p.screenDx ?? 0) + curlX, scrP.y);
          sprite.scale.set(scale * (1.0 + lifeRatio * 0.25), scale * (0.88 + lifeRatio * 0.12));
          sprite.rotation = p.rot ?? 0;
          sprite.tint = p.color;
          sprite.alpha = fadeIn * fadeOut * baseOpacity;
          sprite.visible = sprite.alpha > 0.004;
          activeSmokeSprites += 1;
        } else if (p.kind === 'blood') {
          // Motion-stretched dark oxblood droplet along its real 3D ballistic trajectory
          const fade = Math.max(0, 1 - lifeRatio * lifeRatio);
          const prevRot = toRotatedContinuous(p.x - p.vx * 0.036, p.y - p.vy * 0.036, mapW, mapH, this.rotation);
          const prevScr = gridToScreen(prevRot.rx, prevRot.ry, p.z - p.vz * 0.036);
          this.lightingOverlayGraphics
            .moveTo(prevScr.x, prevScr.y)
            .lineTo(scrP.x, scrP.y)
            .stroke({ color: p.color, width: Math.max(1.1, p.size * 0.9), alpha: fade * 0.84 })
            .circle(scrP.x, scrP.y, p.size * 0.68)
            .fill({ color: p.color, alpha: fade * 0.92 });
        } else if (p.kind === 'blood_mist' && smokeTexList.length > 0) {
          // Soft painterly dark oxblood impact aerosol haze (no hard vector circles)
          let sprite = this.smokeSpritePool[activeSmokeSprites];
          if (!sprite) {
            sprite = new Sprite(smokeTexList[0]);
            sprite.anchor.set(0.5, 0.5);
            this.smokeLayer.addChild(sprite);
            this.smokeSpritePool.push(sprite);
          }
          const tex = smokeTexList[(p.variant ?? 1) % smokeTexList.length];
          if (sprite.texture !== tex) sprite.texture = tex;
          const expand = (p.size / 48) * (0.65 + lifeRatio * 1.35);
          const mistAlpha = (1 - lifeRatio) * (1 - lifeRatio) * 0.42;
          sprite.position.set(scrP.x, scrP.y);
          sprite.scale.set(expand, expand * 0.85);
          sprite.rotation = p.phase ?? 0;
          sprite.tint = p.color;
          sprite.alpha = mistAlpha;
          sprite.visible = mistAlpha > 0.004;
          activeSmokeSprites += 1;
        } else if (p.kind === 'feather') {
          const sway = Math.sin((p.phase ?? 0) + p.life * 5.2);
          this.lightingOverlayGraphics
            .ellipse(scrP.x, scrP.y, p.size * 1.45, Math.max(0.8, p.size * 0.42 * (0.65 + 0.35 * Math.abs(sway))))
            .fill({ color: p.color, alpha: envelope * 0.88 });
        } else if (p.kind === 'snow') {
          const snowTex = this.getSnowflakeTexture();
          if (snowTex) {
            let sprite = this.smokeSpritePool[activeSmokeSprites];
            if (!sprite) {
              sprite = new Sprite(snowTex);
              sprite.anchor.set(0.5, 0.5);
              this.smokeLayer.addChild(sprite);
              this.smokeSpritePool.push(sprite);
            }
            if (sprite.texture !== snowTex) sprite.texture = snowTex;
            const drift = Math.sin((p.phase ?? 0) + p.life * 2.1) * 5;
            const sc = Math.max(0.14, p.size / 18);
            sprite.position.set(scrP.x + drift, scrP.y);
            sprite.scale.set(sc, sc);
            sprite.rotation = 0;
            sprite.tint = p.color;
            sprite.alpha = envelope * 0.72;
            sprite.visible = sprite.alpha > 0.01;
            activeSmokeSprites += 1;
          }
        } else if (p.kind === 'moth') {
          const flutter = 0.65 + 0.35 * Math.abs(Math.sin((p.phase ?? 0) + p.life * 14));
          this.lightingOverlayGraphics
            .ellipse(scrP.x, scrP.y, p.size * 1.35 * flutter, p.size * 0.7)
            .fill({ color: p.color, alpha: envelope * 0.78 });
        } else {
          const alpha = envelope * 0.82;
          // Inner bright spark core
          this.lightingOverlayGraphics
            .circle(scrP.x, scrP.y, p.size * 0.55)
            .fill({ color: 0xffffff, alpha: alpha * 0.95 });
          // Outer colored glow halo
          this.lightingOverlayGraphics
            .circle(scrP.x, scrP.y, p.size)
            .fill({ color: p.color, alpha: alpha * 0.65 });
        }
      }
      for (let i = activeSmokeSprites; i < this.smokeSpritePool.length; i += 1) {
        this.smokeSpritePool[i].visible = false;
      }

      // 4b. Render Gliding Ambient Ravens (ground shadow + flapping silhouette)
      for (const b of this.ambientBirds) {
        const bx = Math.max(0, Math.min(mapW - 1, Math.floor(b.x)));
        const by = Math.max(0, Math.min(mapH - 1, Math.floor(b.y)));
        const groundZ = this.game.map.tiles[by]?.[bx]?.z ?? 0;
        const rotB = toRotatedContinuous(b.x, b.y, mapW, mapH, this.rotation);
        const scrShadow = gridToScreen(rotB.rx, rotB.ry, groundZ);
        const scrBird = gridToScreen(rotB.rx, rotB.ry, b.z);
        const edgeFade = Math.min(1, b.life / 1.2, (b.maxLife - b.life) / 1.2);
        const span = 10.5 * b.scale;
        const flap = Math.sin(b.wingPhase) * 4.5 * b.scale;

        // Soft drifting bird shadow on terrain
        this.lightingOverlayGraphics
          .ellipse(scrShadow.x + 8, scrShadow.y + 4, span * 0.85, span * 0.36)
          .fill({ color: 0x090b10, alpha: edgeFade * 0.14 });

        // Dark raven silhouette (V-wings + sleek body)
        this.lightingOverlayGraphics
          .moveTo(scrBird.x - span, scrBird.y - flap)
          .quadraticCurveTo(scrBird.x - span * 0.4, scrBird.y - 3.5 * b.scale, scrBird.x, scrBird.y)
          .quadraticCurveTo(scrBird.x + span * 0.4, scrBird.y - 3.5 * b.scale, scrBird.x + span, scrBird.y - flap)
          .stroke({ color: 0x111318, width: 2.2 * b.scale, alpha: edgeFade * 0.82 })
          .ellipse(scrBird.x, scrBird.y + 0.5, 3.0 * b.scale, 1.5 * b.scale)
          .fill({ color: 0x111318, alpha: edgeFade * 0.88 });
      }

      // 4c. Render Perched / Spooked Fence Crows (auto-upgrades to 3D `kruk_ostrze` sprite sheet when available)
      const crow3DSpec = getAmbientCrow3DSpec();
      for (const c of this.perchedCrows) {
        const cx = Math.max(0, Math.min(mapW - 1, Math.floor(c.x)));
        const cy = Math.max(0, Math.min(mapH - 1, Math.floor(c.y)));
        if (this.game.fogOfWarEnabled && this.game.fov.getVisibility(cx, cy) !== 'visible') {
          continue;
        }
        const groundZ = this.game.map.tiles[cy]?.[cx]?.z ?? c.baseZ;
        const rotC = toRotatedContinuous(c.x, c.y, mapW, mapH, this.rotation);
        const scrShadow = gridToScreen(rotC.rx, rotC.ry, groundZ);
        const scrCrow = gridToScreen(rotC.rx, rotC.ry, c.z);
        const cyScr = scrCrow.y - c.perchOffsetPx;
        const flightFade =
          c.state === 'flying' ? Math.max(0, Math.min(1, (4.6 - c.stateTimer) / 0.9)) : 1;

        // If 3D sprite pack `kruk_ostrze` is registered and loaded, render the 8-dir 3D sprite
        let rendered3D = false;
        if (crow3DSpec) {
          const role: SpriteSheet3DClipRole =
            c.state === 'perched' ? 'idle' : c.state === 'takeoff' ? 'attack' : 'run';
          const clip = crow3DSpec.clips[role] ?? crow3DSpec.clips.idle;
          if (clip) {
            this.loadSpriteSheet3DClip(clip.albedoUrl, clip);
            const loaded = this.touchSpriteSheet3DCache(clip.albedoUrl);
            if (loaded && loaded.albedoFrames.length > 0) {
              const bDir = mapIsoDirection8ToBlenderDir(((c.dir3D + this.rotation * 2) % 8) as Direction8);
              const dirIdx = Math.max(0, clip.directions.indexOf(bDir));
              const frames = loaded.albedoFrames[dirIdx] ?? loaded.albedoFrames[0];
              if (frames && frames.length > 0) {
                const rawIdx = Math.floor(c.stateTimer * clip.fps);
                const fIdx = clip.loop
                  ? rawIdx % frames.length
                  : Math.min(frames.length - 1, rawIdx);
                const sp = this.displayPool.sprite(frames[fIdx]);
                sp.anchor.set(crow3DSpec.anchorX, crow3DSpec.anchorY);
                sp.position.set(scrCrow.x, cyScr);
                const invDownscale = 1 / (loaded.texDownscale || 1);
                sp.scale.set(crow3DSpec.frameScale * c.scale * invDownscale);
                sp.alpha = flightFade;
                this.sortedObjectLayer.addChild(sp);
                rendered3D = true;
              }
            }
          }
        }

        if (rendered3D) continue;

        const s = c.scale;
        if (c.state === 'perched') {
          const dir = c.facing;
          const headShift = c.headTurn * 1.1 * s;
          // Subtle shadow on fence rail
          this.lightingOverlayGraphics
            .ellipse(scrCrow.x, cyScr + 2 * s, 5.2 * s, 2.0 * s)
            .fill({ color: 0x06070a, alpha: 0.42 })
            // Tail feathers angled down-back
            .poly([
              scrCrow.x - dir * 3 * s, cyScr - 1 * s,
              scrCrow.x - dir * 8.5 * s, cyScr + 3.2 * s,
              scrCrow.x - dir * 6.5 * s, cyScr + 4.4 * s,
              scrCrow.x - dir * 1.5 * s, cyScr + 1.2 * s
            ])
            .fill({ color: 0x10131a, alpha: 0.96 })
            // Compact raven body + subtle midnight-blue wing sheen
            .ellipse(scrCrow.x, cyScr - 2.4 * s, 5.4 * s, 3.3 * s)
            .fill({ color: 0x12151e, alpha: 0.98 })
            .ellipse(scrCrow.x - dir * 0.8 * s, cyScr - 2.9 * s, 3.4 * s, 1.7 * s)
            .fill({ color: 0x263147, alpha: 0.55 })
            // Head + sharp beak + tiny glint eye
            .circle(scrCrow.x + dir * 4.2 * s + headShift * 0.5, cyScr - 5.6 * s, 2.5 * s)
            .fill({ color: 0x141822, alpha: 0.98 })
            .poly([
              scrCrow.x + dir * 6.0 * s + headShift * 0.6, cyScr - 6.1 * s,
              scrCrow.x + dir * 9.6 * s + headShift * 0.9, cyScr - 5.1 * s,
              scrCrow.x + dir * 5.8 * s + headShift * 0.6, cyScr - 4.4 * s
            ])
            .fill({ color: 0x2e323c, alpha: 0.98 })
            .circle(scrCrow.x + dir * 5.0 * s + headShift * 0.5, cyScr - 6.0 * s, 0.55 * s)
            .fill({ color: 0xdbeafe, alpha: 0.85 });
        } else {
          // Takeoff / Flying crow: ground shadow + wide flapping wings
          const span = (c.state === 'takeoff' ? 11.5 : 13.0) * s;
          const flap = Math.sin(c.wingPhase) * (c.state === 'takeoff' ? 6.8 : 5.2) * s;
          this.lightingOverlayGraphics
            .ellipse(scrShadow.x + 6, scrShadow.y + 3, span * 0.72, span * 0.3)
            .fill({ color: 0x07090e, alpha: flightFade * 0.22 })
            .moveTo(scrCrow.x - span, cyScr - flap)
            .quadraticCurveTo(scrCrow.x - span * 0.42, cyScr - 4.2 * s, scrCrow.x, cyScr)
            .quadraticCurveTo(scrCrow.x + span * 0.42, cyScr - 4.2 * s, scrCrow.x + span, cyScr - flap)
            .stroke({ color: 0x0f1219, width: 2.8 * s, alpha: flightFade * 0.94 })
            .ellipse(scrCrow.x, cyScr + 0.6 * s, 3.6 * s, 1.8 * s)
            .fill({ color: 0x141822, alpha: flightFade * 0.96 });
        }
      }
    }

    // 5. Render Ground Shockwave Rings (Critical hits & Parries)
    for (const sw of this.shockwaves) {
      const rotSw = toRotatedContinuous(sw.x, sw.y, mapW, mapH, this.rotation);
      const scrSw = gridToScreen(rotSw.rx, rotSw.ry, sw.z);
      const progress = Math.max(0, Math.min(1, sw.life / sw.maxLife));
      const eased = 1 - Math.pow(1 - progress, 2);
      const radius = 8 + eased * sw.maxRadius;
      const alpha = (1 - progress) * 0.72;
      const swGfx = this.displayPool.graphics();
      swGfx
        .ellipse(scrSw.x, scrSw.y, radius, radius * 0.5)
        .stroke({ color: sw.color, width: 2.6 * (1 - progress * 0.5), alpha });
      this.sortedObjectLayer.addChild(swGfx);
    }

    // 6. Render Slash / Thrust / Claw Weapon Trails
    for (const arc of this.slashArcs) {
      const rotStart = toRotatedContinuous(arc.startX, arc.startY, mapW, mapH, this.rotation);
      const rotEnd = toRotatedContinuous(arc.targetX, arc.targetY, mapW, mapH, this.rotation);
      const scrStart = gridToScreen(rotStart.rx, rotStart.ry, arc.startZ);
      const scrEnd = gridToScreen(rotEnd.rx, rotEnd.ry, arc.targetZ);
      const progress = Math.max(0, Math.min(1, arc.life / arc.maxLife));
      const alpha = Math.sin(progress * Math.PI) * 0.95;
      const wScale = arc.widthScale ?? 1;
      const style = arc.style ?? 'slash';

      const slashGfx = this.displayPool.graphics();
      if (style === 'thrust') {
        // Directional spear/polearm piercing streak along strike vector
        const sx = scrStart.x;
        const sy = scrStart.y - 22;
        const ex = scrEnd.x;
        const ey = scrEnd.y - 22;
        const tipX = sx + (ex - sx) * Math.min(1, progress * 1.45);
        const tipY = sy + (ey - sy) * Math.min(1, progress * 1.45);
        const tailT = Math.max(0, progress * 1.1 - 0.35);
        const tailX = sx + (ex - sx) * tailT;
        const tailY = sy + (ey - sy) * tailT;
        slashGfx
          .moveTo(tailX, tailY)
          .lineTo(tipX, tipY)
          .stroke({ color: arc.color, width: 4.4 * wScale * (1 - progress * 0.35), alpha })
          .moveTo(tailX, tailY)
          .lineTo(tipX, tipY)
          .stroke({ color: 0xffffff, width: 1.9 * wScale * (1 - progress * 0.35), alpha: alpha * 0.95 });
      } else if (style === 'claw') {
        // Subtle 3-claw diagonal rake directly across target torso (no loop-back zigzag!)
        const dx = scrEnd.x - scrStart.x;
        const dy = scrEnd.y - scrStart.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        const nx = -uy;
        const ny = ux;
        const sweep = Math.min(1, progress * 1.5);
        const cx = scrEnd.x;
        const cy = scrEnd.y - 22;
        for (const offset of [-5, 0, 5]) {
          const ox = nx * offset;
          const oy = ny * offset;
          const sx = cx - ux * 11 + ox;
          const sy = cy - uy * 11 - 5 + oy;
          const ex = sx + (ux * 22 + nx * 3) * sweep;
          const ey = sy + (uy * 22 + 9) * sweep;
          const ctrlX = (sx + ex) * 0.5 + nx * 3;
          const ctrlY = (sy + ey) * 0.5 - 3;
          slashGfx
            .moveTo(sx, sy)
            .quadraticCurveTo(ctrlX, ctrlY, ex, ey)
            .stroke({
              color: arc.color,
              width: 1.6 * wScale * (1 - progress * 0.45),
              alpha: alpha * 0.62
            });
        }
      } else {
        const midX = (scrStart.x + scrEnd.x) * 0.5;
        const midY = (scrStart.y + scrEnd.y) * 0.5 - 24;
        // Outer colored swing blade
        slashGfx
          .moveTo(scrStart.x, scrStart.y - 18)
          .quadraticCurveTo(midX, midY - 12, scrEnd.x, scrEnd.y - 18)
          .stroke({ color: arc.color, width: 4.8 * wScale * (1 - progress * 0.4), alpha });
        // Inner glowing white core
        slashGfx
          .moveTo(scrStart.x, scrStart.y - 18)
          .quadraticCurveTo(midX, midY - 12, scrEnd.x, scrEnd.y - 18)
          .stroke({ color: 0xffffff, width: 2.2 * wScale * (1 - progress * 0.4), alpha: alpha * 0.95 });
      }
      this.sortedObjectLayer.addChild(slashGfx);
    }

    // 7. Render Ballistic Arrows / Bolts (with air trail and brief ground stick on miss)
    for (const pr of this.projectiles) {
      const rotStart = toRotatedContinuous(pr.startX, pr.startY, mapW, mapH, this.rotation);
      const rotEnd = toRotatedContinuous(pr.targetX, pr.targetY, mapW, mapH, this.rotation);
      const scrStart = gridToScreen(rotStart.rx, rotStart.ry, pr.startZ);
      const scrEnd = gridToScreen(rotEnd.rx, rotEnd.ry, pr.targetZ);
      const inFlight = pr.life < pr.flightDuration;
      const prGfx = this.displayPool.graphics();

      if (inFlight) {
        const t = pr.life / Math.max(0.01, pr.flightDuration);
        const arcH = pr.isFirearm
          ? 2.5
          : Math.min(28, 10 + Math.hypot(scrEnd.x - scrStart.x, scrEnd.y - scrStart.y) * 0.08);
        const head = computeProjectileArcPoint(scrStart.x, scrStart.y - 26, scrEnd.x, scrEnd.y - 22, t, arcH);
        const tail = computeProjectileArcPoint(
          scrStart.x,
          scrStart.y - 26,
          scrEnd.x,
          scrEnd.y - 22,
          Math.max(0, t - (pr.isFirearm ? 0.55 : 0.28)),
          arcH
        );
        const cosA = Math.cos(head.angle);
        const sinA = Math.sin(head.angle);
        if (pr.isFirearm) {
          // Blazing hot musket ball tracer + bright white-gold core
          prGfx
            .moveTo(tail.x, tail.y)
            .lineTo(head.x, head.y)
            .stroke({ color: 0xf97316, width: 3.4, alpha: 0.68 })
            .moveTo(tail.x + (head.x - tail.x) * 0.35, tail.y + (head.y - tail.y) * 0.35)
            .lineTo(head.x, head.y)
            .stroke({ color: 0xfef08a, width: 1.8, alpha: 0.94 })
            .circle(head.x, head.y, 2.2)
            .fill({ color: 0xffffff, alpha: 0.98 });
        } else {
          // Subtle white air streak
          prGfx
            .moveTo(tail.x, tail.y)
            .lineTo(head.x, head.y)
            .stroke({ color: 0xf8fafc, width: 1.8, alpha: 0.52 });
          // Wooden arrow shaft + steel tip + pale fletching
          prGfx
            .moveTo(head.x - cosA * 14, head.y - sinA * 14)
            .lineTo(head.x, head.y)
            .stroke({ color: 0x5c3d24, width: 2.2, alpha: 0.95 })
            .moveTo(head.x, head.y)
            .lineTo(head.x + cosA * 4, head.y + sinA * 4)
            .stroke({ color: 0xe2e8f0, width: 2.6, alpha: 0.98 })
            .moveTo(head.x - cosA * 14, head.y - sinA * 14)
            .lineTo(head.x - cosA * 17 - sinA * 3, head.y - sinA * 17 + cosA * 3)
            .moveTo(head.x - cosA * 14, head.y - sinA * 14)
            .lineTo(head.x - cosA * 17 + sinA * 3, head.y - sinA * 17 - cosA * 3)
            .stroke({ color: 0xe5e7eb, width: 1.4, alpha: 0.9 });
        }
      } else if (pr.stickDuration > 0) {
        const stickElapsed = pr.life - pr.flightDuration;
        const fade = stickElapsed > pr.stickDuration - 1.0 ? Math.max(0, pr.stickDuration - stickElapsed) : 1.0;
        const impactAngle = Math.atan2(scrEnd.y - scrStart.y, scrEnd.x - scrStart.x);
        const cosA = Math.cos(impactAngle);
        const sinA = Math.sin(impactAngle);
        const tipX = scrEnd.x;
        const tipY = scrEnd.y - 2;
        const backX = tipX - cosA * 12;
        const backY = tipY - sinA * 6 - 10;
        prGfx
          .moveTo(tipX, tipY)
          .lineTo(backX, backY)
          .stroke({ color: 0x5c3d24, width: 2.0, alpha: 0.85 * fade })
          .moveTo(backX, backY)
          .lineTo(backX - cosA * 3 - 2, backY - 3)
          .stroke({ color: 0xd1d5db, width: 1.5, alpha: 0.8 * fade });
      }
      this.sortedObjectLayer.addChild(prGfx);
    }

    // 8. Render Expanding Isometric Combat Shockwaves (Synergy, Guard Break, Execution)
    for (const sw of this.combatShockwaves) {
      const progress = Math.min(1, sw.life / Math.max(0.01, sw.maxLife));
      const eased = 1 - Math.pow(1 - progress, 2.2);
      const palette = getCombatShockwavePalette(sw.kind);
      const rotSw = toRotatedContinuous(sw.x, sw.y, mapW, mapH, this.rotation);
      const scrSw = gridToScreen(rotSw.rx, rotSw.ry, sw.z);
      const radiusX = 12 + eased * palette.maxRadiusPx;
      const radiusY = radiusX * 0.5;
      const alpha = Math.max(0, (1 - progress) * 0.85);
      const swGfx = this.displayPool.graphics();
      swGfx
        .ellipse(scrSw.x, scrSw.y, radiusX, radiusY)
        .stroke({ color: palette.ringColor, width: 3.2 * (1 - progress * 0.55), alpha })
        .ellipse(scrSw.x, scrSw.y, Math.max(4, radiusX - 4), Math.max(2, radiusY - 2))
        .stroke({ color: palette.innerColor, width: 1.4, alpha: alpha * 0.72 });
      this.sortedObjectLayer.addChild(swGfx);
    }

    this.displayPool.endFrame();
  }

  private getSmokeTextures(): Texture[] {
    if (this.smokeTextures.length > 0) return this.smokeTextures;
    if (typeof document === 'undefined') return [];

    // Generate 3 distinct organic multi-lobe painterly smoke-wisp textures (128x128, zero hard edges)
    const variants: Array<Array<[number, number, number, number]>> = [
      [
        [64, 64, 46, 0.42],
        [46, 56, 34, 0.32],
        [82, 60, 32, 0.3],
        [60, 44, 28, 0.26],
        [70, 78, 30, 0.24]
      ],
      [
        [64, 66, 44, 0.4],
        [48, 72, 32, 0.3],
        [78, 52, 34, 0.32],
        [54, 48, 28, 0.26],
        [84, 74, 26, 0.22]
      ],
      [
        [62, 62, 42, 0.38],
        [44, 62, 30, 0.32],
        [80, 68, 34, 0.3],
        [66, 44, 30, 0.28],
        [52, 80, 26, 0.22]
      ]
    ];

    for (const lobes of variants) {
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      for (const [cx, cy, r, peakAlpha] of lobes) {
        const grad = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
        grad.addColorStop(0, `rgba(255,255,255,${peakAlpha})`);
        grad.addColorStop(0.42, `rgba(248,248,248,${peakAlpha * 0.52})`);
        grad.addColorStop(0.75, `rgba(235,235,235,${peakAlpha * 0.14})`);
        grad.addColorStop(1, 'rgba(220,220,220,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      this.smokeTextures.push(Texture.from(canvas));
    }
    return this.smokeTextures;
  }

  private getWarmGlowTexture(): Texture | null {
    if (this.warmGlowTexture) return this.warmGlowTexture;
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255,244,214,0.92)');
    grad.addColorStop(0.28, 'rgba(255,168,76,0.48)');
    grad.addColorStop(0.62, 'rgba(234,88,12,0.14)');
    grad.addColorStop(1, 'rgba(234,88,12,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    this.warmGlowTexture = Texture.from(canvas);
    return this.warmGlowTexture;
  }

  private getSnowflakeTexture(): Texture | null {
    if (this.snowflakeTexture) return this.snowflakeTexture;
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const grad = ctx.createRadialGradient(16, 16, 1, 16, 16, 14);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.35, 'rgba(226,238,255,0.55)');
    grad.addColorStop(0.75, 'rgba(203,222,248,0.12)');
    grad.addColorStop(1, 'rgba(203,222,248,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);
    this.snowflakeTexture = Texture.from(canvas);
    return this.snowflakeTexture;
  }
}

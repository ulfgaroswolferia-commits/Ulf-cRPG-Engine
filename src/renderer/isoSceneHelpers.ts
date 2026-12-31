import { gridToScreen } from '../core/isoMath';
import { type CameraRotation, getRotatedDimensions } from '../core/mapRotation';
import type { IsometricWorldMap, PropKind, TileTerrainType } from '../core/worldMap';
import type { CombatAttackMode } from '../rpg/combatSystem';
import type { WeatherMode } from '../rpg/gameLoop';
import { isExplicitOutdoorMapHint } from './isoDomainHooks';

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
  locationType?: string;
  width: number;
  height: number;
  tiles: { terrain: TileTerrainType }[][];
  props: { kind: PropKind }[];
}): boolean {
  const idAndName = `${map.id ?? ''} ${map.name ?? ''}`.toLowerCase();
  if (/(nora|kopalni|krypt|wodociag|piwnic|komor|jaskini|loch|podziem|crypt|sewer|cellar|mine|cave)/.test(idAndName)) {
    return false;
  }
  if (isExplicitOutdoorMapHint(idAndName)) {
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

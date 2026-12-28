import type { Direction8 } from '../core/mapRotation';

export interface CustomActorLookup {
  id: string;
  name?: string;
  title?: string;
  isPlayer?: boolean;
  mainHand?: string;
}

export type SpriteSheet3DClipRole =
  | 'idle'
  | 'idle_fidget'
  | 'idle_combat'
  | 'walk'
  | 'stealth_walk'
  | 'run'
  | 'attack'
  | 'attack_2'
  | 'attack_3'
  | 'hit'
  | 'death';

export interface SpriteSheet3DClipSpec {
  albedoUrl: string;
  normalUrl?: string;
  fps: number;
  loop: boolean;
  frames: number;
  frameW: number;
  frameH: number;
  columns: number;
  rowsPerDirection: number;
  /** Direction indices present in the sheet (typically [0,1,2,3,4,5,6,7]). */
  directions: readonly number[];
}

export interface SpriteSheet3DActorSpec {
  /** Base scale multiplier applied to each frameW×frameH cell (e.g. 0.7083 for 68px wolf in 256px frame). */
  frameScale: number;
  anchorX: number;
  anchorY: number;
  /** Optional per-Blender-direction (0..7) vertical foot/paw grounding override for pixel-exact contact. */
  anchorYByDir?: readonly number[];
  /** World-space tiles traveled per full walk animation cycle (prevents foot-sliding). */
  walkTilesPerCycle?: number;
  /** World-space tiles traveled per full run/gallop animation cycle (prevents foot-sliding). */
  runTilesPerCycle?: number;
  clips: Partial<Record<SpriteSheet3DClipRole, SpriteSheet3DClipSpec>>;
}

export interface CustomActorSpriteSpec {
  id?: string;
  idPrefix?: string;
  matcher?: (actor: CustomActorLookup) => boolean;
  /** Front 3/4 view sprite URL (used for S, SE, SW, E, W, or as fallback while 3D sheets load). */
  frontUrl: string;
  /** Optional back 3/4 view sprite URL (used for N, NE, NW). Falls back to frontUrl if omitted. */
  backUrl?: string;
  /** Optional native 8-directional Blender 3D multi-clip sprite sheet + true normal maps. */
  spriteSheet3D?: SpriteSheet3DActorSpec;
  /** Horizontal anchor (0..1), defaults to 0.5. */
  anchorX?: number;
  /** Vertical anchor (0..1) at feet, defaults to 0.88. */
  anchorY?: number;
  /** Target height in screen pixels at scale 1.0, defaults to 84. */
  targetHeightPx?: number;
  /** Direction the source artwork faces horizontally ('right' or 'left'). Defaults to 'right'. */
  defaultFacing?: 'left' | 'right';
  /** Set true only for unbaked white-background JPEGs; pre-baked transparent WebPs use false. */
  keyOutWhiteBackground?: boolean;
}

export interface ActorSpriteOrientation {
  view: 'front' | 'back';
  mirrorX: boolean;
}

const customActorSpriteRegistry: CustomActorSpriteSpec[] = [];
const customActorSpriteResolveCache = new Map<string, CustomActorSpriteSpec | null>();
const MAX_ACTOR_RESOLVE_CACHE = 512;

export function registerCustomActorSprite(spec: CustomActorSpriteSpec): void {
  const existingIdx = customActorSpriteRegistry.findIndex(
    (s) =>
      (spec.id && s.id === spec.id) ||
      (!spec.id && spec.idPrefix && s.idPrefix === spec.idPrefix) ||
      (!spec.id && !spec.idPrefix && s.frontUrl === spec.frontUrl)
  );
  if (existingIdx >= 0) {
    customActorSpriteRegistry[existingIdx] = spec;
  } else {
    customActorSpriteRegistry.push(spec);
  }
  customActorSpriteResolveCache.clear();
}

export function clearCustomActorSprites(): void {
  customActorSpriteRegistry.length = 0;
  customActorSpriteResolveCache.clear();
}

export function resolveCustomActorSprite(actor: CustomActorLookup): CustomActorSpriteSpec | null {
  const cacheKey = `${actor.id}|${actor.name ?? ''}|${actor.title ?? ''}|${actor.isPlayer ? 1 : 0}|${actor.mainHand ?? ''}`;
  const cached = customActorSpriteResolveCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  let resolved: CustomActorSpriteSpec | null = null;
  const byId = customActorSpriteRegistry.find((s) => s.id && s.id === actor.id);
  if (byId) {
    resolved = byId;
  } else {
    const byPrefix = customActorSpriteRegistry.find(
      (s) => s.idPrefix && actor.id.startsWith(s.idPrefix)
    );
    if (byPrefix) {
      resolved = byPrefix;
    } else {
      resolved = customActorSpriteRegistry.find((s) => s.matcher && s.matcher(actor)) ?? null;
    }
  }

  if (customActorSpriteResolveCache.size >= MAX_ACTOR_RESOLVE_CACHE) {
    customActorSpriteResolveCache.clear();
  }
  customActorSpriteResolveCache.set(cacheKey, resolved);
  return resolved;
}

/**
 * Maps an 8-way rotated isometric Direction8 (0=N, 1=NE, 2=E, 3=SE, 4=S, 5=SW, 6=W, 7=NW)
 * into a 4-directional painterly sprite orientation (front/back + horizontal mirrorX)
 * matching true 2:1 diamond isometric screen projection (screenDx = dx - dy, screenDy = dx + dy):
 * - 0 (N):  Up-Right   -> back,  facing RIGHT
 * - 1 (NE): Right      -> front, facing RIGHT
 * - 2 (E):  Down-Right -> front, facing RIGHT
 * - 3 (SE): Down       -> front, neutral/last horizontal facing
 * - 4 (S):  Down-Left  -> front, facing LEFT
 * - 5 (SW): Left       -> front, facing LEFT
 * - 6 (W):  Up-Left    -> back,  facing LEFT
 * - 7 (NW): Up         -> back,  neutral/last horizontal facing
 */
/**
 * Maps an engine rotated isometric Direction8 (0=N/Up-Right, 1=NE/Right, 2=E/Down-Right,
 * 3=SE/Down, 4=S/Down-Left, 5=SW/Left, 6=W/Up-Left, 7=NW/Up) to the Blender 8-direction
 * turntable index (0=Right, 1=Down-Right, 2=Down, 3=Down-Left, 4=Left, 5=Up-Left, 6=Up, 7=Up-Right).
 */
export function mapIsoDirection8ToBlenderDir(rotDir: Direction8): number {
  return ((rotDir + 7) % 8 + 8) % 8;
}

export function resolveActorSpriteOrientation(
  rotDir: Direction8,
  defaultFacing: 'left' | 'right' = 'right',
  fallbackMirrorX = false
): ActorSpriteOrientation {
  const view: 'front' | 'back' =
    rotDir === 0 || rotDir === 6 || rotDir === 7 ? 'back' : 'front';
  const isRight = rotDir === 0 || rotDir === 1 || rotDir === 2;
  const isLeft = rotDir === 4 || rotDir === 5 || rotDir === 6;
  const mirrorX = isLeft
    ? defaultFacing === 'right'
    : isRight
      ? defaultFacing === 'left'
      : fallbackMirrorX;
  return { view, mirrorX };
}

export interface Preload3DActorInput extends CustomActorLookup {
  tileX: number;
  tileY: number;
  isHostile?: boolean;
  isAlive?: boolean;
}

export interface Map3DPreloadPlan {
  /** Stage 1 (curtain blocking): idle + walk clips for player & map actors. */
  essential: Array<{ cacheKey: string; clip: SpriteSheet3DClipSpec }>;
  /** Stage 2 (idle/combat warmup): run + attack + hit + death for player & nearest hostiles (VRAM-capped). */
  combatWarmup: Array<{ cacheKey: string; clip: SpriteSheet3DClipSpec }>;
}

const STAGE1_ESSENTIAL_ROLES: readonly SpriteSheet3DClipRole[] = ['idle', 'walk'];
const STAGE2_COMBAT_ROLES: readonly SpriteSheet3DClipRole[] = [
  'idle_combat',
  'run',
  'attack',
  'attack_2',
  'attack_3',
  'hit',
  'death'
];

/**
 * Computes a deduplicated two-stage 3D sprite-sheet preload plan for the current map,
 * enforcing a strict mobile VRAM cap on background combat warm-up actors.
 */
export function selectMap3DPreloadClips(
  player: Preload3DActorInput,
  npcs: readonly Preload3DActorInput[],
  options?: { isMobilePerfProfile?: boolean; maxMobileHostiles?: number; maxDesktopHostiles?: number }
): Map3DPreloadPlan {
  const isMobile = Boolean(options?.isMobilePerfProfile);
  const maxHostiles = isMobile
    ? (options?.maxMobileHostiles ?? 4)
    : (options?.maxDesktopHostiles ?? 12);

  const essentialMap = new Map<string, SpriteSheet3DClipSpec>();
  const combatMap = new Map<string, SpriteSheet3DClipSpec>();

  const pushRoles = (
    actor: Preload3DActorInput,
    roles: readonly SpriteSheet3DClipRole[],
    dest: Map<string, SpriteSheet3DClipSpec>
  ): void => {
    const spec = resolveCustomActorSprite(actor);
    if (!spec?.spriteSheet3D) return;
    for (const role of roles) {
      const clip = spec.spriteSheet3D.clips[role];
      if (clip && !dest.has(clip.albedoUrl)) {
        dest.set(clip.albedoUrl, clip);
      }
    }
  };

  // Stage 1: player + all living NPCs on the map (idle + walk)
  pushRoles(player, STAGE1_ESSENTIAL_ROLES, essentialMap);
  for (const npc of npcs) {
    if (npc.isAlive === false) continue;
    pushRoles(npc, STAGE1_ESSENTIAL_ROLES, essentialMap);
  }

  // Stage 2: player + nearest living hostiles (capped for mobile VRAM safety)
  pushRoles(player, STAGE2_COMBAT_ROLES, combatMap);
  const nearestHostiles = npcs
    .filter((npc) => npc.isHostile && npc.isAlive !== false)
    .slice()
    .sort((a, b) => {
      const da = Math.abs(a.tileX - player.tileX) + Math.abs(a.tileY - player.tileY);
      const db = Math.abs(b.tileX - player.tileX) + Math.abs(b.tileY - player.tileY);
      return da - db;
    })
    .slice(0, maxHostiles);

  for (const hostile of nearestHostiles) {
    pushRoles(hostile, STAGE2_COMBAT_ROLES, combatMap);
  }

  // Never duplicate clips already in Stage 1
  for (const key of essentialMap.keys()) {
    combatMap.delete(key);
  }

  return {
    essential: Array.from(essentialMap.entries()).map(([cacheKey, clip]) => ({ cacheKey, clip })),
    combatWarmup: Array.from(combatMap.entries()).map(([cacheKey, clip]) => ({ cacheKey, clip }))
  };
}

import type { SpriteSheet3DActorSpec } from '../assets/customActorSpriteRegistry';

export type AmbientFaunaKind = 'rat' | 'chicken' | 'deer';
export type AmbientFaunaState = 'idle' | 'walk' | 'alert' | 'flee' | 'gone';

export interface AmbientFaunaPropLike {
  id: string;
  kind: string;
  x: number;
  y: number;
  sizeX?: number;
  sizeY?: number;
  blocksMovement?: boolean;
}

export interface AmbientFaunaTileLike {
  walkable?: boolean;
  z?: number;
  terrain?: string;
}

export interface AmbientFaunaMapLike {
  id?: string;
  name?: string;
  width: number;
  height: number;
  tiles: readonly (readonly AmbientFaunaTileLike[])[];
  props?: readonly AmbientFaunaPropLike[];
  spawnX?: number;
  spawnY?: number;
}

export interface AmbientFaunaEntity {
  id: string;
  kind: AmbientFaunaKind;
  x: number;
  y: number;
  z: number;
  homeX: number;
  homeY: number;
  vx: number;
  vy: number;
  dir3D: number;
  state: AmbientFaunaState;
  stateTimer: number;
  nextDecisionSec: number;
  scale: number;
  alpha: number;
}

const registeredFaunaSpecs: Partial<Record<AmbientFaunaKind, SpriteSheet3DActorSpec | null>> = {};

/**
 * Registers a Blender/Meshy 3D sprite pack for ambient ground fauna (`rat`, `chicken`, `deer`).
 */
export function registerAmbientFauna3DSpec(
  kind: AmbientFaunaKind,
  spec: SpriteSheet3DActorSpec | null
): void {
  registeredFaunaSpecs[kind] = spec;
}

export function getAmbientFauna3DSpec(kind: AmbientFaunaKind): SpriteSheet3DActorSpec | null {
  return registeredFaunaSpecs[kind] ?? null;
}

function deterministicHash(str: string, seed: number): number {
  let h = (seed ^ 0x811c9dc5) >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h / 0xffffffff;
}

export function velocityToDir8(vx: number, vy: number): number {
  // Iso grid velocity -> Direction8 index (0=N (0,-1), 2=E (+1,0), 4=S (0,+1), 6=W (-1,0))
  const angle = Math.atan2(vy, vx); // radians, 0 = +X
  const octant = Math.round((angle / (Math.PI * 2)) * 8);
  return (((octant + 2) % 8) + 8) % 8;
}

function isTileWalkable(map: AmbientFaunaMapLike, tx: number, ty: number): boolean {
  if (tx < 1 || ty < 1 || tx >= map.width - 1 || ty >= map.height - 1) return false;
  const tile = map.tiles[ty]?.[tx];
  if (!tile || tile.walkable === false) return false;
  if (map.props) {
    for (const p of map.props) {
      if (!p.blocksMovement) continue;
      const sx = p.sizeX ?? 1;
      const sy = p.sizeY ?? 1;
      if (tx >= p.x && tx < p.x + sx && ty >= p.y && ty < p.y + sy) {
        return false;
      }
    }
  }
  return true;
}

const VILLAGE_PROP_KINDS = new Set([
  'house',
  'cottage',
  'well',
  'haystack',
  'wood_fence',
  'cart',
  'wagon',
  'stall',
  'smithy',
  'tavern',
  'slavic_cottage',
  'slavic_well',
  'market_stall',
  'wattle_fence',
  'slavic_shrine',
  'watermill_wheel',
  'watchtower',
  'training_dummy',
  'smithy_anvil',
  'wooden_table'
]);

const FOREST_PROP_KINDS = new Set([
  'tree',
  'pine',
  'oak',
  'birch',
  'bush',
  'stump',
  'fallen_log',
  'pine_tree',
  'ancient_oak',
  'dead_tree',
  'berry_bush',
  'wildflower_patch',
  'tree_stump'
]);

/**
 * Deterministically spawns living ambient ground fauna matching the map biome:
 * - Dungeons/indoors (`!isOutdoor`): `rat` (`szczur_lochy`)
 * - Villages/settlements: `chicken` (`kura_wies`)
 * - Forests/trails: `deer` (`jelonek_las`)
 */
export function spawnAmbientFaunaForMap(
  map: AmbientFaunaMapLike,
  isOutdoor: boolean,
  mapSeed = 4242
): AmbientFaunaEntity[] {
  if (!map || map.width < 6 || map.height < 6) return [];
  const mapTagLower = `${map.id ?? ''} ${map.name ?? ''}`.toLowerCase();
  if (
    mapTagLower.includes('wir_') ||
    mapTagLower.includes('wir na łysej skale') ||
    mapTagLower.includes('rdzen') ||
    mapTagLower.includes('rdzenia')
  ) {
    return [];
  }

  const props = map.props ?? [];
  const blocked = new Set<string>();
  for (const p of props) {
    blocked.add(`${Math.floor(p.x)},${Math.floor(p.y)}`);
  }

  const spawnX = map.spawnX ?? map.width * 0.5;
  const spawnY = map.spawnY ?? map.height * 0.5;

  const villageAnchors = props.filter((p) => VILLAGE_PROP_KINDS.has(p.kind));
  const forestAnchors = props.filter((p) => FOREST_PROP_KINDS.has(p.kind));

  const entities: AmbientFaunaEntity[] = [];

  const tryAddNear = (
    kind: AmbientFaunaKind,
    anchors: readonly { x: number; y: number; id: string }[],
    maxCount: number,
    minDistFromPlayer: number,
    minSpacing: number
  ) => {
    const sorted = [...anchors]
      .map((a) => ({ a, score: deterministicHash(`${kind}:${a.id}:${a.x}:${a.y}`, mapSeed) }))
      .sort((u, v) => u.score - v.score);

    let added = 0;
    for (const { a, score } of sorted) {
      if (added >= maxCount) break;
      // Pick a walkable tile 1-2 tiles away from anchor
      const offsets = [
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
        [2, 0],
        [0, 2],
        [-2, 0],
        [0, -2]
      ];
      const startIdx = Math.floor(score * offsets.length);
      let placed = false;
      for (let k = 0; k < offsets.length; k++) {
        const [ox, oy] = offsets[(startIdx + k) % offsets.length];
        const tx = Math.floor(a.x) + ox;
        const ty = Math.floor(a.y) + oy;
        if (!isTileWalkable(map, tx, ty) || blocked.has(`${tx},${ty}`)) continue;
        const cx = tx + 0.5;
        const cy = ty + 0.5;
        if (Math.hypot(cx - spawnX, cy - spawnY) < minDistFromPlayer) continue;
        if (entities.some((e) => Math.hypot(e.x - cx, e.y - cy) < minSpacing)) continue;

        const h2 = deterministicHash(`${kind}:var:${tx}:${ty}`, mapSeed + 31);
        const tileZ = map.tiles[ty]?.[tx]?.z ?? 0;
        entities.push({
          id: `ambient_${kind}_${added}_${tx}_${ty}`,
          kind,
          x: cx,
          y: cy,
          z: tileZ,
          homeX: cx,
          homeY: cy,
          vx: 0,
          vy: 0,
          dir3D: Math.floor(h2 * 8) % 8,
          state: 'idle',
          stateTimer: h2 * 3.0,
          nextDecisionSec: 1.8 + h2 * 3.4,
          scale: 0.92 + ((h2 * 7.3) % 1) * 0.16,
          alpha: 1
        });
        added++;
        placed = true;
        break;
      }
      if (!placed) continue;
    }
  };

  if (!isOutdoor) {
    // Indoor/dungeon: spawn rats near props or walkable floor tiles
    const ratAnchors =
      props.length > 0
        ? props
        : Array.from({ length: 16 }, (_, idx) => ({
            id: `grid_${idx}`,
            x: 2 + ((idx * 5) % Math.max(2, map.width - 4)),
            y: 2 + ((idx * 3) % Math.max(2, map.height - 4))
          }));
    tryAddNear('rat', ratAnchors, 3, 4.5, 4.0);
  } else {
    if (villageAnchors.length >= 2) {
      tryAddNear('chicken', villageAnchors, 3, 3.2, 3.4);
    }
    if (forestAnchors.length >= 4 && villageAnchors.length < 8) {
      tryAddNear('deer', forestAnchors, 2, 6.5, 6.0);
    }
  }

  return entities;
}

/**
 * Advances ambient ground fauna AI: gentle idle/pecking/grazing, alert startled pose,
 * and player-proximity scatter/flee behavior.
 */
export interface AmbientFaunaSpookEvent {
  entity: AmbientFaunaEntity;
  kind: AmbientFaunaKind;
}

export interface AmbientFaunaEnvironment {
  timeOfDay?: 'swit' | 'dzien' | 'zmierzch' | 'noc';
  isStormy?: boolean;
}

const EMPTY_SPOOK_EVENTS: AmbientFaunaSpookEvent[] = [];

export function updateAmbientFauna(
  entities: AmbientFaunaEntity[],
  dtSec: number,
  playerX: number,
  playerY: number,
  playerStealth: boolean,
  map?: AmbientFaunaMapLike,
  env?: AmbientFaunaEnvironment
): AmbientFaunaSpookEvent[] {
  const dt = Math.min(0.1, Math.max(0, dtSec));
  const isNight = env?.timeOfDay === 'noc';
  const isStormy = Boolean(env?.isStormy);
  let spookEvents: AmbientFaunaSpookEvent[] | null = null;
  const pushSpook = (entity: AmbientFaunaEntity, kind: AmbientFaunaKind): void => {
    if (!spookEvents) spookEvents = [];
    spookEvents.push({ entity, kind });
  };

  const advanceFleeWithCollision = (e: AmbientFaunaEntity): void => {
    const nx = e.x + e.vx * dt;
    const ny = e.y + e.vy * dt;
    if (!map || isTileWalkable(map, Math.floor(nx), Math.floor(ny))) {
      e.x = nx;
      e.y = ny;
    } else if (isTileWalkable(map, Math.floor(nx), Math.floor(e.y))) {
      e.x = nx;
    } else if (isTileWalkable(map, Math.floor(e.x), Math.floor(ny))) {
      e.y = ny;
    } else {
      // Cornered against wall/water: fade out faster instead of clipping through terrain
      e.stateTimer += dt * 1.5;
    }
  };

  for (const e of entities) {
    if (e.state === 'gone') continue;
    e.stateTimer += dt;

    const dx = e.x - playerX;
    const dy = e.y - playerY;
    const dist = Math.hypot(dx, dy);

    if (e.kind === 'rat') {
      const baseSpookR = playerStealth ? 1.8 : 3.2;
      const spookR = isNight ? baseSpookR * 0.78 : baseSpookR;
      if (e.state !== 'flee' && dist <= spookR) {
        const len = Math.max(0.001, dist);
        const speed = 3.5;
        e.vx = (dx / len) * speed;
        e.vy = (dy / len) * speed;
        e.dir3D = velocityToDir8(e.vx, e.vy);
        e.state = 'flee';
        e.stateTimer = 0;
        pushSpook(e, 'rat');
      } else if (e.state === 'flee') {
        advanceFleeWithCollision(e);
        e.alpha = Math.max(0, Math.min(1, (2.4 - e.stateTimer) / 0.7));
        if (e.stateTimer >= 2.4) {
          e.state = 'gone';
        }
      } else if (isNight && e.state === 'walk') {
        const nx = e.x + e.vx * dt;
        const ny = e.y + e.vy * dt;
        const withinHome = Math.hypot(nx - e.homeX, ny - e.homeY) <= 2.2;
        if (withinHome && (!map || isTileWalkable(map, Math.floor(nx), Math.floor(ny)))) {
          e.x = nx;
          e.y = ny;
        } else {
          e.state = 'idle';
          e.stateTimer = 0;
        }
        if (e.stateTimer >= 1.1) {
          e.vx = 0;
          e.vy = 0;
          e.state = 'idle';
          e.stateTimer = 0;
          e.nextDecisionSec = 1.6 + ((e.x * 11.3 + e.y * 5.7) % 2.4);
        }
      } else if (isNight && e.state === 'idle' && e.stateTimer >= e.nextDecisionSec) {
        const ang = ((e.homeX * 7.1 + e.homeY * 4.3 + e.stateTimer * 2.1) % 1) * Math.PI * 2;
        const speed = 1.15;
        e.vx = Math.cos(ang) * speed;
        e.vy = Math.sin(ang) * speed;
        e.dir3D = velocityToDir8(e.vx, e.vy);
        e.state = 'walk';
        e.stateTimer = 0;
      }
    } else if (e.kind === 'chicken') {
      const spookR = playerStealth ? 1.2 : 2.3;
      if (e.state !== 'flee' && dist <= spookR) {
        const len = Math.max(0.001, dist);
        const speed = 2.8;
        e.vx = (dx / len) * speed;
        e.vy = (dy / len) * speed;
        e.dir3D = velocityToDir8(e.vx, e.vy);
        e.state = 'flee';
        e.stateTimer = 0;
        pushSpook(e, 'chicken');
      } else if (e.state === 'flee') {
        const nx = e.x + e.vx * dt;
        const ny = e.y + e.vy * dt;
        if (!map || isTileWalkable(map, Math.floor(nx), Math.floor(ny))) {
          e.x = nx;
          e.y = ny;
        }
        if (e.stateTimer >= 1.25) {
          e.vx = 0;
          e.vy = 0;
          e.state = 'idle';
          e.stateTimer = 0;
          e.nextDecisionSec = 2.2;
        }
      } else if (e.state === 'walk') {
        if (isNight || isStormy) {
          e.vx = 0;
          e.vy = 0;
          e.state = 'idle';
          e.stateTimer = 0;
        } else {
          const nx = e.x + e.vx * dt;
          const ny = e.y + e.vy * dt;
          const withinHome = Math.hypot(nx - e.homeX, ny - e.homeY) <= 2.4;
          if (withinHome && (!map || isTileWalkable(map, Math.floor(nx), Math.floor(ny)))) {
            e.x = nx;
            e.y = ny;
          } else {
            e.state = 'idle';
            e.stateTimer = 0;
          }
          if (e.stateTimer >= 1.5) {
            e.vx = 0;
            e.vy = 0;
            e.state = 'idle';
            e.stateTimer = 0;
            e.nextDecisionSec = 2.0 + ((e.x * 13.7 + e.y * 7.1) % 3.0);
          }
        }
      } else if (!isNight && !isStormy && e.state === 'idle' && e.stateTimer >= e.nextDecisionSec) {
        // Gentle strut around home yard (daytime & calm weather only)
        const ang = ((e.homeX * 5.3 + e.homeY * 3.1 + e.stateTimer * 1.7) % 1) * Math.PI * 2;
        const speed = 0.78;
        e.vx = Math.cos(ang) * speed;
        e.vy = Math.sin(ang) * speed;
        e.dir3D = velocityToDir8(e.vx, e.vy);
        e.state = 'walk';
        e.stateTimer = 0;
      }
    } else if (e.kind === 'deer') {
      const alertR = (playerStealth ? 3.8 : 6.4) * (isStormy ? 1.25 : 1.0);
      const fleeR = (playerStealth ? 2.4 : 4.2) * (isStormy ? 1.35 : 1.0);
      if (e.state !== 'flee' && dist <= fleeR) {
        const len = Math.max(0.001, dist);
        const speed = 4.3;
        e.vx = (dx / len) * speed;
        e.vy = (dy / len) * speed;
        e.dir3D = velocityToDir8(e.vx, e.vy);
        e.state = 'flee';
        e.stateTimer = 0;
        pushSpook(e, 'deer');
      } else if (e.state === 'idle' && dist <= alertR) {
        e.state = 'alert';
        e.stateTimer = 0;
        e.dir3D = velocityToDir8(-dx, -dy);
      } else if (e.state === 'alert' && dist > alertR + 1.2) {
        e.state = 'idle';
        e.stateTimer = 0;
      } else if (e.state === 'flee') {
        advanceFleeWithCollision(e);
        e.alpha = Math.max(0, Math.min(1, (3.2 - e.stateTimer) / 0.9));
        if (e.stateTimer >= 3.2) {
          e.state = 'gone';
        }
      }
    }

    if (map) {
      const tx = Math.max(0, Math.min(map.width - 1, Math.floor(e.x)));
      const ty = Math.max(0, Math.min(map.height - 1, Math.floor(e.y)));
      e.z = map.tiles[ty]?.[tx]?.z ?? e.z;
    }
  }

  return spookEvents ?? EMPTY_SPOOK_EVENTS;
}

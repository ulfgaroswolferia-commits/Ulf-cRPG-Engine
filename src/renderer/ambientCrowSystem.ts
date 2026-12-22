import type { SpriteSheet3DActorSpec } from '../assets/customActorSpriteRegistry';

export type PerchedCrowState = 'perched' | 'takeoff' | 'flying' | 'gone';

export interface CrowPerchPropLike {
  id: string;
  kind: string;
  x: number;
  y: number;
  heightZ?: number;
  interactive?: boolean;
}

export interface PerchedCrow {
  id: string;
  propId: string;
  x: number;
  y: number;
  z: number;
  baseZ: number;
  perchOffsetPx: number;
  vx: number;
  vy: number;
  vz: number;
  facing: 1 | -1;
  dir3D: number;
  state: PerchedCrowState;
  stateTimer: number;
  idleLookTimer: number;
  headTurn: number;
  wingPhase: number;
  scale: number;
}

export interface CrowSpookEvent {
  type: 'spooked';
  crow: PerchedCrow;
}

/**
 * Prop kinds that ambient crows naturally perch on.
 * Excludes interactive story `perched_crow` props (e.g. `ruiny_kruk`) so story clicks stay intact.
 */
const PERCH_PROP_HEIGHT_PX: Record<string, number> = {
  perched_crow: 22,
  wood_fence: 24,
  wattle_fence: 26,
  graveyard_fence: 30,
  signpost: 42,
  travel_signpost: 44,
  broken_pillar: 36,
  pillar: 48,
  slavic_well: 38,
  dead_tree: 52,
  fallen_log: 18,
  school_banner: 50,
  watchtower: 62
};

const PRIORITY_PERCH_KINDS = new Set([
  'perched_crow',
  'wattle_fence',
  'wood_fence',
  'graveyard_fence',
  'travel_signpost',
  'signpost'
]);

export const CROW_SPOOK_RADIUS_NORMAL = 3.1;
export const CROW_SPOOK_RADIUS_STEALTH = 1.65;
export const CROW_TAKEOFF_DURATION_SEC = 0.42;
export const CROW_FLIGHT_MAX_SEC = 4.6;

let registeredCrow3DSpec: SpriteSheet3DActorSpec | null = null;

/**
 * Registers the future Blender/Meshy 3D sprite pack (`kruk_ostrze`) for ambient perched crows.
 * When present (clips: `idle` = Idle_Perch, `attack` = Takeoff, `run` = Fly_Away),
 * the renderer automatically switches from the procedural silhouette to the 8-dir 3D sprite sheet.
 */
export function registerAmbientCrow3DSpec(spec: SpriteSheet3DActorSpec | null): void {
  registeredCrow3DSpec = spec;
}

export function getAmbientCrow3DSpec(): SpriteSheet3DActorSpec | null {
  return registeredCrow3DSpec;
}

function deterministicHash(str: string, seed: number): number {
  let h = (seed ^ 0x811c9dc5) >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h / 0xffffffff;
}

/**
 * Deterministically places 2-5 perched crows on outdoor fences/signposts/pillars,
 * spaced apart so they look organic and never clump on adjacent tiles.
 */
export function spawnPerchedCrowsForMap(
  props: readonly CrowPerchPropLike[],
  isOutdoor: boolean,
  mapSeed = 1337,
  maxCrows = 5
): PerchedCrow[] {
  if (!isOutdoor || props.length === 0 || maxCrows <= 0) return [];

  const candidates = props
    .filter((p) => {
      if (!(p.kind in PERCH_PROP_HEIGHT_PX)) return false;
      // Preserve interactive story perched_crow props (e.g. ruiny_kruk); allow signposts even when interactive
      if (p.kind === 'perched_crow' && p.interactive) return false;
      return true;
    })
    .map((p) => ({
      prop: p,
      priority: p.kind === 'perched_crow' ? 0 : PRIORITY_PERCH_KINDS.has(p.kind) ? 1 : 2,
      score: deterministicHash(`${p.id}:${p.x}:${p.y}`, mapSeed)
    }))
    .sort((a, b) => a.priority - b.priority || a.score - b.score);

  const crows: PerchedCrow[] = [];
  const minSpacingSq = 3.5 * 3.5;

  for (const { prop, priority, score } of candidates) {
    if (crows.length >= maxCrows) break;
    // Always keep explicit perched_crow markers; skip ~28% of secondary perches so placement feels organic
    if (priority > 0 && score > 0.72 && crows.length >= 2) continue;

    const tooClose = crows.some((c) => {
      const dx = c.x - (prop.x + 0.5);
      const dy = c.y - (prop.y + 0.5);
      return dx * dx + dy * dy < minSpacingSq;
    });
    if (tooClose) continue;

    const h2 = deterministicHash(`${prop.id}:var`, mapSeed + 17);
    const jitterX = (h2 - 0.5) * 0.24;
    const jitterY = (((h2 * 13.7) % 1) - 0.5) * 0.24;
    const facing: 1 | -1 = h2 < 0.5 ? 1 : -1;
    const dir3D = facing === 1 ? 1 : 5;

    crows.push({
      id: `ambient_crow_${prop.id}`,
      propId: prop.id,
      x: prop.x + 0.5 + jitterX,
      y: prop.y + 0.5 + jitterY,
      z: prop.heightZ ?? 0,
      baseZ: prop.heightZ ?? 0,
      perchOffsetPx: PERCH_PROP_HEIGHT_PX[prop.kind] ?? 24,
      vx: 0,
      vy: 0,
      vz: 0,
      facing,
      dir3D,
      state: 'perched',
      stateTimer: 0,
      idleLookTimer: 1.5 + h2 * 4.5,
      headTurn: 0,
      wingPhase: h2 * Math.PI * 2,
      scale: 0.9 + (h2 * 0.22)
    });
  }

  return crows;
}

function vectorToDir3D(vx: number, vy: number): number {
  const angle = Math.atan2(vy, vx);
  const octant = (((Math.round(angle / (Math.PI / 4)) + 2) % 8) + 8) % 8;
  return octant;
}

/**
 * Advances all perched/flying ambient crows and spooks any crow the player approaches.
 * Returns spook events so the caller can trigger audio (caw + wing flap) and feather particles.
 */
export function updatePerchedCrows(
  crows: PerchedCrow[],
  playerX: number,
  playerY: number,
  isStealth: boolean,
  dt: number,
  mapWidth: number,
  mapHeight: number,
  reducedMotion = false
): CrowSpookEvent[] {
  const events: CrowSpookEvent[] = [];
  if (dt <= 0 || crows.length === 0) return events;

  const spookRadius = isStealth ? CROW_SPOOK_RADIUS_STEALTH : CROW_SPOOK_RADIUS_NORMAL;
  const spookRadiusSq = spookRadius * spookRadius;

  for (let i = crows.length - 1; i >= 0; i--) {
    const c = crows[i];
    c.stateTimer += dt;

    if (c.state === 'perched') {
      if (!reducedMotion) {
        c.idleLookTimer -= dt;
        if (c.idleLookTimer <= 0) {
          c.idleLookTimer = 2.4 + Math.random() * 4.2;
          c.headTurn = (Math.random() - 0.5) * 2;
          if (Math.random() < 0.35) {
            c.facing = c.facing === 1 ? -1 : 1;
            c.dir3D = c.facing === 1 ? 1 : 5;
          }
        }
      }

      const dx = c.x - playerX;
      const dy = c.y - playerY;
      const distSq = dx * dx + dy * dy;
      if (distSq <= spookRadiusSq) {
        const dist = Math.max(0.05, Math.sqrt(distSq));
        const baseAngle = Math.atan2(dy / dist, dx / dist);
        const spread = (Math.random() - 0.5) * 0.85;
        const fleeAngle = baseAngle + spread;
        const speed = 3.2 + Math.random() * 1.1;

        c.state = 'takeoff';
        c.stateTimer = 0;
        c.vx = Math.cos(fleeAngle) * speed;
        c.vy = Math.sin(fleeAngle) * speed;
        c.vz = 3.6 + Math.random() * 0.8;
        c.facing = c.vx >= 0 ? 1 : -1;
        c.dir3D = vectorToDir3D(c.vx, c.vy);
        c.wingPhase = 0;
        events.push({ type: 'spooked', crow: c });
      }
      continue;
    }

    if (c.state === 'takeoff') {
      c.x += c.vx * 0.65 * dt;
      c.y += c.vy * 0.65 * dt;
      c.z += c.vz * dt;
      c.perchOffsetPx = Math.max(0, c.perchOffsetPx - 58 * dt);
      c.wingPhase += 22 * dt;
      if (c.stateTimer >= CROW_TAKEOFF_DURATION_SEC) {
        c.state = 'flying';
        c.stateTimer = 0;
        c.vz = 1.65;
      }
      continue;
    }

    if (c.state === 'flying') {
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.z += c.vz * dt;
      // Smoothly level out climb after reaching tree-top altitude
      c.vz = Math.max(0.25, c.vz - 0.45 * dt);
      c.wingPhase += 14.5 * dt;

      if (
        c.stateTimer >= CROW_FLIGHT_MAX_SEC ||
        c.x < -3 ||
        c.x > mapWidth + 3 ||
        c.y < -3 ||
        c.y > mapHeight + 3
      ) {
        c.state = 'gone';
        crows.splice(i, 1);
      }
    }
  }

  return events;
}

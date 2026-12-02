import type { Direction8 } from '../core/mapRotation';

export interface CustomActorLookup {
  id: string;
  name?: string;
  title?: string;
  isPlayer?: boolean;
  mainHand?: string;
}

export interface CustomActorSpriteSpec {
  id?: string;
  idPrefix?: string;
  matcher?: (actor: CustomActorLookup) => boolean;
  /** Front 3/4 view sprite URL (used for S, SE, SW, E, W). */
  frontUrl: string;
  /** Optional back 3/4 view sprite URL (used for N, NE, NW). Falls back to frontUrl if omitted. */
  backUrl?: string;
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
}

export function clearCustomActorSprites(): void {
  customActorSpriteRegistry.length = 0;
}

export function resolveCustomActorSprite(actor: CustomActorLookup): CustomActorSpriteSpec | null {
  const byId = customActorSpriteRegistry.find((s) => s.id && s.id === actor.id);
  if (byId) return byId;

  const byPrefix = customActorSpriteRegistry.find(
    (s) => s.idPrefix && actor.id.startsWith(s.idPrefix)
  );
  if (byPrefix) return byPrefix;

  const byMatcher = customActorSpriteRegistry.find((s) => s.matcher && s.matcher(actor));
  if (byMatcher) return byMatcher;

  return null;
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

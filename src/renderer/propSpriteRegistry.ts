import type { PropKind, WorldPropEntity } from '../core/worldMap';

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

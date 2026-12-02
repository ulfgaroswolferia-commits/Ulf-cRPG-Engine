import type { ActorMotionArchetype } from './sceneMotion';

export const ARTICULATED_FRAME_COUNT = 12;
export const IDLE_ALIVE_FRAME_COUNT = 4;

export interface ArticulatedActorRgbaAtlas {
  walkFrames: Uint8ClampedArray[];
  idleFrames: Uint8ClampedArray[];
  attackWindup: Uint8ClampedArray;
  attackStrike: Uint8ClampedArray;
  attackFollowThrough: Uint8ClampedArray;
  hitRecoil: Uint8ClampedArray;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Premultiplied-alpha bilinear sampler returning [r, g, b, a(0..1)].
 */
function samplePremult(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  sx: number,
  sy: number
): [number, number, number, number] {
  if (sx < -0.5 || sy < -0.5 || sx > w - 0.5 || sy > h - 0.5) {
    return [0, 0, 0, 0];
  }
  const x0 = Math.max(0, Math.min(w - 1, Math.floor(sx)));
  const y0 = Math.max(0, Math.min(h - 1, Math.floor(sy)));
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const fx = clamp01(sx - x0);
  const fy = clamp01(sy - y0);

  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;

  const i00 = (y0 * w + x0) * 4;
  const i10 = (y0 * w + x1) * 4;
  const i01 = (y1 * w + x0) * 4;
  const i11 = (y1 * w + x1) * 4;

  const a00 = src[i00 + 3] / 255;
  const a10 = src[i10 + 3] / 255;
  const a01 = src[i01 + 3] / 255;
  const a11 = src[i11 + 3] / 255;

  const a = a00 * w00 + a10 * w10 + a01 * w01 + a11 * w11;
  if (a < 0.015) return [0, 0, 0, 0];

  const pr =
    src[i00] * a00 * w00 +
    src[i10] * a10 * w10 +
    src[i01] * a01 * w01 +
    src[i11] * a11 * w11;
  const pg =
    src[i00 + 1] * a00 * w00 +
    src[i10 + 1] * a10 * w10 +
    src[i01 + 1] * a01 * w01 +
    src[i11 + 1] * a11 * w11;
  const pb =
    src[i00 + 2] * a00 * w00 +
    src[i10 + 2] * a10 * w10 +
    src[i01 + 2] * a01 * w01 +
    src[i11 + 2] * a11 * w11;

  return [pr / a, pg / a, pb / a, a];
}

/**
 * Alpha-over composites a layer onto `dst` with rotation around (pivotX, pivotY),
 * translation (dx, dy), and optional brightness multiplier (e.g. 0.86 for far-side depth shading).
 */
function blitRotatedLayer(
  dst: Uint8ClampedArray,
  layer: Uint8ClampedArray,
  w: number,
  h: number,
  pivotX: number,
  pivotY: number,
  angleRad: number,
  dx: number,
  dy: number,
  shade = 1.0
): void {
  const cosA = Math.cos(-angleRad);
  const sinA = Math.sin(-angleRad);

  for (let y = 0; y < h; y++) {
    const ry = y - dy - pivotY;
    for (let x = 0; x < w; x++) {
      const rx = x - dx - pivotX;
      const sx = rx * cosA - ry * sinA + pivotX;
      const sy = rx * sinA + ry * cosA + pivotY;
      const [sr, sg, sb, sa] = samplePremult(layer, w, h, sx, sy);
      if (sa < 0.015) continue;

      const idx = (y * w + x) * 4;
      const da = dst[idx + 3] / 255;
      const outA = sa + da * (1 - sa);
      if (outA < 0.001) continue;

      const rr = Math.min(255, sr * shade);
      const rg = Math.min(255, sg * shade);
      const rb = Math.min(255, sb * shade);

      dst[idx] = Math.round((rr * sa + dst[idx] * da * (1 - sa)) / outA);
      dst[idx + 1] = Math.round((rg * sa + dst[idx + 1] * da * (1 - sa)) / outA);
      dst[idx + 2] = Math.round((rb * sa + dst[idx + 2] * da * (1 - sa)) / outA);
      dst[idx + 3] = Math.min(255, Math.round(outA * 255));
    }
  }
}

/**
 * Alpha-over composites a leg layer with rigid hip/shoulder rotation around (pivotX, pivotY)
 * PLUS a smooth C1 knee/hock bend-warp below `kneeY` so paws tuck organically during lift
 * with zero hard-cut joint seam.
 */
function blitBentLegLayer(
  dst: Uint8ClampedArray,
  layer: Uint8ClampedArray,
  w: number,
  h: number,
  pivotX: number,
  pivotY: number,
  hipAngleRad: number,
  kneeY: number,
  bendSpanPx: number,
  kneeBendRad: number,
  dx: number,
  dy: number,
  shade = 1.0
): void {
  if (Math.abs(kneeBendRad) < 0.004) {
    blitRotatedLayer(dst, layer, w, h, pivotX, pivotY, hipAngleRad, dx, dy, shade);
    return;
  }
  const cosH = Math.cos(-hipAngleRad);
  const sinH = Math.sin(-hipAngleRad);
  const kneeEdge0 = kneeY - bendSpanPx * 0.45;
  const kneeEdge1 = kneeY + bendSpanPx * 0.65;

  for (let y = 0; y < h; y++) {
    const ry = y - dy - pivotY;
    for (let x = 0; x < w; x++) {
      const rx = x - dx - pivotX;
      // Inverse rigid hip rotation into leg-local space
      const lx = rx * cosH - ry * sinH + pivotX;
      const ly = rx * sinH + ry * cosH + pivotY;

      let sx = lx;
      let sy = ly;
      if (ly > kneeEdge0) {
        const bendT = smoothstep(kneeEdge0, kneeEdge1, ly);
        const bAngle = -kneeBendRad * bendT;
        const cosB = Math.cos(bAngle);
        const sinB = Math.sin(bAngle);
        const kx = lx - pivotX;
        const ky = ly - kneeY;
        sx = kx * cosB - ky * sinB + pivotX;
        sy = kx * sinB + ky * cosB + kneeY;
      }

      const [sr, sg, sb, sa] = samplePremult(layer, w, h, sx, sy);
      if (sa < 0.015) continue;

      const idx = (y * w + x) * 4;
      const da = dst[idx + 3] / 255;
      const outA = sa + da * (1 - sa);
      if (outA < 0.001) continue;

      const rr = Math.min(255, sr * shade);
      const rg = Math.min(255, sg * shade);
      const rb = Math.min(255, sb * shade);

      dst[idx] = Math.round((rr * sa + dst[idx] * da * (1 - sa)) / outA);
      dst[idx + 1] = Math.round((rg * sa + dst[idx + 1] * da * (1 - sa)) / outA);
      dst[idx + 2] = Math.round((rb * sa + dst[idx + 2] * da * (1 - sa)) / outA);
      dst[idx + 3] = Math.min(255, Math.round(outA * 255));
    }
  }
}

interface SilhouetteBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  bw: number;
  bh: number;
}

function computeSilhouetteBounds(
  rgba: Uint8ClampedArray,
  w: number,
  h: number
): SilhouetteBounds {
  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (rgba[(y * w + x) * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) {
    return { minX: 0, maxX: w - 1, minY: 0, maxY: h - 1, bw: w, bh: h };
  }
  return { minX, maxX, minY, maxY, bw: maxX - minX, bh: maxY - minY };
}

interface LegCluster {
  minX: number;
  maxX: number;
  centerX: number;
}

/**
 * Scans the lower leg band of a creature silhouette to locate distinct vertical leg columns.
 */
function detectLegClusters(
  rgba: Uint8ClampedArray,
  w: number,
  bounds: SilhouetteBounds,
  bandTopNorm: number,
  bandBotNorm: number
): LegCluster[] {
  const y0 = Math.max(0, Math.floor(bounds.minY + bounds.bh * bandTopNorm));
  const y1 = Math.min(Math.floor(rgba.length / (4 * w)) - 1, Math.ceil(bounds.minY + bounds.bh * bandBotNorm));
  const colCounts = new Int32Array(w);
  let maxCol = 0;
  for (let x = bounds.minX; x <= bounds.maxX; x++) {
    let cnt = 0;
    for (let y = y0; y <= y1; y++) {
      if (rgba[(y * w + x) * 4 + 3] > 40) cnt++;
    }
    colCounts[x] = cnt;
    if (cnt > maxCol) maxCol = cnt;
  }

  const threshold = Math.max(2, Math.floor(maxCol * 0.16));
  const clusters: LegCluster[] = [];
  let inCluster = false;
  let cStart = 0;
  for (let x = bounds.minX; x <= bounds.maxX + 1; x++) {
    const active = x <= bounds.maxX && colCounts[x] >= threshold;
    if (active && !inCluster) {
      inCluster = true;
      cStart = x;
    } else if (!active && inCluster) {
      inCluster = false;
      const cEnd = x - 1;
      if (cEnd - cStart >= 2) {
        clusters.push({ minX: cStart, maxX: cEnd, centerX: (cStart + cEnd) * 0.5 });
      }
    }
  }
  return clusters;
}

/**
 * Extracts a masked RGBA sub-layer from `src` using a per-pixel alpha weight callback (0..1).
 */
function extractMaskedLayer(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  weightFn: (x: number, y: number) => number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const a = src[idx + 3];
      if (a < 8) continue;
      const wt = clamp01(weightFn(x, y));
      if (wt <= 0.01) continue;
      out[idx] = src[idx];
      out[idx + 1] = src[idx + 1];
      out[idx + 2] = src[idx + 2];
      out[idx + 3] = Math.round(a * wt);
    }
  }
  return out;
}

interface CutoutLegSpec {
  layer: Uint8ClampedArray;
  pivotX: number;
  pivotY: number;
  kneeY: number;
  phaseOffset: number;
  isFar: boolean;
  isFront: boolean;
}

/**
 * Builds a multi-layer cut-out skeletal animation (12 smooth frames) for quadrupeds (wolf, hound, boar):
 * - Separates torso, tail, independent head/neck, and independent front/hind near & far legs
 * - Applies true diagonal quadrupedal gallop/trot phase offsets with smooth knee/hock bend-warp
 * - Draws far-side legs behind the torso with subtle depth shading (0.84-0.85) and near-side legs in front
 */
function synthesizeQuadrupedCutoutAtlas(
  srcRgba: Uint8ClampedArray,
  w: number,
  h: number,
  bounds: SilhouetteBounds
): ArticulatedActorRgbaAtlas {
  const frame0 = new Uint8ClampedArray(srcRgba);
  const legCutY = bounds.minY + bounds.bh * 0.60;
  const socketOverlapPx = Math.max(4, bounds.bh * 0.085);
  const legSpanPx = Math.max(10, bounds.maxY - legCutY);
  const kneeY = legCutY + legSpanPx * 0.44;
  const bendSpanPx = Math.max(5, legSpanPx * 0.42);
  const tailCutX = bounds.minX + bounds.bw * 0.24;
  const tailBotY = bounds.minY + bounds.bh * 0.66;
  // Independent head/neck zone on the right (facing right by default on both _front and _back)
  const headCutX = bounds.minX + bounds.bw * 0.65;
  const headBotY = bounds.minY + bounds.bh * 0.64;
  // Protect low-hanging snouts/tusks (e.g. boar) on the far right from being grabbed by front leg mask
  const snoutProtectX = bounds.minX + bounds.bw * 0.82;
  const snoutProtectY = bounds.minY + bounds.bh * 0.78;

  // Detect distinct leg columns in the lower silhouette
  const rawClusters = detectLegClusters(srcRgba, w, bounds, 0.64, 0.94);

  // Split into hind half (left) and front half (right) relative to silhouette center
  const midX = bounds.minX + bounds.bw * 0.5;
  let hindClusters = rawClusters.filter((c) => c.centerX < midX);
  let frontClusters = rawClusters.filter((c) => c.centerX >= midX);

  // Fallback synthetic split if legs overlapped into a single wide blob
  if (hindClusters.length === 0) {
    hindClusters = [
      { minX: bounds.minX, maxX: midX - 1, centerX: bounds.minX + bounds.bw * 0.28 }
    ];
  }
  if (frontClusters.length === 0) {
    frontClusters = [
      { minX: midX, maxX: bounds.maxX, centerX: bounds.minX + bounds.bw * 0.72 }
    ];
  }

  // Ensure each pair has both a near and a far leg (if 1 cluster found, create an offset far-side leg twin)
  const buildPair = (
    clusters: LegCluster[],
    isFront: boolean
  ): CutoutLegSpec[] => {
    const specs: CutoutLegSpec[] = [];
    const pivotY = legCutY - socketOverlapPx * 0.25;

    if (clusters.length >= 2) {
      // Take the two most prominent clusters in this half
      const sorted = [...clusters].sort((a, b) => a.centerX - b.centerX);
      const leftC = sorted[0];
      const rightC = sorted[sorted.length - 1];
      const splitX = (leftC.maxX + rightC.minX) * 0.5;

      const makeLeg = (c: LegCluster, minBound: number, maxBound: number, isFar: boolean, phaseOffset: number) => {
        const layer = extractMaskedLayer(srcRgba, w, h, (x, y) => {
          if (y < legCutY - socketOverlapPx) return 0;
          if (isFront && x > snoutProtectX && y < snoutProtectY) return 0;
          const vy = smoothstep(legCutY - socketOverlapPx, legCutY + socketOverlapPx * 0.5, y);
          const hx =
            smoothstep(minBound - 2, minBound + 2, x) *
            (1 - smoothstep(maxBound - 2, maxBound + 2, x));
          return vy * hx;
        });
        return { layer, pivotX: c.centerX, pivotY, kneeY, phaseOffset, isFar, isFront };
      };

      // In 3/4 view facing right: front-rightmost is far front leg, front-leftmost is near front leg
      if (isFront) {
        specs.push(makeLeg(rightC, splitX, bounds.maxX + 4, true, Math.PI * 0.78));
        specs.push(makeLeg(leftC, midX - 3, splitX, false, 0));
      } else {
        specs.push(makeLeg(rightC, splitX, midX + 3, true, Math.PI * 1.78));
        specs.push(makeLeg(leftC, bounds.minX - 4, splitX, false, Math.PI));
      }
    } else {
      // Single cluster in this half:
      // - If wide (>= 14% of silhouette width), it already contains both legs side-by-side -> split cleanly down center!
      // - Only if truly narrow (< 14% width, single overlapped leg column) create an offset far-side twin.
      const c = clusters[0];
      const clusterW = c.maxX - c.minX;
      const minB = isFront ? midX - 2 : bounds.minX - 4;
      const maxB = isFront ? snoutProtectX : midX + 2;

      if (clusterW >= bounds.bw * 0.14) {
        const splitX = c.centerX;
        const leftLayer = extractMaskedLayer(srcRgba, w, h, (x, y) => {
          if (y < legCutY - socketOverlapPx) return 0;
          if (isFront && x > snoutProtectX && y < snoutProtectY) return 0;
          const vy = smoothstep(legCutY - socketOverlapPx, legCutY + socketOverlapPx * 0.5, y);
          const hx =
            smoothstep(minB - 2, minB + 2, x) *
            (1 - smoothstep(splitX - 2, splitX + 2, x));
          return vy * hx;
        });
        const rightLayer = extractMaskedLayer(srcRgba, w, h, (x, y) => {
          if (y < legCutY - socketOverlapPx) return 0;
          if (isFront && x > snoutProtectX && y < snoutProtectY) return 0;
          const vy = smoothstep(legCutY - socketOverlapPx, legCutY + socketOverlapPx * 0.5, y);
          const hx =
            smoothstep(splitX - 2, splitX + 2, x) *
            (1 - smoothstep(maxB - 2, maxB + 2, x));
          return vy * hx;
        });
        const leftPivotX = (c.minX + splitX) * 0.5;
        const rightPivotX = (splitX + c.maxX) * 0.5;
        specs.push({
          layer: rightLayer,
          pivotX: rightPivotX,
          pivotY,
          kneeY,
          phaseOffset: isFront ? Math.PI * 0.78 : Math.PI * 1.78,
          isFar: true,
          isFront
        });
        specs.push({
          layer: leftLayer,
          pivotX: leftPivotX,
          pivotY,
          kneeY,
          phaseOffset: isFront ? 0 : Math.PI,
          isFar: false,
          isFront
        });
      } else {
        const layer = extractMaskedLayer(srcRgba, w, h, (x, y) => {
          if (y < legCutY - socketOverlapPx) return 0;
          if (isFront && x > snoutProtectX && y < snoutProtectY) return 0;
          const vy = smoothstep(legCutY - socketOverlapPx, legCutY + socketOverlapPx * 0.5, y);
          const hx =
            smoothstep(minB - 2, minB + 2, x) *
            (1 - smoothstep(maxB - 2, maxB + 2, x));
          return vy * hx;
        });
        specs.push({
          layer,
          pivotX: c.centerX + (isFront ? 3 : 2),
          pivotY,
          kneeY,
          phaseOffset: isFront ? Math.PI * 0.78 : Math.PI * 1.78,
          isFar: true,
          isFront
        });
        specs.push({
          layer,
          pivotX: c.centerX,
          pivotY,
          kneeY,
          phaseOffset: isFront ? 0 : Math.PI,
          isFar: false,
          isFront
        });
      }
    }
    return specs;
  };

  const allLegs = [
    ...buildPair(hindClusters, false),
    ...buildPair(frontClusters, true)
  ];
  const farLegs = allLegs.filter((l) => l.isFar);
  const nearLegs = allLegs.filter((l) => !l.isFar);

  // Extract tail layer (far left upper-mid region)
  const tailLayer = extractMaskedLayer(srcRgba, w, h, (x, y) => {
    if (x > tailCutX + 5 || y > tailBotY + 5) return 0;
    const hx = 1 - smoothstep(tailCutX - 4, tailCutX + 4, x);
    const vy = 1 - smoothstep(tailBotY - 5, tailBotY + 4, y);
    return hx * vy;
  });

  // Extract independent head/neck layer (far right upper region + protected low snout/tusks)
  const headMaskWeight = (x: number, y: number): number => {
    if (x < headCutX - 5) return 0;
    const hx = smoothstep(headCutX - 4, headCutX + 5, x);
    if (x > snoutProtectX && y < snoutProtectY) return hx;
    const vy = 1 - smoothstep(headBotY - 5, headBotY + 5, y);
    return hx * vy;
  };
  const headLayer = extractMaskedLayer(srcRgba, w, h, headMaskWeight);

  // Extract torso layer (everything above legCutY minus tail & head, softly feathered downward)
  const torsoLayer = extractMaskedLayer(srcRgba, w, h, (x, y) => {
    const legCutMask =
      x > snoutProtectX && y < snoutProtectY
        ? 1
        : 1 - smoothstep(legCutY - 2, legCutY + socketOverlapPx * 0.85, y);
    const tailCutMask =
      x < tailCutX && y < tailBotY
        ? smoothstep(tailCutX - 5, tailCutX + 2, x)
        : 1;
    const headCutMask = 1 - headMaskWeight(x, y) * 0.92;
    return legCutMask * tailCutMask * headCutMask;
  });

  const torsoPivotX = bounds.minX + bounds.bw * 0.52;
  const torsoPivotY = bounds.minY + bounds.bh * 0.44;
  const tailPivotX = tailCutX;
  const tailPivotY = bounds.minY + bounds.bh * 0.42;
  const headPivotX = headCutX + 2;
  const headPivotY = bounds.minY + bounds.bh * 0.38;

  const composeQuadrupedPose = (opts: {
    torsoDy: number;
    torsoDx?: number;
    torsoPitch: number;
    tailAngle: number;
    headAngle?: number;
    headDx?: number;
    headDy?: number;
    farLegAngle: (leg: CutoutLegSpec) => number;
    farLegLift: (leg: CutoutLegSpec) => number;
    farLegBend?: (leg: CutoutLegSpec) => number;
    nearLegAngle: (leg: CutoutLegSpec) => number;
    nearLegLift: (leg: CutoutLegSpec) => number;
    nearLegBend?: (leg: CutoutLegSpec) => number;
  }): Uint8ClampedArray => {
    const canvas = new Uint8ClampedArray(w * h * 4);
    const tdx = opts.torsoDx ?? 0;
    const pitchCos = Math.cos(opts.torsoPitch);
    const pitchSin = Math.sin(opts.torsoPitch);
    const socketOffset = (px: number, py: number): { dx: number; dy: number } => {
      const rx = px - torsoPivotX;
      const ry = py - torsoPivotY;
      return {
        dx: tdx + (rx * pitchCos - ry * pitchSin - rx),
        dy: opts.torsoDy + (rx * pitchSin + ry * pitchCos - ry)
      };
    };

    for (const leg of farLegs) {
      const sock = socketOffset(leg.pivotX, leg.pivotY);
      blitBentLegLayer(
        canvas,
        leg.layer,
        w,
        h,
        leg.pivotX,
        leg.pivotY,
        opts.farLegAngle(leg),
        leg.kneeY,
        bendSpanPx,
        opts.farLegBend ? opts.farLegBend(leg) : 0,
        sock.dx,
        sock.dy + opts.farLegLift(leg),
        0.84
      );
    }

    const tailSock = socketOffset(tailPivotX, tailPivotY);
    blitRotatedLayer(
      canvas,
      tailLayer,
      w,
      h,
      tailPivotX,
      tailPivotY,
      opts.torsoPitch + opts.tailAngle,
      tailSock.dx,
      tailSock.dy,
      0.96
    );

    blitRotatedLayer(
      canvas,
      torsoLayer,
      w,
      h,
      torsoPivotX,
      torsoPivotY,
      opts.torsoPitch,
      tdx,
      opts.torsoDy,
      1.0
    );

    const headSock = socketOffset(headPivotX, headPivotY);
    blitRotatedLayer(
      canvas,
      headLayer,
      w,
      h,
      headPivotX,
      headPivotY,
      opts.torsoPitch + (opts.headAngle ?? 0),
      headSock.dx + (opts.headDx ?? 0),
      headSock.dy + (opts.headDy ?? 0),
      1.0
    );

    for (const leg of nearLegs) {
      const sock = socketOffset(leg.pivotX, leg.pivotY);
      blitBentLegLayer(
        canvas,
        leg.layer,
        w,
        h,
        leg.pivotX,
        leg.pivotY,
        opts.nearLegAngle(leg),
        leg.kneeY,
        bendSpanPx,
        opts.nearLegBend ? opts.nearLegBend(leg) : 0,
        sock.dx,
        sock.dy + opts.nearLegLift(leg),
        1.0
      );
    }

    return canvas;
  };

  const walkFrames: Uint8ClampedArray[] = [frame0];
  for (let f = 1; f < ARTICULATED_FRAME_COUNT; f++) {
    const theta = (f / ARTICULATED_FRAME_COUNT) * Math.PI * 2;
    const torsoDy = -Math.abs(Math.sin(theta)) * (bounds.bh * 0.042);
    const torsoPitch = Math.sin(theta) * 0.055;
    const tailAngle = -Math.sin(theta + 0.5) * 0.24;
    // Biological head stabilization: counter-rotates against spine pitch so eyes stay level
    const headAngle = -torsoPitch * 0.68 + Math.sin(theta + 0.45) * 0.025;

    walkFrames.push(
      composeQuadrupedPose({
        torsoDy,
        torsoPitch,
        tailAngle,
        headAngle,
        farLegAngle: (leg) => -Math.sin(theta + leg.phaseOffset) * 0.39,
        farLegLift: (leg) => -Math.max(0, Math.sin(theta + leg.phaseOffset)) * (bounds.bh * 0.055),
        farLegBend: (leg) => {
          const lift = Math.max(0, Math.sin(theta + leg.phaseOffset));
          return (leg.isFront ? 0.30 : -0.26) * lift;
        },
        nearLegAngle: (leg) => -Math.sin(theta + leg.phaseOffset) * 0.41,
        nearLegLift: (leg) => -Math.max(0, Math.sin(theta + leg.phaseOffset)) * (bounds.bh * 0.06),
        nearLegBend: (leg) => {
          const lift = Math.max(0, Math.sin(theta + leg.phaseOffset));
          return (leg.isFront ? 0.33 : -0.28) * lift;
        }
      })
    );
  }

  // Living idle (4 frames): all 4 paws planted solidly while tail gently swishes, chest breathes & head nods
  const idleFrames: Uint8ClampedArray[] = [frame0];
  for (let i = 1; i < IDLE_ALIVE_FRAME_COUNT; i++) {
    const ph = (i / IDLE_ALIVE_FRAME_COUNT) * Math.PI * 2;
    const swish = Math.sin(ph);
    const breath = Math.sin(ph);
    idleFrames.push(
      composeQuadrupedPose({
        torsoDy: breath * (bounds.bh * 0.012),
        torsoPitch: breath * 0.016,
        tailAngle: swish * 0.22,
        headAngle: -breath * 0.024,
        farLegAngle: () => 0,
        farLegLift: () => 0,
        nearLegAngle: () => 0,
        nearLegLift: () => 0
      })
    );
  }

  // Attack Wind-up: coiled hindquarters, torso pulled slightly back, front paws tucked to pounce
  const attackWindup = composeQuadrupedPose({
    torsoDy: bounds.bh * 0.035,
    torsoDx: -bounds.bw * 0.035,
    torsoPitch: -0.14,
    tailAngle: 0.26,
    headAngle: 0.06,
    farLegAngle: (leg) => (leg.isFront ? -0.24 : 0.18),
    farLegLift: (leg) => (leg.isFront ? -bounds.bh * 0.045 : 0),
    farLegBend: (leg) => (leg.isFront ? 0.34 : -0.16),
    nearLegAngle: (leg) => (leg.isFront ? -0.28 : 0.20),
    nearLegLift: (leg) => (leg.isFront ? -bounds.bh * 0.055 : 0),
    nearLegBend: (leg) => (leg.isFront ? 0.38 : -0.18)
  });

  // Attack Strike: full dynamic pounce forward — jaws/tusks lunging, front paws reaching out
  const attackStrike = composeQuadrupedPose({
    torsoDy: -bounds.bh * 0.032,
    torsoDx: bounds.bw * 0.026,
    torsoPitch: 0.13,
    tailAngle: -0.10,
    headAngle: 0.09,
    headDx: bounds.bw * 0.015,
    farLegAngle: (leg) => (leg.isFront ? -0.40 : 0.30),
    farLegLift: (leg) => (leg.isFront ? -bounds.bh * 0.048 : -bounds.bh * 0.022),
    farLegBend: (leg) => (leg.isFront ? 0.10 : -0.14),
    nearLegAngle: (leg) => (leg.isFront ? -0.44 : 0.32),
    nearLegLift: (leg) => (leg.isFront ? -bounds.bh * 0.055 : -bounds.bh * 0.025),
    nearLegBend: (leg) => (leg.isFront ? 0.12 : -0.16)
  });

  // Attack Follow-Through: cushioned paw landing & spine recovery back into neutral stance
  const attackFollowThrough = composeQuadrupedPose({
    torsoDy: bounds.bh * 0.012,
    torsoDx: bounds.bw * 0.010,
    torsoPitch: 0.04,
    tailAngle: -0.05,
    headAngle: 0.03,
    farLegAngle: (leg) => (leg.isFront ? -0.14 : 0.10),
    farLegLift: () => 0,
    farLegBend: (leg) => (leg.isFront ? 0.14 : -0.08),
    nearLegAngle: (leg) => (leg.isFront ? -0.16 : 0.12),
    nearLegLift: () => 0,
    nearLegBend: (leg) => (leg.isFront ? 0.16 : -0.10)
  });

  // Hit Recoil: torso & head snapped backward, front paws lifted off balance
  const hitRecoil = composeQuadrupedPose({
    torsoDy: -bounds.bh * 0.018,
    torsoDx: -bounds.bw * 0.045,
    torsoPitch: -0.22,
    tailAngle: 0.30,
    headAngle: -0.12,
    farLegAngle: (leg) => (leg.isFront ? -0.22 : 0.14),
    farLegLift: (leg) => (leg.isFront ? -bounds.bh * 0.05 : 0),
    farLegBend: (leg) => (leg.isFront ? 0.28 : 0),
    nearLegAngle: (leg) => (leg.isFront ? -0.26 : 0.16),
    nearLegLift: (leg) => (leg.isFront ? -bounds.bh * 0.06 : 0),
    nearLegBend: (leg) => (leg.isFront ? 0.32 : 0)
  });

  return { walkFrames, idleFrames, attackWindup, attackStrike, attackFollowThrough, hitRecoil };
}

/**
 * Builds a multi-layer cut-out skeletal animation (12 smooth frames + 4 living idle + 4 combat poses)
 * for bipedal humanoids, bosses, bandits, utopiec, and skrzat:
 * - Rigid hip socketOffset so legs never detach from torso during attack lunge or hit recoil
 * - Independent head/neck layer for walk stabilization, breathing nod, and hit recoil snap
 * - Smart front weapon/arm protrusion detection (with safe fallback for unarmed/robed civilians)
 */
function synthesizeBipedCutoutAtlas(
  srcRgba: Uint8ClampedArray,
  w: number,
  h: number,
  bounds: SilhouetteBounds,
  archetype: ActorMotionArchetype
): ArticulatedActorRgbaAtlas {
  const frame0 = new Uint8ClampedArray(srcRgba);
  const hipY = bounds.minY + bounds.bh * 0.58;
  const overlapPx = Math.max(4, bounds.bh * 0.08);
  const midX = bounds.minX + bounds.bw * 0.49;

  const clusters = detectLegClusters(srcRgba, w, bounds, 0.68, 0.96);
  let leftCenterX = bounds.minX + bounds.bw * 0.38;
  let rightCenterX = bounds.minX + bounds.bw * 0.60;
  let splitX = midX;

  if (clusters.length >= 2) {
    const leftC = clusters[0];
    const rightC = clusters[clusters.length - 1];
    leftCenterX = leftC.centerX;
    rightCenterX = rightC.centerX;
    splitX = (leftC.maxX + rightC.minX) * 0.5;
  }

  const leftLegLayer = extractMaskedLayer(srcRgba, w, h, (x, y) => {
    if (y < hipY - overlapPx || x > splitX + 3) return 0;
    const vy = smoothstep(hipY - overlapPx, hipY + overlapPx * 0.4, y);
    const hx = 1 - smoothstep(splitX - 2, splitX + 3, x);
    return vy * hx;
  });

  const rightLegLayer = extractMaskedLayer(srcRgba, w, h, (x, y) => {
    if (y < hipY - overlapPx || x < splitX - 3) return 0;
    const vy = smoothstep(hipY - overlapPx, hipY + overlapPx * 0.4, y);
    const hx = smoothstep(splitX - 3, splitX + 2, x);
    return vy * hx;
  });

  // Independent head/neck band (centered horizontally so tall spears/bows on the side are excluded)
  const headCutY = bounds.minY + bounds.bh * 0.255;
  const headMinX = bounds.minX + bounds.bw * 0.25;
  const headMaxX = bounds.minX + bounds.bw * 0.73;
  const headMaskWeight = (x: number, y: number): number => {
    if (y > headCutY + 4 || x < headMinX - 4 || x > headMaxX + 4) return 0;
    const vy = 1 - smoothstep(headCutY - 4, headCutY + 3, y);
    const hx =
      smoothstep(headMinX - 3, headMinX + 4, x) *
      (1 - smoothstep(headMaxX - 4, headMaxX + 3, x));
    return vy * hx;
  };
  const headLayer = extractMaskedLayer(srcRgba, w, h, headMaskWeight);

  // Smart front weapon/arm detection on the right-protruding side (safe fallback for unarmed civilians)
  const armCutX = bounds.minX + bounds.bw * 0.66;
  const armTopY = Math.max(0, bounds.minY - 3);
  const armBotY = hipY + overlapPx * 0.35;
  let upperOpaqueCount = 0;
  let weaponZoneOpaqueCount = 0;
  let gripYSum = 0;
  let gripYCount = 0;
  const gripScanMinX = Math.max(0, Math.floor(armCutX - 2));
  const gripScanMaxX = Math.min(w - 1, Math.ceil(armCutX + 2));
  for (let y = Math.max(0, Math.floor(bounds.minY)); y <= Math.min(h - 1, Math.ceil(hipY)); y++) {
    for (let x = Math.max(0, Math.floor(bounds.minX)); x <= Math.min(w - 1, Math.ceil(bounds.maxX)); x++) {
      if (srcRgba[(y * w + x) * 4 + 3] > 35) {
        upperOpaqueCount++;
        if (x >= armCutX && y >= armTopY && y <= armBotY) {
          weaponZoneOpaqueCount++;
        }
        if (x >= gripScanMinX && x <= gripScanMaxX && y >= bounds.minY + bounds.bh * 0.22 && y <= armBotY) {
          gripYSum += y;
          gripYCount++;
        }
      }
    }
  }
  const hasWeaponArm = upperOpaqueCount > 0 && weaponZoneOpaqueCount / upperOpaqueCount >= 0.045;

  const weaponArmMaskWeight = (x: number, y: number): number => {
    if (!hasWeaponArm || x < armCutX - 5 || y < armTopY - 2 || y > armBotY + 4) return 0;
    const hx = smoothstep(armCutX - 4, armCutX + 5, x);
    const vy = 1 - smoothstep(armBotY - 5, armBotY + 3, y);
    return hx * vy * (1 - headMaskWeight(x, y));
  };
  const weaponArmLayer = hasWeaponArm ? extractMaskedLayer(srcRgba, w, h, weaponArmMaskWeight) : null;

  const torsoLayer = extractMaskedLayer(srcRgba, w, h, (x, y) => {
    const legMask = 1 - smoothstep(hipY - 2, hipY + overlapPx * 0.9, y);
    const headCut = 1 - headMaskWeight(x, y) * 0.92;
    const armCut = hasWeaponArm ? 1 - weaponArmMaskWeight(x, y) * 0.92 : 1;
    return legMask * headCut * armCut;
  });

  const amp =
    archetype === 'skitter'
      ? 1.25
      : archetype === 'shamble'
        ? 1.08
        : archetype === 'heavy_boss'
          ? 0.82
          : 1.0;

  const torsoPivotX = bounds.minX + bounds.bw * 0.5;
  const torsoPivotY = hipY - bounds.bh * 0.06;
  const headPivotX = bounds.minX + bounds.bw * 0.49;
  const headPivotY = headCutY - 1;
  // Pivot weapon/arm directly at the detected wrist/hilt centroid along armCutX so blades & spears never kink
  const shoulderPivotX = armCutX;
  const shoulderPivotY =
    gripYCount > 0 ? gripYSum / gripYCount : bounds.minY + bounds.bh * 0.40;

  const composeBipedPose = (opts: {
    torsoDy: number;
    torsoDx?: number;
    torsoAngle: number;
    headAngle?: number;
    weaponArmAngle?: number;
    leftAngle: number;
    leftLift: number;
    rightAngle: number;
    rightLift: number;
  }): Uint8ClampedArray => {
    const canvas = new Uint8ClampedArray(w * h * 4);
    const tdx = opts.torsoDx ?? 0;
    const cosT = Math.cos(opts.torsoAngle);
    const sinT = Math.sin(opts.torsoAngle);
    const socketOffset = (px: number, py: number): { dx: number; dy: number } => {
      const rx = px - torsoPivotX;
      const ry = py - torsoPivotY;
      return {
        dx: tdx + (rx * cosT - ry * sinT - rx),
        dy: opts.torsoDy + (rx * sinT + ry * cosT - ry)
      };
    };

    const leftSock = socketOffset(leftCenterX, hipY);
    blitRotatedLayer(
      canvas,
      leftLegLayer,
      w,
      h,
      leftCenterX,
      hipY,
      opts.leftAngle,
      leftSock.dx,
      leftSock.dy + opts.leftLift,
      0.87
    );

    blitRotatedLayer(
      canvas,
      torsoLayer,
      w,
      h,
      torsoPivotX,
      torsoPivotY,
      opts.torsoAngle,
      tdx,
      opts.torsoDy,
      1.0
    );

    const headSock = socketOffset(headPivotX, headPivotY);
    blitRotatedLayer(
      canvas,
      headLayer,
      w,
      h,
      headPivotX,
      headPivotY,
      opts.torsoAngle + (opts.headAngle ?? 0),
      headSock.dx,
      headSock.dy,
      1.0
    );

    const rightSock = socketOffset(rightCenterX, hipY);
    blitRotatedLayer(
      canvas,
      rightLegLayer,
      w,
      h,
      rightCenterX,
      hipY,
      opts.rightAngle,
      rightSock.dx,
      rightSock.dy + opts.rightLift,
      1.0
    );

    if (weaponArmLayer) {
      const armSock = socketOffset(shoulderPivotX, shoulderPivotY);
      blitRotatedLayer(
        canvas,
        weaponArmLayer,
        w,
        h,
        shoulderPivotX,
        shoulderPivotY,
        opts.torsoAngle + (opts.weaponArmAngle ?? 0),
        armSock.dx,
        armSock.dy,
        1.0
      );
    }

    return canvas;
  };

  const walkFrames: Uint8ClampedArray[] = [frame0];
  for (let f = 1; f < ARTICULATED_FRAME_COUNT; f++) {
    const theta = (f / ARTICULATED_FRAME_COUNT) * Math.PI * 2;
    const s = Math.sin(theta);
    const torsoAngle = s * 0.045 * amp;
    walkFrames.push(
      composeBipedPose({
        torsoDy: -Math.abs(s) * (bounds.bh * 0.032) * amp,
        torsoAngle,
        headAngle: -torsoAngle * 0.48,
        weaponArmAngle: -s * 0.095 * amp,
        leftAngle: s * 0.36 * amp,
        leftLift: -Math.max(0, -s) * (bounds.bh * 0.045) * amp,
        rightAngle: -s * 0.36 * amp,
        rightLift: -Math.max(0, s) * (bounds.bh * 0.045) * amp
      })
    );
  }

  // Living idle (4 frames): boots planted cleanly while torso breathes, head nods subtly, weapon poises
  const idleFrames: Uint8ClampedArray[] = [frame0];
  for (let i = 1; i < IDLE_ALIVE_FRAME_COUNT; i++) {
    const ph = (i / IDLE_ALIVE_FRAME_COUNT) * Math.PI * 2;
    const breath = Math.sin(ph);
    idleFrames.push(
      composeBipedPose({
        torsoDy: breath * (bounds.bh * 0.011),
        torsoAngle: breath * 0.020,
        headAngle: -breath * 0.024,
        weaponArmAngle: breath * 0.035,
        leftAngle: 0,
        leftLift: 0,
        rightAngle: 0,
        rightLift: 0
      })
    );
  }

  // Attack Wind-up: torso and weapon coiled back, wide braced stance
  const attackWindup = composeBipedPose({
    torsoDy: bounds.bh * 0.022,
    torsoDx: -bounds.bw * 0.028,
    torsoAngle: -0.22,
    headAngle: 0.08,
    weaponArmAngle: -0.14,
    leftAngle: 0.20,
    leftLift: 0,
    rightAngle: -0.18,
    rightLift: -bounds.bh * 0.02
  });

  // Attack Strike: explosive forward lunge (+16° torso + +9° wrist snap), deep forward leg drive
  const attackStrike = composeBipedPose({
    torsoDy: bounds.bh * 0.030,
    torsoDx: bounds.bw * 0.048,
    torsoAngle: 0.27,
    headAngle: -0.07,
    weaponArmAngle: 0.15,
    leftAngle: 0.34,
    leftLift: 0,
    rightAngle: -0.32,
    rightLift: -bounds.bh * 0.024
  });

  // Attack Follow-Through: decelerated recovery stance bridging strike cleanly back to idle
  const attackFollowThrough = composeBipedPose({
    torsoDy: bounds.bh * 0.014,
    torsoDx: bounds.bw * 0.020,
    torsoAngle: 0.11,
    headAngle: -0.03,
    weaponArmAngle: 0.07,
    leftAngle: 0.14,
    leftLift: 0,
    rightAngle: -0.12,
    rightLift: 0
  });

  // Hit Recoil: upper torso & head snapped backward, front boot lifted off balance
  const hitRecoil = composeBipedPose({
    torsoDy: -bounds.bh * 0.012,
    torsoDx: -bounds.bw * 0.042,
    torsoAngle: -0.24,
    headAngle: -0.10,
    weaponArmAngle: -0.11,
    leftAngle: 0.16,
    leftLift: 0,
    rightAngle: -0.24,
    rightLift: -bounds.bh * 0.045
  });

  return { walkFrames, idleFrames, attackWindup, attackStrike, attackFollowThrough, hitRecoil };
}

/**
 * Smooth wave animation atlas for slithering snakes and hovering spectral beings.
 */
function synthesizeWaveAtlas(
  srcRgba: Uint8ClampedArray,
  w: number,
  h: number,
  archetype: 'slither' | 'hover'
): ArticulatedActorRgbaAtlas {
  const frame0 = new Uint8ClampedArray(srcRgba);
  const walkFrames: Uint8ClampedArray[] = [frame0];
  const invW = 1 / Math.max(1, w - 1);
  const invH = 1 / Math.max(1, h - 1);

  for (let f = 1; f < ARTICULATED_FRAME_COUNT; f++) {
    const theta = (f / ARTICULATED_FRAME_COUNT) * Math.PI * 2;
    const out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      const v = y * invH;
      for (let x = 0; x < w; x++) {
        const u = x * invW;
        let du = 0;
        let dv = 0;
        if (archetype === 'slither') {
          const bodyW = smoothstep(0.10, 0.24, v) * (1 - smoothstep(0.88, 0.98, v));
          du = -Math.sin(u * Math.PI * 2.4 - theta) * 0.068 * bodyW;
          dv = -Math.cos(u * Math.PI * 2.4 - theta) * 0.022 * bodyW;
        } else {
          const hemW = smoothstep(0.44, 0.90, v);
          du = -Math.sin(u * Math.PI * 2.6 - theta) * 0.045 * hemW;
          dv = -Math.cos(v * Math.PI * 2.0 - theta) * 0.015 * hemW;
        }
        const [r, g, b, a] = samplePremult(srcRgba, w, h, (u + du) * (w - 1), (v + dv) * (h - 1));
        const idx = (y * w + x) * 4;
        out[idx] = Math.min(255, Math.round(r));
        out[idx + 1] = Math.min(255, Math.round(g));
        out[idx + 2] = Math.min(255, Math.round(b));
        out[idx + 3] = Math.min(255, Math.round(a * 255));
      }
    }
    walkFrames.push(out);
  }

  return {
    walkFrames,
    idleFrames: [walkFrames[0], walkFrames[3], walkFrames[6], walkFrames[9]],
    attackWindup: walkFrames[9],
    attackStrike: walkFrames[3],
    attackFollowThrough: walkFrames[5],
    hitRecoil: walkFrames[8]
  };
}

/**
 * Synthesizes a complete multi-layer cut-out skeletal animation atlas:
 * - 12 smooth walk/gallop frames
 * - 4 subtle living-idle frames (swishing tail / breathing chest with planted feet)
 * - Dedicated combat action poses: attackWindup, attackStrike, hitRecoil
 */
export function synthesizeArticulatedActorAtlas(
  srcRgba: Uint8ClampedArray,
  width: number,
  height: number,
  archetype: ActorMotionArchetype
): ArticulatedActorRgbaAtlas {
  if (archetype === 'slither' || archetype === 'hover') {
    return synthesizeWaveAtlas(srcRgba, width, height, archetype);
  }
  const bounds = computeSilhouetteBounds(srcRgba, width, height);
  if (archetype === 'quadruped') {
    return synthesizeQuadrupedCutoutAtlas(srcRgba, width, height, bounds);
  }
  return synthesizeBipedCutoutAtlas(srcRgba, width, height, bounds, archetype);
}

/**
 * Convenience wrapper returning the 12 walk/gallop frames of the cut-out skeletal atlas.
 */
export function synthesizeArticulatedActorFrames(
  srcRgba: Uint8ClampedArray,
  width: number,
  height: number,
  archetype: ActorMotionArchetype
): Uint8ClampedArray[] {
  return synthesizeArticulatedActorAtlas(srcRgba, width, height, archetype).walkFrames;
}

/**
 * Synthesizes a lightweight Sobel luminance normal map for PBR dynamic lighting.
 */
export function synthesizeSpriteNormalMap(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Uint8ClampedArray {
  const normalRGBA = new Uint8ClampedArray(width * height * 4);
  const lum = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    lum[i] = (rgba[i * 4] * 0.299 + rgba[i * 4 + 1] * 0.587 + rgba[i * 4 + 2] * 0.114) / 255;
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const i4 = i * 4;
      if (rgba[i4 + 3] < 10) {
        normalRGBA[i4 + 3] = 0;
        continue;
      }
      const lL = lum[y * width + Math.max(0, x - 1)];
      const lR = lum[y * width + Math.min(width - 1, x + 1)];
      const lU = lum[Math.max(0, y - 1) * width + x];
      const lD = lum[Math.min(height - 1, y + 1) * width + x];
      const nx = Math.max(-1, Math.min(1, (lL - lR) * 2.2));
      const ny = Math.max(-1, Math.min(1, (lU - lD) * 2.2 - 0.18));
      normalRGBA[i4] = Math.round((nx * 0.5 + 0.5) * 255);
      normalRGBA[i4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normalRGBA[i4 + 2] = 205;
      normalRGBA[i4 + 3] = rgba[i4 + 3];
    }
  }
  return normalRGBA;
}

import type { PropKind } from '../core/worldMap';
import type { CombatAttackOutcome } from '../rpg/combatSystem';

export type CombatImpactCategory = 'dodge' | 'parry' | 'hit' | 'critical';
export type PropReactionKind = 'rock' | 'pop';
export type ActorMotionArchetype =
  | 'humanoid'
  | 'quadruped'
  | 'slither'
  | 'skitter'
  | 'shamble'
  | 'hover'
  | 'heavy_boss';

export interface PropReactionTransform {
  offsetY: number;
  skewX: number;
  scaleX: number;
  scaleY: number;
}

export interface IdleBreathingTransform {
  offsetY: number;
  scaleX: number;
  scaleY: number;
}

export interface WalkStrideTransform {
  offsetY: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
}

export interface AttackLungeTransform {
  /** Signed multiplier of lunge distance (< 0 = wind-up pull-back, > 0 = forward strike). */
  distFactor: number;
  leanRad: number;
  scaleX: number;
  scaleY: number;
}

export interface HitRecoilTransform {
  /** Multiplier of recoil distance (0..1). */
  distFactor: number;
  leanRad: number;
  scaleX: number;
  scaleY: number;
}

export interface TelegraphPoseTransform {
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
}

export interface DeathCollapsePose {
  offsetY: number;
  scaleY: number;
  rotation: number;
  bloodPoolScale: number;
}

export interface DodgeGhostOffset {
  offsetX: number;
  offsetY: number;
  ghostAlpha: number;
}

export interface ActorLocomotionPose {
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  skewX: number;
}

export interface StopSettleTransform {
  offsetY: number;
  scaleX: number;
  scaleY: number;
  skewX: number;
}

export const DEATH_COLLAPSE_DURATION_SEC = 0.35;
export const DODGE_ANIM_DURATION_SEC = 0.24;
export const TURN_PIVOT_DURATION_SEC = 0.12;
export const STOP_SETTLE_DURATION_SEC = 0.24;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function hashStringSeed(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h % 997) * 0.017;
}

/**
 * Computes a grounded, organic wind-sway skew (in radians) for foliage and cloth props.
 * Uses a global diagonal wind wave with slow gust modulation so neighboring trees/bushes
 * ripple cohesively rather than vibrating independently.
 */
export function computeWindSwaySkew(
  kind: PropKind,
  worldX: number,
  worldY: number,
  elapsedSec: number,
  reducedMotion: boolean
): number {
  if (reducedMotion) return 0;

  let baseAmp = 0;
  let freq = 1.45;
  if (kind === 'pine_tree' || kind === 'ancient_oak') {
    baseAmp = 0.026;
    freq = 1.25;
  } else if (kind === 'dead_tree') {
    baseAmp = 0.014;
    freq = 1.1;
  } else if (kind === 'berry_bush' || kind === 'wildflower_patch') {
    baseAmp = 0.036;
    freq = 1.85;
  } else if (kind === 'school_banner') {
    baseAmp = 0.048;
    freq = 2.35;
  } else {
    return 0;
  }

  // Global diagonal wind gust envelope (0.55 .. 1.35)
  const spatialPhase = worldX * 0.42 + worldY * 0.28;
  const gust = 0.95 + 0.4 * Math.sin(elapsedSec * 0.48 - spatialPhase * 0.35);
  const primaryWave = Math.sin(elapsedSec * freq - spatialPhase);
  const secondaryFlutter = 0.22 * Math.sin(elapsedSec * freq * 2.15 + spatialPhase * 1.3);
  return (primaryWave + secondaryFlutter) * baseAmp * gust;
}

/**
 * Computes subtle breathing scale/glow modulation for arcane crystals.
 */
export function computeArcanePulseScale(
  kind: PropKind,
  worldX: number,
  worldY: number,
  elapsedSec: number,
  reducedMotion: boolean
): { scale: number; glowAlpha: number } {
  if (kind !== 'arcane_crystal') {
    return { scale: 1, glowAlpha: 0 };
  }
  if (reducedMotion) {
    return { scale: 1, glowAlpha: 0.22 };
  }
  const phase = worldX * 0.7 + worldY * 0.5;
  const wave = 0.5 + 0.5 * Math.sin(elapsedSec * 2.1 + phase);
  return {
    scale: 1 + (wave - 0.5) * 0.024,
    glowAlpha: 0.14 + wave * 0.22
  };
}

/**
 * Computes reactive prop motion:
 * - 'rock': damped pendulum sway (e.g., training dummy struck by a weapon)
 * - 'pop': crisp squash-and-stretch lift (e.g., chest opened)
 */
export function computePropReactionTransform(
  reactionKind: PropReactionKind,
  progress: number,
  reducedMotion: boolean
): PropReactionTransform {
  const p = clamp01(progress);
  if (reducedMotion || p <= 0 || p >= 1) {
    return { offsetY: 0, skewX: 0, scaleX: 1, scaleY: 1 };
  }

  if (reactionKind === 'rock') {
    const damp = (1 - p) * (1 - p);
    const skewX = Math.sin(p * Math.PI * 3.5) * 0.16 * damp;
    return { offsetY: 0, skewX, scaleX: 1, scaleY: 1 };
  }

  // 'pop' — quick upward bounce with subtle squash-and-stretch
  const lift = Math.sin(p * Math.PI);
  const stretch = Math.sin(p * Math.PI * 2) * (1 - p) * 0.08;
  return {
    offsetY: -lift * 5.5,
    skewX: 0,
    scaleX: 1 - stretch * 0.65,
    scaleY: 1 + stretch
  };
}

/**
 * Computes grounded idle breathing / stealth crouch / combat stance motion for characters.
 */
export function computeIdleBreathingTransform(
  actorId: string,
  elapsedSec: number,
  inCombat: boolean,
  isMoving: boolean,
  isStealth: boolean,
  reducedMotion: boolean
): IdleBreathingTransform {
  const stealthScaleY = isStealth ? 0.94 : 1.0;
  const stealthOffsetY = isStealth ? 2.0 : 0;

  if (reducedMotion || isMoving) {
    return { offsetY: stealthOffsetY, scaleX: 1.0, scaleY: stealthScaleY };
  }

  const seed = hashStringSeed(actorId);
  if (inCombat) {
    const wave = Math.sin(elapsedSec * 5.2 + seed);
    return {
      offsetY: stealthOffsetY + wave * 1.35,
      scaleX: 1 - wave * 0.01,
      scaleY: stealthScaleY * (1 + wave * 0.016)
    };
  }

  // Calm exploration breathing
  const wave = Math.sin(elapsedSec * 2.2 + seed);
  return {
    offsetY: stealthOffsetY + wave * 0.55,
    scaleX: 1 - wave * 0.006,
    scaleY: stealthScaleY * (1 + wave * 0.012)
  };
}

/**
 * Computes continuous, organic stride bounce, subtle weight-shift squash-and-stretch,
 * and rhythmic shoulder sway while an actor is walking so movement flows smoothly
 * between discrete sprite frames instead of sliding stiffly.
 */
export function computeWalkStrideTransform(
  animTimer: number,
  isStealth: boolean,
  reducedMotion: boolean
): WalkStrideTransform {
  const stealthScaleY = isStealth ? 0.94 : 1.0;
  const stealthOffsetY = isStealth ? 2.0 : 0;
  if (reducedMotion) {
    return { offsetY: stealthOffsetY, scaleX: 1.0, scaleY: stealthScaleY, rotation: 0 };
  }

  // Two footsteps per full 4-beat walk cycle (phase = animTimer * PI / 2)
  const phase = animTimer * Math.PI * 0.5;
  const stepLift = Math.abs(Math.sin(phase)); // 0 on footplant, 1 at mid-stride apex
  const sway = Math.sin(phase); // alternates -1..+1 between left and right steps
  const liftAmp = isStealth ? 1.5 : 3.1;
  const stretch = (stepLift - 0.5) * (isStealth ? 0.022 : 0.044);

  return {
    offsetY: stealthOffsetY - stepLift * liftAmp,
    scaleX: 1 - stretch * 0.65,
    scaleY: stealthScaleY * (1 + stretch),
    rotation: sway * (isStealth ? 0.018 : 0.036)
  };
}

/**
 * Classifies a combat attack outcome into a visual impact category for distinct VFX.
 */
export function classifyCombatImpact(
  outcome: Pick<
    CombatAttackOutcome,
    'hit' | 'critical' | 'rawDamage' | 'mitigatedByArmor' | 'damageDealt'
  >
): CombatImpactCategory {
  if (!outcome.hit) return 'dodge';
  if (outcome.critical) return 'critical';
  if (
    outcome.damageDealt <= 0 ||
    (outcome.rawDamage > 0 && outcome.mitigatedByArmor >= outcome.rawDamage * 0.55)
  ) {
    return 'parry';
  }
  return 'hit';
}

/**
 * Smooth ease-out cubic collapse pose for defeated actors (0 -> upright, 1 -> fallen corpse).
 */
export function computeDeathCollapsePose(
  progress: number,
  reducedMotion: boolean
): DeathCollapsePose {
  const p = reducedMotion ? 1 : clamp01(progress);
  const eased = 1 - Math.pow(1 - p, 3);
  return {
    offsetY: eased * 4.0,
    scaleY: 1 - eased * 0.62,
    rotation: eased * 0.42,
    bloodPoolScale: 0.2 + eased * 0.8
  };
}

/**
 * Sidestep offset and translucent afterimage alpha for a dodged attack.
 */
export function computeDodgeGhostOffset(
  progress: number,
  dirX: number,
  dirY: number,
  reducedMotion: boolean
): DodgeGhostOffset {
  const p = clamp01(progress);
  if (reducedMotion || p <= 0 || p >= 1) {
    return { offsetX: 0, offsetY: 0, ghostAlpha: 0 };
  }
  const len = Math.hypot(dirX, dirY) || 1;
  // Sidestep perpendicular to incoming attack direction for crisp visual readability
  const perpX = -dirY / len;
  const perpY = dirX / len;
  const dist = Math.sin(p * Math.PI) * 11;
  return {
    offsetX: perpX * dist,
    offsetY: perpY * dist * 0.55,
    ghostAlpha: (1 - p) * 0.42
  };
}

/**
 * Subtle horizontal shiver when an actor suffers from the 'strach' (fear) status.
 */
export function computeFearTrembleOffset(
  actorId: string,
  elapsedSec: number,
  reducedMotion: boolean
): number {
  if (reducedMotion) return 0;
  const seed = hashStringSeed(actorId);
  return Math.sin(elapsedSec * 34 + seed) * 1.15;
}

export interface LabelRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface LabelOffsetCandidate {
  x: number;
  y: number;
}

/**
 * Picks the first candidate screen position (anchor 0.5, 1) that does not overlap
 * any already-placed world label rect, and appends the chosen rect to `placed`.
 */
export function resolveNonOverlappingLabelPosition(
  anchorX: number,
  anchorY: number,
  labelWidth: number,
  labelHeight: number,
  candidates: readonly LabelOffsetCandidate[],
  placed: LabelRect[],
  padX = 5,
  padY = 4
): { x: number; y: number } {
  const halfW = labelWidth * 0.5 + padX;
  for (const cand of candidates) {
    const x = anchorX + cand.x;
    const y = anchorY + cand.y;
    const left = x - halfW;
    const top = y - labelHeight - padY;
    const right = x + halfW;
    const bottom = y + padY;
    const overlaps = placed.some(
      (r) => left < r.right && right > r.left && top < r.bottom && bottom > r.top
    );
    if (!overlaps) {
      placed.push({ left, top, right, bottom });
      return { x, y };
    }
  }
  const fallback = candidates[0] ?? { x: 0, y: 0 };
  const fx = anchorX + fallback.x;
  const fy = anchorY + fallback.y;
  placed.push({
    left: fx - halfW,
    top: fy - labelHeight - padY,
    right: fx + halfW,
    bottom: fy + padY
  });
  return { x: fx, y: fy };
}

export interface FloatingTextMotion {
  scale: number;
  alpha: number;
  offsetY: number;
}

/**
 * Computes snappy pop-in scale, upward drift, and late fade-out for floating combat numbers
 * so damage & critical hits feel punchy and readable without harsh instant disappearance.
 */
export function computeFloatingTextMotion(
  elapsedSec: number,
  durationSec: number,
  isCritical: boolean,
  reducedMotion: boolean
): FloatingTextMotion {
  const dur = Math.max(0.05, durationSec);
  const progress = clamp01(elapsedSec / dur);
  // Hold full opacity for the first 62% of lifetime, then fade out cleanly
  const alpha = progress < 0.62 ? 1 : clamp01(1 - (progress - 0.62) / 0.38);

  if (reducedMotion) {
    return { scale: isCritical ? 1.12 : 1.0, alpha, offsetY: 0 };
  }

  const peakScale = isCritical ? 1.42 : 1.22;
  let scale = 1.0;
  if (elapsedSec < 0.11) {
    const t = clamp01(elapsedSec / 0.11);
    const eased = 1 - Math.pow(1 - t, 3);
    scale = 0.68 + (peakScale - 0.68) * eased;
  } else if (elapsedSec < 0.28) {
    const t = clamp01((elapsedSec - 0.11) / 0.17);
    const eased = t * t * (3 - 2 * t);
    scale = peakScale - (peakScale - (isCritical ? 1.08 : 1.0)) * eased;
  } else {
    scale = isCritical ? 1.08 : 1.0;
  }

  const driftEased = 1 - Math.pow(1 - progress, 2);
  const offsetY = -driftEased * (isCritical ? 18 : 13);
  return { scale, alpha, offsetY };
}

/**
 * Returns true when an NPC's persistent marker bubble (e.g. "💬 Czcibor", "🌿 Zielarka")
 * already displays the core identity of `actorName` (e.g. "Wartownik Czcibor", "Bagienna Zielarka"),
 * avoiding redundant stacked duplicate labels above the same character.
 */
export function isNpcNameCoveredBySpeechMarker(
  speechBubbleText: string | null | undefined,
  actorName: string
): boolean {
  if (!speechBubbleText || !actorName) return false;
  const stripped = speechBubbleText
    .replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s❗❓⚔️🛡️🌿⚒️🍺💰🗣️💬⚖️📜🔥🪧⭐💀]+/gu, '')
    .trim()
    .toLowerCase();
  if (stripped.length < 3) return false;
  const normName = actorName.trim().toLowerCase();
  return normName.includes(stripped) || stripped.includes(normName);
}

/**
 * Identifies ethereal hovering actors (marsh wisps, wraiths, spirits, eldritch entities) that should
 * float smoothly and animate continuously even when stationary, without footstep dust.
 */
export function isHoveringActor(actorId: string, actorName: string): boolean {
  const hay = `${actorId} ${actorName}`.toLowerCase();
  return /(blednik|błędnik|upior|upiór|zmora|widmo|zjawa|duch|wisp|istot)/.test(hay);
}

/**
 * Classifies any actor (hero, human NPC, beast, monster, spirit, boss) into a locomotion archetype
 * so each creature moves, idles, and settles with distinct physical weight and gait.
 */
export function resolveActorMotionArchetype(
  actorId: string,
  actorName: string,
  options?: { isBossOrElite?: boolean; title?: string }
): ActorMotionArchetype {
  const hay = `${actorId} ${actorName} ${options?.title ?? ''}`.toLowerCase();
  if (isHoveringActor(actorId, actorName)) return 'hover';
  if (/(zmija|żmij|zmij|viper|waz|wąż)/.test(hay)) return 'slither';
  if (/(skrzat|chochlik|biesek)/.test(hay)) return 'skitter';
  if (/(wilk|wolf|basior|pies|burek|ogar|dzik|odyniec|boar|wataha)/.test(hay)) return 'quadruped';
  if (/(utopiec|topielec|wodnik|ghul|trup|szkielet)/.test(hay)) return 'shamble';
  if (
    options?.isBossOrElite ||
    /(herszt|wodz|wódz|czempion|olbrzym|golem|komendant)/.test(hay)
  ) {
    return 'heavy_boss';
  }
  return 'humanoid';
}

/**
 * Smooth ethereal hover motion for floating spirits/wisps/eldritch entities,
 * with subtle gliding wind-trail lean (skewX) into their travel direction.
 */
export function computeHoverFloatTransform(
  actorId: string,
  elapsedSec: number,
  isMoving: boolean,
  reducedMotion: boolean,
  moveScreenDirX = 0
): ActorLocomotionPose {
  if (reducedMotion) {
    return { offsetX: 0, offsetY: -3.5, scaleX: 1, scaleY: 1, rotation: 0, skewX: 0 };
  }
  const seed = hashStringSeed(actorId);
  const isEldritch = /istot/i.test(actorId);
  const wave = Math.sin(elapsedSec * (isEldritch ? 1.8 : isMoving ? 3.6 : 2.6) + seed);
  const sway = Math.cos(elapsedSec * (isEldritch ? 1.2 : 1.9) + seed * 1.3);
  const clampedDirX = Math.max(-1, Math.min(1, moveScreenDirX));
  const glideSkew = isMoving ? -clampedDirX * (isEldritch ? 0.055 : 0.11) : sway * 0.02;
  return {
    offsetX: sway * (isEldritch ? 0.8 : 1.6),
    offsetY: (isEldritch ? -3.0 : -4.5) + wave * (isEldritch ? 1.5 : isMoving ? 2.4 : 3.2),
    scaleX: 1 + wave * (isEldritch ? 0.012 : 0.02),
    scaleY: 1 - wave * (isEldritch ? 0.012 : 0.02),
    rotation: sway * (isEldritch ? 0.015 : isMoving ? 0.06 : 0.035),
    skewX: glideSkew
  };
}

/**
 * Asymmetric attack lunge curve: quick anticipation pull-back -> explosive forward strike -> smooth recovery.
 */
export function computeAttackLungeTransform(
  progress: number,
  reducedMotion: boolean
): AttackLungeTransform {
  const p = clamp01(progress);
  if (reducedMotion || p <= 0 || p >= 1) {
    return { distFactor: 0, leanRad: 0, scaleX: 1, scaleY: 1 };
  }
  if (p < 0.22) {
    // Wind-up pull-back
    const t = p / 0.22;
    const e = Math.sin(t * Math.PI * 0.5);
    return {
      distFactor: -0.24 * e,
      leanRad: -0.1 * e,
      scaleX: 1 - 0.04 * e,
      scaleY: 1 + 0.04 * e
    };
  }
  if (p < 0.48) {
    // Explosive snap forward into impact
    const t = (p - 0.22) / 0.26;
    const e = 1 - Math.pow(1 - t, 3);
    return {
      distFactor: -0.24 + 1.39 * e,
      leanRad: -0.1 + 0.31 * e,
      scaleX: 0.96 + 0.13 * e,
      scaleY: 1.04 - 0.1 * e
    };
  }
  // Cushioned ease-out recovery
  const t = (p - 0.48) / 0.52;
  const rem = Math.pow(1 - t, 2);
  return {
    distFactor: 1.15 * rem,
    leanRad: 0.21 * rem,
    scaleX: 1 + 0.09 * rem,
    scaleY: 1 - 0.06 * rem
  };
}

/**
 * Sharp impact knockback impulse with cushioned recovery and squash.
 */
export function computeHitRecoilTransform(
  progress: number,
  reducedMotion: boolean
): HitRecoilTransform {
  const p = clamp01(progress);
  if (reducedMotion || p <= 0 || p >= 1) {
    return { distFactor: 0, leanRad: 0, scaleX: 1, scaleY: 1 };
  }
  if (p < 0.2) {
    const t = p / 0.2;
    const e = 1 - Math.pow(1 - t, 3);
    return {
      distFactor: e,
      leanRad: 0.24 * e,
      scaleX: 1 + 0.09 * e,
      scaleY: 1 - 0.1 * e
    };
  }
  const t = (p - 0.2) / 0.8;
  const rem = Math.pow(1 - t, 2.2);
  return {
    distFactor: rem,
    leanRad: 0.24 * rem,
    scaleX: 1 + 0.09 * rem,
    scaleY: 1 - 0.1 * rem
  };
}

/**
 * Boss/elite telegraph anticipation posture while charging a telegraphed special attack.
 */
export function computeTelegraphAnticipationPose(
  intent: string,
  elapsedSec: number,
  reducedMotion: boolean
): TelegraphPoseTransform {
  if (reducedMotion) {
    return { offsetX: 0, offsetY: 0, scaleX: 1.04, scaleY: 0.96, rotation: 0 };
  }
  const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * 7.5);
  const tremor = Math.sin(elapsedSec * 42) * 1.05;
  if (intent === 'terror_howl') {
    return {
      offsetX: tremor * 0.7,
      offsetY: -2.2 - pulse * 1.4,
      scaleX: 1.03 + pulse * 0.03,
      scaleY: 1.05 + pulse * 0.05,
      rotation: Math.sin(elapsedSec * 14) * 0.03
    };
  }
  // heavy_cleave / generic power wind-up: coiled down, widened shoulders, tense rear tilt
  return {
    offsetX: tremor,
    offsetY: 1.6 + pulse * 0.8,
    scaleX: 1.05 + pulse * 0.04,
    scaleY: 0.93 - pulse * 0.03,
    rotation: -0.065 - pulse * 0.025
  };
}

/**
 * Richer 2.5D procedural locomotion pose designed for both single-frame painterly sprites
 * and multi-frame actors, tailored per creature archetype:
 * - 'humanoid': athletic bipedal stride with forward lean, footplant compression, hip shift
 * - 'quadruped': bounding gallop with longitudinal stretch/compress and prowling pitch
 * - 'slither': grounded sinusoidal S-wave undulation with zero vertical hop
 * - 'skitter': rapid mischievous hopping bounce with energetic squash-and-stretch
 * - 'shamble': heavy asymmetric limping gait with hunched shoulder roll
 * - 'heavy_boss': deliberate, weighty march with deep footplant compression
 */
export function computeActorLocomotionPose(
  animTimer: number,
  moveScreenDirX: number,
  locomotionBlend: number,
  isStealth: boolean,
  isPainterlySprite: boolean,
  reducedMotion: boolean,
  archetype: ActorMotionArchetype = 'humanoid'
): ActorLocomotionPose {
  const stealthScaleY = isStealth ? 0.935 : 1.0;
  const stealthOffsetY = isStealth ? 2.2 : 0;
  const blend = clamp01(locomotionBlend);

  if (reducedMotion || blend <= 0.001) {
    return {
      offsetX: 0,
      offsetY: stealthOffsetY,
      scaleX: 1,
      scaleY: stealthScaleY,
      rotation: 0,
      skewX: 0
    };
  }

  const painterlyBoost = isPainterlySprite ? 1.18 : 1.0;
  const clampedDirX = Math.max(-1, Math.min(1, moveScreenDirX));

  if (archetype === 'slither') {
    // Snakes stay glued to the ground with a continuous S-wave lateral slither + accordion stretch
    const phase = animTimer * Math.PI * 0.72;
    const wave = Math.sin(phase);
    const wave2 = Math.cos(phase * 2);
    return {
      offsetX: wave * 3.1 * painterlyBoost * blend,
      offsetY: 0,
      scaleX: 1 + wave2 * 0.055 * painterlyBoost * blend,
      scaleY: 1 - wave2 * 0.025 * blend,
      rotation: wave * 0.042 * blend,
      skewX: (-clampedDirX * 0.045 + wave * 0.085 * painterlyBoost) * blend
    };
  }

  if (archetype === 'quadruped') {
    // Wolves, hounds, boars: dynamic horizontal bounding gallop (leap stretch -> paw gather compress)
    const phase = animTimer * Math.PI * 0.65;
    const rawSin = Math.sin(phase);
    const absSin = Math.abs(rawSin);
    const leap = Math.pow(absSin, 0.72);
    const gather = Math.pow(1 - absSin, 2.4);
    const gallopStretch = (leap - 0.34) * 0.108 * painterlyBoost - gather * 0.082;
    const faceSign = clampedDirX >= 0 ? 1 : -1;
    // Pitch nose slightly up at leap takeoff, drive forward-down on paw plant
    const pitch = faceSign * (0.42 - leap) * 0.115 * painterlyBoost;
    return {
      offsetX: clampedDirX * (leap - 0.45) * 3.2 * painterlyBoost * blend,
      offsetY: (-leap * 5.8 * painterlyBoost + gather * 1.8) * blend,
      scaleX: 1 + gallopStretch * blend,
      scaleY: 1 - gallopStretch * 0.62 * blend,
      rotation: (pitch + rawSin * 0.024) * blend,
      skewX: (-clampedDirX * (0.095 + leap * 0.065) * painterlyBoost) * blend
    };
  }

  if (archetype === 'skitter') {
    // Skrzat / imp: rapid, springy, mischievous hopping gait
    const phase = animTimer * Math.PI * 0.68;
    const rawSin = Math.sin(phase);
    const absSin = Math.abs(rawSin);
    const hop = Math.pow(absSin, 0.72);
    const land = Math.pow(1 - absSin, 2.8);
    const stretch = (hop - 0.38) * 0.068 * painterlyBoost - land * 0.052;
    return {
      offsetX: rawSin * 1.8 * painterlyBoost * blend,
      offsetY: (-hop * 5.2 * painterlyBoost + land * 1.5) * blend,
      scaleX: 1 - stretch * 0.75 * blend,
      scaleY: 1 + stretch * blend,
      rotation: rawSin * 0.078 * painterlyBoost * blend,
      skewX: (-clampedDirX * 0.055 + rawSin * 0.038) * blend
    };
  }

  if (archetype === 'shamble') {
    // Utopiec / swamp undead: asymmetric heavy lurching shamble with hunched shoulders
    const phase = animTimer * Math.PI * 0.42;
    const rawSin = Math.sin(phase);
    const absSin = Math.abs(rawSin);
    const limpBias = 1 + 0.35 * Math.sin(phase * 0.5);
    const stepLift = Math.pow(absSin, 0.88) * limpBias;
    const plant = Math.pow(1 - absSin, 2.4);
    const stretch = (stepLift - 0.45) * 0.036 * painterlyBoost - plant * 0.04;
    return {
      offsetX: rawSin * 2.1 * painterlyBoost * blend,
      offsetY: (-stepLift * 2.4 * painterlyBoost + plant * 1.35) * blend,
      scaleX: 1 - stretch * 0.65 * blend,
      scaleY: 1 + stretch * blend,
      rotation: (rawSin * 0.068 + 0.02 * Math.sin(phase * 0.5)) * painterlyBoost * blend,
      skewX: (-clampedDirX * 0.088 + rawSin * 0.035) * blend
    };
  }

  if (archetype === 'heavy_boss') {
    // Heavy bosses & elites: deliberate, imposing march with deep weighty footplants
    const phase = animTimer * Math.PI * 0.4;
    const rawSin = Math.sin(phase);
    const absSin = Math.abs(rawSin);
    const stepLift = Math.pow(absSin, 0.9);
    const plant = Math.pow(1 - absSin, 2.5);
    const stretch = (stepLift - 0.45) * 0.034 * painterlyBoost - plant * 0.048;
    return {
      offsetX: rawSin * 1.2 * blend,
      offsetY: (-stepLift * 2.3 * painterlyBoost + plant * 1.65) * blend,
      scaleX: 1 - stretch * 0.72 * blend,
      scaleY: 1 + stretch * blend,
      rotation: rawSin * 0.032 * painterlyBoost * blend,
      skewX: (-clampedDirX * 0.056 + rawSin * 0.02) * blend
    };
  }

  // Default 'humanoid' bipedal stride: two footsteps per 4-beat cycle
  const phase = animTimer * Math.PI * 0.5;
  const rawSin = Math.sin(phase);
  const absSin = Math.abs(rawSin);
  // Slightly fuller apex curve + crisp footstrike compression near 0
  const stepLift = Math.pow(absSin, 0.82);
  const plantCompression = Math.pow(1 - absSin, 3.0);

  const liftAmp = (isStealth ? 1.8 : 4.2) * painterlyBoost;
  const stretchAmp = (isStealth ? 0.028 : 0.058) * painterlyBoost;
  const swayAmp = (isStealth ? 0.024 : 0.052) * painterlyBoost;
  const hipShiftAmp = (isStealth ? 0.8 : 1.95) * painterlyBoost;

  const stretch = (stepLift - 0.42) * stretchAmp - plantCompression * (isStealth ? 0.02 : 0.038);

  // Negative PixiJS skewX leans the upper body (above feet anchor) to the right (+X)
  const forwardLeanAmp = isStealth ? 0.088 : isPainterlySprite ? 0.082 : 0.055;
  const strideTorsoShear = rawSin * (isStealth ? 0.018 : 0.034) * painterlyBoost;
  const skewX = (-clampedDirX * forwardLeanAmp + strideTorsoShear) * blend;

  return {
    offsetX: rawSin * hipShiftAmp * blend,
    offsetY: stealthOffsetY + (-stepLift * liftAmp + plantCompression * 0.9) * blend,
    scaleX: 1 + (-stretch * 0.68) * blend,
    scaleY: stealthScaleY * (1 + stretch * blend),
    rotation: rawSin * swayAmp * blend,
    skewX
  };
}

/**
 * Brief momentum follow-through & landing settle when an actor comes to a halt
 * after walking, scaled to the creature's physical archetype.
 */
export function computeStopSettleTransform(
  elapsedSinceStopSec: number,
  lastMoveScreenDirX: number,
  reducedMotion: boolean,
  archetype: ActorMotionArchetype = 'humanoid'
): StopSettleTransform {
  if (
    reducedMotion ||
    elapsedSinceStopSec <= 0 ||
    elapsedSinceStopSec >= STOP_SETTLE_DURATION_SEC
  ) {
    return { offsetY: 0, scaleX: 1, scaleY: 1, skewX: 0 };
  }

  const p = clamp01(elapsedSinceStopSec / STOP_SETTLE_DURATION_SEC);
  const clampedDirX = Math.max(-1, Math.min(1, lastMoveScreenDirX));
  // Damped spring pulse: quick knee-plant squash & forward momentum that settles cleanly to 0
  const env = Math.sin(p * Math.PI) * Math.pow(1 - p, 1.35);
  const rebound = Math.sin(p * Math.PI * 2) * Math.pow(1 - p, 1.8);

  if (archetype === 'slither') {
    return {
      offsetY: 0,
      scaleX: 1 + env * 0.035,
      scaleY: 1,
      skewX: -clampedDirX * (env * 0.055 - rebound * 0.025)
    };
  }

  const weightMult =
    archetype === 'heavy_boss' || archetype === 'shamble'
      ? 1.38
      : archetype === 'quadruped'
        ? 1.15
        : archetype === 'skitter'
          ? 1.25
          : 1.0;

  const inertiaMult = archetype === 'quadruped' ? 1.25 : weightMult;

  return {
    offsetY: env * 1.9 * weightMult,
    scaleX: 1 + env * 0.042 * weightMult,
    scaleY: 1 - env * 0.052 * weightMult,
    skewX: -clampedDirX * (env * 0.065 - rebound * 0.018) * inertiaMult
  };
}

/**
 * Fast horizontal pivot-squeeze multiplier when an actor flips facing left/right or front/back,
 * turning an instant mirror snap into a crisp physical shoulder turn.
 */
export function computeTurnPivotScaleX(
  elapsedSinceTurnSec: number,
  reducedMotion: boolean
): number {
  if (
    reducedMotion ||
    elapsedSinceTurnSec < 0 ||
    elapsedSinceTurnSec >= TURN_PIVOT_DURATION_SEC
  ) {
    return 1.0;
  }

  const p = clamp01(elapsedSinceTurnSec / TURN_PIVOT_DURATION_SEC);
  // Ease-out from 0.64 -> slight 1.035 settle overshoot -> 1.0
  if (p < 0.72) {
    const t = p / 0.72;
    const eased = 1 - Math.pow(1 - t, 3);
    return 0.64 + (1.035 - 0.64) * eased;
  }
  const t = (p - 0.72) / 0.28;
  return 1.035 - 0.035 * (t * t * (3 - 2 * t));
}

/**
 * Subtle organic torso weight-shift sway (skewX + micro-rotation) while standing idle
 * so painted characters, beasts, and bosses breathe and shift stance naturally.
 */
export function computeIdleSecondarySway(
  actorId: string,
  elapsedSec: number,
  inCombat: boolean,
  isStealth: boolean,
  facingSign: number,
  reducedMotion: boolean,
  archetype: ActorMotionArchetype = 'humanoid'
): { skewX: number; rotation: number } {
  if (reducedMotion) {
    return { skewX: 0, rotation: 0 };
  }
  const seed = hashStringSeed(actorId);
  const dir = facingSign < 0 ? -1 : 1;

  if (archetype === 'slither') {
    const coil = Math.sin(elapsedSec * (inCombat ? 3.2 : 2.1) + seed);
    return {
      skewX: coil * (inCombat ? 0.062 : 0.042),
      rotation: coil * 0.022
    };
  }

  if (archetype === 'quadruped') {
    const pant = Math.sin(elapsedSec * (inCombat ? 5.6 : 3.5) + seed);
    return {
      skewX: -dir * (inCombat ? 0.048 : 0.024) + pant * 0.016,
      rotation: pant * 0.01
    };
  }

  if (archetype === 'skitter') {
    const twitch = Math.sin(elapsedSec * 5.8 + seed) * Math.pow(Math.max(0, Math.sin(elapsedSec * 1.4 + seed)), 3);
    return {
      skewX: twitch * 0.055,
      rotation: twitch * 0.038
    };
  }

  if (archetype === 'shamble') {
    const slouch = Math.sin(elapsedSec * 1.65 + seed);
    return {
      skewX: -dir * 0.042 + slouch * 0.026,
      rotation: slouch * 0.022
    };
  }

  if (archetype === 'heavy_boss') {
    const heave = Math.sin(elapsedSec * (inCombat ? 2.8 : 1.55) + seed);
    return {
      skewX: -dir * (inCombat ? 0.038 : 0.015) + heave * 0.014,
      rotation: heave * 0.008
    };
  }

  if (inCombat) {
    const readyWave = Math.sin(elapsedSec * 4.4 + seed);
    return {
      skewX: -dir * 0.032 + readyWave * 0.018,
      rotation: readyWave * 0.012
    };
  }

  if (isStealth) {
    const creepWave = Math.sin(elapsedSec * 2.0 + seed);
    return {
      skewX: -dir * 0.052 + creepWave * 0.01,
      rotation: creepWave * 0.008
    };
  }

  // Calm exploration: slow, subtle weight transfer between feet
  const shiftWave = Math.sin(elapsedSec * 1.15 + seed * 1.7);
  const microBreath = Math.sin(elapsedSec * 2.2 + seed);
  return {
    skewX: shiftWave * 0.016 + microBreath * 0.005,
    rotation: shiftWave * 0.007
  };
}

export type FloatingCombatPopupTier = 'major' | 'normal' | 'subtle';

export interface FloatingCombatPopupStyle {
  tier: FloatingCombatPopupTier;
  fontSize: number;
  strokeWidth: number;
  isCritical: boolean;
}

/**
 * Classifies a floating combat popup into 3 clear typographic tiers:
 * - major (17px): Crits, Executions, Guard Breaks
 * - normal (13px): Standard damage / healing numbers
 * - subtle (12px): Dodges, Parries, Misses, Status applications
 */
export function classifyFloatingCombatPopup(text: string): FloatingCombatPopupStyle {
  if (/KRYT|EGZEKUC|DOBICIE|PRZEŁAMAN|ROZBITA\s+GARDA|💥|💀/i.test(text)) {
    return { tier: 'major', fontSize: 17, strokeWidth: 4.6, isCritical: true };
  }
  if (/UNIK|PUDŁO|PAROW|BLOK|RIPOST|KRWAW|TRUC|OGŁUSZ|PODPAL|OKALECZ|GARDA|🛡️|🩸|☠️|🔥|💫/i.test(text)) {
    return { tier: 'subtle', fontSize: 12, strokeWidth: 3.2, isCritical: false };
  }
  return { tier: 'normal', fontSize: 13, strokeWidth: 3.8, isCritical: false };
}

/**
 * Deterministic vertical + alternating horizontal stagger for simultaneous floating combat popups
 * spawned on the same tile/actor so damage, status, and guard-break text never overlap.
 */
export function computeFloatingPopupStagger(slotIndex: number): { offsetX: number; offsetY: number } {
  if (slotIndex <= 0) return { offsetX: 0, offsetY: 0 };
  const sign = slotIndex % 2 === 1 ? 1 : -1;
  return {
    offsetX: sign * (15 + Math.min(2, Math.floor(slotIndex / 2)) * 4),
    offsetY: -slotIndex * 19
  };
}

/**
 * Advances the trailing "ghost HP" damage chunk bar smoothly toward the actor's current HP ratio.
 */
export function advanceGhostHpRatio(
  currentGhostRatio: number,
  targetHpRatio: number,
  dtSec: number,
  reducedMotion: boolean
): number {
  const clampedTarget = clamp01(targetHpRatio);
  const clampedGhost = clamp01(currentGhostRatio);
  if (reducedMotion || clampedGhost <= clampedTarget) {
    return clampedTarget;
  }
  const drainSpeed = 0.55;
  return Math.max(clampedTarget, clampedGhost - Math.max(0, dtSec) * drainSpeed);
}

/**
 * Builds a compact, deduplicated overhead status & Guard icon strip (max 4 icons) above an actor's HP bar.
 */
export function formatActorCombatStatusStrip(params: {
  defending?: boolean;
  dazedHeadTurns?: number;
  crippledLegsTurns?: number;
  extraIcons?: readonly string[];
}): string {
  const icons: string[] = [];
  const push = (icon: string): void => {
    if (icon && !icons.includes(icon) && icons.length < 4) {
      icons.push(icon);
    }
  };
  if (params.defending) push('🛡️');
  if ((params.dazedHeadTurns ?? 0) > 0) push('💫');
  if ((params.crippledLegsTurns ?? 0) > 0) push('🦿');
  if (params.extraIcons) {
    for (const ic of params.extraIcons) {
      push(ic);
    }
  }
  return icons.join(' ');
}

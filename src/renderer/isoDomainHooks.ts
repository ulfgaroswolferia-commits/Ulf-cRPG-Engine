export type GroundDecalKind = 'blood' | 'ichor' | 'ash' | 'footprint' | 'scorch' | 'glass_crack';

export interface IsoSceneDomainHooks {
  /** Additional CSS selectors for host-app modals that block canvas input and edge-panning. */
  extraBlockingModalSelectors?: ReadonlyArray<string>;
  /** Additional CSS selectors for host-app UI panels that block edge-panning on pointer hover. */
  extraUiOverlaySelectors?: ReadonlyArray<string>;
  /** Additional map ID/name substrings that force outdoor atmospheric classification. */
  extraOutdoorMapHints?: ReadonlyArray<string>;
  /** Host-app matcher for firearm attackers (in addition to generic firearm weapon keywords). */
  firearmAttackerMatcher?: (attacker: { id?: string; name?: string; mainHand?: string | null }) => boolean;
  /** Host-app resolver for custom ground decal kinds (return null to fall back to engine defaults). */
  actorDecalKindResolver?: (actor: { id?: string; name?: string }) => GroundDecalKind | null;
}

export const BASE_BLOCKING_MODAL_SELECTOR =
  '.character-backdrop, .credits-modal-backdrop, .dialogue-backdrop, .combat-confirm-backdrop, .combat-report-modal-backdrop, .item-details-backdrop';

const BASE_UI_OVERLAY_SELECTOR =
  '.top-bar, .top-bar button, .hero-card, .chronicle-log.expanded, .chronicle-log .chronicle-toggle-btn, .chronicle-log .combat-tab-btn, .chronicle-log .combat-report-tag-btn, .combat-top-banner, .combat-unified-dock, .combat-tactical-bar, .combat-live-log, .combat-confirm-backdrop, .combat-report-modal-backdrop, .item-details-backdrop, .character-backdrop, .character-drawer, .credits-modal-backdrop, .credits-modal-window, .inventory-drawer, .inspector-card, .inspector-expand-btn, .dialogue-modal';

const extraBlockingModalSelectors = new Set<string>();
const extraUiOverlaySelectors = new Set<string>();
const extraOutdoorMapHints = new Set<string>();
const firearmMatchers: Array<(attacker: { id?: string; name?: string; mainHand?: string | null }) => boolean> = [];
const decalResolvers: Array<(actor: { id?: string; name?: string }) => GroundDecalKind | null> = [];

let cachedBlockingSelector: string | null = null;
let cachedUiOverlaySelector: string | null = null;

export function registerIsoSceneDomainHooks(hooks: IsoSceneDomainHooks): void {
  if (hooks.extraBlockingModalSelectors) {
    for (const sel of hooks.extraBlockingModalSelectors) {
      if (sel.trim()) extraBlockingModalSelectors.add(sel.trim());
    }
    cachedBlockingSelector = null;
  }
  if (hooks.extraUiOverlaySelectors) {
    for (const sel of hooks.extraUiOverlaySelectors) {
      if (sel.trim()) extraUiOverlaySelectors.add(sel.trim());
    }
    cachedUiOverlaySelector = null;
  }
  if (hooks.extraOutdoorMapHints) {
    for (const hint of hooks.extraOutdoorMapHints) {
      const normalized = hint.trim().toLowerCase();
      if (normalized) extraOutdoorMapHints.add(normalized);
    }
  }
  if (hooks.firearmAttackerMatcher) {
    firearmMatchers.push(hooks.firearmAttackerMatcher);
  }
  if (hooks.actorDecalKindResolver) {
    decalResolvers.push(hooks.actorDecalKindResolver);
  }
}

export function clearIsoSceneDomainHooks(): void {
  extraBlockingModalSelectors.clear();
  extraUiOverlaySelectors.clear();
  extraOutdoorMapHints.clear();
  firearmMatchers.length = 0;
  decalResolvers.length = 0;
  cachedBlockingSelector = null;
  cachedUiOverlaySelector = null;
}

export function getBlockingModalSelector(): string {
  if (cachedBlockingSelector === null) {
    cachedBlockingSelector =
      extraBlockingModalSelectors.size === 0
        ? BASE_BLOCKING_MODAL_SELECTOR
        : `${BASE_BLOCKING_MODAL_SELECTOR}, ${Array.from(extraBlockingModalSelectors).join(', ')}`;
  }
  return cachedBlockingSelector;
}

export function getUiOverlaySelector(): string {
  if (cachedUiOverlaySelector === null) {
    cachedUiOverlaySelector =
      extraUiOverlaySelectors.size === 0
        ? BASE_UI_OVERLAY_SELECTOR
        : `${BASE_UI_OVERLAY_SELECTOR}, ${Array.from(extraUiOverlaySelectors).join(', ')}`;
  }
  return cachedUiOverlaySelector;
}

const GENERIC_OUTDOOR_MAP_HINTS = ['stocznia', 'wrakowisko', 'wraki floty', 'rafy wraków', 'ulfgrod', 'oboz_', 'obóz '];

export function isExplicitOutdoorMapHint(idAndNameLower: string): boolean {
  if (!idAndNameLower.trim()) return false;
  if (GENERIC_OUTDOOR_MAP_HINTS.some((hint) => idAndNameLower.includes(hint))) {
    return true;
  }
  for (const hint of extraOutdoorMapHints) {
    if (idAndNameLower.includes(hint)) return true;
  }
  return false;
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
  if (/muszkiet|rusznic|pistolet|garlacz|garłacz|arkebuz|strzelec|firearm|musket/.test(text)) {
    return true;
  }
  return firearmMatchers.some((matcher) => matcher(attacker));
}

/**
 * Selects battle ground decal type for an actor (blood, swamp ichor, spectral ash,
 * or shattered glass/crystal for astral constructs).
 */
export function resolveActorDecalKind(actor: { id?: string; name?: string }): GroundDecalKind {
  for (const resolver of decalResolvers) {
    const custom = resolver(actor);
    if (custom) return custom;
  }
  const identity = `${actor.id ?? ''} ${actor.name ?? ''}`.toLowerCase();
  if (/strażnik.*szkł|straznik.*szkl|glass|crystal|astral/.test(identity)) {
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

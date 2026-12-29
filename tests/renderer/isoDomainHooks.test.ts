import { afterEach, describe, expect, it } from 'vitest';
import {
  BASE_BLOCKING_MODAL_SELECTOR,
  clearIsoSceneDomainHooks,
  getBlockingModalSelector,
  getUiOverlaySelector,
  isExplicitOutdoorMapHint,
  isFirearmAttacker,
  registerIsoSceneDomainHooks,
  resolveActorDecalKind
} from '../../src/renderer/isoDomainHooks';

describe('isoDomainHooks', () => {
  afterEach(() => {
    clearIsoSceneDomainHooks();
  });

  it('returns base selectors by default and appends registered host selectors', () => {
    expect(getBlockingModalSelector()).toBe(BASE_BLOCKING_MODAL_SELECTOR);
    expect(getUiOverlaySelector()).not.toContain('.custom-game-overlay');

    registerIsoSceneDomainHooks({
      extraBlockingModalSelectors: ['.custom-game-overlay', '.custom-drawer.is-open'],
      extraUiOverlaySelectors: ['.custom-game-overlay']
    });

    expect(getBlockingModalSelector()).toContain('.custom-game-overlay');
    expect(getBlockingModalSelector()).toContain('.custom-drawer.is-open');
    expect(getUiOverlaySelector()).toContain('.custom-game-overlay');
  });

  it('supports custom outdoor hints, firearm matchers, and decal kind resolvers', () => {
    expect(isExplicitOutdoorMapHint('citadel_courtyard')).toBe(false);
    expect(isFirearmAttacker({ id: 'captain_blackpowder' })).toBe(false);
    expect(resolveActorDecalKind({ id: 'void_acolyte' })).toBe('blood');

    registerIsoSceneDomainHooks({
      extraOutdoorMapHints: ['citadel_courtyard'],
      firearmAttackerMatcher: (a) => (a.id ?? '').includes('blackpowder'),
      actorDecalKindResolver: (a) => ((a.id ?? '').includes('void_') ? 'glass_crack' : null)
    });

    expect(isExplicitOutdoorMapHint('citadel_courtyard')).toBe(true);
    expect(isFirearmAttacker({ id: 'captain_blackpowder' })).toBe(true);
    expect(resolveActorDecalKind({ id: 'void_acolyte' })).toBe('glass_crack');
    expect(resolveActorDecalKind({ id: 'bandit_1' })).toBe('blood');
  });
});

/**
 * @module sidepanel/tabs.test
 * @description Unit tests for the central tab registry: its legacy-id migration,
 * its feature-flag gate, and the launchpad's Go to list read from it.
 */
import { describe, expect, it } from 'vitest';
import { FEATURE_FLAGS } from './featureFlags';
import { TAB_DEFS, migrateLegacyTabId, type TabType } from './tabs';
import { LAUNCHPAD_SECTIONS } from './components/panelTop/launchpadModel';

describe('migrateLegacyTabId', () => {
  it.each<[string, TabType]>([
    // `'overview'` is the id most likely to be sitting in an existing install's
    // storage, having been the landing tab before it was removed.
    ['overview', 'home'],
    ['dashboard', 'home'],
    ['operations', 'home'],
    ['security', 'home'],
    ['undo', 'history'],
  ])('migrates retired id %s to %s', (legacy, expected) => {
    expect(migrateLegacyTabId(legacy)).toBe(expected);
  });

  // `'apps'` is a real tab id and must pass through untouched — a saved `'apps'`
  // selection restores the Applications tab.
  it('passes the no-longer-retired apps id through', () => {
    expect(migrateLegacyTabId('apps')).toBe('apps');
  });

  it('passes every current tab id through unchanged', () => {
    for (const { id } of TAB_DEFS) {
      expect(migrateLegacyTabId(id)).toBe(id);
    }
  });

  // The fallback is `'home'` because Home is the tab the panel opens on: an
  // unreadable saved value should land where a first-time user lands.
  it('falls back to home for unknown ids', () => {
    expect(migrateLegacyTabId('not-a-tab')).toBe('home');
    expect(migrateLegacyTabId('')).toBe('home');
  });

  it('passes the new home id through', () => {
    expect(migrateLegacyTabId('home')).toBe('home');
  });
});

describe('TAB_DEFS', () => {
  it('withholds a flagged-off section from the registry and the restore path', () => {
    if (FEATURE_FLAGS.explorer) return;
    expect(TAB_DEFS.some((def) => def.id === 'explorer')).toBe(false);
    expect(migrateLegacyTabId('explorer')).toBe('home');
  });
});

describe('LAUNCHPAD_SECTIONS', () => {
  it('lists every section, Selection included, in registry order', () => {
    // Selection joined Go to (ADR-0027): the selection count reaches it only
    // while something is ticked, and Go to is how saved Collections are reached
    // with nothing ticked. Compared whole, not counted, so a future section
    // cannot quietly drop out of Go to.
    const sectionIds = TAB_DEFS.map((def) => def.id);
    expect(LAUNCHPAD_SECTIONS.map((def) => def.id)).toEqual(sectionIds);
    expect(LAUNCHPAD_SECTIONS.map((def) => def.id)).toContain('selection');
  });
});

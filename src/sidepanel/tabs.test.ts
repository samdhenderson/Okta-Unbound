/**
 * @module sidepanel/tabs.test
 * @description Unit tests for the central tab registry: its legacy-id migration,
 * and the rule that a section is not the same thing as a rail seat.
 */
import { describe, expect, it } from 'vitest';
import { FEATURE_FLAGS } from './featureFlags';
import { RAIL_TAB_DEFS, TAB_DEFS, migrateLegacyTabId, type TabType } from './tabs';

// Explorer is a rail-hidden section only while its flag is on; off, it is not a
// section at all and a persisted `'explorer'` restores to home.
const EXPLORER: TabType[] = FEATURE_FLAGS.explorer ? ['explorer'] : [];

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

  // The fallback is `'home'` because Home is the tab the rail opens on: an
  // unreadable saved value should land where a first-time user lands.
  it('falls back to home for unknown ids', () => {
    expect(migrateLegacyTabId('not-a-tab')).toBe('home');
    expect(migrateLegacyTabId('')).toBe('home');
  });

  it('passes the new home id through', () => {
    expect(migrateLegacyTabId('home')).toBe('home');
  });
});

describe('RAIL_TAB_DEFS', () => {
  it('is a strict subset of the full registry, in the same order', () => {
    // One filter apart, in one file — never a second registry that can drift.
    const railIds = RAIL_TAB_DEFS.map((def) => def.id);
    const sectionIds = TAB_DEFS.map((def) => def.id);

    expect(railIds.length).toBeLessThan(sectionIds.length);
    expect(sectionIds.filter((id) => railIds.includes(id))).toEqual(railIds);
  });

  it('withholds a seat from exactly the rail-hidden sections', () => {
    const railIds = RAIL_TAB_DEFS.map((def) => def.id);
    const hidden = TAB_DEFS.filter((def) => def.railHidden).map((def) => def.id);

    // Named, not counted: which sections lose their glyph is the decision, and a
    // count would let a future tab quietly join them. Selection is reached from
    // `ContextBar`'s count rather than only from ⌘K (ADR-0005).
    expect(hidden).toEqual([...EXPLORER, 'history', 'selection']);
    for (const id of hidden) {
      expect(railIds).not.toContain(id);
    }
  });

  it('leaves a rail-hidden section a real, restorable tab', () => {
    // Keyboard-only, not unreachable: the ⌘K palette enumerates TAB_DEFS, so losing
    // a rail seat must not touch the id, the migration, or persistence.
    for (const id of [...EXPLORER, 'history'] as TabType[]) {
      expect(TAB_DEFS.some((def) => def.id === id)).toBe(true);
      expect(migrateLegacyTabId(id)).toBe(id);
    }
    expect(migrateLegacyTabId('undo')).toBe('history');
  });

  it('withholds a flagged-off section from the registry and the restore path', () => {
    if (FEATURE_FLAGS.explorer) return;
    expect(TAB_DEFS.some((def) => def.id === 'explorer')).toBe(false);
    expect(migrateLegacyTabId('explorer')).toBe('home');
  });
});

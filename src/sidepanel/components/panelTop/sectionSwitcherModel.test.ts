/**
 * The switcher's rows: one per section in order, each saying where its tab was
 * left (the entity, else a pushed view's name), and nothing for a tab at its
 * root or never opened.
 */
import { describe, expect, it } from 'vitest';
import type { PanelAddress, PanelPlaces } from '../../contexts/PanelAddressContext';
import { TAB_DEFS } from '../../tabs';
import { switcherRows } from './sectionSwitcherModel';

const places = (...entries: PanelAddress[]): PanelPlaces =>
  new Map(entries.map((entry) => [entry.tabId, entry]));

describe('switcherRows', () => {
  it('lists every section in Go to’s order, Selection included', () => {
    const rows = switcherRows(TAB_DEFS, places(), 'home');
    expect(rows.map((row) => row.tabId)).toEqual(TAB_DEFS.map((def) => def.id));
    expect(rows.map((row) => row.tabId)).toContain('selection');
  });

  it('names the entity a tab was left on', () => {
    const rows = switcherRows(
      TAB_DEFS,
      places({ tabId: 'users', section: 'Users', trail: [], name: 'Amara Okonkwo' }),
      'home',
    );
    expect(rows.find((row) => row.tabId === 'users')?.place).toBe('Amara Okonkwo');
  });

  it('names a pushed view, or an entity still loading, by the view’s own label', () => {
    const rows = switcherRows(
      TAB_DEFS,
      places({ tabId: 'users', section: 'Users', trail: [], current: 'Compare users' }),
      'home',
    );
    expect(rows.find((row) => row.tabId === 'users')?.place).toBe('Compare users');
  });

  it('has no place for a tab at its root or never opened', () => {
    const rows = switcherRows(
      TAB_DEFS,
      places({ tabId: 'groups', section: 'Groups', trail: [] }),
      'home',
    );
    expect(rows.find((row) => row.tabId === 'groups')?.place).toBeNull();
    expect(rows.find((row) => row.tabId === 'apps')?.place).toBeNull();
  });

  it('marks only the section on screen as current', () => {
    const rows = switcherRows(TAB_DEFS, places(), 'rules');
    expect(rows.filter((row) => row.isCurrent).map((row) => row.tabId)).toEqual(['rules']);
  });
});

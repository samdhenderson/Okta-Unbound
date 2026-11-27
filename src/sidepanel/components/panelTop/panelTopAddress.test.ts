/**
 * Tests for panelTopAddress: what the address bar draws from a published address
 * — the section's way back to the root, the crumbs, the name on an entity rung
 * and on a pushed rung with none — and which entity the panel is showing.
 *
 * Carries the assertions `PageHeader.test.tsx` held while the header drew the
 * back button and breadcrumbs: the way up is now the section label and crumbs.
 */
import { describe, it, expect, vi } from 'vitest';
import { addressKeyOf, panelEntityOf, toPanelTopAddress } from './panelTopAddress';
import type { PanelAddress } from '../../contexts/PanelAddressContext';

const GROUP: PanelAddress = {
  tabId: 'groups',
  section: 'Groups',
  trail: [],
  name: 'Engineering',
  id: '00gFAKE1',
};

describe('toPanelTopAddress', () => {
  it('names the active section alone when nothing is published', () => {
    expect(toPanelTopAddress(null, 'apps')).toEqual({ section: 'Apps' });
  });

  it('ignores an address another tab left behind', () => {
    expect(toPanelTopAddress(GROUP, 'users')).toEqual({ section: 'Users' });
  });

  it('sends the section label straight to the root when the stack can pop there', () => {
    const popToRoot = vi.fn();
    const onUp = vi.fn();
    const shown = toPanelTopAddress({ ...GROUP, popToRoot, onUp }, 'groups');

    expect(shown.onSectionClick).toBe(popToRoot);
  });

  it('falls back to one level up when there is no pop-to-root', () => {
    const onUp = vi.fn();

    expect(toPanelTopAddress({ ...GROUP, onUp }, 'groups').onSectionClick).toBe(onUp);
  });

  it('keeps every intermediate crumb as a way back to its level', () => {
    const toUser = vi.fn();
    const shown = toPanelTopAddress(
      { ...GROUP, tabId: 'users', trail: [{ label: 'Ada Lovelace', onSelect: toUser }] },
      'users',
    );

    expect(shown.crumbs).toEqual([
      { key: '0:Ada Lovelace', label: 'Ada Lovelace', onSelect: toUser },
    ]);
  });

  it('names a pushed rung with no entity by its own label', () => {
    const shown = toPanelTopAddress(
      { tabId: 'users', section: 'Users', trail: [], current: 'Compare users' },
      'users',
    );

    expect(shown.name).toBe('Compare users');
    expect(shown.id).toBeUndefined();
  });

  it('prefers the entity name over the view label', () => {
    expect(toPanelTopAddress({ ...GROUP, current: 'Snapshot' }, 'groups').name).toBe('Engineering');
  });
});

describe('addressKeyOf', () => {
  it('changes with the entity, not with a refresh of the same one', () => {
    const a = addressKeyOf(toPanelTopAddress(GROUP, 'groups'), 'groups');
    const b = addressKeyOf(toPanelTopAddress({ ...GROUP, name: 'Renamed' }, 'groups'), 'groups');
    const c = addressKeyOf(toPanelTopAddress({ ...GROUP, id: '00gFAKE2' }, 'groups'), 'groups');

    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});

describe('panelEntityOf', () => {
  it('names the entity of a detail rung', () => {
    expect(panelEntityOf(GROUP)).toEqual({ kind: 'group', id: '00gFAKE1', name: 'Engineering' });
  });

  it('has no entity at a section root', () => {
    expect(panelEntityOf({ tabId: 'groups', section: 'Groups', trail: [] })).toBeNull();
  });

  // Retargeted: Apps has a detail rung now, so the section with none is Export.
  it('has no entity on a section with no detail rung', () => {
    expect(panelEntityOf({ ...GROUP, tabId: 'export' })).toBeNull();
  });

  it('names the app of the app rung, so it can be pinned', () => {
    expect(panelEntityOf({ ...GROUP, tabId: 'apps' })).toEqual({
      kind: 'app',
      id: '00gFAKE1',
      name: 'Engineering',
    });
  });
});

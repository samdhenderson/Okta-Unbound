/**
 * Tests for pageAddress: the projection from a header's props to the address it
 * publishes — section label, the trail strictly between root and current, the
 * descriptor's name / id fact / link, and the blurb only on a rung with no entity.
 */
import { describe, it, expect, vi } from 'vitest';
import { pageAddress } from './pageAddress';
import type { EntityIdentityDescriptor } from './identityDescriptor';

const ENGINEERING: EntityIdentityDescriptor = {
  key: '00gFAKE1',
  name: 'Engineering',
  rows: [
    [{ kind: 'metric', icon: 'users', value: '12', label: 'members' }],
    [{ kind: 'id', value: '00gFAKE1', copyLabel: 'Copy group id' }],
  ],
  link: { type: 'group', id: '00gFAKE1' },
};

describe('pageAddress', () => {
  it('names the section from TAB_DEFS and states a list rung by its blurb', () => {
    expect(pageAddress({ tabId: 'apps', subtitle: 'Browse the inventory' })).toEqual({
      tabId: 'apps',
      section: 'Apps',
      trail: [],
      name: undefined,
      id: undefined,
      link: undefined,
      blurb: 'Browse the inventory',
      onUp: undefined,
    });
  });

  it('takes name, id fact and link from the descriptor and drops the blurb', () => {
    const onBack = vi.fn();
    const address = pageAddress({
      tabId: 'groups',
      descriptor: ENGINEERING,
      subtitle: 'ignored',
      onBack,
    });

    expect(address).toMatchObject({
      section: 'Groups',
      name: 'Engineering',
      id: '00gFAKE1',
      link: { type: 'group', id: '00gFAKE1' },
      onUp: onBack,
    });
    expect(address?.blurb).toBeUndefined();
  });

  it('omits the id when the descriptor carries no id fact', () => {
    const address = pageAddress({
      tabId: 'rules',
      descriptor: { key: 'r1', name: 'Rule', rows: [] },
    });

    expect(address?.id).toBeUndefined();
  });

  it('keeps only the crumbs strictly between the root and the current view', () => {
    const toDuplicates = vi.fn();
    const address = pageAddress({
      tabId: 'rules',
      trail: [
        { label: 'Group Rules', onSelect: vi.fn() },
        { label: 'Duplicates', onSelect: toDuplicates },
        { label: 'Engineering rule' },
      ],
    });

    expect(address?.trail).toEqual([{ label: 'Duplicates', onSelect: toDuplicates }]);
  });

  it('has an empty trail on the first pushed rung', () => {
    const address = pageAddress({
      tabId: 'groups',
      trail: [{ label: 'Groups', onSelect: vi.fn() }, { label: 'Engineering' }],
    });

    expect(address?.trail).toEqual([]);
  });
});

describe('pageAddress below the root', () => {
  it('names a pushed rung with no entity by its own crumb', () => {
    const address = pageAddress({
      tabId: 'users',
      trail: [
        { label: 'User Search', onSelect: vi.fn() },
        { label: 'Ada Lovelace', onSelect: vi.fn() },
        { label: 'Compare users' },
      ],
    });

    expect(address?.name).toBeUndefined();
    expect(address?.current).toBe('Compare users');
  });

  it('pops to the root through the root crumb', () => {
    const toRoot = vi.fn();
    const address = pageAddress({
      tabId: 'groups',
      trail: [{ label: 'Groups', onSelect: toRoot }, { label: 'Engineering' }],
    });

    expect(address?.popToRoot).toBe(toRoot);
  });

  it('carries neither a current label nor a pop-to-root at the root', () => {
    const address = pageAddress({ tabId: 'groups', trail: [{ label: 'Groups' }] });

    expect(address?.current).toBeUndefined();
    expect(address?.popToRoot).toBeUndefined();
  });
});

describe('pageAddress place', () => {
  it('names the rung by its crumb keys, root first, and carries the current crumb’s restore', () => {
    const restore = vi.fn();
    const address = pageAddress({
      tabId: 'groups',
      trail: [
        { label: 'Groups', key: 'view-stack-root', onSelect: vi.fn() },
        { label: 'Engineering', key: '00gFAKE1', restore },
      ],
    });

    expect(address?.place).toBe('view-stack-root/00gFAKE1');
    expect(address?.restore).toBe(restore);
  });

  it('has no place and no restore for a tab with no view stack', () => {
    const address = pageAddress({ tabId: 'apps', subtitle: 'Browse the inventory' });

    expect(address?.place).toBeUndefined();
    expect(address?.restore).toBeUndefined();
  });
});

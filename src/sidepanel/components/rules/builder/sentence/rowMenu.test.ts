/**
 * Tests for the ⋯ menus: their order, what is disabled and why, and that a
 * move's availability is the lens's.
 */
import { describe, expect, it } from 'vitest';
import type { MenuEntry, MenuItem } from '../../../shared';
import { allPlaced, type Placed } from '../../../../../shared/rules/builder/sentence/editKit';
import { rowMenu } from './rowMenu';
import { fakeActions, sentenceOf } from './sentenceTestKit';

const OFFER = { surface: 'groupRule' } as const;

/** The menu of the `index`-th placed row in reading order (the root is 0). */
function menuOf(source: string, index: number): MenuEntry[] {
  const sentence = sentenceOf(source);
  const placed: Placed = allPlaced(sentence).filter(({ parent }) => parent)[index];
  return rowMenu({ placed, sentence, offer: OFFER, actions: fakeActions() });
}

const items = (menu: MenuEntry[]): MenuItem[] =>
  menu.filter((entry): entry is MenuItem => entry.kind !== 'divider');
const labels = (menu: MenuEntry[]) => items(menu).map((item) => item.label);
const item = (menu: MenuEntry[], id: string) => items(menu).find((entry) => entry.id === id);

describe('rowMenu', () => {
  const THREE = 'user.department == "Sales" && user.title == "VP" && user.countryCode == "US"';

  it('lists a comparison’s verbs in the handoff’s order', () => {
    expect(labels(menuOf(THREE, 1))).toEqual([
      'Ignore case',
      'Change to “is not”',
      'Group with next',
      'Move up',
      'Move down',
      'Move out of this group',
      'Duplicate',
      'Delete',
    ]);
  });

  it('keeps unavailable verbs, saying why', () => {
    const first = menuOf(THREE, 0);
    expect(item(first, 'move-up')?.disabledReason).toBe('Already first');
    const last = menuOf(THREE, 2);
    expect(item(last, 'move-down')?.disabledReason).toBe('Already last');
    expect(item(last, 'group-with-next')?.disabledReason).toBe('Nothing below to group with');
    expect(item(first, 'move-out')?.disabledReason).toBe('Already at the top level');
    expect(item(first, 'move-down')?.disabledReason).toBeUndefined();
  });

  it('offers Move out of the group a row sits in, by its mode', () => {
    const menu = menuOf('user.a == "x" && (user.b == "y" || user.c == "z")', 2);
    expect(item(menu, 'move-out')?.label).toBe('Move out of “any of”');
    expect(item(menu, 'move-out')?.disabledReason).toBeUndefined();
  });

  it('disables Ignore case on a comparison that is not text, and checks it once on', () => {
    expect(item(menuOf('user.count > 1', 0), 'ignore-case')?.disabledReason).toBe(
      'Only for text comparisons',
    );
    const on = item(menuOf('String.toLowerCase(user.department) == "sales"', 0), 'ignore-case');
    expect(on?.checked).toBe(true);
  });

  it('says Negate, not Change to, where the operator has no inverse offered', () => {
    const menu = menuOf('isMemberOfGroup("00gFAKE0000000000001") && user.a == "b"', 0);
    expect(labels(menu)).toContain('Negate');
    expect(labels(menu)).not.toContain('Ignore case');
  });

  it('makes a group’s menu: Ungroup unavailable on none, Delete naming its size', () => {
    const group = menuOf('user.a == "b" && !(user.c == "d" || user.e == "f")', 1);
    expect(item(group, 'ungroup')?.disabledReason).toBe(
      'Change to all or any first. Ungrouping “none of” would change what it means.',
    );
    expect(item(group, 'delete')).toMatchObject({ label: 'Delete group', hint: '2 inside' });
    const any = menuOf('user.a == "b" && (user.c == "d" || user.e == "f")', 1);
    expect(item(any, 'ungroup')?.disabledReason).toBeUndefined();
  });

  it('marks Delete as the one danger item', () => {
    expect(items(menuOf(THREE, 1)).filter((entry) => entry.tone === 'danger')).toHaveLength(1);
  });
});

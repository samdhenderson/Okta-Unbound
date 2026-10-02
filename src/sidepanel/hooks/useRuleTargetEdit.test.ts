/**
 * The rule card's target-group draft: what staging an add, a removal, an undo
 * and a discard does to the list that would be saved, and the one reason the
 * footer gives when there is nothing to review.
 */
import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { editBlock, useRuleTargetEdit } from './useRuleTargetEdit';
import type { FormattedRule } from '../../shared/types';

const ENG = '00gFAKE00000000ENG01';
const CON = '00gFAKE00000000CON01';
const MGR = '00gFAKE00000000MGR01';

const rule = (over: Partial<FormattedRule> = {}): FormattedRule => ({
  id: '00rFAKE0000000000001',
  name: 'Engineering by department',
  status: 'ACTIVE',
  condition: 'user.department == "Engineering"',
  conditionExpression: 'user.department == "Engineering"',
  groupIds: [ENG, CON],
  groupNames: ['Engineering - All', 'Contractors'],
  userAttributes: ['department'],
  created: '2024-01-01T00:00:00.000Z',
  lastUpdated: '2025-01-01T00:00:00.000Z',
  ...over,
});

describe('useRuleTargetEdit', () => {
  it('starts read-only with nothing staged, which is not reviewable', () => {
    const { result } = renderHook(() => useRuleTargetEdit(rule()));
    expect(result.current.editMode).toBe(false);
    expect(result.current.nextGroupIds).toEqual([ENG, CON]);
    expect(result.current.blockedReason).toBe('unchanged');
  });

  it('stages an add and a removal into the list it would save', () => {
    const { result } = renderHook(() => useRuleTargetEdit(rule()));
    act(() => {
      result.current.begin();
      result.current.add({ id: MGR, name: 'Engineering Managers' });
      result.current.remove(CON);
    });

    expect(result.current.editMode).toBe(true);
    expect(result.current.nextGroupIds).toEqual([ENG, MGR]);
    expect(result.current.blockedReason).toBeNull();
    expect(result.current.rows.map((row) => [row.group.id, row.change])).toEqual([
      [ENG, 'kept'],
      [CON, 'removed'],
      [MGR, 'added'],
    ]);
    expect(result.current.names).toMatchObject({
      [ENG]: 'Engineering - All',
      [CON]: 'Contractors',
      [MGR]: 'Engineering Managers',
    });
  });

  it('puts a removal back with restore, and unstages an add with remove', () => {
    const { result } = renderHook(() => useRuleTargetEdit(rule()));
    act(() => {
      result.current.add({ id: MGR, name: 'Engineering Managers' });
      result.current.remove(CON);
    });
    act(() => {
      result.current.restore(CON);
      result.current.remove(MGR);
    });

    expect(result.current.nextGroupIds).toEqual([ENG, CON]);
    expect(result.current.added).toEqual([]);
    expect(result.current.blockedReason).toBe('unchanged');
  });

  it('treats picking a group already on the rule as putting a removal back', () => {
    const { result } = renderHook(() => useRuleTargetEdit(rule()));
    act(() => result.current.remove(CON));
    act(() => result.current.add({ id: CON, name: 'Contractors' }));

    expect(result.current.added).toEqual([]);
    expect(result.current.removed).toEqual([]);
  });

  it('blocks a draft that would leave no groups', () => {
    const { result } = renderHook(() => useRuleTargetEdit(rule()));
    act(() => {
      result.current.remove(ENG);
      result.current.remove(CON);
    });
    expect(result.current.blockedReason).toBe('zero');
  });

  it('discards a draft but stays in edit mode; end leaves edit mode clean', () => {
    const { result } = renderHook(() => useRuleTargetEdit(rule()));
    act(() => {
      result.current.begin();
      result.current.remove(CON);
    });
    act(() => result.current.discard());
    expect(result.current.editMode).toBe(true);
    expect(result.current.removed).toEqual([]);

    act(() => result.current.remove(CON));
    act(() => result.current.end());
    expect(result.current.editMode).toBe(false);
    expect(result.current.removed).toEqual([]);
  });

  it('reads a reloaded rule that gained a staged group as kept, not added', () => {
    const { result, rerender } = renderHook(({ r }) => useRuleTargetEdit(r), {
      initialProps: { r: rule() },
    });
    act(() => result.current.add({ id: MGR, name: 'Engineering Managers' }));
    rerender({ r: rule({ groupIds: [ENG, CON, MGR], groupNames: undefined }) });

    expect(result.current.added).toEqual([]);
    expect(result.current.blockedReason).toBe('unchanged');
  });

  it('never presents an unresolved id as a name', () => {
    const { result } = renderHook(() =>
      useRuleTargetEdit(rule({ groupIds: [ENG], groupNames: [ENG] })),
    );
    expect(result.current.rows[0].group.name).toBeUndefined();
    expect(result.current.names[ENG]).toBeUndefined();
  });
});

describe('editBlock', () => {
  it('checks Broken first, then zero, the limit, and finally no change', () => {
    expect(editBlock('INVALID', [ENG], [])).toBe('broken');
    expect(editBlock('ACTIVE', [ENG], [])).toBe('zero');
    const many = Array.from({ length: 101 }, (_, i) => `00gFAKE${String(i).padStart(13, '0')}`);
    expect(editBlock('ACTIVE', [ENG], many)).toBe('over-limit');
    expect(editBlock('ACTIVE', [ENG, CON], [CON, ENG])).toBe('unchanged');
    expect(editBlock('INACTIVE', [ENG], [ENG, CON])).toBeNull();
  });
});

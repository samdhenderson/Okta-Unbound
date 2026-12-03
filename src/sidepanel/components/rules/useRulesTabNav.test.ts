/**
 * The Rules tab's pending destination, mocked at the `useOktaApi` facade (the
 * group-name resolver is the only thing here that would read Okta, and it is
 * held off by `isActive: false`). What these pin: a deep link's verb outlives
 * the parent clearing its request, it belongs to its rule's rung only, it is
 * spent once, and following the same link to the rule already open asks again.
 */
import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { FormattedRule } from '../../../shared/types';
import type { RuleDestination } from '../../contexts/NavigationContext';

vi.mock('../../hooks/useOktaApi', () => ({
  useOktaApi: () => ({ getGroupById: vi.fn() }),
}));

import { useRulesTabNav } from './useRulesTabNav';

const rule = (id: string): FormattedRule => ({
  id,
  name: `Rule ${id}`,
  status: 'ACTIVE',
  condition: 'user.department == "Eng"',
  conditionExpression: 'user.department == "Eng"',
  groupIds: ['00gFAKETARGET1'],
  groupNames: ['Engineering'],
  userAttributes: ['department'],
  created: '2024-01-01T00:00:00.000Z',
  lastUpdated: '2025-01-01T00:00:00.000Z',
});

const rules = [rule('0prFAKE1'), rule('0prFAKE2')];

interface Request {
  selectedRuleId?: string | null;
  selectedRuleDestination?: RuleDestination;
}

/** Mount the hook as `RulesTab` does, with a parent that clears its request. */
function mount(initial: Request) {
  const onRuleSelected = vi.fn();
  const hook = renderHook(
    (props: Request) => useRulesTabNav({ rules, isActive: false, onRuleSelected, ...props }),
    {
      initialProps: initial,
    },
  );
  return { ...hook, onRuleSelected };
}

describe('useRulesTabNav — pending destination', () => {
  it('opens the rule and holds its verb after the parent clears the request', () => {
    const { result, rerender, onRuleSelected } = mount({
      selectedRuleId: '0prFAKE2',
      selectedRuleDestination: { open: { verb: 'preview-impact' } },
    });

    expect(result.current.openRule?.id).toBe('0prFAKE2');
    expect(onRuleSelected).toHaveBeenCalledTimes(1);

    // What App does in `onRuleSelected`: both halves of the request go.
    rerender({ selectedRuleId: null, selectedRuleDestination: undefined });

    expect(result.current.arrival).toEqual({ verb: 'preview-impact' });
  });

  it('holds nothing when the link names no verb', () => {
    const { result } = mount({ selectedRuleId: '0prFAKE2', selectedRuleDestination: {} });

    expect(result.current.openRule?.id).toBe('0prFAKE2');
    expect(result.current.arrival).toBeNull();
  });

  it('is spent once: after the rung spends it, it does not come back', () => {
    const { result, rerender } = mount({
      selectedRuleId: '0prFAKE1',
      selectedRuleDestination: { open: { verb: 'check-user', userId: '00uFAKEUSER1' } },
    });
    rerender({ selectedRuleId: null, selectedRuleDestination: undefined });
    expect(result.current.arrival).toEqual({ verb: 'check-user', userId: '00uFAKEUSER1' });

    act(() => result.current.spendArrival());
    rerender({ selectedRuleId: null, selectedRuleDestination: undefined });

    expect(result.current.arrival).toBeNull();
    expect(result.current.openRule?.id).toBe('0prFAKE1');
  });

  it('is dropped when the reader reaches another rung before it lands', () => {
    const { result, rerender } = mount({
      selectedRuleId: '0prFAKE1',
      selectedRuleDestination: { open: { verb: 'edit-targets' } },
    });
    rerender({ selectedRuleId: null, selectedRuleDestination: undefined });

    act(() => result.current.nav.pop());
    expect(result.current.arrival).toBeNull();

    // Coming back to the same rule by hand does not revive it.
    act(() => result.current.openRuleRung(rules[0]));
    expect(result.current.openRule?.id).toBe('0prFAKE1');
    expect(result.current.arrival).toBeNull();
  });

  it('lands again when the same link is followed to the rule already open', () => {
    const { result, rerender, onRuleSelected } = mount({
      selectedRuleId: '0prFAKE1',
      selectedRuleDestination: { open: { verb: 'preview-impact' } },
    });
    rerender({ selectedRuleId: null, selectedRuleDestination: undefined });
    act(() => result.current.spendArrival());
    expect(result.current.arrival).toBeNull();

    rerender({
      selectedRuleId: '0prFAKE1',
      selectedRuleDestination: { open: { verb: 'preview-impact' } },
    });

    expect(onRuleSelected).toHaveBeenCalledTimes(2);
    expect(result.current.openRule?.id).toBe('0prFAKE1');
    expect(result.current.arrival).toEqual({ verb: 'preview-impact' });
    // Still one rung deep: the rule was already up, so nothing was pushed over it.
    expect(result.current.nav.entries).toHaveLength(1);
  });
});

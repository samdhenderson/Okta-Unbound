/**
 * Tests for NavigationContext's dispatch: a plain reference reaches its handler
 * exactly as it always did, and a destination reaches it only when one was named.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import {
  NavigationProvider,
  useEntityNavigation,
  type NavigationHandlers,
} from './NavigationContext';

function navigationWith(handlers: NavigationHandlers) {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <NavigationProvider handlers={handlers}>{children}</NavigationProvider>
  );
  return renderHook(() => useEntityNavigation(), { wrapper }).result.current;
}

describe('NavigationContext', () => {
  it('calls a handler with the id alone for a plain reference', () => {
    const group = vi.fn();
    navigationWith({ group }).navigateTo({ type: 'group', id: '00gFAKE1' });
    expect(group).toHaveBeenCalledWith('00gFAKE1');
    expect(group.mock.calls[0]).toHaveLength(1);
  });

  it('passes a group destination through when the intent names a pane', () => {
    const group = vi.fn();
    navigationWith({ group }).navigateTo({ type: 'group', id: '00gFAKE1', pane: 'insights' });
    expect(group).toHaveBeenCalledWith('00gFAKE1', { pane: 'insights' });
  });

  it('passes a Members filter through with its pane', () => {
    const group = vi.fn();
    const memberFilter = { dimension: 'department', value: 'Sales', label: 'department is Sales' };
    navigationWith({ group }).navigateTo({
      type: 'group',
      id: '00gFAKE1',
      pane: 'members',
      memberFilter,
    });
    expect(group).toHaveBeenCalledWith('00gFAKE1', { pane: 'members', memberFilter });
  });

  it('hands a seeded new rule to the rule-draft handler, not the rule handler', () => {
    const rule = vi.fn();
    const ruleDraft = vi.fn();
    const nav = navigationWith({ rule, ruleDraft });
    expect(nav.canDraftRule()).toBe(true);
    nav.navigateTo({
      type: 'rule',
      draft: { groupId: '00gFAKE1', expression: 'user.department=="Sales"' },
    });
    expect(ruleDraft).toHaveBeenCalledWith({
      groupId: '00gFAKE1',
      expression: 'user.department=="Sales"',
    });
    expect(rule).not.toHaveBeenCalled();
  });

  it('hands a Users report to the report handler, not the user handler', () => {
    const user = vi.fn();
    const usersReport = vi.fn();
    const nav = navigationWith({ user, usersReport });
    expect(nav.canOpenUsersReport()).toBe(true);
    nav.navigateTo({ type: 'user', report: 'sign-in-trouble' });
    expect(usersReport).toHaveBeenCalledWith('sign-in-trouble');
    expect(user).not.toHaveBeenCalled();
    expect(navigationWith({ user }).canOpenUsersReport()).toBe(false);
  });

  it('reports drafting a rule as unreachable without its handler, and does nothing for it', () => {
    const rule = vi.fn();
    const nav = navigationWith({ rule });
    expect(nav.canDraftRule()).toBe(false);
    nav.navigateTo({ type: 'rule', draft: { groupId: '00gFAKE1' } });
    expect(rule).not.toHaveBeenCalled();
  });

  it('reports a kind with no handler as unreachable, and does nothing for it', () => {
    const nav = navigationWith({ group: vi.fn() });
    expect(nav.canNavigateTo('user')).toBe(false);
    expect(() => nav.navigateTo({ type: 'user', id: '00uFAKE1' })).not.toThrow();
  });

  it('is inert outside a provider', () => {
    const nav = renderHook(() => useEntityNavigation()).result.current;
    expect(nav.canNavigateTo('group')).toBe(false);
    expect(nav.canDraftRule()).toBe(false);
  });
});

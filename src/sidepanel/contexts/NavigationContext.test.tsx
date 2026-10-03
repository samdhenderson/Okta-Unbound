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

  it('passes a drafted rule through with the Rules pane', () => {
    const group = vi.fn();
    navigationWith({ group }).navigateTo({
      type: 'group',
      id: '00gFAKE1',
      pane: 'rules',
      draftRule: 'user.department=="Sales"',
    });
    expect(group).toHaveBeenCalledWith('00gFAKE1', {
      pane: 'rules',
      draftRule: 'user.department=="Sales"',
    });
  });

  it('reports a kind with no handler as unreachable, and does nothing for it', () => {
    const nav = navigationWith({ group: vi.fn() });
    expect(nav.canNavigateTo('user')).toBe(false);
    expect(() => nav.navigateTo({ type: 'user', id: '00uFAKE1' })).not.toThrow();
  });

  it('is inert outside a provider', () => {
    const nav = renderHook(() => useEntityNavigation()).result.current;
    expect(nav.canNavigateTo('group')).toBe(false);
  });
});

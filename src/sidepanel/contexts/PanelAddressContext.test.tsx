/**
 * Tests for PanelAddressContext: only the active publisher owns the address,
 * switching the active tab swaps it, a hidden or unmounted publisher leaves
 * nothing stale behind, and without a provider publishing is a no-op. Each tab's
 * last address outlives its deactivation and goes with its publisher.
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, renderHook, screen } from '@testing-library/react';
import {
  PanelAddressProvider,
  usePanelAddress,
  usePanelPlaces,
  usePublishAddress,
  type PanelAddress,
} from './PanelAddressContext';

const GROUPS: PanelAddress = { tabId: 'groups', section: 'Groups', trail: [], name: 'Engineering' };
const USERS: PanelAddress = { tabId: 'users', section: 'Users', trail: [] };

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <PanelAddressProvider>{children}</PanelAddressProvider>
);

describe('usePublishAddress', () => {
  it('publishes only the active publisher', () => {
    const { result } = renderHook(
      () => {
        usePublishAddress(GROUPS, false);
        usePublishAddress(USERS, true);
        return usePanelAddress();
      },
      { wrapper },
    );

    expect(result.current).toEqual(USERS);
  });

  it('swaps the entry when the active tab switches', () => {
    const { result, rerender } = renderHook(
      ({ active }: { active: 'groups' | 'users' }) => {
        usePublishAddress(GROUPS, active === 'groups');
        usePublishAddress(USERS, active === 'users');
        return usePanelAddress();
      },
      { wrapper, initialProps: { active: 'groups' } },
    );
    expect(result.current).toEqual(GROUPS);

    rerender({ active: 'users' });
    expect(result.current).toEqual(USERS);

    rerender({ active: 'groups' });
    expect(result.current).toEqual(GROUPS);
  });

  it('withdraws the entry when its publisher deactivates and none takes over', () => {
    const { result, rerender } = renderHook(
      ({ active }: { active: boolean }) => {
        usePublishAddress(GROUPS, active);
        return usePanelAddress();
      },
      { wrapper, initialProps: { active: true } },
    );
    expect(result.current).toEqual(GROUPS);

    rerender({ active: false });
    expect(result.current).toBeNull();
  });

  it('withdraws the entry when the active publisher passes null', () => {
    const { result, rerender } = renderHook(
      ({ entry }: { entry: PanelAddress | null }) => {
        usePublishAddress(entry, true);
        return usePanelAddress();
      },
      { wrapper, initialProps: { entry: GROUPS as PanelAddress | null } },
    );
    expect(result.current).toEqual(GROUPS);

    rerender({ entry: null });
    expect(result.current).toBeNull();
  });

  it('reflects a changed entry from the same publisher', () => {
    const { result, rerender } = renderHook(
      ({ entry }: { entry: PanelAddress }) => {
        usePublishAddress(entry, true);
        return usePanelAddress();
      },
      { wrapper, initialProps: { entry: GROUPS } },
    );

    const support: PanelAddress = { ...GROUPS, name: 'Support', id: '00gFAKE2' };
    rerender({ entry: support });
    expect(result.current).toEqual(support);
  });

  it('clears the entry when the active publisher unmounts', () => {
    const Publisher = () => {
      usePublishAddress(GROUPS, true);
      return null;
    };
    const Reader = () => <p>{usePanelAddress()?.section ?? 'none'}</p>;
    const Harness = ({ mounted }: { mounted: boolean }) => (
      <PanelAddressProvider>
        <Reader />
        {mounted && <Publisher />}
      </PanelAddressProvider>
    );

    const { rerender } = render(<Harness mounted />);
    expect(screen.getByText('Groups')).toBeInTheDocument();

    rerender(<Harness mounted={false} />);
    expect(screen.getByText('none')).toBeInTheDocument();
  });

  it('is a no-op without a provider', () => {
    const { result } = renderHook(() => {
      usePublishAddress(GROUPS, true);
      return usePanelAddress();
    });

    expect(result.current).toBeNull();
  });
});

describe('usePanelPlaces', () => {
  it('keeps a tab’s last address after it deactivates', () => {
    const { result, rerender } = renderHook(
      ({ active }: { active: 'groups' | 'users' }) => {
        usePublishAddress(GROUPS, active === 'groups');
        usePublishAddress(USERS, active === 'users');
        return usePanelPlaces();
      },
      { wrapper, initialProps: { active: 'groups' } },
    );

    rerender({ active: 'users' });
    expect(result.current.get('groups')).toEqual(GROUPS);
    expect(result.current.get('users')).toEqual(USERS);
  });

  it('holds nothing for a tab that has never been active', () => {
    const { result } = renderHook(
      () => {
        usePublishAddress(GROUPS, false);
        return usePanelPlaces();
      },
      { wrapper },
    );

    expect(result.current.has('groups')).toBe(false);
  });

  it('forgets a tab’s place when its publisher unmounts', () => {
    const Publisher = () => {
      usePublishAddress(GROUPS, true);
      return null;
    };
    const Reader = () => <p>{usePanelPlaces().get('groups')?.name ?? 'none'}</p>;
    const Harness = ({ mounted }: { mounted: boolean }) => (
      <PanelAddressProvider>
        <Reader />
        {mounted && <Publisher />}
      </PanelAddressProvider>
    );

    const { rerender } = render(<Harness mounted />);
    expect(screen.getByText('Engineering')).toBeInTheDocument();

    rerender(<Harness mounted={false} />);
    expect(screen.getByText('none')).toBeInTheDocument();
  });

  it('is empty without a provider', () => {
    const { result } = renderHook(() => usePanelPlaces());
    expect(result.current.size).toBe(0);
  });
});

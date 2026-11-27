/**
 * The panel's history: an armed place is recorded when the reader leaves it, a
 * place passed through without a gesture is not, Back pops without pushing, the
 * same place republished is an update and not a move, and the stack is bounded.
 */
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { PanelAddress } from '../contexts/PanelAddressContext';
import type { TabType } from '../tabs';
import {
  PANEL_HISTORY_LIMIT,
  backTarget,
  initialPanelHistory,
  panelHistoryReducer,
  placeOf,
  usePanelHistory,
  type PanelHistoryAction,
  type PanelPlace,
  type PanelHistoryState,
} from './usePanelHistory';

const place = (key: string, tabId: TabType = 'groups', label = key): PanelPlace => ({
  key,
  tabId,
  label,
});

const AMARA = place('users|root/amara', 'users', 'Amara Okonkwo');
const USERS_ROOT = place('users|root', 'users', 'Users');
const GROUPS_ROOT = place('groups|root', 'groups', 'Groups');
const ENG = place('groups|root/eng', 'groups', 'Engineering');

/** Run `actions` from the empty history. */
const run = (...actions: PanelHistoryAction[]): PanelHistoryState =>
  actions.reduce(panelHistoryReducer, initialPanelHistory);
const arrive = (p: PanelPlace): PanelHistoryAction => ({ type: 'arrive', place: p });
const ARM: PanelHistoryAction = { type: 'arm' };
const BACK: PanelHistoryAction = { type: 'back' };

describe('panelHistoryReducer', () => {
  it('has nowhere to go back to at first', () => {
    expect(backTarget(run(arrive(AMARA)))).toBeNull();
  });

  it('records a place the reader acted in when they leave it', () => {
    const state = run(arrive(AMARA), ARM, arrive(ENG));
    expect(backTarget(state)).toBe(AMARA);
  });

  it('does not record a place left with no gesture in it', () => {
    expect(backTarget(run(arrive(AMARA), arrive(ENG)))).toBeNull();
  });

  it('skips the rungs a cross-section link passes through on its way', () => {
    // Amara → (click a group) → the Groups tab's old rung for a render → Engineering.
    const state = run(arrive(AMARA), ARM, arrive(GROUPS_ROOT), arrive(ENG));
    expect(state.entries).toEqual([AMARA]);
    expect(backTarget(state)).toBe(AMARA);
  });

  it('treats the same place republished as an update — its name finished loading', () => {
    const loaded = { ...ENG, label: 'Engineering (loaded)' };
    const state = run(arrive(AMARA), ARM, arrive(ENG), arrive(loaded));
    expect(state.entries).toEqual([AMARA]);
    expect(state.current).toBe(loaded);
  });

  it('pops on Back and records nothing on the way to the target', () => {
    // The press on Back arms the place it leaves; Back disarms it again.
    const state = run(arrive(AMARA), ARM, arrive(ENG), ARM, BACK, arrive(AMARA));
    expect(state.entries).toEqual([]);
    expect(state.current).toBe(AMARA);
    expect(backTarget(state)).toBeNull();
  });

  it('returns through several places across sections, newest first', () => {
    let state = run(arrive(USERS_ROOT), ARM, arrive(AMARA), ARM, arrive(ENG));
    expect(backTarget(state)).toBe(AMARA);
    state = [ARM, BACK, arrive(AMARA)].reduce(panelHistoryReducer, state);
    expect(backTarget(state)).toBe(USERS_ROOT);
  });

  it('keeps at most the limit, dropping the oldest', () => {
    let state = run(arrive(place('p0')));
    for (let i = 1; i <= PANEL_HISTORY_LIMIT + 5; i += 1) {
      state = [ARM, arrive(place(`p${i}`))].reduce(panelHistoryReducer, state);
    }
    expect(state.entries).toHaveLength(PANEL_HISTORY_LIMIT);
    expect(state.entries[0].key).toBe('p5');
  });

  it('does nothing on Back with nowhere to go', () => {
    const state = run(arrive(AMARA));
    expect(panelHistoryReducer(state, BACK)).toBe(state);
  });
});

describe('placeOf', () => {
  it('names a place by its tab and rung, and calls it by the entity', () => {
    const restore = vi.fn();
    const address: PanelAddress = {
      tabId: 'groups',
      section: 'Groups',
      trail: [],
      name: 'Engineering',
      place: 'view-stack-root/00gFAKE1',
      restore,
    };
    expect(placeOf(address)).toEqual({
      key: 'groups|view-stack-root/00gFAKE1',
      tabId: 'groups',
      label: 'Engineering',
      restore,
    });
  });

  it('calls a section root by the section, and a tab with no stack is one place', () => {
    expect(placeOf({ tabId: 'apps', section: 'Apps', trail: [] })).toMatchObject({
      key: 'apps|',
      label: 'Apps',
    });
  });
});

describe('usePanelHistory', () => {
  const at = (tabId: TabType, name: string, restore?: () => void): PanelAddress => ({
    tabId,
    section: tabId,
    trail: [],
    name,
    place: name,
    restore,
  });

  it('goes back: shows the section, then puts its rung back', () => {
    const onNavigate = vi.fn();
    const restoreAmara = vi.fn();
    const { result, rerender } = renderHook(
      ({ address }: { address: PanelAddress | null }) => usePanelHistory({ address, onNavigate }),
      { initialProps: { address: at('users', 'Amara Okonkwo', restoreAmara) } },
    );
    expect(result.current.target).toBeNull();

    act(() => result.current.arm());
    rerender({ address: at('groups', 'Engineering') });
    expect(result.current.target?.label).toBe('Amara Okonkwo');

    act(() => result.current.back());
    expect(onNavigate).toHaveBeenCalledWith('users');
    expect(restoreAmara).toHaveBeenCalledOnce();

    rerender({ address: at('users', 'Amara Okonkwo', restoreAmara) });
    expect(result.current.target).toBeNull();
  });

  it('ignores the gap between one tab withdrawing and the next publishing', () => {
    const { result, rerender } = renderHook(
      ({ address }: { address: PanelAddress | null }) =>
        usePanelHistory({ address, onNavigate: vi.fn() }),
      {
        initialProps: { address: at('users', 'Amara Okonkwo') } as { address: PanelAddress | null },
      },
    );
    act(() => result.current.arm());
    rerender({ address: null });
    rerender({ address: at('groups', 'Engineering') });
    expect(result.current.target?.label).toBe('Amara Okonkwo');
  });
});

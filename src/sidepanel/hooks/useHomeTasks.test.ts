/**
 * Tests for Home's task wiring: a press navigates, or opens a chooser that navigates for what is picked; pulling the Okta tab's entity in
 * selects its kind; switching kinds closes the chooser and keeps the subject.
 */
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { EntityNavigation } from '../contexts/NavigationContext';
import type { HomeSubject } from './useHomeSubject';
import { useHomeTasks } from './useHomeTasks';
import type { SubjectRef } from '../components/home/spine/taskRegistry';

const ENG: SubjectRef = { kind: 'group', id: '00gFAKE0000000000001', name: 'Engineering' };

function setup(home: Partial<HomeSubject> = {}) {
  const nav: EntityNavigation = {
    navigateTo: vi.fn(),
    canNavigateTo: () => true,
    canDraftRule: () => true,
    canOpenUsersReport: () => true,
  };
  const subject: HomeSubject = {
    subject: null,
    offer: null,
    moved: false,
    offerIsFree: true,
    facts: { loading: false, memberCount: null, groupType: null },
    use: vi.fn(),
    stop: vi.fn(),
    ...home,
  };
  const hook = renderHook(() => useHomeTasks({ nav, home: subject }));
  return { nav, subject, ...hook };
}

describe('useHomeTasks', () => {
  it('opens on Users and lists its rows', () => {
    const { result } = setup();
    expect(result.current.kind).toBe('users');
    expect(result.current.view.rows[0].label).toBe('View group membership sources');
  });

  it('opens a chooser on a row with no subject, and navigates for what is picked', () => {
    const { result, nav } = setup();
    act(() => result.current.press(result.current.view.rows[2]));
    expect(result.current.chooser).toMatchObject({
      rowId: 'apps',
      title: 'View apps and their sources',
    });
    expect(nav.navigateTo).not.toHaveBeenCalled();
    act(() => result.current.pick({ kind: 'user', id: '00uFAKE2', name: 'Grace Hopper' }));
    expect(nav.navigateTo).toHaveBeenCalledWith({ type: 'user', id: '00uFAKE2', pane: 'apps' });
    expect(result.current.chooser).toBeNull();
  });

  it('closes the chooser on a second press of its row, and on a change of kind', () => {
    const { result } = setup();
    const row = result.current.view.rows[0];
    act(() => result.current.press(row));
    act(() => result.current.press(row));
    expect(result.current.chooser).toBeNull();
    act(() => result.current.press(row));
    act(() => result.current.setKind('groups'));
    expect(result.current.chooser).toBeNull();
  });

  it('compares the subject with the user picked in a row’s chooser', () => {
    const ada: SubjectRef = { kind: 'user', id: '00uFAKE0000000000001', name: 'Ada Lovelace' };
    const { result, nav } = setup({ subject: ada });
    const compare = result.current.view.rows.find((row) => row.id === 'compare');
    if (!compare) throw new Error('Missing Compare');
    act(() => result.current.press(compare));
    expect(result.current.chooser).toMatchObject({ rowId: 'compare' });
    act(() => result.current.pick({ kind: 'user', id: '00uFAKE2', name: 'Grace Hopper' }));
    expect(nav.navigateTo).toHaveBeenCalledWith({
      type: 'user',
      id: ada.id,
      compareWith: '00uFAKE2',
    });
  });

  it('asks for both users of Compare in place, then opens the comparison', () => {
    const { result, nav } = setup();
    const compare = result.current.view.rows.find((row) => row.id === 'compare');
    if (!compare) throw new Error('Missing Compare');
    act(() => result.current.press(compare));
    expect(result.current.chooser).toMatchObject({
      rowId: 'compare',
      step: 1,
      kind: 'user',
      title: 'Compare two users',
    });
    const ada = { kind: 'user', id: '00uFAKE1', name: 'Ada Lovelace' } as const;
    // The chooser closes before it reports a pick, as Popover does.
    act(() => {
      result.current.closeChooser();
      result.current.pick(ada);
    });
    expect(nav.navigateTo).not.toHaveBeenCalled();
    expect(result.current.chooser).toEqual({
      rowId: 'compare',
      step: 2,
      kind: 'user',
      title: 'Compare Ada Lovelace with another user',
      exclude: ada.id,
    });
    act(() => {
      result.current.closeChooser();
      result.current.pick({ kind: 'user', id: '00uFAKE2', name: 'Grace Hopper' });
    });
    expect(nav.navigateTo).toHaveBeenCalledWith({
      type: 'user',
      id: ada.id,
      compareWith: '00uFAKE2',
    });
    expect(result.current.chooser).toBeNull();
  });

  it('forgets a first pick when its chooser closes', () => {
    const { result } = setup();
    const compare = result.current.view.rows.find((row) => row.id === 'compare');
    if (!compare) throw new Error('Missing Compare');
    act(() => result.current.press(compare));
    act(() => result.current.pick({ kind: 'user', id: '00uFAKE1', name: 'Ada Lovelace' }));
    act(() => result.current.closeChooser());
    act(() => result.current.press(compare));
    expect(result.current.chooser).toMatchObject({ step: 1, title: 'Compare two users' });
  });

  it('navigates at once for a row the subject answers', () => {
    const { result, nav } = setup({ subject: ENG });
    act(() => result.current.setKind('groups'));
    act(() => result.current.press(result.current.view.rows[2]));
    expect(nav.navigateTo).toHaveBeenCalledWith({ type: 'group', id: ENG.id, pane: 'rules' });
  });

  it('selects the subject’s kind when the Okta tab’s entity is pulled in', () => {
    const { result, subject } = setup({ offer: ENG });
    act(() => result.current.use());
    expect(subject.use).toHaveBeenCalled();
    expect(result.current.kind).toBe('groups');
  });
});

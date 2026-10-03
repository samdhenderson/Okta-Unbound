/**
 * The app-level refresh control's contract. Two properties are pinned:
 *
 * **The subject is whatever the panel is showing.** A rung claims the control while it is
 * on screen and releases it when it is not, and the chrome acts on the claim rather than
 * on any per-tab configuration.
 *
 * **A press invalidates exactly that rung's keys and no more.** `invalidate` takes a
 * prefix, so one segment too few turns "re-read this group" into a re-walk of the org,
 * invisibly at the call site. Both cases assert the entries that must survive as well as
 * the ones that must go.
 */
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { peek, resetEntityCache, setEntry } from '../cache/entityCache';
import { cacheKeys } from '../cache/keys';
import { invalidateGroupDetail } from '../cache/rungInvalidation';
import { useRefreshSubject, useAppRefresh } from './useRefreshSubject';
// Imported for its import-time `registerDerived('memberSource', 'groupMembers')`
// wiring — the cascade under test is that registration, not a re-declaration of
// it here.
import '../cache/memberSourceCache';

const GROUP_ID = '00gFAKEGROUP1';
const OTHER_GROUP_ID = '00gFAKEGROUP2';
const USER_ID = '00uFAKEUSER1';
const ORIGIN = 'https://example.okta.com';

/** The chrome's half: reads whichever rung has claimed the control and fires it. */
const TopBar: React.FC<{ refetch: () => void }> = ({ refetch }) => {
  const { subjectName, refresh } = useAppRefresh(refetch);
  return (
    <button type="button" onClick={refresh}>
      {subjectName === null ? 'Refresh' : `Refresh ${subjectName}`}
    </button>
  );
};

/** A rung's half: claims the control while it is the one on screen. */
const Rung: React.FC<{ name: string; run: () => void; isActive?: boolean }> = ({
  name,
  run,
  isActive = true,
}) => {
  useRefreshSubject(name, run, isActive);
  return null;
};

/** Seed one entry in every family a press might plausibly reach. */
function seedCache(): void {
  setEntry(cacheKeys.groupMembers(GROUP_ID), ['member']);
  setEntry(cacheKeys.memberSource(GROUP_ID), { direct: 1 });
  setEntry(cacheKeys.mfaScan(GROUP_ID), new Map());
  setEntry(cacheKeys.groupMembers(OTHER_GROUP_ID), ['member']);
  setEntry(cacheKeys.memberSource(OTHER_GROUP_ID), { direct: 1 });
  setEntry(cacheKeys.mfaScan(OTHER_GROUP_ID), new Map());
  setEntry(cacheKeys.userMemberships(USER_ID), []);
  setEntry(cacheKeys.apps(ORIGIN), []);
  setEntry(cacheKeys.policies(ORIGIN, 'ACCESS_POLICY'), []);
  setEntry(cacheKeys.ruleInventory(ORIGIN), []);
}

/** Which of the seeded keys are still present. */
function survivors(): string[] {
  const entries: [string, unknown][] = [
    [`groupMembers/${GROUP_ID}`, peek(cacheKeys.groupMembers(GROUP_ID))],
    [`memberSource/${GROUP_ID}`, peek(cacheKeys.memberSource(GROUP_ID))],
    [`mfaScan/${GROUP_ID}`, peek(cacheKeys.mfaScan(GROUP_ID))],
    [`groupMembers/${OTHER_GROUP_ID}`, peek(cacheKeys.groupMembers(OTHER_GROUP_ID))],
    [`memberSource/${OTHER_GROUP_ID}`, peek(cacheKeys.memberSource(OTHER_GROUP_ID))],
    [`mfaScan/${OTHER_GROUP_ID}`, peek(cacheKeys.mfaScan(OTHER_GROUP_ID))],
    [`userMemberships/${USER_ID}`, peek(cacheKeys.userMemberships(USER_ID))],
    ['apps', peek(cacheKeys.apps(ORIGIN))],
    ['policies', peek(cacheKeys.policies(ORIGIN, 'ACCESS_POLICY'))],
    ['ruleInventory', peek(cacheKeys.ruleInventory(ORIGIN))],
  ];
  return entries.filter(([, value]) => value !== null).map(([name]) => name);
}

beforeEach(() => {
  resetEntityCache();
});

describe('the app-level refresh control', () => {
  it('names its subject in the accessible name, and shows no name when unclaimed', async () => {
    const { rerender } = render(<TopBar refetch={() => {}} />);
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();

    rerender(
      <>
        <Rung name="Payments Team" run={() => {}} />
        <TopBar refetch={() => {}} />
      </>,
    );
    expect(screen.getByRole('button', { name: 'Refresh Payments Team' })).toBeInTheDocument();
  });

  it('ignores a rung that is mounted but not on screen', () => {
    render(
      <>
        <Rung name="the rules list" run={() => {}} isActive={false} />
        <TopBar refetch={() => {}} />
      </>,
    );
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
  });

  it('acts on the pushed detail rung, and restores the list rung when it pops', () => {
    const { rerender } = render(
      <>
        <Rung name="the groups list" run={() => {}} />
        <Rung name="Payments Team" run={() => {}} />
        <TopBar refetch={() => {}} />
      </>,
    );
    expect(screen.getByRole('button', { name: 'Refresh Payments Team' })).toBeInTheDocument();

    rerender(
      <>
        <Rung name="the groups list" run={() => {}} />
        <TopBar refetch={() => {}} />
      </>,
    );
    expect(screen.getByRole('button', { name: 'Refresh the groups list' })).toBeInTheDocument();
  });

  describe('what a press invalidates', () => {
    it('on a list rung, re-runs the loader and drops no cache entry at all', async () => {
      const uev = userEvent.setup();
      seedCache();
      const before = survivors();
      const loadApps = vi.fn();

      render(
        <>
          <Rung name="the apps list" run={loadApps} />
          <TopBar refetch={() => {}} />
        </>,
      );
      await uev.click(screen.getByRole('button', { name: 'Refresh the apps list' }));

      expect(loadApps).toHaveBeenCalledTimes(1);
      // The list rungs re-fetch through their own loaders' `force` path, so a
      // press must not reach `entityCache` at all. Anything dropped here is
      // work some *other* rung already paid for.
      expect(survivors()).toEqual(before);
    });

    it("on a detail rung, drops that group's three keys and nothing else", async () => {
      const uev = userEvent.setup();
      seedCache();
      const reloadRungHooks = vi.fn();

      render(
        <>
          <Rung
            name="Payments Team"
            run={() => {
              invalidateGroupDetail(GROUP_ID);
              reloadRungHooks();
            }}
          />
          <TopBar refetch={() => {}} />
        </>,
      );
      await uev.click(screen.getByRole('button', { name: 'Refresh Payments Team' }));

      expect(reloadRungHooks).toHaveBeenCalledTimes(1);
      expect(survivors()).toEqual([
        `groupMembers/${OTHER_GROUP_ID}`,
        `memberSource/${OTHER_GROUP_ID}`,
        `mfaScan/${OTHER_GROUP_ID}`,
        `userMemberships/${USER_ID}`,
        'apps',
        'policies',
        'ruleInventory',
      ]);
    });

    it("cascades the group's member-source breakdown off its roster", () => {
      seedCache();
      act(() => invalidateGroupDetail(GROUP_ID));
      // Not invalidated by name — `registerDerived('memberSource', 'groupMembers')`
      // is what drops it, and a breakdown outliving the roster it summarises is a
      // wrong count on screen rather than a stale one.
      expect(peek(cacheKeys.memberSource(GROUP_ID))).toBeNull();
    });
  });
});

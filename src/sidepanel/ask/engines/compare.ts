/**
 * @module sidepanel/ask/engines/compare
 * @description Compare's engine: what two users hold that the other does not.
 *
 * Four reads — each user's groups and apps — as one tracked operation. The
 * group diff needs both group walks whole; without them there is no answer. The
 * app diff needs both app walks whole; without them the answer carries **no**
 * app claim, not a partial one, because "only Joe has Salesforce" from a short
 * list is a claim the data does not support.
 *
 * How a user holds an app is reported as Okta reported it (`Grant`): a granting
 * group is named only when Okta named it and it is one of that user's groups.
 */
import type { UserAppAssignment } from '../../hooks/useOktaApi/userOperations';
import type { AppReach, CompareAnswer, Grant } from '../answers';
import type { AskProgress } from '../reducer';
import type { EntityRef } from '../slots';
import { readUserApps, readUserGroups } from './reads';
import type { AskEngine } from './types';

/** One of the four reads. */
interface Read {
  side: 'a' | 'b';
  what: 'groups' | 'apps';
}

/** Group reads first: they are the half without which nothing is said. */
const READS: Read[] = [
  { side: 'a', what: 'groups' },
  { side: 'b', what: 'groups' },
  { side: 'a', what: 'apps' },
  { side: 'b', what: 'apps' },
];

const STEP: Record<Read['what'], AskProgress['step']> = {
  groups: 'user-groups',
  apps: 'user-apps',
};

/** The entities in `from` whose id is absent from `other`. */
function onlyIn(from: EntityRef[], other: EntityRef[]): EntityRef[] {
  const ids = new Set(other.map((ref) => ref.id));
  return from.filter((ref) => !ids.has(ref.id));
}

/** The number of ids `a` and `b` share. */
function sharedCount(a: EntityRef[], b: EntityRef[]): number {
  const ids = new Set(b.map((ref) => ref.id));
  return a.filter((ref) => ids.has(ref.id)).length;
}

const appRef = (app: UserAppAssignment): EntityRef => ({
  kind: 'app',
  id: app.id,
  name: app.label,
});

/**
 * How a user holds one app, from the row Okta returned and the user's groups.
 *
 * @param app - The assignment row.
 * @param groups - The user's complete group list, to name the granting group.
 */
export function grantOf(app: UserAppAssignment, groups: EntityRef[]): Grant {
  if (app.scope === 'USER') return { scope: 'USER' };
  const via = groups.find((group) => group.id === app.grantGroupId) ?? null;
  if (app.scope === 'GROUP') return { scope: 'GROUP', via };
  // No scope reported, but Okta named the group the assignment came through.
  return via ? { scope: 'GROUP', via } : { scope: 'unreported' };
}

/** One user's reach to the narrowing app. */
function reachOf(appId: string, apps: UserAppAssignment[], groups: EntityRef[]): AppReach {
  const row = apps.find((app) => app.id === appId);
  return row ? { reaches: true, grant: grantOf(row, groups) } : { reaches: false };
}

/** Compare's engine. */
export const runCompare: AskEngine = async ({ api, onProgress }, slots) => {
  const { u1: a, u2: b, app: focusApp } = slots;
  if (!a || !b) return { kind: 'failed', reason: 'request-failed' };

  const groups: Partial<Record<Read['side'], EntityRef[] | null>> = {};
  const apps: Partial<Record<Read['side'], { apps: UserAppAssignment[]; complete: boolean }>> = {};
  let done = 0;

  const outcome = await api.runOperation(
    'Compare two users',
    READS,
    async (read) => {
      onProgress({ step: STEP[read.what], done, total: READS.length });
      const user = read.side === 'a' ? a : b;
      if (read.what === 'groups') groups[read.side] = await readUserGroups(api, user.id);
      else apps[read.side] = await readUserApps(api, user.id);
      done += 1;
    },
    { message: (p) => `Comparing two users (${p.completed}/${p.total})` },
  );

  const groupsA = groups.a;
  const groupsB = groups.b;
  if (!groupsA || !groupsB) {
    return { kind: 'failed', reason: outcome.cancelled ? 'stopped' : 'request-failed' };
  }

  const established: EntityRef[] = [a, b];
  const onlyA = onlyIn(groupsA, groupsB);
  const onlyB = onlyIn(groupsB, groupsA);
  const base = {
    verb: 'compare' as const,
    a,
    b,
    groups: { onlyA, onlyB, shared: sharedCount(groupsA, groupsB) },
  };

  const appsA = apps.a;
  const appsB = apps.b;
  if (!appsA?.complete || !appsB?.complete) {
    const answer: CompareAnswer = {
      ...base,
      completeness: { partial: outcome.cancelled ? 'walk-stopped' : 'walk-failed' },
      established: [...established, ...onlyA, ...onlyB],
    };
    return { kind: 'answer', answer };
  }

  const refsA = appsA.apps.map(appRef);
  const refsB = appsB.apps.map(appRef);
  const appsOnlyA = onlyIn(refsA, refsB);
  const appsOnlyB = onlyIn(refsB, refsA);
  const focus = focusApp
    ? {
        app: focusApp,
        a: reachOf(focusApp.id, appsA.apps, groupsA),
        b: reachOf(focusApp.id, appsB.apps, groupsB),
      }
    : null;

  // A granting group the narrowing app named is established too: it is on screen.
  const grantGroups = focus
    ? [focus.a, focus.b].flatMap((reach) =>
        reach.reaches && reach.grant.scope === 'GROUP' && reach.grant.via ? [reach.grant.via] : [],
      )
    : [];

  const answer: CompareAnswer = {
    ...base,
    completeness: 'complete',
    apps: { onlyA: appsOnlyA, onlyB: appsOnlyB, shared: sharedCount(refsA, refsB) },
    focus,
    established: [
      ...established,
      ...(focus ? [focus.app] : []),
      ...onlyA,
      ...onlyB,
      ...appsOnlyA,
      ...appsOnlyB,
      ...grantGroups,
    ],
  };
  return { kind: 'answer', answer };
};

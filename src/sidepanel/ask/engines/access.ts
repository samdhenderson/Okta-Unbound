/**
 * @module sidepanel/ask/engines/access
 * @description Access's engine: can this user reach this app, and if not,
 * what stands between them.
 *
 * The answer turns on one record: the user's assignment to the app, read by id.
 * Present, it is a yes with the scope Okta reports — and any granting group the
 * user also holds is named beside it, because a user-level assignment and a
 * group are two ways in and Okta reports only one scope per pair. A 404 is a
 * no, stated only once the app's groups are walked whole (so every way in is
 * known); a walk short of that withholds the answer with its reason.
 *
 * A 404 for a user who is in one of the app's groups contradicts itself: Okta
 * assigns the app to every member of such a group. Neither read is picked over
 * the other; a third settles it — the user's own app list, which carries the
 * scope Okta reports for each assignment. Listed, it is a yes with that scope
 * (a user-level assignment reads as one, whatever group they also hold);
 * absent from a complete list, or a list that did not finish, it is withheld.
 * That also makes every path a "no" lists a group the user is not in.
 *
 * For each way in the engine reports how that group gets members: an
 * app-sourced group is fed by its app, never a rule; otherwise every rule that
 * targets the group is assessed against the user, whole, with their complete
 * group list (`shared/membership/qualification`). A clause the evaluator
 * cannot read is withheld as `unevaluable`, never rounded to a failure.
 */
import { groupContextOfGroups } from '../../../shared/membership/groupContext';
import type { FormattedRule } from '../../../shared/types';
import { obtainRuleInventory } from '../../hooks/ruleInventory';
import type { QualificationSubjectResult } from '../../hooks/useOktaApi/qualificationSubject';
import { accessPaths } from '../accessPaths';
import type { AccessAnswer, Grant } from '../answers';
import type { EntityRef } from '../slots';
import {
  readAppGrantingGroups,
  readAppUser,
  readUserApps,
  readUserGroups,
  type AppUserRead,
  type GrantingGroup,
} from './reads';
import type { AskApi, AskEngine } from './types';
import { createLogger } from '../../../shared/utils/logger';

const log = createLogger('askAccess');

/** One of the three independent reads a "no" needs. */
type Leg = 'app-groups' | 'subject' | 'rules';
const LEGS: Leg[] = ['app-groups', 'subject', 'rules'];

/** Access's engine. */
export const runAccess: AskEngine = async ({ api, oktaOrigin, onProgress }, slots) => {
  const { u1: user, tgt: app } = slots;
  if (!user || !app) return { kind: 'failed', reason: 'request-failed' };
  const base = { verb: 'access' as const, user, app };

  onProgress({ step: 'assignment', done: 0, total: null });
  const assignment = await readAppUser(api, app.id, user.id);

  if (assignment.kind === 'failed') {
    const answer: AccessAnswer = {
      ...base,
      completeness: { partial: 'walk-failed' },
      outcome: { kind: 'withheld', reason: 'assignment-unread' },
      established: [user, app],
    };
    return { kind: 'answer', answer };
  }

  if (assignment.kind === 'assigned') {
    const { grant, alsoVia } = await readWaysIn(api, user, app, assignment);
    const via = grant.scope === 'GROUP' && grant.via ? [grant.via] : [];
    const answer: AccessAnswer = {
      ...base,
      completeness: 'complete',
      outcome: { kind: 'yes', grant, alsoVia },
      established: [user, app, ...via, ...(alsoVia ?? [])],
    };
    return { kind: 'answer', answer };
  }

  let granting: GrantingGroup[] | null = null;
  let subject: QualificationSubjectResult | null = null;
  let rules: FormattedRule[] | null = null;
  let done = 0;
  const STEP = { 'app-groups': 'app-groups', subject: 'user-groups', rules: 'rules' } as const;

  const outcome = await api.runOperation(
    'Check why a user cannot reach an app',
    LEGS,
    async (leg) => {
      onProgress({ step: STEP[leg], done, total: LEGS.length });
      if (leg === 'app-groups') granting = await readAppGrantingGroups(api, app.id);
      else if (leg === 'subject') subject = await api.loadQualificationSubject(user.id);
      else rules = await obtainRuleInventory(api.makeApiRequest, oktaOrigin);
      done += 1;
    },
    { message: (p) => `Checking app access (${p.completed}/${p.total})` },
  );

  // Re-read through a typed local: the closures above assigned these.
  const groups = granting as GrantingGroup[] | null;
  const who = subject as QualificationSubjectResult | null;
  const inventory = rules as FormattedRule[] | null;

  if (!groups) {
    const answer: AccessAnswer = {
      ...base,
      completeness: { partial: outcome.cancelled ? 'walk-stopped' : 'walk-failed' },
      outcome: { kind: 'withheld', reason: 'app-groups-incomplete' },
      established: [user, app],
    };
    return { kind: 'answer', answer };
  }
  // Without the whole user and their groups no rule can be assessed honestly.
  if (!who?.ok) return { kind: 'failed', reason: outcome.cancelled ? 'stopped' : 'request-failed' };

  // Okta assigns an app to every member of a group the app is assigned to, so
  // a 404 for a user in one of those groups contradicts itself. The user's own
  // app list settles it — and it is what makes every path below one the user
  // is genuinely not in.
  const memberOf = new Set(who.groups.map((group) => group.id));
  const held = groups.find(({ ref }) => memberOf.has(ref.id));
  if (held) {
    const listed = await readUserApps(api, user.id);
    const row = listed.apps.find((entry) => entry.id === app.id);
    if (row) {
      const { grant, alsoVia } = waysIn(
        { kind: 'assigned', scope: row.scope, grantGroupId: row.grantGroupId },
        groups.map(({ ref }) => ref),
        who.groups.map((group): EntityRef => ({
          kind: 'group',
          id: group.id,
          name: group.profile.name,
        })),
      );
      const via = grant.scope === 'GROUP' && grant.via ? [grant.via] : [];
      const answer: AccessAnswer = {
        ...base,
        completeness: 'complete',
        outcome: { kind: 'yes', grant, alsoVia },
        established: [user, app, ...via, ...(alsoVia ?? [])],
      };
      return { kind: 'answer', answer };
    }
    // Identifiers only.
    log.warn('No assignment reported for a user in a granting group', {
      appId: app.id,
      groupId: held.ref.id,
      appListComplete: listed.complete,
    });
    const answer: AccessAnswer = {
      ...base,
      completeness: { partial: 'walk-failed' },
      outcome: { kind: 'withheld', reason: 'assignment-contradicts-groups' },
      established: [user, app, held.ref],
    };
    return { kind: 'answer', answer };
  }

  const assessed = { user: who.user, groupContext: groupContextOfGroups(who.groups) };
  const { paths, rulesChecked } = accessPaths(groups, inventory, assessed);

  const answer: AccessAnswer = {
    ...base,
    completeness: 'complete',
    outcome: { kind: 'no', paths, rulesChecked },
    established: [user, app, ...paths.map((path): EntityRef => path.group)],
  };
  return { kind: 'answer', answer };
};

/** The yes path's two reads, as one operation. */
type YesLeg = 'app-groups' | 'user-groups';
const YES_LEGS: YesLeg[] = ['app-groups', 'user-groups'];

/** How an assigned user reaches the app: the two reads {@link waysIn} needs, as one operation. */
async function readWaysIn(
  api: AskApi,
  user: EntityRef,
  app: EntityRef,
  assignment: Extract<AppUserRead, { kind: 'assigned' }>,
): Promise<{ grant: Grant; alsoVia: EntityRef[] | null }> {
  let granting: GrantingGroup[] | null = null;
  let held: EntityRef[] | null = null;
  await api.runOperation(
    'Check which groups also grant an app',
    YES_LEGS,
    async (leg) => {
      if (leg === 'app-groups') granting = await readAppGrantingGroups(api, app.id);
      else held = await readUserGroups(api, user.id);
    },
    { message: (p) => `Checking app access (${p.completed}/${p.total})` },
  );
  const appGroups = (granting as GrantingGroup[] | null)?.map(({ ref }) => ref) ?? null;
  return waysIn(assignment, appGroups, held as EntityRef[] | null);
}

/**
 * The grant an assignment reports, and every other granting group the user
 * holds. The group named by a `GROUP` scope is resolved against the app's
 * groups first (they carry names), then the user's.
 */
function waysIn(
  assignment: Extract<AppUserRead, { kind: 'assigned' }>,
  appGroups: EntityRef[] | null,
  userGroups: EntityRef[] | null,
): { grant: Grant; alsoVia: EntityRef[] | null } {
  const named = [...(appGroups ?? []), ...(userGroups ?? [])].find(
    (group) => group.id === assignment.grantGroupId,
  );
  const grant: Grant =
    assignment.scope === 'USER'
      ? { scope: 'USER' }
      : assignment.scope === 'GROUP'
        ? { scope: 'GROUP', via: named ?? null }
        : // No scope reported, but Okta named the group the assignment came through.
          named
          ? { scope: 'GROUP', via: named }
          : { scope: 'unreported' };

  if (!appGroups || !userGroups) return { grant, alsoVia: null };
  const memberOf = new Set(userGroups.map((group) => group.id));
  const viaId = grant.scope === 'GROUP' ? grant.via?.id : undefined;
  const alsoVia = appGroups.filter((group) => memberOf.has(group.id) && group.id !== viaId);
  return { grant, alsoVia };
}

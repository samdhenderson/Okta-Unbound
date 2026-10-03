/**
 * @module sidepanel/ask/engines/access
 * @description Access's engine: can this user reach this app, and if not,
 * what stands between them.
 *
 * "Yes" is read straight off the user's app assignments, with how Okta says it
 * was granted. "No" is stated only after **two** complete walks — the user's
 * apps (so absence is real) and the app's assigned groups (so every way in is
 * known); either one short withholds the answer with its reason.
 *
 * For each way in the engine reports how that group gets members: an
 * app-sourced group is fed by its app, never a rule; otherwise every rule that
 * targets the group is assessed against the user, whole, with their complete
 * group list (`shared/membership/qualification`). A clause the evaluator
 * cannot read is withheld as `unevaluable`, never rounded to a failure.
 */
import { assessRuleForUser } from '../../../shared/membership/qualification';
import { groupContextOfGroups } from '../../../shared/membership/groupContext';
import { targetGroupIdsOf } from '../../../shared/membership/ruleExpression';
import type { RuleUserVerdict } from '../../../shared/membership/qualificationTypes';
import type { FormattedRule } from '../../../shared/types';
import { obtainRuleInventory } from '../../hooks/ruleInventory';
import type { QualificationSubjectResult } from '../../hooks/useOktaApi/qualificationSubject';
import type { AccessAnswer, AccessPath, RuleVerdict } from '../answers';
import type { EntityRef } from '../slots';
import { grantOf } from './compare';
import { readAppGrantingGroups, readUserApps, readUserGroups, type GrantingGroup } from './reads';
import type { AskEngine } from './types';

/** A rule × user verdict, as the evidence Access shows. */
export function ruleVerdictOf(verdict: RuleUserVerdict): RuleVerdict {
  switch (verdict.headline) {
    case 'does-not-match':
      return {
        kind: 'fails',
        clauses: (verdict.failure?.failingClauses ?? []).map((clause) => clause.expressionText),
      };
    case 'undetermined':
      return { kind: 'unevaluable' };
    case 'grants':
      return { kind: 'matches' };
    case 'inactive-would-match':
      return { kind: 'inactive-would-match' };
    case 'excluded':
      return { kind: 'excluded' };
  }
}

/** The fewest clauses the user fails on a path; paths with no failing rule sort last. */
function failingClauseCount(path: AccessPath): number {
  if (path.feed !== 'rules') return Number.POSITIVE_INFINITY;
  const counts = path.rules.flatMap(({ verdict }) =>
    verdict.kind === 'fails' ? [verdict.clauses.length] : [],
  );
  return counts.length === 0 ? Number.POSITIVE_INFINITY : Math.min(...counts);
}

/** One of the three independent reads a "no" needs. */
type Leg = 'app-groups' | 'subject' | 'rules';
const LEGS: Leg[] = ['app-groups', 'subject', 'rules'];

/** Access's engine. */
export const runAccess: AskEngine = async ({ api, oktaOrigin, onProgress }, slots) => {
  const { u1: user, tgt: app } = slots;
  if (!user || !app) return { kind: 'failed', reason: 'request-failed' };
  const base = { verb: 'access' as const, user, app };

  onProgress({ step: 'user-apps', done: 0, total: null });
  const userApps = await readUserApps(api, user.id);
  const row = userApps.apps.find((assigned) => assigned.id === app.id);

  if (row) {
    // Naming the granting group needs the user's groups; a scope needs nothing more.
    const needsGroups = row.scope !== 'USER' && row.grantGroupId !== undefined;
    const groups = needsGroups ? ((await readUserGroups(api, user.id)) ?? []) : [];
    const grant = grantOf(row, groups);
    const answer: AccessAnswer = {
      ...base,
      completeness: 'complete',
      outcome: { kind: 'yes', grant },
      established: [user, app, ...(grant.scope === 'GROUP' && grant.via ? [grant.via] : [])],
    };
    return { kind: 'answer', answer };
  }

  if (!userApps.complete) {
    const answer: AccessAnswer = {
      ...base,
      completeness: { partial: 'walk-failed' },
      outcome: { kind: 'withheld', reason: 'user-apps-incomplete' },
      established: [user, app],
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

  const assessed = { user: who.user, groupContext: groupContextOfGroups(who.groups) };
  let rulesChecked = 0;
  const paths: AccessPath[] = groups.map(({ ref, type }): AccessPath => {
    if (type === 'APP_GROUP') return { group: ref, feed: 'app-managed' };
    if (!inventory) return { group: ref, feed: 'rules-unavailable' };
    const feeding = inventory.filter((rule) => targetGroupIdsOf(rule).includes(ref.id));
    rulesChecked += feeding.length;
    return {
      group: ref,
      feed: 'rules',
      rules: feeding.map((rule) => ({
        rule: { id: rule.id, name: rule.name },
        verdict: ruleVerdictOf(assessRuleForUser(rule, assessed)),
      })),
    };
  });
  paths.sort((a, b) => failingClauseCount(a) - failingClauseCount(b));

  const answer: AccessAnswer = {
    ...base,
    completeness: 'complete',
    outcome: { kind: 'no', paths, rulesChecked },
    established: [user, app, ...paths.map((path): EntityRef => path.group)],
  };
  return { kind: 'answer', answer };
};

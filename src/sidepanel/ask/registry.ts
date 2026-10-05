/**
 * @module sidepanel/ask/registry
 * @description The five Ask verbs: each one's sentence, when it may run, and what
 * running it will spend.
 *
 * A verb's cost is quoted for the sentence as built, in the house shape
 * ({@link VerbCost}, ADR-0007): `requests` is exact arithmetic, and a walk whose
 * length is Okta's data rather than this app's arithmetic is **named**, never
 * guessed. The one place a walk becomes arithmetic is a group's roster when its
 * member count is already in memory (`expand=stats`): then it is exactly
 * `ceil(count / 200)` pages, and the quote says so. The quote also decides
 * whether a complete sentence runs itself or waits for Run (`ask/autoRun`,
 * ADR-0013).
 *
 * `cost` is synchronous, so what it knows arrives as {@link CostFacts} — facts
 * already in memory. A read the facts say is warm costs nothing and is not
 * quoted. Where a verb's later reads depend on its first answer (Access reads
 * the rules only when the user lacks the app), the quote covers every
 * read the run may make: generous in the one direction that never spends what
 * the reader did not agree to (D-147).
 *
 * The engines that run a verb plug in beside this registry when each verb's
 * surface ships; nothing here performs a request.
 */
import type { VerbCost, VerbWalk } from '../selection/verbs/types';
import { OKTA_PAGE_SIZE } from '../../shared/utils/oktaPagination';
import { GRAMMARS, isReady, type Token, type VerbId } from './grammar';
import type { SlotMap } from './slots';

/** A read whose result may already be in memory. */
export type WarmRead =
  | { kind: 'group-members'; groupId: string }
  | { kind: 'user-groups'; userId: string }
  | { kind: 'user-apps'; userId: string }
  | { kind: 'app-groups'; appId: string }
  | { kind: 'group-rules' }
  | { kind: 'user-schema' };

/** What a cost quote may know without asking Okta. */
export interface CostFacts {
  /** Whether a read is already cached and fresh, so the run will not repeat it. */
  isWarm(read: WarmRead): boolean;
  /** A group's member count from `expand=stats`, or `null` when not in memory. */
  memberCount(groupId: string): number | null;
}

/** One Ask verb. */
export interface AskVerb {
  /** Which verb. */
  id: VerbId;
  /** Its sentence. */
  grammar: readonly Token[];
  /** Whether every required slot is filled. */
  ready(slots: SlotMap): boolean;
  /**
   * What running it with these slots will spend. Quotes only the slots filled so
   * far, so the Run button's title is true while the sentence is half-built.
   */
  cost(slots: SlotMap, facts: CostFacts): VerbCost;
}

/** Collects walks, one entry per kind, omitting kinds with nothing to walk. */
function walksOf(entries: Array<[VerbWalk['kind'], number]>): VerbWalk[] {
  const counts = new Map<VerbWalk['kind'], number>();
  for (const [kind, count] of entries) counts.set(kind, (counts.get(kind) ?? 0) + count);
  return [...counts].filter(([, count]) => count > 0).map(([kind, count]) => ({ kind, count }));
}

/**
 * A group roster's cost: nothing when cached; exact pages when the member count
 * is known; otherwise a named membership walk.
 */
function rosterCost(
  groupId: string,
  facts: CostFacts,
): { requests: number; walks: Array<[VerbWalk['kind'], number]> } {
  if (facts.isWarm({ kind: 'group-members', groupId })) return { requests: 0, walks: [] };
  const count = facts.memberCount(groupId);
  // An empty group is still one request: the first page arrives, empty.
  if (count !== null)
    return { requests: Math.max(1, Math.ceil(count / OKTA_PAGE_SIZE)), walks: [] };
  return { requests: 0, walks: [['membership', 1]] };
}

/** One request when the profile schema is not cached — Find and Build validate the attribute against it. */
const schemaRequests = (facts: CostFacts) => (facts.isWarm({ kind: 'user-schema' }) ? 0 : 1);

/** One group-rule walk when the org's rules are not cached. */
const rulesWalk = (facts: CostFacts): [VerbWalk['kind'], number] => [
  'group-rule',
  facts.isWarm({ kind: 'group-rules' }) ? 0 : 1,
];

const compare: AskVerb = {
  id: 'compare',
  grammar: GRAMMARS.compare,
  ready: (slots) => isReady('compare', slots),
  cost(slots, facts) {
    const users = [slots.u1, slots.u2].filter((u) => u !== undefined);
    return {
      requests: 0,
      walks: walksOf(
        users.flatMap((u): Array<[VerbWalk['kind'], number]> => [
          ['user-membership', facts.isWarm({ kind: 'user-groups', userId: u.id }) ? 0 : 1],
          ['app-assignment', facts.isWarm({ kind: 'user-apps', userId: u.id }) ? 0 : 1],
        ]),
      ),
      writes: 0,
    };
  },
};

const access: AskVerb = {
  id: 'access',
  grammar: GRAMMARS.access,
  ready: (slots) => isReady('access', slots),
  cost(slots, facts) {
    const entries: Array<[VerbWalk['kind'], number]> = [];
    if (slots.tgt) {
      const appId = slots.tgt.id;
      entries.push(['app-group-assignment', facts.isWarm({ kind: 'app-groups', appId }) ? 0 : 1]);
    }
    // One request reads the user's assignment to the app. Assessing the user
    // against the rules reads them whole: the user, and a fresh walk of their
    // groups — never a cached list, which may be stale by exactly the
    // membership in question.
    const assess = slots.u1 && slots.tgt;
    if (slots.u1 && slots.tgt) {
      const userId = slots.u1.id;
      entries.push(
        ['user-membership', 1],
        rulesWalk(facts),
        // The user's app list, read when the assignment and their groups disagree.
        ['app-assignment', facts.isWarm({ kind: 'user-apps', userId }) ? 0 : 1],
      );
    }
    return { requests: assess ? 2 : 0, walks: walksOf(entries), writes: 0 };
  },
};

const compose: AskVerb = {
  id: 'compose',
  grammar: GRAMMARS.compose,
  ready: (slots) => isReady('compose', slots),
  cost(slots, facts) {
    if (!slots.grp) return { requests: 0, writes: 0 };
    const roster = rosterCost(slots.grp.id, facts);
    return {
      requests: roster.requests,
      // The rules are read for rule coupling — which feeding rules read each attribute.
      walks: walksOf([...roster.walks, rulesWalk(facts)]),
      writes: 0,
    };
  },
};

const find: AskVerb = {
  id: 'find',
  grammar: GRAMMARS.find,
  ready: (slots) => isReady('find', slots),
  cost(slots, facts) {
    if (!slots.pred) return { requests: 0, writes: 0 };
    return { requests: schemaRequests(facts), walks: walksOf([['user-search', 1]]), writes: 0 };
  },
};

const build: AskVerb = {
  id: 'build',
  grammar: GRAMMARS.build,
  ready: (slots) => isReady('build', slots),
  cost(slots, facts) {
    let requests = 0;
    const entries: Array<[VerbWalk['kind'], number]> = [];
    if (slots.pred) {
      requests += schemaRequests(facts);
      entries.push(['user-search', 1]);
    }
    if (slots.grp) {
      // The roster, to count who would join rather than who already belongs.
      const roster = rosterCost(slots.grp.id, facts);
      requests += roster.requests;
      entries.push(...roster.walks);
    }
    // The rules, to check the draft against what already assigns this group.
    if (slots.pred && slots.grp) entries.push(rulesWalk(facts));
    // A preview writes nothing: creating the rule is its own confirm, with its own quote.
    return { requests, walks: walksOf(entries), writes: 0 };
  },
};

/** Every Ask verb, by id. */
export const ASK_VERBS: Readonly<Record<VerbId, AskVerb>> = {
  compare,
  access,
  compose,
  find,
  build,
};

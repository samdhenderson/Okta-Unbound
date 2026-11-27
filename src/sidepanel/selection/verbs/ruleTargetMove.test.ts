/**
 * @module sidepanel/selection/verbs/ruleTargetMove.test
 * @description The move verb and its Retry removal: what the confirm quotes,
 * the order the two edits run in, and what the results say and offer when the
 * second edit does not land.
 *
 * The write sequence itself is `useRuleTargetWrite`'s and is pinned there; here
 * it is a fake that answers each rule with a chosen result.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  moveRuleTargetVerb,
  retryMoveRemovalVerb,
  type RuleMoveHost,
  type TargetMoveDraft,
} from './ruleTargetMove';
import type { BasketVerb, VerbContext, VerbPreflight } from './types';
import type { OktaGroupRule } from '../../../shared/types';
import type { RuleTargetWriteResult } from '../../hooks/useRuleTargetWrite';

const SOURCE = '00rFAKE0000000000001';
const DEST = '00rFAKE0000000000002';
const ENG = '00gFAKE00000000ENG01';
const CON = '00gFAKE00000000CON01';
const VPN = '00gFAKE00000000VPN01';

function rawRule(
  id: string,
  groupIds: string[],
  status: OktaGroupRule['status'] = 'ACTIVE',
): OktaGroupRule {
  return {
    id,
    name: id === SOURCE ? 'Engineering by department' : 'EMEA contractors',
    status,
    type: 'group_rule',
    conditions: { expression: { value: 'user.department == "Engineering"', type: '' } },
    actions: { assignUserToGroups: { groupIds } },
  } as OktaGroupRule;
}

const draft: TargetMoveDraft = {
  group: { id: CON, name: 'Contractors' },
  source: { id: SOURCE, name: 'Engineering by department', groupIds: [ENG, CON] },
  destination: { id: DEST, name: 'EMEA contractors', groupIds: [VPN] },
};

/** A context whose reads answer from `held`, through a `runOperation` that runs its tasks. */
function contextWith(held: Record<string, OktaGroupRule | null>): VerbContext {
  const getRawGroupRule = vi.fn(async (id: string) => held[id] ?? null);
  const runOperation = vi.fn(
    async <T, R>(_name: string, items: T[], task: (item: T, index: number) => Promise<R>) => {
      const results = [];
      for (const [index, item] of items.entries()) {
        results.push({ item, index, status: 'fulfilled' as const, value: await task(item, index) });
      }
      return { results };
    },
  );
  return {
    basket: { picked: [] },
    counts: { rule: 1 },
    addMany: vi.fn(),
    report: vi.fn(),
    memo: new Map(),
    api: { getRawGroupRule, runOperation },
    values: {},
    oktaOrigin: null,
  } as unknown as VerbContext;
}

function hostWith(answer: (ruleId: string) => RuleTargetWriteResult) {
  return {
    writeTargets: vi.fn<RuleMoveHost['writeTargets']>(async (input) => answer(input.ruleId)),
    settled: vi.fn<RuleMoveHost['settled']>(),
    act: vi.fn<RuleMoveHost['act']>(),
  } satisfies RuleMoveHost;
}

function ran(
  ruleId: string,
  groups: 'saved' | 'unknown' | 'unchanged',
  ruleStatus: 'as-before' | 'paused' | 'unknown' = 'as-before',
): RuleTargetWriteResult {
  const before = ruleId === DEST ? [VPN] : [ENG, CON];
  const after = ruleId === DEST ? [VPN, CON] : [ENG];
  return {
    kind: 'ran',
    steps: [
      { step: 'pause', status: 'done' },
      {
        step: 'save',
        status: groups === 'saved' ? 'done' : groups === 'unknown' ? 'unknown' : 'rejected',
      },
      { step: 'resume', status: ruleStatus === 'as-before' ? 'done' : 'rejected' },
    ],
    groups,
    ruleStatus,
    before: { groupIds: before, name: ruleId },
    after: { groupIds: groups === 'unchanged' ? before : after, name: ruleId },
    entry: null,
    actor: { kind: 'unavailable', reason: 'failed' },
  };
}

function preflightOf(verb: BasketVerb): NonNullable<BasketVerb['preflight']> {
  if (!verb.preflight) throw new Error(`${verb.id} must declare a preflight`);
  return verb.preflight;
}

async function measureAndRun(verb: BasketVerb, context: VerbContext) {
  const preflight = (await preflightOf(verb)(context)) as VerbPreflight;
  const outcome = await verb.run(context, preflight);
  return { preflight, outcome };
}

const fresh = { [SOURCE]: rawRule(SOURCE, [ENG, CON]), [DEST]: rawRule(DEST, [VPN]) };

describe('moveRuleTargetVerb — the confirm', () => {
  it('quotes both edits’ cost and stacks the destination’s diff above the source’s', async () => {
    const verb = moveRuleTargetVerb(
      draft,
      hostWith((id) => ran(id, 'saved')),
    );
    const preflight = (await preflightOf(verb)(contextWith(fresh))) as VerbPreflight;

    expect(preflight.refusal).toBeUndefined();
    // Two active rules: each edit re-reads, pauses, saves and resumes.
    expect(preflight.cost).toEqual({ requests: 8, writes: 2 });
    expect(preflight.lines).toEqual([
      'Adds to EMEA contractors first, then removes from Engineering by department, so nobody is left out of both.',
      'Both rules are deactivated while they are saved. Users who are new or changed in that time aren’t evaluated until each is active again.',
    ]);
    expect(preflight.sections?.map((s) => [s.heading, s.rows[0].tone, s.rows[0].badge])).toEqual([
      ['EMEA contractors', 'added', 'Added'],
      ['Engineering by department', 'removed', 'Removed'],
    ]);
  });

  it('names only the rule that pauses when the other is inactive', async () => {
    const verb = moveRuleTargetVerb(
      draft,
      hostWith((id) => ran(id, 'saved')),
    );
    const preflight = (await preflightOf(verb)(
      contextWith({ ...fresh, [DEST]: rawRule(DEST, [VPN], 'INACTIVE') }),
    )) as VerbPreflight;
    expect(preflight.cost.requests).toBe(6);
    expect(preflight.lines[1]).toMatch(
      /^Engineering by department is deactivated while it is saved/,
    );
  });

  it('refuses as changed-since when a rule’s groups moved after the view loaded them', async () => {
    const host = hostWith((id) => ran(id, 'saved'));
    const verb = moveRuleTargetVerb(draft, host);
    const preflight = (await preflightOf(verb)(
      contextWith({ ...fresh, [DEST]: rawRule(DEST, [VPN, ENG]) }),
    )) as VerbPreflight;
    expect(preflight.refusal?.code).toBe('changed-since');
    expect(preflight.refusal?.message).toMatch(/^The target groups of EMEA contractors changed/);
    expect(host.settled).toHaveBeenCalledWith({ stale: true, pausedRuleIds: [] });
  });

  it('refuses when the destination is Broken', async () => {
    const verb = moveRuleTargetVerb(
      draft,
      hostWith((id) => ran(id, 'saved')),
    );
    const preflight = (await preflightOf(verb)(
      contextWith({ ...fresh, [DEST]: rawRule(DEST, [VPN], 'INVALID') }),
    )) as VerbPreflight;
    expect(preflight.refusal?.code).toBe('not-allowed');
    expect(preflight.refusal?.message).toMatch(/^EMEA contractors: This rule is Broken/);
  });
});

describe('moveRuleTargetVerb — the run', () => {
  it('adds to the destination first, then removes from the source', async () => {
    const host = hostWith((id) => ran(id, 'saved'));
    const { outcome } = await measureAndRun(moveRuleTargetVerb(draft, host), contextWith(fresh));

    expect(
      host.writeTargets.mock.calls.map(([input]) => [input.ruleId, input.nextGroupIds]),
    ).toEqual([
      [DEST, [VPN, CON]],
      [SOURCE, [ENG]],
    ]);
    expect(outcome.status).toBe('done');
    expect(outcome.summary).toBe(
      'Moved Contractors from Engineering by department to EMEA contractors.',
    );
    expect(outcome.followUps?.map((f) => f.label)).toEqual(['Move it back']);
    expect(host.settled).toHaveBeenCalledWith({ stale: true, pausedRuleIds: [] });
  });

  it('never removes from the source when the addition was not confirmed', async () => {
    const host = hostWith((id) => ran(id, 'unknown'));
    const { outcome } = await measureAndRun(moveRuleTargetVerb(draft, host), contextWith(fresh));

    expect(host.writeTargets).toHaveBeenCalledTimes(1);
    expect(outcome.status).toBe('partly-done');
    expect(outcome.summary).toBe(
      'Okta didn’t confirm adding Contractors to EMEA contractors, so it was not removed from Engineering by department.',
    );
    expect(outcome.lines).toContain(
      'Contractors is still on Engineering by department, so nobody is left out.',
    );
  });

  it('names an unconfirmed removal and offers Retry removal, which retries only the source', async () => {
    const host = hostWith((id) => (id === DEST ? ran(id, 'saved') : ran(id, 'unknown')));
    const { outcome } = await measureAndRun(moveRuleTargetVerb(draft, host), contextWith(fresh));

    expect(outcome.status).toBe('partly-done');
    expect(outcome.summary).toBe('Added Contractors to EMEA contractors.');
    expect(outcome.lines?.[0]).toBe(
      'Engineering by department: the removal is unknown. Okta didn’t confirm it.',
    );
    const retry = outcome.followUps?.find((f) => f.label === 'Retry removal');
    expect(retry?.tone).toBe('primary');
    retry?.run();
    expect(host.act).toHaveBeenCalledWith('retry-removal', draft);
  });

  it('offers to resume a destination the addition left paused', async () => {
    const host = hostWith((id) => (id === DEST ? ran(id, 'saved', 'paused') : ran(id, 'saved')));
    const { outcome } = await measureAndRun(moveRuleTargetVerb(draft, host), contextWith(fresh));

    expect(outcome.status).toBe('partly-done');
    expect(outcome.followUps?.map((f) => f.label)).toEqual(['Activate EMEA contractors']);
    expect(host.settled).toHaveBeenCalledWith({ stale: true, pausedRuleIds: [DEST] });
  });

  it('builds Move it back from what each rule holds after the move', async () => {
    const host = hostWith((id) => ran(id, 'saved'));
    const { outcome } = await measureAndRun(moveRuleTargetVerb(draft, host), contextWith(fresh));
    outcome.followUps?.[0].run();
    expect(host.act).toHaveBeenCalledWith('move-back', {
      group: draft.group,
      source: { ...draft.destination, groupIds: [VPN, CON] },
      destination: { ...draft.source, groupIds: [ENG] },
    });
  });
});

describe('retryMoveRemovalVerb', () => {
  it('removes the group from the source alone', async () => {
    const host = hostWith((id) => ran(id, 'saved'));
    const { preflight, outcome } = await measureAndRun(
      retryMoveRemovalVerb(draft, host),
      contextWith(fresh),
    );
    expect(preflight.cost).toEqual({ requests: 4, writes: 1 });
    expect(host.writeTargets).toHaveBeenCalledTimes(1);
    expect(host.writeTargets.mock.calls[0][0]).toMatchObject({
      ruleId: SOURCE,
      nextGroupIds: [ENG],
    });
    expect(outcome.status).toBe('done');
    expect(outcome.summary).toBe(
      'Removed Contractors from Engineering by department. The move to EMEA contractors is complete.',
    );
  });

  it('finds nothing to do when the earlier removal had landed', async () => {
    const host = hostWith((id) => ran(id, 'saved'));
    const preflight = (await preflightOf(retryMoveRemovalVerb(draft, host))(
      contextWith({ [SOURCE]: rawRule(SOURCE, [ENG]) }),
    )) as VerbPreflight;
    expect(preflight.refusal).toEqual({
      code: 'nothing-to-do',
      message:
        'Contractors is no longer on Engineering by department, so the removal landed. Nothing is left to do.',
    });
    expect(host.writeTargets).not.toHaveBeenCalled();
  });

  it('offers itself again when the retry is unconfirmed too', async () => {
    const host = hostWith((id) => ran(id, 'unknown'));
    const { outcome } = await measureAndRun(retryMoveRemovalVerb(draft, host), contextWith(fresh));
    expect(outcome.summary).toBe(
      'Engineering by department: the removal is unknown. Okta didn’t confirm it.',
    );
    expect(outcome.followUps?.map((f) => f.label)).toEqual(['Retry removal']);
  });
});

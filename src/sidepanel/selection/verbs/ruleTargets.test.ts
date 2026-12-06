/**
 * @module sidepanel/selection/verbs/ruleTargets.test
 * @description The edit and undo verbs behind the rule card's *Edit groups*.
 *
 * What is pinned is what the reader is told before and after a write: the
 * confirm's measured cost and per-group lines (or the refusal that replaces
 * them when the rule moved), the running stage's step list, what the host is
 * told when the run settles, and which follow-ups the results offer. The write
 * sequence itself is `useRuleTargetWrite`'s and is pinned there; here it is a
 * fake that answers with a chosen result.
 */
import { describe, it, expect, vi } from 'vitest';
import { editRuleTargetsVerb, undoRuleTargetsVerb, type RuleTargetVerbHost } from './ruleTargets';
import type { BasketVerb, StepLine, VerbContext } from './types';
import type { OktaGroupRule } from '../../../shared/types';
import type { UndoAction, UpdateRuleTargetsMetadata } from '../../../shared/undoTypes';
import type { RuleTargetWriteResult } from '../../hooks/useRuleTargetWrite';
import type { UndoOutcome } from '../../hooks/useUndoAction';
import { verbConfirmTone, verbReversal } from './writeConfirm';

const RULE = '00rFAKE0000000000001';
const ENG = '00gFAKE00000000ENG01';
const CON = '00gFAKE00000000CON01';
const MGR = '00gFAKE00000000MGR01';
const SEC = '00gFAKE00000000SEC01';

const NAMES = {
  [ENG]: 'Engineering - All',
  [CON]: 'Contractors',
  [MGR]: 'Engineering Managers',
  [SEC]: 'Security Reviewers',
};

function rawRule(status: OktaGroupRule['status'], groupIds: string[], name = 'Eng'): OktaGroupRule {
  return {
    id: RULE,
    name,
    status,
    type: 'group_rule',
    conditions: { expression: { value: 'user.department == "Engineering"', type: '' } },
    actions: { assignUserToGroups: { groupIds } },
  } as OktaGroupRule;
}

/** A context whose only live part is the re-read and the progress sink. */
function contextWith(raw: OktaGroupRule | null): { context: VerbContext; reports: StepLine[][] } {
  const reports: StepLine[][] = [];
  const context = {
    basket: { picked: [{ kind: 'rule', id: RULE, name: 'Eng', pickedAt: 1 }] },
    counts: { rule: 1 },
    addMany: vi.fn(),
    report: (_message: string, steps?: readonly StepLine[]) => {
      if (steps) reports.push([...steps]);
    },
    memo: new Map(),
    api: { getRawGroupRule: vi.fn(async () => raw) },
    values: {},
    oktaOrigin: null,
  } as unknown as VerbContext;
  return { context, reports };
}

/** Every write verb declares a preflight; one without is a contract break. */
function preflightOf(verb: BasketVerb): NonNullable<BasketVerb['preflight']> {
  if (!verb.preflight) throw new Error(`${verb.id} must declare a preflight`);
  return verb.preflight;
}

function hostWith(
  write:
    | RuleTargetWriteResult
    | ((input: Parameters<RuleTargetVerbHost['writeTargets']>[0]) => RuleTargetWriteResult),
  undo: UndoOutcome = { kind: 'already-undone' },
) {
  return {
    writeTargets: vi.fn<RuleTargetVerbHost['writeTargets']>(async (input) =>
      typeof write === 'function' ? write(input) : write,
    ),
    undo: vi.fn<RuleTargetVerbHost['undo']>(async () => undo),
    settled: vi.fn<RuleTargetVerbHost['settled']>(),
    act: vi.fn<RuleTargetVerbHost['act']>(),
  } satisfies RuleTargetVerbHost;
}

const draft = {
  ruleId: RULE,
  ruleName: 'Eng',
  currentGroupIds: [ENG, CON],
  nextGroupIds: [ENG, MGR],
  names: NAMES,
};

const entry: UndoAction = {
  id: 'act-1',
  type: 'UPDATE_RULE_TARGETS',
  timestamp: 1,
  description: 'Edited target groups on rule: Eng',
  status: 'completed',
  metadata: {
    type: 'UPDATE_RULE_TARGETS',
    ruleId: RULE,
    before: { groupIds: [ENG, CON], name: 'Eng' },
    after: { groupIds: [ENG, MGR], name: 'Eng' },
  },
} as UndoAction;

const saved: RuleTargetWriteResult = {
  kind: 'ran',
  steps: [
    { step: 'pause', status: 'done' },
    { step: 'save', status: 'done' },
    { step: 'resume', status: 'done' },
  ],
  groups: 'saved',
  ruleStatus: 'as-before',
  before: { groupIds: [ENG, CON], name: 'Eng' },
  after: { groupIds: [ENG, MGR], name: 'Eng' },
  entry,
  actor: { kind: 'unavailable', reason: 'failed' },
};

describe('editRuleTargetsVerb — preflight', () => {
  it('confirms in primary, with the reversal line its declared entry gives it', () => {
    const verb = editRuleTargetsVerb(draft, hostWith(saved));
    expect(verbConfirmTone(verb)).toBe('primary');
    expect(verbReversal(verb)).toMatch(/^Undoable: History keeps/);
  });

  it('quotes four requests for an active rule: the run’s re-read, pause, save, resume', async () => {
    const verb = editRuleTargetsVerb(draft, hostWith(saved));
    const preflight = await preflightOf(verb)(contextWith(rawRule('ACTIVE', [ENG, CON])).context);

    expect(preflight.refusal).toBeUndefined();
    expect(preflight.cost).toEqual({ requests: 4, writes: 1 });
    expect(preflight.lines).toEqual([
      'Engineering Managers — Everyone this rule matches will be added to Engineering Managers.',
      'Contractors — People this rule added to Contractors are removed from Contractors once the rule is active.',
      expect.stringMatching(/^This rule is deactivated while its groups are saved/),
    ]);
  });

  it('quotes two requests and no pause sentence for an inactive rule', async () => {
    const verb = editRuleTargetsVerb(draft, hostWith(saved));
    const preflight = await preflightOf(verb)(contextWith(rawRule('INACTIVE', [ENG, CON])).context);

    expect(preflight.cost).toEqual({ requests: 2, writes: 1 });
    expect(preflight.lines.some((line) => line.startsWith('This rule is deactivated'))).toBe(false);
  });

  it('refuses when the rule’s groups moved since the card loaded them, and says how', async () => {
    const host = hostWith(saved);
    const verb = editRuleTargetsVerb(draft, host);
    const preflight = await preflightOf(verb)(
      contextWith(rawRule('ACTIVE', [ENG, CON, SEC])).context,
    );

    expect(preflight.refusal?.code).toBe('changed-since');
    expect(preflight.lines).toEqual([
      'Now: 3 target groups. This view loaded 2.',
      'Security Reviewers was added since.',
    ]);
    // Nothing further will be spent, and the host reloads the stale rule.
    expect(preflight.cost).toEqual({ requests: 0, writes: 0 });
    expect(host.settled).toHaveBeenCalledWith({ saved: false, stale: true, leftPaused: false });
  });

  it('refuses a rule Okta now reports Broken', async () => {
    const verb = editRuleTargetsVerb(draft, hostWith(saved));
    const preflight = await preflightOf(verb)(contextWith(rawRule('INVALID', [ENG, CON])).context);
    expect(preflight.refusal?.message).toMatch(/This rule is Broken/);
  });

  it('throws, rather than quoting a cost, when the rule cannot be read', async () => {
    const verb = editRuleTargetsVerb(draft, hostWith(saved));
    await expect(preflightOf(verb)(contextWith(null).context)).rejects.toThrow(/could not be read/);
  });
});

describe('editRuleTargetsVerb — run', () => {
  async function runWith(
    result: RuleTargetWriteResult,
    status: OktaGroupRule['status'] = 'ACTIVE',
  ) {
    const host = hostWith((input) => {
      input.onStep?.('pause', 'active');
      input.onStep?.('pause', 'done');
      input.onStep?.('save', 'active');
      return result;
    });
    const verb = editRuleTargetsVerb(draft, host);
    const { context, reports } = contextWith(rawRule(status, [ENG, CON]));
    const preflight = await preflightOf(verb)(context);
    const outcome = await verb.run(context, preflight);
    return { host, outcome, reports };
  }

  it('reports the planned steps as they move, waiting until they start', async () => {
    const { reports } = await runWith(saved);
    expect(reports[0].map((line) => [line.id, line.status])).toEqual([
      ['pause', 'waiting'],
      ['save', 'waiting'],
      ['resume', 'waiting'],
    ]);
    expect(reports.at(-1)).toEqual([
      { id: 'pause', label: `Deactivated ${RULE}`, status: 'done' },
      { id: 'save', label: 'Saving 2 target groups…', status: 'active' },
      { id: 'resume', label: 'Activate — starts after the save', status: 'waiting' },
    ]);
  });

  it('settles saved, and offers Undo over the recorded entry', async () => {
    const { host, outcome } = await runWith(saved);

    expect(host.settled).toHaveBeenCalledWith({ saved: true, stale: true, leftPaused: false });
    expect(outcome.status).toBe('done');
    expect(outcome.summary).toBe('Saved 2 target groups on Eng.');
    expect(outcome.lines).toEqual([
      '1 group added: Engineering Managers.',
      '1 group removed: Contractors.',
    ]);
    expect(outcome.followUps?.map((f) => f.label)).toEqual(['Undo']);

    outcome.followUps?.[0].run();
    expect(host.act).toHaveBeenCalledWith('undo', entry);
  });

  it('settles left paused when the resume was rejected, and offers Activate rule first', async () => {
    const { host, outcome } = await runWith({
      ...saved,
      steps: [
        { step: 'pause', status: 'done' },
        { step: 'save', status: 'done' },
        { step: 'resume', status: 'rejected', error: 'nope' },
      ],
      ruleStatus: 'paused',
    });

    expect(host.settled).toHaveBeenCalledWith({ saved: true, stale: true, leftPaused: true });
    expect(outcome.status).toBe('partly-done');
    expect(outcome.followUps?.map((f) => [f.label, f.tone])).toEqual([
      ['Activate rule', 'primary'],
    ]);
  });

  it('keeps the draft on a rejected save, and quotes none of Okta’s text', async () => {
    const { host, outcome } = await runWith({
      ...saved,
      steps: [
        { step: 'pause', status: 'done' },
        { step: 'save', status: 'rejected', error: 'Group is managed by an app' },
        { step: 'resume', status: 'done' },
      ],
      groups: 'unchanged',
      after: saved.before,
      entry: null,
    });

    expect(host.settled).toHaveBeenCalledWith({ saved: false, stale: true, leftPaused: false });
    expect(outcome.summary).toBe(
      'Nothing changed. Okta rejected the edit, and the rule still has its 2 previous groups and is Active.',
    );
    // Inverted: Okta's own error text no longer reaches the screen (it can quote
    // tenant data); the summary states the outcome.
    expect(outcome.lines).toEqual([]);
    expect(outcome.followUps?.map((f) => f.label)).toEqual(['Back to edit']);
  });

  it('offers no Undo over a save Okta did not confirm', async () => {
    const { outcome } = await runWith({
      ...saved,
      steps: [
        { step: 'pause', status: 'done' },
        { step: 'save', status: 'unknown' },
        { step: 'resume', status: 'done' },
      ],
      groups: 'unknown',
    });
    expect(outcome.followUps?.map((f) => f.label)).toEqual(['Review groups']);
    expect(outcome.summary).toMatch(/didn’t confirm saving/);
  });
});

describe('undoRuleTargetsVerb', () => {
  const subject = {
    entry,
    metadata: entry.metadata as UpdateRuleTargetsMetadata,
    names: NAMES,
  };

  it('measures the move back to the previous list from what the edit left', async () => {
    const verb = undoRuleTargetsVerb(subject, hostWith(saved));
    const preflight = await preflightOf(verb)(contextWith(rawRule('ACTIVE', [ENG, MGR])).context);

    expect(verbConfirmTone(verb)).toBe('primary');
    expect(preflight.cost).toEqual({ requests: 4, writes: 1 });
    expect(preflight.lines.slice(0, 2)).toEqual([
      'Contractors — Everyone this rule matches will be added to Contractors.',
      'Engineering Managers — People this rule added to Engineering Managers are removed from Engineering Managers once the rule is active.',
    ]);
  });

  it('refuses when the rule changed after the edit, naming what changed', async () => {
    const verb = undoRuleTargetsVerb(subject, hostWith(saved));
    const preflight = await preflightOf(verb)(
      contextWith(rawRule('ACTIVE', [ENG, MGR, SEC])).context,
    );

    expect(preflight.refusal?.code).toBe('changed-since');
    expect(preflight.refusal?.message).toMatch(/^This rule changed after your edit/);
    expect(preflight.lines).toEqual([
      'Now: 3 target groups. Your edit left 2.',
      'Security Reviewers was added since.',
    ]);
  });

  it('runs the shared undo path and says what it restored', async () => {
    const host = hostWith(saved, {
      kind: 'undone',
      restored: 2,
      skipped: 0,
      unit: 'target group',
      actionId: 'act-2',
    });
    const verb = undoRuleTargetsVerb(subject, host);
    const { context } = contextWith(rawRule('ACTIVE', [ENG, MGR]));
    const outcome = await verb.run(context, await preflightOf(verb)(context));

    expect(host.undo).toHaveBeenCalledWith(entry);
    expect(host.settled).toHaveBeenCalledWith({ saved: true, stale: true, leftPaused: false });
    expect(outcome.summary).toBe('Restored the previous 2 target groups on Eng.');
    expect(outcome.followUps).toEqual([]);
  });

  it('states a drift found at write time, with Review groups', async () => {
    const host = hostWith(saved, {
      kind: 'drifted',
      attributeNames: ['Target groups'],
      rule: {
        now: { groupIds: [ENG, MGR, SEC], name: 'Eng' },
        added: [SEC],
        removed: [],
        nameChanged: false,
      },
    });
    const verb = undoRuleTargetsVerb(subject, host);
    const { context } = contextWith(rawRule('ACTIVE', [ENG, MGR]));
    const outcome = await verb.run(context, await preflightOf(verb)(context));

    expect(outcome.status).toBe('refused');
    expect(outcome.summary).toBe('This rule changed after your edit, so nothing was overwritten.');
    expect(outcome.lines).toEqual([
      'Now: 3 target groups. Your edit left 2.',
      'Security Reviewers was added since.',
    ]);
    expect(outcome.followUps?.map((f) => f.label)).toEqual(['Review groups']);
  });
});

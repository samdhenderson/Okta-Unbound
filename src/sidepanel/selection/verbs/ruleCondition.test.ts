/**
 * @module sidepanel/selection/verbs/ruleCondition.test
 * @description The rule builder's save and create verbs, and the gate that
 * decides whether Save is offered.
 *
 * What is pinned is what the reader is told before and after a write: the
 * confirm's measured cost, impact and membership lines (or the refusal that
 * replaces them), the running stage's step list, what the host is told when
 * the run settles, and which follow-ups the results offer. The write sequence
 * is `ruleEditRun`'s and is pinned there; here it is a fake that answers with a
 * chosen result.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  conditionSaveAvailability,
  createRuleVerb,
  editRuleConditionVerb,
  type RuleConditionEditDraft,
  type RuleConditionVerbHost,
} from './ruleCondition';
import type { BasketVerb, StepLine, VerbContext } from './types';
import type { OktaGroupRule } from '../../../shared/types';
import type { UndoAction } from '../../../shared/undoTypes';
import type { RuleCreateResult, RuleEditResult } from '../../hooks/ruleEditRun';
import { RULE_CONDITION_FACTS, type RuleConditionFacts } from '@/shared/rules/ruleConditionFacts';
import type { PreviewSummary } from './ruleConditionOutcome';
import { verbConfirmTone, verbReversal } from './writeConfirm';

const RULE = '00rFAKE0000000000001';
const NEW_RULE = '00rFAKE0000000000NEW';
const ENG = '00gFAKE00000000ENG01';
const MGR = '00gFAKE00000000MGR01';
const OPS = '00gFAKE00000000OPS01';
const U1 = '00uFAKE0000000000001';
const U2 = '00uFAKE0000000000002';
const NAMES = { [ENG]: 'Engineering - All', [MGR]: 'Engineering Managers' };

const OLD = 'user.department == "Engineering"';
const NEXT = 'user.department == "Engineering" AND user.title == "Manager"';

/** The facts with Okta's in-place condition change verified — test-only. */
const PUT_VERIFIED: RuleConditionFacts = {
  ...RULE_CONDITION_FACTS,
  putAcceptsExpressionChange: {
    ...RULE_CONDITION_FACTS.putAcceptsExpressionChange,
    state: { status: 'verified', value: true, verifiedOn: '2026-10-01' },
  },
};

/** Also verified: Okta removes non-matching members on reactivation — test-only. */
const REMOVAL_VERIFIED: RuleConditionFacts = {
  ...PUT_VERIFIED,
  conditionEditRemovesNonMatching: {
    ...RULE_CONDITION_FACTS.conditionEditRemovesNonMatching,
    state: { status: 'verified', value: 'removed-on-reactivate', verifiedOn: '2026-10-01' },
  },
};

function rawRule(
  status: OktaGroupRule['status'],
  over: { groupIds?: string[]; name?: string; expression?: string } = {},
): OktaGroupRule {
  return {
    id: RULE,
    name: over.name ?? 'Eng',
    status,
    type: 'group_rule',
    conditions: { expression: { value: over.expression ?? OLD, type: 'urn:okta:expression:1.0' } },
    actions: { assignUserToGroups: { groupIds: over.groupIds ?? [ENG] } },
  } as OktaGroupRule;
}

/** A context whose only live part is the re-read and the progress sink. */
function contextWith(raw: OktaGroupRule | null) {
  const reports: StepLine[][] = [];
  const getRawGroupRule = vi.fn(async () => raw);
  const context = {
    basket: { picked: [{ kind: 'rule', id: RULE, name: 'Eng', pickedAt: 1 }] },
    counts: { rule: 1 },
    addMany: vi.fn(),
    report: (_message: string, steps?: readonly StepLine[]) => {
      if (steps) reports.push([...steps]);
    },
    memo: new Map(),
    api: { getRawGroupRule },
    values: {},
    oktaOrigin: null,
  } as unknown as VerbContext;
  return { context, reports, getRawGroupRule };
}

/** Every write verb declares a preflight; one without is a contract break. */
function preflightOf(verb: BasketVerb): NonNullable<BasketVerb['preflight']> {
  if (!verb.preflight) throw new Error(`${verb.id} must declare a preflight`);
  return verb.preflight;
}

function hostWith(
  edit:
    RuleEditResult | ((input: Parameters<RuleConditionVerbHost['editRule']>[0]) => RuleEditResult),
  create: RuleCreateResult = { kind: 'blocked', reason: 'name-empty' },
) {
  return {
    editRule: vi.fn<RuleConditionVerbHost['editRule']>(async (input) =>
      typeof edit === 'function' ? edit(input) : edit,
    ),
    createRule: vi.fn<RuleConditionVerbHost['createRule']>(async () => create),
    settled: vi.fn<RuleConditionVerbHost['settled']>(),
    act: vi.fn<RuleConditionVerbHost['act']>(),
  } satisfies RuleConditionVerbHost;
}

const draft: RuleConditionEditDraft = {
  ruleId: RULE,
  loaded: { name: 'Eng', groupIds: [ENG], expression: OLD },
  next: { expression: NEXT },
  names: NAMES,
};

const entry: UndoAction = {
  id: 'act-1',
  type: 'UPDATE_RULE_CONDITION',
  timestamp: 1,
  description: 'Edited the condition of rule Eng',
  status: 'completed',
  metadata: {
    type: 'UPDATE_RULE_CONDITION',
    ruleId: RULE,
    ruleName: 'Eng',
    before: { groupIds: [ENG], name: 'Eng', expression: OLD },
    after: { groupIds: [ENG], name: 'Eng', expression: NEXT },
  },
} as UndoAction;

const saved: Extract<RuleEditResult, { kind: 'ran' }> = {
  kind: 'ran',
  steps: [
    { step: 'pause', status: 'done' },
    { step: 'save', status: 'done' },
    { step: 'resume', status: 'done' },
  ],
  definition: 'saved',
  ruleStatus: 'as-before',
  before: { groupIds: [ENG], name: 'Eng', expression: OLD },
  after: { groupIds: [ENG], name: 'Eng', expression: NEXT },
  expressionChanged: true,
  entry,
  actor: { kind: 'unavailable', reason: 'failed' },
};

describe('conditionSaveAvailability', () => {
  it('withholds Save while Okta accepting an in-place condition change is pending', () => {
    expect(conditionSaveAvailability()).toEqual({ available: false, reason: 'put-unverified' });
  });

  it('offers Save once it is verified as accepted', () => {
    expect(conditionSaveAvailability(PUT_VERIFIED)).toEqual({ available: true });
  });

  it('withholds Save, with its own code, once it is verified as refused', () => {
    const refused: RuleConditionFacts = {
      ...PUT_VERIFIED,
      putAcceptsExpressionChange: {
        ...PUT_VERIFIED.putAcceptsExpressionChange,
        state: { status: 'verified', value: false, verifiedOn: '2026-10-01' },
      },
    };
    expect(conditionSaveAvailability(refused)).toEqual({
      available: false,
      reason: 'put-refused',
    });
  });
});

describe('editRuleConditionVerb — preflight', () => {
  it('confirms in primary, with the reversal line its declared entry gives it', () => {
    const verb = editRuleConditionVerb(draft, hostWith(saved), { facts: PUT_VERIFIED });
    expect(verbConfirmTone(verb)).toBe('primary');
    expect(verbReversal(verb)).toMatch(/^Undoable: History keeps/);
  });

  it('refuses a changed condition without a read while the save fact is pending', async () => {
    const verb = editRuleConditionVerb(draft, hostWith(saved));
    const { context, getRawGroupRule } = contextWith(rawRule('ACTIVE'));
    const preflight = await preflightOf(verb)(context);

    expect(preflight.refusal?.code).toBe('not-allowed');
    expect(preflight.refusal?.message).toMatch(/not available yet/);
    expect(getRawGroupRule).not.toHaveBeenCalled();
  });

  it('does not gate an edit that leaves the condition alone on the save fact', async () => {
    const verb = editRuleConditionVerb(
      { ...draft, next: { expression: OLD, name: 'Eng Managers' } },
      hostWith(saved),
    );
    const preflight = await preflightOf(verb)(contextWith(rawRule('INACTIVE')).context);
    expect(preflight.refusal).toBeUndefined();
    expect(preflight.lines[0]).toBe('The rule is renamed from Eng to Eng Managers.');
  });

  it('reads admin roles only for the targets the save adds, and refuses an admin group', async () => {
    const check = vi.fn(async (ids: readonly string[]) => {
      const report = new Map(
        ids.map((id) => [id, { kind: 'admin' as const, roles: ['Org Admin'] }]),
      );
      return report;
    });
    const verb = editRuleConditionVerb(
      { ...draft, next: { expression: OLD, groupIds: [ENG, MGR] }, checkAdminTargets: check },
      hostWith(saved),
    );
    const preflight = await preflightOf(verb)(contextWith(rawRule('ACTIVE')).context);

    expect(check).toHaveBeenCalledWith([MGR]);
    expect(preflight.refusal).toEqual({
      code: 'not-allowed',
      message: 'A group this save adds holds admin roles, so nothing will be saved.',
    });
    expect(preflight.lines).toEqual([
      expect.stringMatching(/^Engineering Managers has admin roles\. Whether Okta accepts/),
    ]);
  });

  it('states a removed target’s consequence, and an unread added target as not checked', async () => {
    const check = vi.fn(
      async () => new Map([[MGR, { kind: 'not-checked' as const, reason: 'forbidden' as const }]]),
    );
    const verb = editRuleConditionVerb(
      {
        ...draft,
        loaded: { ...draft.loaded, groupIds: [ENG, OPS] },
        next: { expression: OLD, groupIds: [ENG, MGR] },
        checkAdminTargets: check,
      },
      hostWith(saved),
    );
    const preflight = await preflightOf(verb)(
      contextWith(rawRule('ACTIVE', { groupIds: [ENG, OPS] })).context,
    );

    expect(preflight.refusal).toBeUndefined();
    expect(preflight.lines).toContain(
      `${OPS} — People this rule added to ${OPS} are removed from ${OPS} once the rule is active.`,
    );
    expect(preflight.lines).toContain(
      'Admin roles on Engineering Managers: not checked. Okta refused this session’s read of the group’s roles (403).',
    );
  });

  it('quotes four requests for an active rule, and says no preview was run', async () => {
    const verb = editRuleConditionVerb(draft, hostWith(saved), { facts: PUT_VERIFIED });
    const preflight = await preflightOf(verb)(contextWith(rawRule('ACTIVE')).context);

    expect(preflight.refusal).toBeUndefined();
    expect(preflight.cost).toEqual({ requests: 4, writes: 1 });
    expect(preflight.lines).toEqual([
      'The rule’s condition is replaced with the one shown.',
      expect.stringMatching(/^This rule is deactivated while it is saved/),
      'No preview was run, so who this change adds or removes is not predicted.',
      expect.stringMatching(/^Who would leave: not predicted\./),
    ]);
  });

  it('quotes three requests for an inactive rule turned on after the save', async () => {
    const verb = editRuleConditionVerb({ ...draft, activate: true }, hostWith(saved), {
      facts: PUT_VERIFIED,
    });
    const preflight = await preflightOf(verb)(contextWith(rawRule('INACTIVE')).context);
    expect(preflight.cost).toEqual({ requests: 3, writes: 1 });
    expect(preflight.lines).toContain('The rule is turned on after the save.');
  });

  it('quotes a preview run on the saved text, and counts leavers once removal is verified', async () => {
    const prediction: PreviewSummary = {
      expression: NEXT,
      checked: 40,
      targets: [
        {
          groupId: ENG,
          gainLose: {
            gain: { state: 'known', userIds: [U1] },
            lose: { state: 'predicted', leaving: [U2], undetermined: [] },
          },
        },
      ],
    };
    const verb = editRuleConditionVerb({ ...draft, prediction }, hostWith(saved), {
      facts: REMOVAL_VERIFIED,
    });
    const preflight = await preflightOf(verb)(contextWith(rawRule('INACTIVE')).context);
    expect(preflight.lines).toEqual([
      'The rule’s condition is replaced with the one shown.',
      'The preview checked 40 users.',
      'Engineering - All: 1 person joins.',
      'Engineering - All: 1 person leaves.',
      '1 person this rule added no longer matches and is removed when the rule is reactivated.',
    ]);
  });

  it('predicts nothing from a preview run on different text', async () => {
    const prediction: PreviewSummary = { expression: OLD, checked: 3, targets: [] };
    const verb = editRuleConditionVerb({ ...draft, prediction }, hostWith(saved), {
      facts: PUT_VERIFIED,
    });
    const preflight = await preflightOf(verb)(contextWith(rawRule('INACTIVE')).context);
    expect(preflight.lines).toContain(
      'The preview was run on a different condition, so who this change adds or removes is not predicted.',
    );
  });

  it('refuses when the condition moved since the builder loaded it, and says so', async () => {
    const host = hostWith(saved);
    const verb = editRuleConditionVerb(draft, host, { facts: PUT_VERIFIED });
    const preflight = await preflightOf(verb)(
      contextWith(rawRule('ACTIVE', { expression: 'user.department == "Sales"' })).context,
    );

    expect(preflight.refusal?.code).toBe('changed-since');
    expect(preflight.lines).toEqual([
      'Now: 1 target group. This view loaded 1.',
      'The condition was edited in Okta since.',
    ]);
    expect(preflight.cost).toEqual({ requests: 0, writes: 0 });
    expect(host.settled).toHaveBeenCalledWith({
      saved: false,
      stale: true,
      leftPaused: false,
      ruleId: RULE,
    });
  });

  it('refuses a rule Okta now reports Broken, with the stated reason', async () => {
    const verb = editRuleConditionVerb(draft, hostWith(saved), { facts: PUT_VERIFIED });
    const preflight = await preflightOf(verb)(contextWith(rawRule('INVALID')).context);
    expect(preflight.refusal?.code).toBe('not-allowed');
    expect(preflight.refusal?.message).toMatch(/This rule is Broken/);
  });

  it('refuses a condition that does not parse', async () => {
    const verb = editRuleConditionVerb(
      { ...draft, next: { expression: 'user.department ==' } },
      hostWith(saved),
      { facts: PUT_VERIFIED },
    );
    const preflight = await preflightOf(verb)(contextWith(rawRule('ACTIVE')).context);
    expect(preflight.refusal?.code).toBe('invalid-value');
    expect(preflight.refusal?.message).toMatch(/can’t parse this condition/);
  });

  it('throws, rather than quoting a cost, when the rule cannot be read', async () => {
    const verb = editRuleConditionVerb(draft, hostWith(saved), { facts: PUT_VERIFIED });
    await expect(preflightOf(verb)(contextWith(null).context)).rejects.toThrow(/could not be read/);
  });
});

describe('editRuleConditionVerb — run', () => {
  async function runWith(
    result: RuleEditResult,
    status: OktaGroupRule['status'] = 'ACTIVE',
    over: Partial<RuleConditionEditDraft> = {},
  ) {
    const host = hostWith((input) => {
      input.onStep?.('pause', 'active');
      input.onStep?.('pause', 'done');
      input.onStep?.('save', 'active');
      return result;
    });
    const verb = editRuleConditionVerb({ ...draft, ...over }, host, { facts: PUT_VERIFIED });
    const { context, reports } = contextWith(rawRule(status));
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
      { id: 'save', label: `Saving ${RULE}…`, status: 'active' },
      { id: 'resume', label: 'Activate — starts after the save', status: 'waiting' },
    ]);
  });

  it('settles saved, and offers Undo over the recorded entry', async () => {
    const { host, outcome } = await runWith(saved);

    expect(host.settled).toHaveBeenCalledWith({
      saved: true,
      stale: true,
      leftPaused: false,
      ruleId: RULE,
    });
    expect(outcome.status).toBe('done');
    expect(outcome.summary).toBe('Saved the condition on Eng.');
    expect(outcome.lines).toEqual(['The condition was replaced.']);
    expect(outcome.followUps?.map((f) => f.label)).toEqual(['Undo']);

    outcome.followUps?.[0].run();
    expect(host.act).toHaveBeenCalledWith('undo', { entry, ruleId: RULE });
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

    expect(host.settled).toHaveBeenCalledWith({
      saved: true,
      stale: true,
      leftPaused: true,
      ruleId: RULE,
    });
    expect(outcome.status).toBe('partly-done');
    expect(outcome.summary).toMatch(/it is inactive and adds no one until it is activated/);
    expect(outcome.followUps?.map((f) => [f.label, f.tone])).toEqual([
      ['Activate rule', 'primary'],
      ['Undo', 'secondary'],
    ]);
  });

  it('offers Activate rule when an inactive rule asked to turn on did not', async () => {
    const { outcome } = await runWith(
      {
        ...saved,
        steps: [
          { step: 'save', status: 'done' },
          { step: 'resume', status: 'rejected' },
        ],
      },
      'INACTIVE',
      { activate: true },
    );
    expect(outcome.status).toBe('partly-done');
    expect(outcome.summary).toMatch(/it is Inactive and adds no one until it is activated/);
    expect(outcome.followUps?.map((f) => f.label)).toEqual(['Activate rule', 'Undo']);
  });

  it('offers Review rule and no Undo over a save Okta did not confirm', async () => {
    const { host, outcome } = await runWith({
      ...saved,
      steps: [
        { step: 'pause', status: 'done' },
        { step: 'save', status: 'unknown' },
        { step: 'resume', status: 'done' },
      ],
      definition: 'unknown',
    });
    expect(host.settled).toHaveBeenCalledWith(expect.objectContaining({ saved: false }));
    expect(outcome.summary).toMatch(
      /didn’t confirm saving Eng, so whether it changed is not known/,
    );
    expect(outcome.followUps?.map((f) => f.label)).toEqual(['Review rule']);
  });

  it('states a validation rejection of a save in our own words, never Okta’s text', async () => {
    const { outcome } = await runWith({
      ...saved,
      steps: [
        { step: 'pause', status: 'done' },
        {
          step: 'save',
          status: 'rejected',
          error: 'Invalid expression',
          httpStatus: 400,
          rejection: 'validation',
        },
        { step: 'resume', status: 'done' },
      ],
      definition: 'unchanged',
      after: saved.before,
      entry: null,
    });
    expect(outcome.lines).toEqual([
      'Okta’s validation refused it (400). Check the rule’s name, its expression and its target groups.',
    ]);
    expect(JSON.stringify(outcome)).not.toContain('Invalid expression');
  });

  it('keeps the draft on a rejected save, and quotes none of Okta’s text', async () => {
    const { outcome } = await runWith({
      ...saved,
      steps: [
        { step: 'pause', status: 'done' },
        { step: 'save', status: 'rejected', error: 'Invalid expression' },
        { step: 'resume', status: 'done' },
      ],
      definition: 'unchanged',
      after: saved.before,
      entry: null,
    });
    expect(outcome.summary).toBe(
      'Nothing changed. Okta rejected the edit, and the rule keeps its previous definition and is Active.',
    );
    // Inverted: Okta's own error text no longer reaches the screen (it can quote
    // tenant data); the summary states the outcome.
    expect(outcome.lines).toEqual([]);
    expect(outcome.followUps?.map((f) => f.label)).toEqual(['Back to edit']);
  });

  it('offers Back to edit when the rule changed between the confirm and the write', async () => {
    const { host, outcome } = await runWith({
      kind: 'changed-since',
      current: { groupIds: [ENG, MGR], name: 'Eng', expression: OLD },
      expected: { groupIds: [ENG], name: 'Eng', expression: OLD },
      added: [MGR],
      removed: [],
      nameChanged: false,
      expressionChanged: false,
    });
    expect(host.settled).toHaveBeenCalledWith(
      expect.objectContaining({ saved: false, stale: true }),
    );
    expect(outcome.status).toBe('refused');
    expect(outcome.lines).toEqual([
      'Now: 2 target groups. This view loaded 1.',
      'Engineering Managers was added since.',
    ]);
    expect(outcome.followUps?.map((f) => f.label)).toEqual(['Review rule', 'Back to edit']);
  });

  it('states a block found at write time', async () => {
    const { outcome } = await runWith({ kind: 'blocked', reason: 'broken' });
    expect(outcome.status).toBe('refused');
    expect(outcome.summary).toMatch(/This rule is Broken/);
  });
});

describe('createRuleVerb', () => {
  const createDraft = { name: 'Managers', groupIds: [MGR], expression: NEXT, names: NAMES };
  const created: Extract<RuleCreateResult, { kind: 'ran' }> = {
    kind: 'ran',
    steps: [
      { step: 'create', status: 'done' },
      { step: 'resume', status: 'done' },
    ],
    created: 'created',
    rule: { ...rawRule('ACTIVE', { name: 'Managers' }), id: NEW_RULE },
    ruleStatus: 'active',
    actor: { kind: 'unavailable', reason: 'failed' },
  };

  async function runCreate(result: RuleCreateResult, activate = true) {
    const host = hostWith(saved, result);
    const verb = createRuleVerb({ ...createDraft, activate }, host);
    const { context, reports } = contextWith(null);
    const preflight = await preflightOf(verb)(context);
    const outcome = await verb.run(context, preflight);
    return { host, outcome, reports, preflight };
  }

  it('does not depend on the pending save fact, and quotes the create and the turn-on', async () => {
    const { preflight, reports } = await runCreate(created);
    expect(preflight.refusal).toBeUndefined();
    expect(preflight.cost).toEqual({ requests: 2, writes: 1 });
    expect(preflight.lines).toEqual([
      'Creates the rule Managers.',
      'The rule is turned on after it is created.',
      'Engineering Managers — Everyone this rule matches will be added to Engineering Managers.',
      'No preview was run, so who this change adds or removes is not predicted.',
    ]);
    expect(reports[0].map((line) => line.label)).toEqual([
      'Create the rule with 1 target group',
      'Activate — starts after the create',
    ]);
  });

  it('quotes one request, and that the rule is created Inactive, without activation', async () => {
    const verb = createRuleVerb(createDraft, hostWith(saved));
    const preflight = await preflightOf(verb)(contextWith(null).context);
    expect(preflight.cost).toEqual({ requests: 1, writes: 1 });
    expect(preflight.lines).toContain(
      'Okta creates the rule Inactive. It adds no one until it is activated.',
    );
  });

  it('refuses a create the plan blocks', async () => {
    const verb = createRuleVerb({ ...createDraft, name: '  ' }, hostWith(saved));
    const preflight = await preflightOf(verb)(contextWith(null).context);
    expect(preflight.refusal).toEqual({ code: 'invalid-value', message: 'A rule needs a name.' });
  });

  it('settles created, and offers Open rule over the new id', async () => {
    const { host, outcome } = await runCreate(created);
    expect(host.settled).toHaveBeenCalledWith({
      saved: true,
      stale: true,
      leftPaused: false,
      ruleId: NEW_RULE,
    });
    expect(outcome.status).toBe('done');
    expect(outcome.summary).toBe('Created Managers and turned it on.');
    outcome.followUps?.[0].run();
    expect(host.act).toHaveBeenCalledWith('open-rule', { entry: null, ruleId: NEW_RULE });
  });

  it('offers Activate rule when the new rule did not turn on', async () => {
    const { host, outcome } = await runCreate({
      ...created,
      steps: [
        { step: 'create', status: 'done' },
        { step: 'resume', status: 'rejected', error: 'nope' },
      ],
      ruleStatus: 'inactive',
    });
    expect(host.settled).toHaveBeenCalledWith(expect.objectContaining({ leftPaused: true }));
    expect(outcome.status).toBe('partly-done');
    expect(outcome.followUps?.map((f) => f.label)).toEqual(['Activate rule', 'Open rule']);
  });

  it('says nothing was created when Okta rejected it, quoting none of its text', async () => {
    const { host, outcome } = await runCreate({
      ...created,
      steps: [
        { step: 'create', status: 'rejected', error: 'Name already in use' },
        { step: 'resume', status: 'not-run' },
      ],
      created: 'not-created',
      rule: null,
      ruleStatus: null,
    });
    expect(host.settled).toHaveBeenCalledWith(
      expect.objectContaining({ saved: false, ruleId: null }),
    );
    expect(outcome.summary).toBe('Nothing was created. Okta rejected the rule Managers.');
    // Inverted: Okta's own error text no longer reaches the screen (it can quote
    // tenant data); the summary states the outcome.
    expect(outcome.lines).toEqual([]);
    expect(outcome.followUps?.map((f) => f.label)).toEqual(['Back to edit']);
  });

  it('states a validation rejection in our own words, never Okta’s text', async () => {
    const { outcome } = await runCreate({
      ...created,
      steps: [
        {
          step: 'create',
          status: 'rejected',
          error: 'Name already in use',
          httpStatus: 400,
          rejection: 'validation',
        },
        { step: 'resume', status: 'not-run' },
      ],
      created: 'not-created',
      rule: null,
      ruleStatus: null,
    });
    expect(outcome.lines).toEqual([
      'Okta’s validation refused it (400). Check the rule’s name, its expression and its target groups.',
    ]);
    expect(JSON.stringify(outcome)).not.toContain('Name already in use');
  });

  it('says whether the rule exists is not known when Okta did not confirm the create', async () => {
    const { outcome } = await runCreate({
      ...created,
      steps: [
        { step: 'create', status: 'unknown' },
        { step: 'resume', status: 'not-run' },
      ],
      created: 'unknown',
      rule: null,
      ruleStatus: 'unknown',
    });
    expect(outcome.summary).toMatch(/whether it exists is not known/);
    expect(outcome.followUps?.map((f) => f.label)).toEqual(['Review rule']);
  });
});

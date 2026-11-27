/**
 * @module sidepanel/selection/verbs/ruleConditionOutcome.test
 * @description The copy for a rule-condition save and a rule create, for the
 * branches the verb tests do not reach: each way a predicted count is
 * withheld, when the membership line counts leavers, which write stopped a run
 * that saved nothing — and that no sentence anywhere hedges.
 */
import { describe, it, expect } from 'vitest';
import {
  CONDITION_BLOCK_SENTENCE,
  UNDETERMINED_REASON,
  WITHHELD_REASON,
  createStepLabel,
  describeConditionEdit,
  describeRuleCreate,
  editStepLabel,
  membershipLine,
  predictionLines,
  type PreviewSummary,
} from './ruleConditionOutcome';
import type { RuleCreateResult, RuleEditResult } from '../../hooks/ruleEditRun';
import type { StepStatus } from './types';
import { RULE_CONDITION_FACTS, type RuleConditionFacts } from '@/shared/rules/ruleConditionFacts';

const A = '00gFAKE0000000000AAA';
const B = '00gFAKE0000000000BBB';
const RULE = '00rFAKE0000000000001';
const U1 = '00uFAKE0000000000001';
const U2 = '00uFAKE0000000000002';
const NAMES = { [A]: 'Alpha', [B]: 'Bravo' };
const EXPR = 'user.department == "Sales"';

/** Removal verified with a chosen answer — test-only. */
function removal(
  value: 'removed-on-reactivate' | 'removed-on-next-user-update' | 'kept',
): RuleConditionFacts {
  return {
    ...RULE_CONDITION_FACTS,
    conditionEditRemovesNonMatching: {
      ...RULE_CONDITION_FACTS.conditionEditRemovesNonMatching,
      state: { status: 'verified', value, verifiedOn: '2026-10-01' },
    },
  };
}

const ran = (
  over: Partial<Extract<RuleEditResult, { kind: 'ran' }>>,
): Extract<RuleEditResult, { kind: 'ran' }> => ({
  kind: 'ran',
  steps: [],
  definition: 'saved',
  ruleStatus: 'as-before',
  before: { groupIds: [A], name: 'Rule', expression: 'x' },
  after: { groupIds: [A], name: 'Rule', expression: EXPR },
  expressionChanged: true,
  entry: null,
  actor: { kind: 'unavailable', reason: 'failed' },
  ...over,
});

const editInput = { ruleName: 'Rule', wasActive: true, activate: false, names: NAMES };

describe('predictionLines', () => {
  const input = { expression: EXPR, groupIds: [A, B], names: NAMES };

  it('names one shared reason once when both counts are withheld for it', () => {
    const prediction: PreviewSummary = {
      expression: EXPR,
      checked: 12,
      targets: [
        {
          groupId: A,
          gainLose: {
            gain: { state: 'withheld', reason: 'unevaluable-rows' },
            lose: { state: 'withheld', reason: 'unevaluable-rows' },
          },
        },
      ],
    };
    expect(predictionLines(prediction, input)).toEqual([
      'The preview checked 12 users.',
      `Alpha: who joins or leaves is not predicted — ${WITHHELD_REASON['unevaluable-rows']}.`,
      'Bravo: not previewed, so who joins or leaves is not predicted.',
    ]);
  });

  it('leaves a removal-fact withholding to the membership line, and states no one joining', () => {
    const prediction: PreviewSummary = {
      expression: EXPR,
      checked: 2,
      targets: [
        {
          groupId: A,
          gainLose: {
            gain: { state: 'known', userIds: [] },
            lose: { state: 'withheld', reason: 'removal-unverified' },
          },
        },
      ],
    };
    expect(predictionLines(prediction, { ...input, groupIds: [A] })).toEqual([
      'The preview checked 2 users.',
      'Alpha: no one joins.',
    ]);
  });

  it('names each member whose departure it could not decide, by reason', () => {
    const prediction: PreviewSummary = {
      expression: EXPR,
      checked: 5,
      targets: [
        {
          groupId: A,
          gainLose: {
            gain: { state: 'known', userIds: [U1, U2] },
            lose: {
              state: 'predicted',
              leaving: [],
              undetermined: [{ userId: U1, reason: 'membership-attribution-unknown' }],
            },
          },
        },
      ],
    };
    expect(predictionLines(prediction, { ...input, groupIds: [A] })).toEqual([
      'The preview checked 5 users.',
      'Alpha: 2 people join.',
      'Alpha: no one leaves.',
      `Alpha: whether 1 member leaves is not predicted — ${UNDETERMINED_REASON['membership-attribution-unknown']}.`,
    ]);
  });
});

describe('membershipLine', () => {
  const predicted = (leaving: string[]): PreviewSummary => ({
    expression: EXPR,
    checked: 3,
    targets: [
      {
        groupId: A,
        gainLose: {
          gain: { state: 'known', userIds: [] },
          lose: { state: 'predicted', leaving, undetermined: [] },
        },
      },
    ],
  });

  it('names the absence while the removal fact is pending, whatever the preview says', () => {
    expect(membershipLine(predicted([U1]), EXPR, [A])).toMatch(/^Who would leave: not predicted\./);
    expect(membershipLine(null, EXPR, [A])).toMatch(/^Who would leave: not predicted\./);
  });

  it('counts leavers once removal is verified and every target was predicted', () => {
    expect(membershipLine(predicted([U1, U2]), EXPR, [A], removal('removed-on-reactivate'))).toBe(
      '2 people this rule added no longer match and are removed when the rule is reactivated.',
    );
  });

  it('states the verified behaviour without a count when no preview applies', () => {
    expect(membershipLine(null, EXPR, [A], removal('kept'))).toBe(
      'People this rule already added stay in its groups. Okta does not remove them when the condition changes.',
    );
    expect(membershipLine(predicted([U1]), EXPR, [A, B], removal('removed-on-reactivate'))).toBe(
      'People this rule added who do not match the new condition are removed when the rule is reactivated.',
    );
  });
});

describe('describeConditionEdit', () => {
  it('names a pause Okta did not confirm, with Activate rule', () => {
    const described = describeConditionEdit(
      ran({
        steps: [
          { step: 'pause', status: 'unknown' },
          { step: 'save', status: 'not-run' },
          { step: 'resume', status: 'not-run' },
        ],
        definition: 'unchanged',
        ruleStatus: 'unknown',
      }),
      editInput,
    );
    expect(described.summary).toMatch(/^Nothing was saved\. Okta didn’t confirm deactivating/);
    expect(described.followUps).toEqual(['resume', 'back-to-edit']);
  });

  it('states a rename and target changes among what was saved', () => {
    const described = describeConditionEdit(
      ran({
        expressionChanged: false,
        after: { groupIds: [B], name: 'Renamed', expression: 'x' },
      }),
      editInput,
    );
    expect(described.summary).toBe('Saved Rule.');
    expect(described.lines).toEqual([
      'Renamed from Rule to Renamed.',
      '1 group added: Bravo.',
      '1 group removed: Alpha.',
    ]);
  });

  it('says the rule was turned on when an asked-for activation landed', () => {
    const described = describeConditionEdit(
      ran({
        steps: [
          { step: 'save', status: 'done' },
          { step: 'resume', status: 'done' },
        ],
        ruleStatus: 'activated',
      }),
      { ...editInput, wasActive: false, activate: true },
    );
    expect(described.summary).toBe('Saved the condition on Rule and turned the rule on.');
  });
});

describe('step labels', () => {
  const statuses: StepStatus[] = ['waiting', 'active', 'done', 'unknown', 'rejected'];

  it('carry the rule id and counts, never a name or a condition', () => {
    for (const status of statuses) {
      for (const step of ['pause', 'save', 'resume'] as const) {
        expect(editStepLabel(step, status, RULE)).not.toMatch(/Rule|department/);
      }
      for (const step of ['create', 'resume'] as const) {
        expect(createStepLabel(step, status, 2)).not.toMatch(/department/);
      }
    }
  });
});

describe('no copy hedges', () => {
  const HEDGE = /\b(probably|likely|approximately|perhaps|maybe|might|roughly|seems?)\b|~|\?/i;

  it('holds for every sentence these modules state', () => {
    const editResults: RuleEditResult[] = [
      { kind: 'unreadable' },
      { kind: 'blocked', reason: 'expression-unparseable' },
      {
        kind: 'changed-since',
        current: { groupIds: [A, B], name: 'New', expression: 'y' },
        expected: { groupIds: [A], name: 'Rule', expression: 'x' },
        added: [B],
        removed: [],
        nameChanged: true,
        expressionChanged: true,
      },
      ran({}),
      ran({ ruleStatus: 'paused' }),
      ran({ ruleStatus: 'unknown' }),
      ran({ definition: 'unknown', ruleStatus: 'paused' }),
      ran({
        definition: 'unchanged',
        steps: [{ step: 'pause', status: 'rejected', error: 'no' }],
      }),
      ran({
        definition: 'unchanged',
        ruleStatus: 'paused',
        steps: [
          { step: 'pause', status: 'done' },
          { step: 'save', status: 'rejected', error: 'no' },
        ],
      }),
      ran({
        steps: [
          { step: 'save', status: 'done' },
          { step: 'resume', status: 'unknown' },
        ],
        ruleStatus: 'unknown',
      }),
    ];
    const createResults: RuleCreateResult[] = [
      { kind: 'blocked', reason: 'name-taken' },
      {
        kind: 'ran',
        steps: [{ step: 'create', status: 'done' }],
        created: 'created',
        rule: null,
        ruleStatus: 'inactive',
        actor: { kind: 'unavailable', reason: 'failed' },
      },
      {
        kind: 'ran',
        steps: [{ step: 'create', status: 'unknown' }],
        created: 'unknown',
        rule: null,
        ruleStatus: 'unknown',
        actor: { kind: 'unavailable', reason: 'failed' },
      },
      {
        kind: 'ran',
        steps: [
          { step: 'create', status: 'done' },
          { step: 'resume', status: 'unknown' },
        ],
        created: 'created',
        rule: null,
        ruleStatus: 'unknown',
        actor: { kind: 'unavailable', reason: 'failed' },
      },
    ];

    const sentences: string[] = [
      ...Object.values(CONDITION_BLOCK_SENTENCE),
      ...Object.values(WITHHELD_REASON),
      ...Object.values(UNDETERMINED_REASON),
      ...predictionLines(null, { expression: EXPR, groupIds: [A], names: NAMES }),
      ...predictionLines(
        { expression: 'other', checked: 0, targets: [] },
        { expression: EXPR, groupIds: [A], names: NAMES },
      ),
      ...(['removed-on-reactivate', 'removed-on-next-user-update', 'kept'] as const).map((v) =>
        membershipLine(null, EXPR, [A], removal(v)),
      ),
      membershipLine(null, EXPR, [A]),
      ...editResults.flatMap((result) => {
        const { summary, lines } = describeConditionEdit(result, {
          ...editInput,
          activate: true,
        });
        return [summary, ...lines];
      }),
      ...createResults.flatMap((result) =>
        [true, false].flatMap((activate) => {
          const { summary, lines } = describeRuleCreate(result, { ruleName: 'Rule', activate });
          return [summary, ...lines];
        }),
      ),
    ];
    for (const sentence of sentences) expect(sentence).not.toMatch(HEDGE);
  });
});

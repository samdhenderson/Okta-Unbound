/**
 * @module sidepanel/selection/verbs/ruleTargetsOutcome.test
 * @description The results copy for a rule-target edit, for the branches the
 * verb tests do not reach: which write stopped a run that saved nothing, how
 * long the rule was paused, and every way a drift is named.
 */
import { describe, it, expect } from 'vitest';
import { describeTargetWrite, driftLines, stepLabel } from './ruleTargetsOutcome';
import type { RuleTargetWriteResult } from '../../hooks/useRuleTargetWrite';

const A = '00gFAKE0000000000AAA';
const B = '00gFAKE0000000000BBB';
const C = '00gFAKE0000000000CCC';
const NAMES = { [A]: 'Alpha', [B]: 'Bravo' };

const ran = (
  over: Partial<Extract<RuleTargetWriteResult, { kind: 'ran' }>>,
): RuleTargetWriteResult => ({
  kind: 'ran',
  steps: [],
  groups: 'saved',
  ruleStatus: 'as-before',
  before: { groupIds: [A], name: 'Rule' },
  after: { groupIds: [A, B], name: 'Rule' },
  entry: null,
  actor: { kind: 'unavailable', reason: 'failed' },
  ...over,
});

const input = { ruleName: 'Rule', wasActive: true, names: NAMES };

describe('describeTargetWrite', () => {
  it('states how long the rule was paused, in whole seconds, once it is Active again', () => {
    const described = describeTargetWrite(
      ran({
        steps: [
          { step: 'pause', status: 'done' },
          { step: 'save', status: 'done' },
          { step: 'resume', status: 'done' },
        ],
      }),
      { ...input, pausedMs: 3_600 },
    );
    expect(described.lines).toEqual([
      '1 group added: Bravo.',
      'Inactive for 4 seconds; the rule is Active again.',
    ]);
  });

  it('names a pause Okta refused, without quoting Okta’s text, and that nothing was sent', () => {
    const described = describeTargetWrite(
      ran({
        steps: [
          { step: 'pause', status: 'rejected', error: 'Rule is locked' },
          { step: 'save', status: 'not-run' },
          { step: 'resume', status: 'not-run' },
        ],
        groups: 'unchanged',
      }),
      input,
    );
    expect(described.summary).toBe(
      'Nothing changed. Okta didn’t deactivate the rule, so its target groups were not sent.',
    );
    // Inverted: Okta's own error text no longer reaches the screen (it can quote
    // tenant data); the summary states the outcome.
    expect(described.lines).toEqual([]);
    expect(described.followUps).toEqual(['back-to-edit']);
  });

  it('offers Activate rule after a pause Okta did not confirm', () => {
    const described = describeTargetWrite(
      ran({
        steps: [
          { step: 'pause', status: 'unknown' },
          { step: 'save', status: 'not-run' },
          { step: 'resume', status: 'not-run' },
        ],
        groups: 'unchanged',
        ruleStatus: 'unknown',
      }),
      input,
    );
    expect(described.followUps).toEqual(['resume', 'back-to-edit']);
  });

  it('says an inactive rule stays Inactive after a rejected save', () => {
    const described = describeTargetWrite(
      ran({
        steps: [{ step: 'save', status: 'rejected' }],
        groups: 'unchanged',
        after: { groupIds: [A], name: 'Rule' },
      }),
      { ...input, wasActive: false },
    );
    expect(described.summary).toBe(
      'Nothing changed. Okta rejected the edit, and the rule still has its 1 previous group and is Inactive.',
    );
  });
});

describe('driftLines', () => {
  it('names what was added, what was removed and a rename, by name where one is known', () => {
    expect(
      driftLines(
        { groupIds: [A, C], name: 'Renamed' },
        { groupIds: [A, B], name: 'Rule' },
        'Your edit left',
        NAMES,
      ),
    ).toEqual([
      'Now: 2 target groups. Your edit left 2.',
      `${C} was added since.`,
      'Bravo was removed since.',
      'The rule was renamed to Renamed since.',
    ]);
  });
});

describe('stepLabel', () => {
  it('says an unconfirmed step was not confirmed, never that it failed', () => {
    expect(stepLabel('save', 'unknown', 'r', 3)).toBe(
      'Saving 3 target groups — Okta didn’t confirm it',
    );
  });
});

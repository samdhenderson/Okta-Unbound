import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import DuplicatesRung from './DuplicatesRung';
import VerbRunner from '../selection/run/VerbRunner';
import type { VerbRun } from '../selection/run/useVerbRun';
import { EMPTY_BASKET } from '../../selection/selectionStore';
import type { BasketVerb } from '../../selection/verbs/types';
import { mergeOutcome } from '../../hooks/useRuleMerge';
import { findDuplicateSets, formattedAsRaw } from '../../../shared/rules/duplicateSets';
import { planRuleMerge, type RuleMergePlan } from '../../../shared/rules/ruleMerge';
import { MAX_RULE_NAME_LENGTH } from '../../../shared/rules/ruleTargets';
import type { FormattedRule } from '../../../shared/types';
import {
  mergePreflight,
  mergeVerbLabel,
  mergeVerbTitle,
  retryFollowUpLabel,
} from './ruleMergeCopy';

/** A rule row with fake identifiers. */
const rule = (
  over: Partial<FormattedRule> & Pick<FormattedRule, 'id' | 'name'>,
): FormattedRule => ({
  status: 'ACTIVE',
  condition: 'department equals Engineering',
  conditionExpression: 'user.department == "Engineering"',
  groupIds: ['00gFAKE0000000000001'],
  userAttributes: ['department'],
  created: '2023-03-01T00:00:00.000Z',
  lastUpdated: '2025-01-01T00:00:00.000Z',
  ...over,
});

const US = rule({
  id: '0prFAKE0000000000001',
  name: 'Engineering - US',
  groupIds: ['00gFAKE0000000000001', '00gFAKE0000000000002'],
});
const EU = rule({
  id: '0prFAKE0000000000002',
  name: 'Engineering - EU',
  created: '2024-02-01T00:00:00.000Z',
  groupIds: ['00gFAKE0000000000001', '00gFAKE0000000000003'],
});
const APAC = rule({
  id: '0prFAKE0000000000003',
  name: 'Engineering - APAC',
  status: 'INACTIVE',
  created: '2024-06-01T00:00:00.000Z',
  groupIds: ['00gFAKE0000000000001'],
});
const SALES = rule({
  id: '0prFAKE0000000000004',
  name: 'Sales - All',
  condition: 'department equals Sales',
  conditionExpression: 'user.department == "Sales"',
  groupIds: ['00gFAKE0000000000004'],
});
const SALES_FTE = rule({
  id: '0prFAKE0000000000005',
  name: 'Sales - Employees',
  condition: 'department equals Sales',
  conditionExpression: 'user.department == "Sales"',
  groupIds: ['00gFAKE0000000000005'],
  excludedGroupIds: ['00gFAKE0000000000006'],
});
const SUPPORT = rule({
  id: '0prFAKE0000000000006',
  name: 'Support',
  condition: 'department equals Support',
  conditionExpression: 'user.department == "Support"',
  groupIds: ['00gFAKE0000000000007'],
});

const RULES = [US, EU, APAC, SALES, SALES_FTE, SUPPORT];
const SETS = findDuplicateSets(RULES);
const MERGEABLE_KEY = SETS[0].key;

const GROUP_NAMES: Record<string, string> = {
  '00gFAKE0000000000001': 'Engineering - All',
  '00gFAKE0000000000002': 'Engineering - US',
  '00gFAKE0000000000003': 'Engineering - EU',
  '00gFAKE0000000000004': 'Sales - All',
  '00gFAKE0000000000005': 'Sales - Employees',
  '00gFAKE0000000000006': 'Sales - Contractors',
};
const groupName = (id: string): string | undefined => GROUP_NAMES[id];

/** Every rule's name but the kept one's: the names a rename may not take. */
const TAKEN = RULES.filter((r) => r.id !== US.id).map((r) => r.name);

/** The plan the confirm and the results quote — keep Engineering - US, renamed. */
const plan: RuleMergePlan = (() => {
  const result = planRuleMerge({
    raws: [US, EU, APAC].map(formattedAsRaw),
    keptRuleId: US.id,
    nextName: 'Engineering',
    takenNames: TAKEN,
  });
  if (result.refusal) throw new Error('fixture plan refused');
  return result.plan;
})();

/** The merge verb as the confirm sees it. The work itself never runs in a story. */
const MERGE: BasketVerb = {
  id: 'rule-merge',
  label: mergeVerbLabel(plan.retire.length),
  title: mergeVerbTitle(US.name, 3),
  path: 'write',
  needs: [],
  write: { effect: 'changes', records: 'CONSOLIDATE_RULE' },
  cost: () => ({ requests: 0, writes: 0 }),
  run: async () => ({ status: 'done', summary: 'Done.' }),
};

/** A hand-built run machine, so a story pins one stage exactly. */
const runAt = (overrides: Partial<VerbRun>): VerbRun => ({
  verb: MERGE,
  stage: 'confirm',
  preflight: null,
  progress: '',
  steps: [],
  outcome: null,
  error: null,
  failedAt: null,
  minimised: false,
  fields: [],
  values: {},
  setValue: fn(),
  isComposed: true,
  isRefreshing: false,
  submitFields: fn(),
  start: fn(),
  confirm: fn(),
  retry: fn(),
  minimise: fn(),
  reopen: fn(),
  close: fn(),
  ...overrides,
});

/** The Rules tab's Duplicates rung: every set of rules sharing a condition. */
const meta = {
  title: 'Components/App screens/Rules/DuplicatesRung',
  component: DuplicatesRung,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Pushed from the list strip’s **View duplicates**. A mergeable set (same condition, same ' +
          'exclusions) picks a kept rule, optionally renames it, and opens a `VerbRunner` confirm ' +
          'through **Review merge**. A set whose exclusions differ states the difference and offers ' +
          'no merge. A name Okta would refuse withholds **Review merge** and says why — the button ' +
          'is omitted, never disabled.',
      },
    },
  },
  argTypes: {
    sets: { description: 'The sets found in the loaded rules (`findDuplicateSets`).' },
    allRules: { description: 'Every loaded rule, for the rename’s name-collision check.' },
    merged: { description: 'Sets merged in this visit; each renders as its summary.' },
    groupName: { description: 'Group-name lookup; an id with no name shows in mono.' },
    onViewRule: { description: 'Push a rule’s detail rung over this one.' },
    onReviewMerge: {
      description: 'Open the merge confirm. Omitted when no Okta tab is connected.',
    },
    notice: { description: 'A notice about the last merge.' },
    onDismissNotice: { description: 'Dismiss the notice.' },
  },
  args: {
    sets: SETS,
    allRules: RULES,
    merged: [],
    groupName,
    onViewRule: fn(),
    onReviewMerge: fn(),
  },
} satisfies Meta<typeof DuplicatesRung>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One mergeable set and one that is not. The active, oldest rule is kept, and the row says why. */
export const MergeableAndNot: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const choice = canvas.getByRole('radiogroup', { name: 'Rule to keep' });
    await expect(
      within(choice).getByRole('radio', { name: 'Keep Engineering - US' }),
    ).toHaveAttribute('aria-checked', 'true');
    await expect(canvas.getByText(/Same condition, different exclusions/)).toBeInTheDocument();
    // One Review merge: the not-mergeable set offers none.
    await userEvent.click(canvas.getByRole('button', { name: 'Review merge' }));
    await expect(args.onReviewMerge).toHaveBeenCalledWith(
      expect.objectContaining({ keptRuleId: US.id, nextName: undefined }),
    );
  },
};

/** Keeping another rule moves the choice; the reason line goes, because the reader chose. */
export const KeepAnotherRule: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('radio', { name: 'Keep Engineering - EU' }));
    await expect(canvas.getByRole('radio', { name: 'Keep Engineering - EU' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(canvas.getByRole('radio', { name: 'Keep Engineering - US' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
  },
};

/** The kept rule's name, open and pre-filled; a valid new name travels with the merge. */
export const RenameOpen: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Rename' }));
    const field = canvas.getByRole('textbox', { name: "Kept rule's name" });
    await expect(field).toHaveValue('Engineering - US');
    await userEvent.clear(field);
    await userEvent.type(field, 'Engineering');
    await userEvent.click(canvas.getByRole('button', { name: 'Review merge' }));
    await expect(args.onReviewMerge).toHaveBeenCalledWith(
      expect.objectContaining({ nextName: 'Engineering' }),
    );
  },
};

/** An empty name is refused while it is typed, and Review merge is withheld. */
export const InvalidNameEmpty: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Rename' }));
    await userEvent.clear(canvas.getByRole('textbox', { name: "Kept rule's name" }));
    await expect(canvas.getByRole('textbox', { name: "Kept rule's name" })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await expect(canvas.queryByRole('button', { name: 'Review merge' })).not.toBeInTheDocument();
  },
};

/** A name past Okta's limit is refused with the limit stated. */
export const InvalidNameTooLong: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Rename' }));
    const field = canvas.getByRole('textbox', { name: "Kept rule's name" });
    await userEvent.clear(field);
    await userEvent.paste('x'.repeat(MAX_RULE_NAME_LENGTH + 1));
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(canvas.queryByRole('button', { name: 'Review merge' })).not.toBeInTheDocument();
  },
};

/**
 * A name another rule holds is refused, and the rule holding it is named. A
 * retired rule still holds its name when the kept rule is saved, so its name
 * counts as taken too.
 */
export const InvalidNameTaken: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Rename' }));
    const field = canvas.getByRole('textbox', { name: "Kept rule's name" });
    await userEvent.clear(field);
    await userEvent.type(field, 'support');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(canvas.queryByRole('button', { name: 'Review merge' })).not.toBeInTheDocument();
  },
};

/** No Okta tab connected: every set shows its facts, and no Review merge. */
export const ReadOnly: Story = {
  args: { onReviewMerge: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('radiogroup', { name: 'Rule to keep' })).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: 'Review merge' })).not.toBeInTheDocument();
  },
};

/** A merged set keeps its number and collapses to what happened. */
export const Merged: Story = {
  args: {
    // The reload has dropped the merged set from detection; its summary stays.
    sets: SETS.slice(1),
    merged: [
      {
        setKey: MERGEABLE_KEY,
        keptName: 'Engineering',
        groupCount: 3,
        retiredNames: ['Engineering - EU', 'Engineering - APAC'],
        unretiredNames: [],
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Kept Engineering with 3 groups/)).toBeInTheDocument();
    await expect(canvas.getByText(/Set 2 · not mergeable/)).toBeInTheDocument();
  },
};

/** The confirm Review merge opens: the kept rule, its new name, what it gains, and what retires. */
export const MergeConfirm: Story = {
  render: (args) => (
    <>
      <DuplicatesRung {...args} />
      <VerbRunner
        basket={EMPTY_BASKET}
        run={runAt({ preflight: mergePreflight(plan, groupName) })}
      />
    </>
  ),
  play: async ({ canvasElement }) => {
    const dialog = within(
      within(canvasElement.ownerDocument.body).getByRole('dialog', {
        name: 'Merge 3 rules into Engineering - US',
      }),
    );
    await expect(dialog.getByText(/Renamed: Engineering - US → Engineering/)).toBeInTheDocument();
    await expect(dialog.getByRole('region', { name: 'Retiring 2 rules' })).toBeInTheDocument();
    await expect(
      dialog.getByRole('button', { name: 'Merge and retire 2 rules' }),
    ).toBeInTheDocument();
  },
};

/**
 * A partial result: the kept rule was saved and one rule retired, but Okta
 * refused the other. The results say which, and offer to retry only that rule;
 * the rung's summary names the rule still to retire.
 */
export const PartialResult: Story = {
  args: {
    sets: SETS.slice(1),
    merged: [
      {
        setKey: MERGEABLE_KEY,
        keptName: 'Engineering',
        groupCount: 3,
        retiredNames: ['Engineering - EU'],
        unretiredNames: ['Engineering - APAC'],
      },
    ],
  },
  render: (args) => {
    const outcome = mergeOutcome({
      kind: 'ran',
      plan,
      steps: [],
      kept: 'saved',
      keptStatus: 'as-before',
      retired: [
        { rule: plan.retire[0], outcome: 'retired' },
        { rule: plan.retire[1], outcome: 'refused', error: 'Rule cannot be deleted.' },
      ],
      before: { groupIds: US.groupIds, name: US.name },
      after: { groupIds: plan.union, name: 'Engineering' },
      entry: null,
      actor: { kind: 'unavailable', reason: 'failed' },
    });
    return (
      <>
        <DuplicatesRung {...args} />
        <VerbRunner
          basket={EMPTY_BASKET}
          run={runAt({
            stage: 'results',
            outcome: {
              ...outcome,
              followUps: [
                {
                  id: 'retry-retire',
                  label: retryFollowUpLabel(['Engineering - APAC']),
                  tone: 'primary',
                  icon: 'refresh',
                  run: fn(),
                },
              ],
            },
          })}
        />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Engineering - APAC is not retired/)).toBeInTheDocument();
    const dialog = within(within(canvasElement.ownerDocument.body).getByRole('dialog'));
    await expect(dialog.getByText(/Okta refused to retire it/)).toBeInTheDocument();
    await expect(
      dialog.getByRole('button', { name: 'Retry retiring Engineering - APAC' }),
    ).toBeInTheDocument();
  },
};

/** Nothing shares a condition: the rung says so. */
export const NoDuplicates: Story = {
  args: { sets: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('No duplicate rules')).toBeInTheDocument();
  },
};

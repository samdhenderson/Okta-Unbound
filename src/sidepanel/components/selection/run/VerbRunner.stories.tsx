import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import VerbRunner from './VerbRunner';
import type { VerbRun } from './useVerbRun';
import { RUN_WRITE_CAP, type BasketVerb } from '../../../selection/verbs/types';
import type { SelectionBasket } from '../../../selection/selectionStore';

/** Two groups ticked — the object of every verb in these stories. */
const BASKET: SelectionBasket = {
  picked: [
    { kind: 'group', id: '00gFAKE0001', name: 'Payments Team', pickedAt: 1_700_000_000_000 },
    { kind: 'group', id: '00gFAKE0002', name: 'Contractors', pickedAt: 1_700_000_000_001 },
  ],
};

/** A write verb fixture: everything real except the work. */
const CLEANUP: BasketVerb = {
  id: 'remove-inactive-members',
  label: 'Remove inactive members',
  title: 'Remove deactivated, suspended and locked-out members from these groups',
  path: 'write',
  write: { effect: 'removes', records: 'BULK_REMOVE_USERS_FROM_GROUP' },
  needs: ['group'],
  cost: () => ({ requests: 0, walks: [{ count: 2, kind: 'membership' as const }], writes: 0 }),
  run: async () => ({ status: 'done', summary: 'Done.' }),
};

/** A read verb fixture, to show the non-destructive confirm. */
const REPORT: BasketVerb = {
  id: 'group-overlap',
  label: 'Members these groups share',
  title: 'Report which members these groups share',
  path: 'read',
  needs: ['group'],
  cost: () => ({ requests: 2, writes: 0 }),
  run: async () => ({ status: 'done', summary: 'Done.' }),
};

/**
 * A write the results can reverse: it confirms in `primary` and says how it is
 * undone, rather than inheriting the bulk writes' "cannot be undone" line.
 */
const EDIT_TARGETS: BasketVerb = {
  id: 'edit-rule-targets',
  label: 'Save groups',
  title: 'Edit target groups',
  path: 'write',
  needs: [],
  write: { effect: 'changes', records: 'UPDATE_RULE_TARGETS' },
  cost: () => ({ requests: 1, writes: 0 }),
  run: async () => ({ status: 'done', summary: 'Done.' }),
};

/** A hand-built machine, so a story pins one stage's rendering exactly. */
const runAt = (overrides: Partial<VerbRun>): VerbRun => ({
  verb: CLEANUP,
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

/** The one surface every basket verb runs through. */
const meta = {
  title: 'Components/App screens/Selection/Run/VerbRunner',
  component: VerbRunner,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Measure → confirm → run → report, in a shared `Modal`. For a `write` verb the confirm ' +
          'body is the preflight’s own measured lines above the exact cost of the run those lines ' +
          'authorise — a confirm never quotes a projection.\n\n' +
          'Past the write cap the run refuses **whole**: it never truncates to fit, because a ' +
          'truncated run would leave Okta holding a change nobody chose while every count on ' +
          'screen still read as complete. The control that would proceed is omitted, not disabled.',
      },
    },
  },
  args: { basket: BASKET, run: runAt({}) },
} satisfies Meta<typeof VerbRunner>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing is running — the surface renders nothing at all. */
export const Idle: Story = {
  args: { run: runAt({ stage: 'idle', verb: null }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('dialog')).not.toBeInTheDocument();
  },
};

/** The measurement is out. Nothing is offered while it is. */
export const Measuring: Story = {
  args: { run: runAt({ stage: 'measuring', progress: 'Counting inactive members (1/2)' }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = within(canvas.getByRole('dialog', { name: 'Measuring first' }));
    await expect(dialog.getByText('Counting inactive members (1/2)')).toBeInTheDocument();
    await expect(dialog.queryByRole('button', { name: CLEANUP.label })).not.toBeInTheDocument();
  },
};

/** The confirm quotes what the preflight counted, and says the change cannot be undone here. */
export const ConfirmAWrite: Story = {
  args: {
    run: runAt({
      preflight: {
        cost: { requests: 14, walks: [{ count: 2, kind: 'membership' as const }], writes: 12 },
        items: 12,
        lines: [
          'Payments Team — 9 of 340 members are deactivated, suspended or locked out',
          'Contractors — 3 of 28 members are deactivated, suspended or locked out',
        ],
      },
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = within(canvas.getByRole('dialog', { name: CLEANUP.title }));

    await expect(dialog.getByText(/Payments Team — 9 of 340/)).toBeInTheDocument();
    await expect(
      dialog.getByText('Takes 14 requests and 2 membership walks. Makes 12 changes in Okta.'),
    ).toBeInTheDocument();
    // Never "you can undo this": the line is derived from the History entry the
    // verb declares (`shared/reversibility`), and said once.
    await expect(dialog.getAllByText(/^Not undoable here\./)).toHaveLength(1);
    await expect(dialog.getByRole('button', { name: CLEANUP.label })).toBeInTheDocument();
  },
};

/** A read verb states its cost and carries no destructive warning. */
export const ConfirmARead: Story = {
  args: { run: runAt({ verb: REPORT }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = within(canvas.getByRole('dialog', { name: REPORT.title }));
    await expect(dialog.getByText('Takes 2 requests.')).toBeInTheDocument();
    await expect(dialog.queryByText(/cannot be undone|undoable/i)).not.toBeInTheDocument();
  },
};

/**
 * Past the cap. The refusal is stated and the control that would proceed is
 * **omitted** — the assertion that would catch a regression to a disabled
 * button, or worse, a truncated run.
 */
export const RefusedPastTheCap: Story = {
  args: {
    run: runAt({
      preflight: {
        cost: { requests: 1200, writes: 1200 },
        items: 1200,
        lines: [],
        refusal: {
          code: 'over-write-cap',
          message: `This would change 1,200 entities, past the ${RUN_WRITE_CAP.toLocaleString()} one run may change. Nothing has been changed. Narrow the selection and run it again.`,
        },
      },
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = within(canvas.getByRole('dialog', { name: CLEANUP.title }));
    await expect(dialog.getByText(/past the 1,000 one run may change/)).toBeInTheDocument();
    await expect(dialog.queryByRole('button', { name: CLEANUP.label })).not.toBeInTheDocument();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  },
};

/** Nothing in the selection needs it — an outcome, not a failure, and no run is offered. */
export const NothingToDo: Story = {
  args: {
    run: runAt({
      preflight: { cost: { requests: 0, writes: 0 }, items: 0, lines: [] },
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = within(canvas.getByRole('dialog', { name: CLEANUP.title }));
    await expect(dialog.getByText(/Running it would change nothing/)).toBeInTheDocument();
    await expect(dialog.queryByRole('button', { name: CLEANUP.label })).not.toBeInTheDocument();
  },
};

/**
 * Mid-run: the dialog offers **Run in background**, never a Close that would
 * discard the run, and says where the outcome will wait. **Stop run** appears
 * only with an activity bar mounted to ask the stop question.
 */
export const Running: Story = {
  args: { run: runAt({ stage: 'running', progress: 'Removing memberships (12/40)' }) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dialog = within(canvas.getByRole('dialog', { name: 'Remove inactive members: running' }));
    await expect(dialog.getByText(/Run in background keeps it going/)).toBeInTheDocument();
    await expect(dialog.getByText('Removing memberships (12/40)')).toBeInTheDocument();
    await expect(dialog.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Run in background' }));
    await expect(args.run.minimise).toHaveBeenCalled();
  },
};

/** Minimised to the activity bar: the run goes on, and no dialog is on screen. */
export const Minimised: Story = {
  args: { run: runAt({ stage: 'running', minimised: true, progress: 'Removing (12/40)' }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('dialog')).not.toBeInTheDocument();
  },
};

/**
 * The measurement failed: the write is withheld — no confirm control at all —
 * and **Retry** asks for the measurement again.
 */
export const MeasureFailed: Story = {
  args: {
    run: runAt({
      stage: 'results',
      error: 'Failed to fetch group members',
      failedAt: 'measuring',
    }),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dialog = within(canvas.getByRole('dialog', { name: 'Could not measure' }));
    await expect(dialog.getByText('Failed to fetch group members')).toBeInTheDocument();
    await expect(dialog.getByText(/write is withheld/)).toBeInTheDocument();
    await expect(dialog.queryByRole('button', { name: CLEANUP.label })).not.toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Retry' }));
    await expect(args.run.retry).toHaveBeenCalled();
  },
};

/**
 * A partial run: every miss listed by its typed reason, the CSV holding a row
 * per item, and the only retry offered the two the reader's stop left unsent.
 */
export const ResultsWithMisses: Story = {
  args: {
    run: runAt({
      stage: 'results',
      outcome: {
        status: 'partly-done',
        summary: 'Removed 34 of 40 memberships.',
        misses: [
          {
            subject: { id: '00uFAKE0001', label: 'Amara Okonkwo' },
            target: { id: '00gFAKE0101', label: 'AWS Prod - Admin' },
            reason: 'forbidden',
          },
          {
            subject: { id: '00uFAKE0002', label: 'Lena Fischer' },
            target: { id: '00gFAKE0101', label: 'AWS Prod - Admin' },
            reason: 'forbidden',
          },
          {
            subject: { id: '00uFAKE0003', label: 'Diego Ramos' },
            target: { id: '00gFAKE0101', label: 'AWS Prod - Admin' },
            reason: 'forbidden',
          },
          {
            subject: { id: '00uFAKE0007' },
            target: { id: '00gFAKE0102', label: 'Berlin Office' },
            reason: 'not-found',
          },
          {
            subject: { id: '00uFAKE0008', label: 'Priya Nair' },
            target: { id: '00gFAKE0103', label: 'Contractors - All' },
            reason: 'stopped',
          },
          {
            subject: { id: '00uFAKE0009', label: 'Sam Wu' },
            target: { id: '00gFAKE0103', label: 'Contractors - All' },
            reason: 'stopped',
          },
        ],
        retryNotSent: CLEANUP,
        detail: {
          filenameStem: 'memberships-removed',
          headers: ['Group', 'User', 'Outcome'],
          rows: Array.from({ length: 40 }, (_, index) => ['G', `00uFAKE${index}`, 'removed']),
        },
      },
    }),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dialog = within(canvas.getByRole('dialog', { name: 'What happened' }));
    await expect(dialog.getByText('Removed 34 of 40 memberships.')).toBeInTheDocument();
    await expect(
      dialog.getByRole('region', { name: 'Okta refused · 403 Forbidden' }),
    ).toBeInTheDocument();
    await expect(dialog.getByText('Amara Okonkwo')).toBeInTheDocument();
    // No name for this one: its id, never an id dressed as a name.
    await expect(dialog.getByText('00uFAKE0007')).toBeInTheDocument();
    await expect(dialog.getByText('40 rows are available as a CSV.')).toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Retry 2 not sent' }));
    await expect(args.run.start).toHaveBeenCalledWith(CLEANUP);
  },
};

/** The result, with the rows behind it offered as a CSV. */
export const Results: Story = {
  args: {
    run: runAt({
      stage: 'results',
      outcome: {
        status: 'done',
        summary: 'Removed 12 members from 2 groups.',
        detail: {
          filenameStem: 'inactive-members-removed',
          headers: ['Group', 'Outcome'],
          rows: [
            ['Payments Team', 'success'],
            ['Contractors', 'success'],
          ],
        },
      },
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = within(canvas.getByRole('dialog', { name: 'What happened' }));
    await expect(dialog.getByText('Removed 12 members from 2 groups.')).toBeInTheDocument();
    await expect(dialog.getByText('2 rows are available as a CSV.')).toBeInTheDocument();
    await expect(dialog.getByRole('button', { name: 'Download CSV' })).toBeInTheDocument();
  },
};

/**
 * The session ended mid-run: the scheduler held the rest, never sent. After
 * signing in, the outcome offers them — and only them — as **Retry N not sent**.
 */
export const ResultsAfterSignIn: Story = {
  args: {
    run: runAt({
      stage: 'results',
      outcome: {
        status: 'partly-done',
        summary: 'Removed 3 of 5 memberships.',
        misses: [
          {
            subject: { id: '00uFAKE0008', label: 'Priya Nair' },
            target: { id: '00gFAKE0103', label: 'Contractors - All' },
            reason: 'signed-out',
          },
          {
            subject: { id: '00uFAKE0009', label: 'Sam Wu' },
            target: { id: '00gFAKE0103', label: 'Contractors - All' },
            reason: 'signed-out',
          },
        ],
        retryNotSent: CLEANUP,
      },
    }),
  },
  play: async ({ canvasElement }) => {
    const dialog = within(within(canvasElement).getByRole('dialog', { name: 'What happened' }));
    await expect(
      dialog.getByRole('region', { name: 'Not sent · your Okta session ended' }),
    ).toBeInTheDocument();
    await expect(dialog.getByRole('button', { name: 'Retry 2 not sent' })).toBeInTheDocument();
  },
};

/** One group in scope: the confirm names it and counts members, from the measurement. */
export const ConfirmOneGroup: Story = {
  args: {
    run: runAt({
      verb: {
        ...CLEANUP,
        label: 'Remove from groups',
        title: 'Remove these users from these groups',
      },
      preflight: {
        cost: { requests: 2, writes: 2 },
        items: 2,
        lines: [
          'From Engineering - All: 2 members (2 whose source Okta does not report).',
          'Okta does not report how 2 members were added, so whether removing them puts anyone on a rule’s exclusion list cannot be determined here.',
        ],
        confirm: {
          title: 'Remove 2 members from Engineering - All',
          label: 'Remove 2 members',
        },
      },
    }),
  },
  play: async ({ canvasElement }) => {
    const dialog = within(
      within(canvasElement).getByRole('dialog', {
        name: 'Remove 2 members from Engineering - All',
      }),
    );
    await expect(dialog.getByRole('button', { name: 'Remove 2 members' })).toBeInTheDocument();
    await expect(
      dialog.getByText('Takes 2 requests. Makes 2 changes in Okta.'),
    ).toBeInTheDocument();
  },
};

/** A thrown error is stated, not swallowed into a cheerful summary. */
export const Failed: Story = {
  args: {
    run: runAt({ stage: 'results', error: 'The org refused the request.', failedAt: 'running' }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = within(canvas.getByRole('dialog', { name: 'The run stopped' }));
    await expect(dialog.getByText('The org refused the request.')).toBeInTheDocument();
    await expect(dialog.queryByRole('button', { name: 'Download CSV' })).not.toBeInTheDocument();
  },
};

/** A verb that needs an answer asks for it, and withholds Continue until it has one. */
export const ComposeWithheldUntilAnswered: Story = {
  args: {
    run: runAt({
      stage: 'compose',
      isComposed: false,
      fields: [
        {
          id: 'attribute',
          label: 'Attribute',
          options: [
            { value: 'department', label: 'Department' },
            { value: 'title', label: 'Title' },
          ],
        },
        { id: 'value', label: 'New value', help: 'Written to every ticked user.' },
      ],
    }),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dialog = within(canvas.getByRole('dialog', { name: CLEANUP.title }));

    await expect(dialog.getByRole('combobox', { name: 'Attribute' })).toBeInTheDocument();
    // Named by its visible `<label>`, not by a duplicated `aria-label`: the
    // label-text query is what distinguishes the two.
    await expect(dialog.getByLabelText('New value')).toBe(
      dialog.getByRole('textbox', { name: 'New value' }),
    );
    await expect(dialog.queryByRole('button', { name: 'Continue' })).not.toBeInTheDocument();

    await userEvent.selectOptions(dialog.getByRole('combobox', { name: 'Attribute' }), 'title');
    await expect(args.run.setValue).toHaveBeenCalledWith('attribute', 'title');
  },
};

/**
 * The attribute picked decides what the value question is, so a numeric
 * attribute is answered in a numeric field — and while that is being worked out,
 * the form below is not yet the real form, which is said rather than left to a
 * control that changes under the reader.
 */
export const ComposeRebuildingTheValueQuestion: Story = {
  args: {
    run: runAt({
      stage: 'compose',
      isComposed: false,
      isRefreshing: true,
      fields: [
        {
          id: 'attribute',
          label: 'Attribute',
          refreshesFields: true,
          options: [
            { value: 'department', label: 'Department' },
            { value: 'headcount', label: 'Headcount' },
          ],
        },
        { id: 'value', label: 'New Headcount', control: 'number', placeholder: 'A number' },
      ],
      values: { attribute: 'headcount' },
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = within(canvas.getByRole('dialog', { name: CLEANUP.title }));

    await expect(dialog.getByRole('spinbutton', { name: 'New Headcount' })).toBeInTheDocument();
    await expect(dialog.getByText('Reading what that attribute accepts…')).toBeInTheDocument();
    // Withheld, not disabled: against a form still being rebuilt there is no run
    // to offer.
    await expect(dialog.queryByRole('button', { name: 'Continue' })).not.toBeInTheDocument();
  },
};

/**
 * The attribute question, asked as rows rather than a dropdown, because each
 * option carries the spread of what the ticked users hold for it now. That
 * spread is the thing the choice is actually about — a `<select>` could only
 * show the label, and would ask the reader to pick blind.
 *
 * The chosen attribute's own distribution then renders above the value control,
 * inert: it states what is there, and nothing here filters against it.
 */
export const ComposeWithSpread: Story = {
  args: {
    run: runAt({
      stage: 'compose',
      isComposed: true,
      fields: [
        {
          id: 'attribute',
          label: 'Attribute',
          refreshesFields: true,
          optionLayout: 'list',
          help: 'Only attributes this org lets the app write are listed.',
          options: [
            {
              value: 'department',
              label: 'Department',
              summary: '3 values · 1 empty',
              distribution: [
                { value: 'Marketing', label: 'Marketing', count: 7, pct: 58.3 },
                { value: 'Sales', label: 'Sales', count: 4, pct: 33.3 },
                { value: '__none__', label: '(none)', count: 1, pct: 8.3 },
              ],
            },
            {
              value: 'costCenter',
              label: 'Cost centre',
              summary: '1 value · 10 empty',
              distribution: [
                { value: 'CC-100', label: 'CC-100', count: 2, pct: 16.7 },
                { value: '__none__', label: '(none)', count: 10, pct: 83.3 },
              ],
            },
          ],
        },
        {
          id: 'value',
          label: 'New Department',
          placeholder: 'The value every ticked user will hold',
          distribution: [
            { value: 'Marketing', label: 'Marketing', count: 7, pct: 58.3 },
            { value: 'Sales', label: 'Sales', count: 4, pct: 33.3 },
            { value: '__none__', label: '(none)', count: 1, pct: 8.3 },
          ],
        },
      ],
      values: { attribute: 'department', value: 'Advertising' },
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = within(canvas.getByRole('dialog', { name: CLEANUP.title }));

    // The picker is a real radio group, so the chosen attribute is announced and
    // not only painted.
    const chosen = dialog.getByRole('radio', { name: /Department/ });
    await expect(chosen).toBeChecked();
    await expect(dialog.getByRole('radio', { name: /Cost centre/ })).not.toBeChecked();

    // The spread is stated, for the attribute picked and for the ones not.
    await expect(dialog.getByText('3 values · 1 empty')).toBeInTheDocument();
    await expect(dialog.getAllByText('Marketing').length).toBeGreaterThan(0);

    // The distribution above the value control is a statement, not a control:
    // every one of its rows is inert.
    for (const row of dialog.getAllByText('(none)')) {
      await expect(row.closest('button')).toBeDisabled();
    }

    await expect(dialog.getByRole('textbox', { name: 'New Department' })).toHaveValue(
      'Advertising',
    );
    await expect(dialog.getByRole('button', { name: 'Continue' })).toBeInTheDocument();
  },
};

/**
 * A reversible write. The confirm control is `primary`, and the verb's own
 * reversal sentence replaces the bulk writes' "cannot be undone" line.
 */
export const ConfirmAReversibleWrite: Story = {
  args: {
    run: runAt({
      verb: EDIT_TARGETS,
      preflight: {
        cost: { requests: 3, writes: 1 },
        items: 1,
        lines: [
          'Engineering Managers is added. Everyone this rule matches will be added to it.',
          'Contractors is removed. People this rule added to Contractors are removed from it.',
          'This rule is deactivated while its groups are saved. Users who are new or changed in that time aren’t evaluated until it is active again.',
        ],
      },
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = within(canvas.getByRole('dialog', { name: EDIT_TARGETS.title }));

    await expect(dialog.getByText('Takes 3 requests. Makes 1 change in Okta.')).toBeInTheDocument();
    await expect(
      dialog.getByText(
        'Undoable: History keeps the groups this replaces, and Undo there puts them back.',
      ),
    ).toBeInTheDocument();
    await expect(dialog.queryByText(/cannot be undone/)).not.toBeInTheDocument();
    await expect(dialog.getByRole('button', { name: 'Save groups' })).toBeInTheDocument();
  },
};

/**
 * A run that reports its steps: one line each, with a glyph for where it
 * stands — and each line says its status, so a done step and a waiting one do
 * not sound the same.
 */
export const RunningWithSteps: Story = {
  args: {
    run: runAt({
      verb: EDIT_TARGETS,
      stage: 'running',
      steps: [
        { id: 'pause', label: 'Deactivated 0prFAKE0000000000002', status: 'done' },
        { id: 'save', label: 'Saving 3 target groups…', status: 'active' },
        { id: 'resume', label: 'Activate — starts after the save', status: 'waiting' },
      ],
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = within(canvas.getByRole('dialog', { name: 'Save groups: running' }));
    const steps = dialog.getAllByRole('listitem');

    await expect(steps).toHaveLength(3);
    await expect(steps[0]).toHaveTextContent('Done: Deactivated 0prFAKE0000000000002');
    await expect(steps[1]).toHaveTextContent('In progress: Saving 3 target groups…');
    await expect(steps[2]).toHaveTextContent('Waiting: Activate — starts after the save');
    await expect(dialog.getByText(/Run in background keeps it going/)).toBeInTheDocument();
  },
};

/** A clean run that can be reversed: the results offer Undo beside Close. */
export const ResultsWithUndo: Story = {
  args: {
    run: runAt({
      verb: EDIT_TARGETS,
      stage: 'results',
      outcome: {
        status: 'done',
        summary: 'Saved 3 target groups on Engineering by department.',
        lines: [
          '1 group added: Engineering Managers.',
          '1 group removed: Contractors.',
          'The rule is Active again.',
        ],
        followUps: [{ id: 'undo', label: 'Undo', tone: 'secondary', icon: 'refresh', run: fn() }],
      },
    }),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dialog = within(canvas.getByRole('dialog', { name: 'What happened' }));

    await expect(dialog.getByText('1 group added: Engineering Managers.')).toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Undo' }));
    await expect(args.run.outcome?.followUps?.[0].run).toHaveBeenCalledTimes(1);
    await expect(dialog.getByRole('button', { name: 'Close' })).toBeInTheDocument();
  },
};

/**
 * A partial run: the retry is what the results are asking for, so it takes the
 * strip's one primary and Close steps down.
 */
export const ResultsWithRetry: Story = {
  args: {
    run: runAt({
      verb: {
        ...EDIT_TARGETS,
        label: 'Merge and retire 1 rule',
        write: { effect: 'changes', records: 'CONSOLIDATE_RULE' },
      },
      stage: 'results',
      outcome: {
        status: 'partly-done',
        summary: 'Engineering by department now has 4 target groups.',
        lines: ['Engineering (legacy): retirement unknown. Okta didn’t confirm it.'],
        followUps: [
          {
            id: 'retry-retire',
            label: 'Retry retiring Engineering (legacy)',
            tone: 'primary',
            run: fn(),
          },
        ],
      },
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = within(canvas.getByRole('dialog', { name: 'What happened' }));

    await expect(
      dialog.getByRole('button', { name: 'Retry retiring Engineering (legacy)' }),
    ).toBeInTheDocument();
    await expect(dialog.getByRole('button', { name: 'Close' })).toBeInTheDocument();
  },
};

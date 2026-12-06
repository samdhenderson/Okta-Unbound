import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import RulePreviewBody from './RulePreviewBody';
import { NavigationProvider } from '../../../../contexts/NavigationContext';
import { DetailSection } from '../../../shared';
import { SECTION_DESCRIPTION } from './previewCopy';
import {
  FAKE_EXPRESSION,
  fakeGroupName,
  fakeImpact,
  fakePreviewQuote,
  fakeScopeGroup,
  fakeScopeQuote,
  fakeSearchGroups,
  noImpact,
  outcomeScopeCancelled,
  outcomeScoped,
  outcomeScopePending,
  outcomeUnevaluable,
  outcomeVerified,
  pinnedOffer,
  pinnedVerdict,
} from './previewFixtures';

const navigationHandlers = { rule: fn(), group: fn(), user: fn(), app: fn(), policy: fn() };

/** The builder's "Who this catches" section, state by state. */
const meta = {
  title: 'Components/App screens/Rules/RulePreviewBody',
  component: RulePreviewBody,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The body of the builder rung’s **Who this catches** section: a pure render of ' +
          'the preview state. Armed, needs-scope (the group picker) and stale-attributes quote what a press spends; running shows ' +
          'progress, a row skeleton and Cancel; failed is a danger alert with Retry; done ' +
          'renders the step-down, the per-group tiles and the changed sample.\n\n' +
          'Every count is stated or withheld with its reason — never `0` for absent, never an ' +
          'estimate. Today the status-scope fact is pending, so most counts below **matches** ' +
          'are withheld; the verified story shows the full arithmetic. The one-hop impact and ' +
          'the pinned user sit beneath the state.\n\n' +
          '**Related internals:** [Hooks](?path=/docs/internals-hooks--docs)',
      },
    },
  },
  decorators: [
    (Story) => (
      <NavigationProvider handlers={navigationHandlers}>
        <div className="p-(--sp-gutter)">
          <DetailSection title="Who this catches" description={SECTION_DESCRIPTION}>
            <Story />
          </DetailSection>
        </div>
      </NavigationProvider>
    ),
  ],
  argTypes: {
    view: { description: 'Where the preview stands; one branch of `BuilderPreviewView`.' },
    impact: { description: 'The one-hop impact on the target groups, from the org snapshot.' },
    pinned: { description: 'The user open in the Okta tab; `null` omits the block.' },
    onRun: { description: 'Run the armed preview, or retry a failed one.' },
    searchGroups: { description: 'Live group search for the scope picker; absent omits it.' },
    onPickScope: { description: 'Pick the group to preview within.' },
    onWalkScope: { description: 'Walk the picked group, or re-read the held one.' },
    onClearScope: { description: 'Back to the group picker.' },
    onCancel: { description: 'Stop whatever is running.' },
    onCheckPinned: { description: 'Load the pinned user.' },
  },
  args: {
    view: { kind: 'armed', quote: fakePreviewQuote },
    impact: fakeImpact,
    pinned: null,
    onRun: fn(),
    searchGroups: fakeSearchGroups,
    onPickScope: fn(),
    onWalkScope: fn(),
    onClearScope: fn(),
    onCancel: fn(),
    onCheckPinned: fn(),
    resolveGroupName: fakeGroupName,
  },
} satisfies Meta<typeof RulePreviewBody>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Ready: the quote for **Preview**. */
export const Armed: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Preview' }));
    await expect(args.onRun).toHaveBeenCalled();
  },
};

/** Reading: progress, a skeleton of the rows to come, and Cancel. */
export const Running: Story = {
  args: {
    view: {
      kind: 'running',
      progress: { kind: 'reads', progress: { legsDone: 1, legsTotal: 3, rowsRead: 600 } },
    },
  },
};

/** No user search bounds the condition: the group picker, nothing picked yet. */
export const ScopePickerIdle: Story = {
  args: { view: { kind: 'needs-scope', reason: 'substring-test', scope: { phase: 'unpicked' } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText('Preview within a group')).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: /Scan/ })).not.toBeInTheDocument();
  },
};

/** A group is picked and sized: its member count, its pages, how members are held, and the quote. */
export const ScopeSized: Story = {
  args: {
    view: {
      kind: 'needs-scope',
      reason: 'substring-test',
      scope: {
        phase: 'sized',
        group: fakeScopeGroup,
        memberCount: 1240,
        mode: 'full',
        quote: fakeScopeQuote,
      },
    },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText('Sales – EMEA has 1,240 members: 7 pages of 200.'),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Preview within Sales – EMEA' }));
    await expect(args.onWalkScope).toHaveBeenCalled();
  },
};

/** Walking the group: progress against its member count, and Cancel. */
export const ScopeWalking: Story = {
  args: {
    view: {
      kind: 'running',
      progress: { kind: 'scope', groupName: fakeScopeGroup.name, read: 600, memberCount: 1240 },
    },
  },
  play: async ({ canvasElement }) => {
    // The skeleton below carries its own status node, so find the progress line by its text.
    await expect(
      within(canvasElement).getByText('Reading Sales – EMEA: 600 of 1,240 members read.'),
    ).toHaveAttribute('role', 'status');
  },
};

/** A finished walk: every count is a count of the group, and org totals are withheld with the reason. */
export const ScopeFinished: Story = {
  args: {
    view: {
      kind: 'done',
      outcome: outcomeScoped,
      expression: FAKE_EXPRESSION,
      stale: false,
      previewQuote: null,
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText('Of the 1,240 members of Sales – EMEA, 312 match.'),
    ).toBeInTheDocument();
    await expect(canvas.getByText(/Totals for the whole org are not stated/)).toBeInTheDocument();
  },
};

/** A projected scope, and an edit reading an attribute it did not keep: a re-read is offered. */
export const ScopeStaleAttributes: Story = {
  args: {
    view: {
      kind: 'stale-attributes',
      group: fakeScopeGroup,
      missing: ['costCenter'],
      quote: fakeScopeQuote,
    },
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Re-read Sales – EMEA' }),
    );
    await expect(args.onWalkScope).toHaveBeenCalled();
  },
};

/** The walk was cancelled: what was read is stated, no total is, and a re-read is offered. */
export const ScopeCancelled: Story = {
  args: {
    view: {
      kind: 'done',
      outcome: outcomeScopeCancelled,
      expression: FAKE_EXPRESSION,
      stale: false,
      previewQuote: null,
    },
  },
};

/** Status scope pending — the realistic state today: matches stated, the rest withheld. */
export const DoneScopePending: Story = {
  args: {
    view: {
      kind: 'done',
      outcome: outcomeScopePending,
      expression: FAKE_EXPRESSION,
      stale: false,
      previewQuote: null,
    },
  },
};

/** Some users could not be evaluated: "K match · J not evaluated", and nothing below. */
export const DoneWithUnevaluable: Story = {
  args: {
    view: {
      kind: 'done',
      outcome: outcomeUnevaluable,
      expression: FAKE_EXPRESSION,
      stale: false,
      previewQuote: null,
    },
  },
};

/** Every fact verified: the full arithmetic, tiles, and 20 of 45 changes with their "why". */
export const DoneFactsVerified: Story = {
  args: {
    view: {
      kind: 'done',
      outcome: outcomeVerified,
      expression: FAKE_EXPRESSION,
      stale: false,
      previewQuote: null,
    },
    pinned: pinnedVerdict('Engineering'),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Showing the first 20 of 45 changes.')).toBeInTheDocument();
    const why = canvas.getAllByRole('button', { name: /^Why / })[0];
    if (!why) throw new Error('no Why control');
    await userEvent.click(why);
    await expect(why).toHaveAttribute('aria-expanded', 'true');
  },
};

/** The preview could not be produced: a danger alert with Retry. */
export const ErrorState: Story = {
  args: { view: { kind: 'failed', reason: 'preview-failed' } },
};

/** No Okta tab: nothing can be read, and the section says so. */
export const NotConnected: Story = {
  args: { view: { kind: 'withheld', reason: 'not-connected' }, impact: noImpact },
};

/** A user is open in the Okta tab: the check is offered with its cost. */
export const WithPinnedUserOffer: Story = {
  args: { pinned: pinnedOffer },
};

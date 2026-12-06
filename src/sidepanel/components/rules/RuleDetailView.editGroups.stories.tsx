import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import RuleDetailView from './RuleDetailView';
import { NavigationProvider } from '../../contexts/NavigationContext';
import type { FormattedRule } from '../../../shared/types';
import { useOktaApi, makeUseOktaApiValue } from '../../../../.storybook/mocks/useOktaApi.mock';

const RULE_ID = '00rFAKE0000000000002';
const ENG = '00gFAKE00000000ENG01';
const CON = '00gFAKE00000000CON01';
const SEC = '00gFAKE00000000SEC01';

const navigationHandlers = { rule: fn(), group: fn(), user: fn(), app: fn(), policy: fn() };

const rule = (over: Partial<FormattedRule> = {}): FormattedRule => ({
  id: RULE_ID,
  name: 'Engineering by department',
  status: 'ACTIVE',
  condition: 'user.department == "Engineering"',
  conditionExpression: 'user.department == "Engineering"',
  groupIds: [ENG, CON],
  groupNames: ['Engineering - All', 'Contractors'],
  userAttributes: ['department'],
  created: '2024-01-15T09:00:00.000Z',
  lastUpdated: '2026-06-01T14:30:00.000Z',
  ...over,
});

/** The rule as Okta returns it raw — what the preflight and the run re-read. */
const raw = (groupIds: string[], status: FormattedRule['status'] = 'ACTIVE') => ({
  id: RULE_ID,
  name: 'Engineering by department',
  status,
  type: 'group_rule',
  conditions: { expression: { value: 'user.department == "Engineering"', type: '' } },
  actions: { assignUserToGroups: { groupIds } },
});

/** A writable client: the rule reads back as loaded, and the admin is named. */
const writable = (overrides: Record<string, unknown> = {}) =>
  makeUseOktaApiValue({
    getRawGroupRule: fn(async () => raw([ENG, CON])),
    getCurrentUser: fn(async () => ({ kind: 'resolved', email: 'admin@example.com', id: '' })),
    ...overrides,
  });

/** Stage the removal of Contractors and open the confirm. Returns the document body. */
async function reviewRemoval(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByRole('button', { name: 'Edit groups' }));
  await userEvent.click(canvas.getByRole('button', { name: 'Remove Contractors from this rule' }));
  await userEvent.click(canvas.getByRole('button', { name: 'Review change' }));
  const body = within(canvasElement.ownerDocument.body);
  await body.findByRole('button', { name: 'Save groups' });
  return body;
}

/**
 * Editing a rule's target groups end to end, on the rule detail rung: the card's entry,
 * the confirm, the running steps, and each way the run can end. Every write is the
 * mocked client's, so nothing here reaches Okta.
 */
const meta = {
  title: 'Components/App screens/Rules/RuleDetailView/Edit groups',
  component: RuleDetailView,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The *Edit groups* flow, run through the house `VerbRunner` over a one-rule basket. ' +
          'The confirm is `primary` — an edit is undoable — and quotes the measured cost: the ' +
          'run’s re-read, then pause, save and resume for an active rule. The results offer ' +
          '**Undo** after a clean save, **Activate rule** when the rule was left inactive, and ' +
          '**Back to edit** when Okta rejected the change, keeping the staged diff.',
      },
    },
  },
  decorators: [
    (Story) => (
      <NavigationProvider handlers={navigationHandlers}>
        <div className="p-(--sp-gutter)">
          <Story />
        </div>
      </NavigationProvider>
    ),
  ],
  args: {
    rule: rule(),
    oktaOrigin: 'https://example.okta.com',
    targetTabId: 1,
    onPreviewImpact: fn(),
    tierOpen: false,
    onTierOpenChange: fn(),
    isConfirmingActivate: false,
    onRequestActivate: fn(),
    onCancelActivate: fn(),
    onConfirmActivate: fn(),
    onRequestDeactivate: fn(),
    onTargetsSaved: fn(),
    onResumeRule: fn(),
    sticky: false,
  },
  argTypes: {
    targetTabId: { description: 'The tab the write goes through. `null` offers no edit.' },
    onTargetsSaved: { description: 'Reload the rules after a write. Required for the edit.' },
    onResumeRule: { description: 'Activate a rule an edit left inactive. Required for the edit.' },
  },
  beforeEach: () => {
    useOktaApi.mockReturnValue(writable());
  },
} satisfies Meta<typeof RuleDetailView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Read-only, with **Edit groups** in the card's header and the strip unchanged. */
export const Entry: Story = {
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', { name: 'Edit groups' }),
    ).toBeInTheDocument();
  },
};

/** A Broken rule: the reason under the strip, and no *Edit groups* at all. */
export const Broken: Story = {
  args: { rule: rule({ status: 'INVALID' }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/This rule is Broken/)).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: 'Edit groups' })).not.toBeInTheDocument();
  },
};

/** The confirm: one line per changed group, the pause sentence, the cost, the undo line. */
export const Confirm: Story = {
  play: async ({ canvasElement }) => {
    const body = await reviewRemoval(canvasElement);
    await expect(body.getByRole('dialog', { name: 'Edit target groups' })).toBeVisible();
    await expect(
      body.getByText(
        'Contractors — People this rule added to Contractors are removed from Contractors once the rule is active.',
      ),
    ).toBeInTheDocument();
    await expect(
      body.getByText(/^This rule is deactivated while its groups are saved/),
    ).toBeInTheDocument();
    await expect(body.getByText('Takes 4 requests. Makes 1 change in Okta.')).toBeInTheDocument();
    await expect(
      body.getByText(
        'Undoable: History keeps the groups this replaces, and Undo there puts them back.',
      ),
    ).toBeInTheDocument();
  },
};

/** Running: three text lines — done, active, waiting — while the save is in flight. */
export const Running: Story = {
  beforeEach: () => {
    useOktaApi.mockReturnValue(
      writable({ updateGroupRule: fn(() => new Promise(() => undefined)) }),
    );
  },
  play: async ({ canvasElement }) => {
    const body = await reviewRemoval(canvasElement);
    await userEvent.click(body.getByRole('button', { name: 'Save groups' }));
    await expect(await body.findByText('Saving 1 target group…')).toBeInTheDocument();
    await expect(body.getByText(`Deactivated ${RULE_ID}`)).toBeInTheDocument();
    await expect(body.getByText('Activate — starts after the save')).toBeInTheDocument();
  },
};

/** Saved: what happened, bulleted, with **Undo**; the host reloads the rule. */
export const Saved: Story = {
  play: async ({ canvasElement, args }) => {
    const body = await reviewRemoval(canvasElement);
    await userEvent.click(body.getByRole('button', { name: 'Save groups' }));
    await expect(
      await body.findByText('Saved 1 target group on Engineering by department.'),
    ).toBeInTheDocument();
    await expect(body.getByText('1 group removed: Contractors.')).toBeInTheDocument();
    await expect(body.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
    await expect(args.onTargetsSaved).toHaveBeenCalled();
  },
};

/**
 * Saved, but Okta rejected the resume: the results lead with **Resume rule**, and once the
 * reloaded rule reads Inactive the rung carries the danger banner with the same verb.
 */
export const LeftPaused: Story = {
  render: function LeftPausedRender(args) {
    const [current, setCurrent] = useState(args.rule);
    return (
      <RuleDetailView
        {...args}
        rule={current}
        // The reload, as the tab would answer it: the rule now reads Inactive.
        onTargetsSaved={() => setCurrent((r) => ({ ...r, status: 'INACTIVE' }))}
      />
    );
  },
  beforeEach: () => {
    useOktaApi.mockReturnValue(
      writable({
        activateGroupRule: fn(async () => ({
          kind: 'failed',
          error: 'Rule could not be activated.',
        })),
      }),
    );
  },
  play: async ({ canvasElement }) => {
    const body = await reviewRemoval(canvasElement);
    await userEvent.click(body.getByRole('button', { name: 'Save groups' }));
    await expect(await body.findByText(/rejected activating the rule again/)).toBeInTheDocument();
    await userEvent.click(body.getByRole('button', { name: 'Close' }));
    await expect(
      within(canvasElement).getByText(
        'The groups were saved. This rule is inactive and adds no one until it is activated.',
      ),
    ).toBeInTheDocument();
  },
};

/** Okta rejected the save: nothing changed, its reason quoted, and the diff kept. */
export const Rejected: Story = {
  beforeEach: () => {
    useOktaApi.mockReturnValue(
      writable({
        updateGroupRule: fn(async () => ({
          kind: 'failed',
          error: 'Group Contractors is managed by an app and can’t be a target of a rule.',
        })),
      }),
    );
  },
  play: async ({ canvasElement }) => {
    const body = await reviewRemoval(canvasElement);
    await userEvent.click(body.getByRole('button', { name: 'Save groups' }));
    await expect(
      await body.findByText(
        'Nothing changed. Okta rejected the edit, and the rule still has its 2 previous groups and is Active.',
      ),
    ).toBeInTheDocument();
    await userEvent.click(body.getByRole('button', { name: 'Back to edit' }));
    // The staged removal is still there to fix or retry.
    await expect(within(canvasElement).getByText('Removed')).toBeInTheDocument();
  },
};

/** The rule changed after the edit: Undo refuses, and says what moved. */
export const UndoRefusedDrifted: Story = {
  beforeEach: () => {
    let reads = 0;
    useOktaApi.mockReturnValue(
      writable({
        // The edit's preflight and run read the rule as loaded; by the undo, someone
        // else has added Security Reviewers.
        getRawGroupRule: fn(async () => {
          reads += 1;
          return reads <= 2 ? raw([ENG, CON]) : raw([ENG, SEC]);
        }),
      }),
    );
  },
  play: async ({ canvasElement }) => {
    const body = await reviewRemoval(canvasElement);
    await userEvent.click(body.getByRole('button', { name: 'Save groups' }));
    await userEvent.click(await body.findByRole('button', { name: 'Undo' }));
    await expect(await body.findByText(/^This rule changed after your edit/)).toBeInTheDocument();
    await expect(body.getByText('Now: 2 target groups. Your edit left 1.')).toBeInTheDocument();
    await expect(body.getByText(`${SEC} was added since.`)).toBeInTheDocument();
  },
};

/** The 480px default panel, in edit mode. */
export const EditMode480: Story = {
  parameters: { viewport: { value: 'sidepanelDefault' } },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Edit groups' }));
  },
};

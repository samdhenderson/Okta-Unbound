import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import AppAccessPane from './AppAccessPane';
import {
  CLEAN_MODEL,
  MODEL_WITH_FINDINGS,
  fixtureModel,
  resolveFixtureGroupName,
} from './appDetail.fixtures';

/** The app detail rung's Access pane. */
const meta = {
  title: 'Components/App screens/Apps/Detail/AppAccessPane',
  component: AppAccessPane,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    // The pane renders as a fragment of the rung, below the page's `h1`.
    a11y: { config: { rules: [{ id: 'heading-order', enabled: false }] } },
    docs: {
      description: {
        component:
          'Who has the app and why, from the org snapshot: health checks first, then one ' +
          'summary sentence, then the assigned groups in priority order.\n\n' +
          'It waits for the snapshot rather than guessing — the syncing state states how many ' +
          'of the collections it needs are read. An app assigned to no group is an empty state, ' +
          'not an empty tree: everyone who has it holds an individual assignment.',
      },
    },
  },
  args: {
    appLabel: 'Acme CRM',
    state: { kind: 'ready', model: MODEL_WITH_FINDINGS },
    count: { kind: 'idle' },
    knownTotal: 412,
    onCount: fn(),
    onRetry: fn(),
    resolveGroupName: resolveFixtureGroupName,
  },
} satisfies Meta<typeof AppAccessPane>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Ready, with findings: checks, summary, then the tree. */
export const Ready: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('list', { name: 'Health checks' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Show what fills Sales' }));
    await expect(canvas.getByText('Sales department')).toBeVisible();
  },
};

/** Ready, nothing to report. */
export const NoProblems: Story = {
  args: {
    state: { kind: 'ready', model: CLEAN_MODEL },
    count: { kind: 'done', counts: { people: 310, individual: 0 } },
  },
};

/** The snapshot is still walking. */
export const Syncing: Story = {
  args: { state: { kind: 'syncing', read: 2, total: 4 } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Syncing your org — 2 of 4 collections read.')).toBeVisible();
  },
};

/** Assigned to no group: individual assignments only. */
export const IndividualOnly: Story = {
  args: { state: { kind: 'ready', model: fixtureModel([]) } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Acme CRM is not assigned to any group')).toBeVisible();
  },
};

/** Individual-only, while the people count is refused: the refusal is stated, not re-offered. */
export const IndividualOnlyCountRefused: Story = {
  args: { state: { kind: 'ready', model: fixtureModel([]) }, count: { kind: 'forbidden' } },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(/Your admin role can't read who is assigned Acme CRM/),
    ).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Count people' })).toBeNull();
  },
};

/** Okta refused the group-assignment read. */
export const Refused: Story = { args: { state: { kind: 'refused' } } };

/** The group-assignment read failed. */
export const Failed: Story = {
  args: { state: { kind: 'failed' } },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
    await expect(args.onRetry).toHaveBeenCalledTimes(1);
  },
};

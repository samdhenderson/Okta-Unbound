import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import RuleConsolidationModal from './RuleConsolidationModal';
import type {
  ConsolidationPreview,
  ConsolidationResult,
  RetireRuleRef,
} from '../hooks/useRuleConsolidation';
import { ACTOR_UNAVAILABLE_NOTICE } from '../hooks/useActorNotice';

/** A search hit used by the add-target group-picker step. */
const mockGroupHits = [
  { id: 'grp1', name: 'Engineering' },
  { id: 'grp2', name: 'Engineering Managers' },
  { id: 'grp3', name: 'Engineering Contractors' },
];

/** Source rules that would be retired once the consolidated rule is live. */
const mockRetireRules: RetireRuleRef[] = [
  { id: 'rule1', name: 'Engineering - US', status: 'ACTIVE' },
  { id: 'rule2', name: 'Engineering - EU', status: 'ACTIVE' },
];

/** A dry-run preview of an add-target consolidation. */
const mockPreview: ConsolidationPreview = {
  mode: 'add-target',
  baseName: 'Engineering - US',
  resultingName: 'Engineering - US (consolidated)',
  resultingGroupIds: ['grp1', 'grp2'],
  addedGroupIds: ['grp2'],
  addedGroupNames: ['Engineering Managers'],
  retireRules: mockRetireRules,
  willActivate: true,
};

/** A dry-run preview of a merge consolidation (identical-condition rules). */
const mockMergePreview: ConsolidationPreview = {
  mode: 'merge',
  baseName: 'Engineering - US',
  resultingName: 'Engineering (consolidated)',
  resultingGroupIds: ['grp1', 'grp3'],
  addedGroupIds: ['grp3'],
  addedGroupNames: ['Engineering Contractors'],
  retireRules: mockRetireRules,
  willActivate: true,
};

/** The outcome of a completed consolidation run. */
const mockResult: ConsolidationResult = {
  createdRuleId: 'rule99',
  createdRuleName: 'Engineering - US (consolidated)',
  retired: 2,
  retireFailed: 0,
};

/**
 * Wizard for rule consolidation (add a target group, or merge identical-condition
 * rules) — search-select, dry-run diff, then confirm/execute.
 */
const meta = {
  title: 'Rules/RuleConsolidationModal',
  component: RuleConsolidationModal,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Wizard for rule consolidation. The add-target flow is search-select a group → ' +
          'dry-run diff → confirm; the merge flow opens straight to the diff for a cluster of ' +
          'identical-expression rules. Confirming creates the union rule, activates it if ' +
          'needed, then retires the source rules — all audited and captured for undo.',
      },
    },
  },
  argTypes: {
    phase: {
      description: 'Lifecycle phase of the consolidation flow, driving which step renders.',
    },
    preview: { description: 'The dry-run diff of the resulting rule, or null before a preview.' },
    result: { description: 'The outcome of a completed run, or null until done.' },
    error: { description: 'Failure message to surface, or null.' },
    actorNotice: {
      description:
        'Non-blocking notice for a run whose acting admin could not be confirmed, so the audit entry carries no actor.',
    },
    onDismissActorNotice: { description: 'Dismiss the actor-unavailable notice.' },
    searchGroups: { description: 'Search groups by name (add-target select step).' },
    onChooseGroup: { description: 'Choose the group to add.' },
    onExecute: { description: 'Execute the consolidation.' },
    onClose: { description: 'Close + reset.' },
  },
  args: {
    phase: 'select',
    preview: null,
    result: null,
    error: null,
    searchGroups: fn(async () => mockGroupHits),
    onChooseGroup: fn(),
    onExecute: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof RuleConsolidationModal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Add-target flow: the group search-select step. */
export const Default: Story = {};

/** The search-select step running: typing searches, and picking a hit chooses it. */
export const ChoosingAGroup: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);

    await userEvent.type(canvas.getByPlaceholderText('Search groups by name…'), 'Engineering');
    const hit = await canvas.findByRole('button', { name: 'Engineering Managers' });
    await userEvent.click(hit);

    await waitFor(() =>
      expect(args.onChooseGroup).toHaveBeenCalledWith('grp2', 'Engineering Managers'),
    );
  },
};

/** Loading the source rule before the wizard can proceed. */
export const Loading: Story = {
  args: { phase: 'loading' },
};

/** Dry-run diff for adding a target group to an existing rule. */
export const AddTargetPreview: Story = {
  args: { phase: 'preview', preview: mockPreview },
};

/** Dry-run diff for merging two identical-condition rules. */
export const MergePreview: Story = {
  args: { phase: 'preview', preview: mockMergePreview },
};

/** The write is in flight: creating the new rule and retiring the sources. */
export const Running: Story = {
  args: { phase: 'running' },
};

/** A successfully completed consolidation. */
export const Done: Story = {
  args: { phase: 'done', result: mockResult },
};

/** The consolidation failed and surfaced an error message. */
export const ErrorState: Story = {
  args: { phase: 'error', error: 'Failed to create the consolidated rule: rate limited.' },
};

/**
 * A completed run whose acting admin could not be confirmed: the consolidation went
 * through and is audited with no actor on the entry. The notice never blocks the run.
 */
export const ActorUnavailable: Story = {
  args: {
    phase: 'done',
    result: mockResult,
    actorNotice: ACTOR_UNAVAILABLE_NOTICE,
    onDismissActorNotice: fn(),
  },
};

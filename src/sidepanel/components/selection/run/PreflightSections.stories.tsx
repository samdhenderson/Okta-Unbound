import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import PreflightSections from './PreflightSections';

/** A confirm's structured findings: titled lists of named entities and their change. */
const meta = {
  title: 'Components/App screens/Selection/Run/PreflightSections',
  component: PreflightSections,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Rendered by `VerbRunner` under the preflight lines when a verb declares ' +
          '`VerbPreflight.sections`. Each row is a `ListRow`: `tone` paints the staged change and ' +
          '`badge` says it, because colour alone is not announced. A row with no name shows its ' +
          'id in mono and states that no name was loaded.',
      },
    },
  },
  argTypes: {
    sections: { description: 'The sections, in reading order. Empty renders nothing.' },
  },
  args: { sections: [] },
} satisfies Meta<typeof PreflightSections>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A merge's confirm: the kept rule's groups with the one it gains, then the rule it retires. */
export const MergeDiff: Story = {
  args: {
    sections: [
      {
        id: 'targets',
        heading: 'Target groups',
        rows: [
          { id: '00gFAKE0000000000001', label: 'Engineering - All' },
          { id: '00gFAKE0000000000002', label: 'Contractors' },
          {
            id: '00gFAKE0000000000003',
            label: 'Engineering Managers',
            tone: 'added',
            badge: 'New',
          },
        ],
      },
      {
        id: 'retire',
        heading: 'Retiring 1 rule',
        rows: [{ id: '0prFAKE0000000000003', label: 'Engineering - EU' }],
        note: 'People Engineering - EU added stay in their groups; Engineering - US now adds them.',
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const targets = canvas.getByRole('region', { name: 'Target groups' });
    await expect(within(targets).getAllByRole('listitem')).toHaveLength(3);
    await expect(within(targets).getByText('New')).toBeVisible();
  },
};

/** A target this view has no name for: the id, in mono, and the absence said. */
export const UnnamedRow: Story = {
  args: {
    sections: [
      {
        id: 'targets',
        heading: 'Target groups',
        rows: [
          { id: '00gFAKE0000000000001', label: 'Engineering - All' },
          { id: '00gFAKE0000000000009', tone: 'added', badge: 'New' },
        ],
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('00gFAKE0000000000009')).toBeVisible();
    await expect(canvas.getByText(/no name loaded/)).toBeVisible();
  },
};

/** A removal: struck through and badged, so it is said as well as painted. */
export const Removal: Story = {
  args: {
    sections: [
      {
        id: 'targets',
        heading: 'Target groups',
        rows: [
          { id: '00gFAKE0000000000001', label: 'Engineering - All' },
          { id: '00gFAKE0000000000002', label: 'Contractors', tone: 'removed', badge: 'Removed' },
        ],
      },
    ],
  },
};

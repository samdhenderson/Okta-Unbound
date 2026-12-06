import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import RunSteps from './RunSteps';

/** A run's step list: one text line per step, never a stepper. */
const meta = {
  title: 'Components/App screens/Selection/Run/RunSteps',
  component: RunSteps,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The `running` stage of a verb that reports its steps through `report(message, steps)`. ' +
          'A glyph per status, and the status spoken to a screen reader, because the glyph is ' +
          'paint. `unknown` is distinct from `rejected`: a write Okta did not confirm is not a ' +
          'write Okta refused.',
      },
    },
  },
  argTypes: {
    steps: { description: 'The steps as the verb last reported them, in run order.' },
  },
  args: { steps: [] },
} satisfies Meta<typeof RunSteps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Mid-run: one step done, one in progress, one waiting. */
export const InProgress: Story = {
  args: {
    steps: [
      { id: 'pause', label: 'Deactivated 0prFAKE0000000000002', status: 'done' },
      { id: 'save', label: 'Saving 3 target groups…', status: 'active' },
      { id: 'resume', label: 'Activate — starts after the save', status: 'waiting' },
    ],
  },
};

/** Every status, so each glyph and its spoken word are pinned together. */
export const EveryStatus: Story = {
  args: {
    steps: [
      { id: 'pause', label: 'Deactivated 0prFAKE0000000000002', status: 'done' },
      { id: 'save', label: 'Saved 3 target groups', status: 'done' },
      { id: 'resume', label: 'Activate 0prFAKE0000000000002', status: 'unknown' },
      { id: 'retire', label: 'Retire 0prFAKE0000000000003', status: 'rejected' },
      { id: 'tidy', label: 'Delete 0prFAKE0000000000003', status: 'waiting' },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const steps = canvas.getAllByRole('listitem');
    await expect(steps[2]).toHaveTextContent('Not confirmed: Activate 0prFAKE0000000000002');
    await expect(steps[3]).toHaveTextContent('Rejected: Retire 0prFAKE0000000000003');
    await expect(steps[4]).toHaveTextContent('Waiting: Delete 0prFAKE0000000000003');
  },
};

/** No steps reported: nothing renders, and the run keeps its plain progress line. */
export const Empty: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('list')).not.toBeInTheDocument();
  },
};

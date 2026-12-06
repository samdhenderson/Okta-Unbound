import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import OutcomeMisses from './OutcomeMisses';
import { MISS_CSV } from '../../../selection/verbs/misses';
import type { VerbMiss } from '../../../selection/verbs/types';

const pair = (
  subject: string,
  label: string | undefined,
  group: string,
  reason: VerbMiss['reason'],
): VerbMiss => ({
  subject: { id: subject, label },
  target: { id: `00g${group.length}FAKE`, label: group },
  reason,
});

const meta = {
  title: 'Components/App screens/Selection/Run/OutcomeMisses',
  component: OutcomeMisses,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'What a run did not change, one titled group per typed reason — Okta’s answers first, ' +
          'then what was never sent. The heading and note come from the reason code, so the copy ' +
          'can change without moving what a retry may send. An item with no name shows its id in ' +
          'mono; a long group lists twenty and counts the rest into the CSV.',
      },
    },
  },
  args: {
    misses: [
      pair('00uFAKE0001', 'Amara Okonkwo', 'AWS Prod - Admin', 'forbidden'),
      pair('00uFAKE0002', 'Lena Fischer', 'AWS Prod - Admin', 'forbidden'),
      pair('00uFAKE0007', undefined, 'Berlin Office', 'not-found'),
      pair('00uFAKE0008', 'Priya Nair', 'Contractors - All', 'stopped'),
    ],
  },
} satisfies Meta<typeof OutcomeMisses>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Refusals, a missing entity, and what a stop left unsent — in that order. */
export const Grouped: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const groups = canvas.getAllByRole('region');
    await expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
      'Okta refused · 403 Forbidden',
      'Not found · Okta answered 404',
      'Not sent · you stopped the run',
    ]);
    await expect(canvas.getByText('00uFAKE0007')).toBeInTheDocument();
  },
};

/** The note names the word the CSV really carries for these rows. */
export const OktaError: Story = {
  args: { misses: [pair('00uFAKE0009', 'Sora Tanaka', 'Finance', 'okta-error')] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText(new RegExp(`The CSV marks each one “${MISS_CSV['okta-error']}”\\.`)),
    ).toBeInTheDocument();
  },
};

/** A long group lists twenty and says the rest are in the CSV. */
export const LongGroup: Story = {
  args: {
    misses: Array.from({ length: 26 }, (_, index) =>
      pair(
        `00uFAKE${String(index).padStart(4, '0')}`,
        `User ${index + 1}`,
        'Engineering',
        'forbidden',
      ),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('listitem')).toHaveLength(20);
    await expect(canvas.getByText('and 6 more, listed in the CSV.')).toBeInTheDocument();
  },
};

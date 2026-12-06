import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import SubjectFoot from './SubjectFoot';
import type { HomeSubject } from '../../../hooks/useHomeSubject';
import type { SubjectRef } from './taskRegistry';

const ADA: SubjectRef = { kind: 'user', id: '00uFAKE0000000000001', name: 'Ada Lovelace' };
const ENG: SubjectRef = { kind: 'group', id: '00gFAKE0000000000001', name: 'Engineering' };

/** Home's subject as `useHomeSubject` would hand it over, its verbs spies. */
const home = (subject: SubjectRef | null, offer: SubjectRef | null): HomeSubject => ({
  subject,
  offer,
  moved: subject !== null && offer !== null,
  offerIsFree: offer?.kind !== 'group',
  facts: { loading: false, memberCount: subject?.kind === 'group' ? 1284 : null, groupType: null },
  use: fn(),
  stop: fn(),
});

/** The chip and its panel in a spine foot's first unit, beside a stand-in for the rows. */
const meta = {
  title: 'Components/App screens/Home/Spine/SubjectFoot',
  component: SubjectFoot,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'What Spine’s foot holds: the Okta tab’s chip and the panel it opens. It owns only ' +
          'whether the panel is open; each verb closes it and hands focus back to the chip.',
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="relative flex h-80 w-[420px] items-end rounded-md border border-neutral-200 bg-white">
        <div className="relative h-14 w-15 border-r border-neutral-200 bg-neutral-50">
          <Story />
        </div>
      </div>
    ),
  ],
  args: { home: home(null, ADA), host: 'example.okta.com', onOpenPage: fn(), onChipGone: fn() },
} satisfies Meta<typeof SubjectFoot>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The Okta tab on a user: Use here closes the panel and pulls them in. */
export const Offer: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /Okta tab is on user Ada Lovelace/ }));
    await userEvent.click(canvas.getByRole('button', { name: 'Use here' }));
    await expect(args.home.use).toHaveBeenCalled();
    await expect(canvas.queryByRole('dialog')).toBeNull();
  },
};

/** A group in use, and the Okta tab since moved to a user. */
export const InUseAndMoved: Story = {
  args: { home: home(ENG, ADA) },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /Subject in use: Engineering/ }));
    await userEvent.click(canvas.getByRole('button', { name: 'Open page' }));
    await expect(args.onOpenPage).toHaveBeenCalled();
  },
};

/** Nothing offered and nothing in use: the foot holds nothing. */
export const Empty: Story = {
  args: { home: home(null, null) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('button')).toBeNull();
  },
};

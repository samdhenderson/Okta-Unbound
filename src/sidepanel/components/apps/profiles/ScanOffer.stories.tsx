import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import ScanOffer from './ScanOffer';
import { PROFILES_ATTRIBUTES, PROFILES_COST } from './profiles.fixtures';
import { SCAN_STOPPED_TEXT } from './profilesText';

/** The Profiles pane before a scan: the offer first, with its cost. */
const meta = {
  title: 'Components/App screens/Apps/Profiles/ScanOffer',
  component: ScanOffer,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: {
    appLabel: 'Acme CRM',
    attributes: PROFILES_ATTRIBUTES,
    cost: PROFILES_COST,
    onScan: fn(),
  },
} satisfies Meta<typeof ScanOffer>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Pages and pace, never a duration; nothing is written. */
export const Offer: Story = {
  play: async ({ canvas, args }) => {
    await expect(
      canvas.getByText(
        'Reads 127 pages at 40 a minute, then the members of each assigned group. Nothing is written to Okta.',
      ),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Scan assignments' }));
    await expect(args.onScan).toHaveBeenCalledTimes(1);
  },
};

/** A stopped scan shows nothing, says why, and offers the scan again. */
export const AfterStop: Story = {
  args: { notice: SCAN_STOPPED_TEXT },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent(SCAN_STOPPED_TEXT);
    await expect(canvas.getByRole('button', { name: 'Scan again' })).toBeVisible();
  },
};

/** No Okta tab: the cost is stated and nothing is offered. */
export const NotConnected: Story = {
  args: { onScan: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'Scan assignments' })).toBeNull();
  },
};

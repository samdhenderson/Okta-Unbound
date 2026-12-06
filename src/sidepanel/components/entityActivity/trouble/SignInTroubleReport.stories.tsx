import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import SignInTroubleReport from './SignInTroubleReport';
import { today } from './useSignInTrouble';
import { ALEX, fakeEvent, JORDAN } from '../../../activity/digest/digest.fixtures';
import type { ReadLogQueries } from '../useEntityActivity';

const SAM = { id: '00uFAKEsam', type: 'User', displayName: 'Sam Okafor' };
const RIO = { id: '00uFAKErio', type: 'User', displayName: 'Rio Tanaka' };
const OFFICE = {
  ipAddress: '203.0.113.9',
  userAgent: { os: 'Windows 11', browser: 'CHROMIUM_EDGE' },
};

/** A moment a fraction of the way through today, so the story holds at any hour. */
function through(fraction: number): string {
  const { since, until } = today(Date.now());
  const from = Date.parse(since);
  return new Date(from + (Date.parse(until) - from) * fraction).toISOString();
}

const refused = (
  fraction: number,
  actor: object,
  eventType = 'user.session.start',
  reason = 'INVALID_CREDENTIALS',
) =>
  fakeEvent({
    published: through(fraction),
    eventType,
    actor,
    outcome: { result: 'FAILURE', reason },
    client: OFFICE,
  });

/** A read answering with today's events, and a cursor when it stopped short. */
const answering = (next: string | null) =>
  fn<ReadLogQueries>(async () => [
    { key: 'sign-in-trouble', answer: { outcome: 'read', value: { events: events(), next } } },
  ]);

const events = () => [
  refused(0.9, ALEX),
  refused(0.9, SAM),
  refused(0.9, RIO),
  refused(0.6, JORDAN, 'user.authentication.auth_via_mfa', 'INVALID_OTP'),
  fakeEvent({ published: through(0.92), eventType: 'user.account.lock', actor: ALEX }),
];

/**
 * Who was refused or locked out today, org-wide: read on request, people per fifteen
 * minutes, and what two or more share. Sample people and documentation IPs.
 */
const meta = {
  title: 'Components/App screens/Activity/SignInTroubleReport',
  component: SignInTroubleReport,
  tags: ['autodocs'],
  parameters: { layout: 'padded', viewport: { defaultViewport: 'sidepanelCompact' } },
  args: {
    readLogQueries: answering(null),
  },
} satisfies Meta<typeof SignInTroubleReport>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One read: three people refused from one address, Alex locked out, Jordan refused at MFA. */
export const Read: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Read today’s refusals and lockouts' }),
    );
    await expect(await canvas.findByText('4 people from 203.0.113.9')).toBeInTheDocument();
    await expect(canvas.getByText('3 people: INVALID_CREDENTIALS')).toBeInTheDocument();
    await expect(canvas.getByText(/^Every refusal and lockout since midnight/)).toBeInTheDocument();
    await expect(canvas.getByText('4 people in what was read, since midnight')).toBeInTheDocument();
  },
};

/** Not read yet: every lane hatched, and the one read offered with its cost. */
export const NotRead: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('1 read of the System Log.')).toBeInTheDocument();
  },
};

/** A busy day: the first read stops short of midnight and offers the next. */
export const ReadEarlier: Story = {
  args: {
    readLogQueries: answering('cursor-FAKE'),
  },
  play: async ({ canvas }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Read today’s refusals and lockouts' }),
    );
    await expect(await canvas.findByRole('button', { name: 'Read earlier' })).toBeInTheDocument();
    await expect(canvas.getByText(/earlier ones today have not been read/)).toBeInTheDocument();
  },
};

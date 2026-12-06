import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import SignInsPicture from './SignInsPicture';
import { toActivityItems } from '../../../activity/activityItems';
import {
  browserSignIn,
  LISBON_EDGE,
  passportCheck,
  SLACK_APP,
} from '../../../activity/digest/digest.fixtures';
import type { SystemLogEvent } from '../../../../shared/schemas/okta';
import type { EntityActivityState } from '../useEntityActivity';
import type { LogQuery } from '../../../activity/activityReadPlan';

const WINDOW = { since: '2026-11-27T00:00:00.000Z', until: '2026-12-03T16:00:00.000Z' };
const USER = '00uFAKEalex';

/** A managed Mac checking in every five minutes from 20:30 to 21:30. */
const evening = Array.from({ length: 13 }, (_, i) =>
  passportCheck(new Date(Date.parse('2026-12-02T21:30:00.000Z') - i * 5 * 60_000).toISOString()),
).flat();

const signIns = [
  ...browserSignIn('2026-12-03T09:14:00.000Z', { failed: 'INVALID_CREDENTIALS' }),
  ...browserSignIn('2026-12-02T21:03:00.000Z', {
    client: LISBON_EDGE,
    behaviors: '{New Device=POSITIVE, New Geo-Location=POSITIVE}',
    apps: [{ app: SLACK_APP, at: '2026-12-02T21:04:00.000Z' }],
  }),
  ...browserSignIn('2026-12-01T08:51:00.000Z', {
    apps: [{ app: SLACK_APP, at: '2026-12-01T08:52:00.000Z' }],
  }),
];

const byTime = (events: SystemLogEvent[]) =>
  [...events].sort((a, b) => b.published.localeCompare(a.published));

const ready = (events: SystemLogEvent[], leftOut: 'background' | null): EntityActivityState => ({
  kind: 'ready',
  items: toActivityItems(byTime(events), { viewpoint: 'user', subjectId: USER }),
  next: null,
  window: WINDOW,
  readFrom: WINDOW.since,
  reading: null,
  stopped: null,
  leftOut,
  category: null,
});

/**
 * The top of a person's Sign-ins: each managed device's check-ins and each
 * device signed in from, on one clock. Sample person, placeholder places, and
 * IPs from the documentation ranges.
 */
const meta = {
  title: 'Components/App screens/Activity/SignInsPicture',
  component: SignInsPicture,
  tags: ['autodocs'],
  parameters: { layout: 'padded', viewport: { defaultViewport: 'sidepanelCompact' } },
  args: {
    userId: USER,
    name: 'Alex Rivera',
    state: ready([...evening, ...signIns], null),
    readLogQueries: fn(),
  },
} satisfies Meta<typeof SignInsPicture>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A sign-in Okta placed in Lisbon while the managed Mac was checking in from Denver. */
export const TwoPlaces: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Two places, 2 minutes apart')).toBeInTheDocument();
    const slider = canvas.getByRole('slider');
    await expect(slider.getAttribute('aria-valuetext')).toMatch(/Lisbon, Portugal/);
    // The readout, not the table every mark is also stated in.
    await expect(
      canvas.getByText(/^Checking in from Denver, United States/, { selector: 'dd' }),
    ).toBeInTheDocument();
  },
};

/** The org applied the filter: check-ins were left out, and one day is read on request. */
export const ChecksLeftOut: Story = {
  args: {
    state: ready(signIns, 'background'),
    // Like Okta, answers only inside the window asked for.
    readLogQueries: fn(async (_name: string, queries: LogQuery[]) =>
      queries.map((query) => ({
        key: query.key,
        answer: {
          outcome: 'read' as const,
          value: {
            events: byTime(evening).filter(
              (event) =>
                event.eventType === 'user.authentication.sso' &&
                event.published >= query.window.since &&
                event.published <= query.window.until,
            ),
            next: null,
          },
        },
      })),
    ),
  },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Latest new device' }));
    await userEvent.click(canvas.getByRole('button', { name: /check-ins$/ }));
    await expect(args.readLogQueries).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(canvas.getByText('Two places, 2 minutes apart')).toBeInTheDocument(),
    );
    // The day is read, and the playhead stayed where it was.
    await expect(canvas.queryByRole('button', { name: /check-ins$/ })).toBeNull();
    await expect(canvas.getByRole('slider').getAttribute('aria-valuetext')).toMatch(/Lisbon/);
  },
};

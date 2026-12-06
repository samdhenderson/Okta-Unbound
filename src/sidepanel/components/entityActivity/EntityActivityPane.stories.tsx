import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import EntityActivityPane from './EntityActivityPane';
import AboutPicture from './about/AboutPicture';
import { toActivityItems } from '../../activity/activityItems';
import { ACTIVITY_EVENTS } from '../apps/detail/appDetail.fixtures';
import { GROUP_ITEMS, readyState, USER_ITEMS } from './entityActivity.fixtures';

const APP_ITEMS = toActivityItems(ACTIVITY_EVENTS, {
  viewpoint: 'app',
  subjectId: '0oaFAKEacmecrm',
});

/**
 * An entity's Activity pane — the shared pane behind the App, User and Group
 * rungs' Activity tabs. Retargets the former `AppActivityPane` stories: the
 * complete and paged count lines, the refusal, the failure, no tab. The
 * one-page *Show older events* and ten-page *Read the rest of the window*
 * stories are retargeted onto the one *Read 3 more pages* press (`Capped`,
 * `Stopped`), and a kind pill is now a read (`AppComplete`, `KindRead`).
 */
const meta = {
  title: 'Components/App screens/Activity/EntityActivityPane',
  component: EntityActivityPane,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    viewport: { defaultViewport: 'sidepanelCompact' },
    a11y: { config: { rules: [{ id: 'heading-order', enabled: false }] } },
    docs: {
      description: {
        component:
          'What happened to an entity, who or what did it, and when — over a chosen window of ' +
          'the System Log. Each row is written from the page’s point of view; the chip on line ' +
          'two names the kind of actor and its tooltip states the field that proves it.\n\n' +
          'The opening read covers the chosen range and kind, up to 3 pages, drawn as each ' +
          'page lands; past that, *Read 3 more pages* goes on from where it stopped. Counts ' +
          'are totals only once the window is read to its start. A role that cannot read the ' +
          'System Log gets an empty state that says so — not an error.',
      },
    },
  },
  args: {
    subjectLabel: 'Priya Natarajan',
    state: readyState(USER_ITEMS),
    connected: true,
    viewpoint: 'user',
    preset: '90d',
    onPresetChange: fn(),
    category: null,
    onCategoryChange: fn(),
    emptyTitle: (since: string) => `No changes to Priya Natarajan since ${since}`,
    scopeNote: 'Group, app, status, account and factor changes.',
    onReadMore: fn(),
    onRetry: fn(),
    onPivot: fn(),
    ruleNames: new Map([['0prFAKEdeptfin', 'Dept is Finance']]),
  },
} satisfies Meta<typeof EntityActivityPane>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A user's page: Workflows, a rule, a person, the user themself and Unbound, each attributed. */
export const UserChanges: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId('activity-count-line')).toHaveTextContent(/^14 events since/);
    await expect(canvas.getAllByText('Workflows').length).toBeGreaterThan(0);
    await expect(canvas.getByText('Group rule')).toBeVisible();
    await expect(canvas.getByText('Unbound')).toBeVisible();
  },
};

/**
 * The whole window read: totals, and per-kind pill counts. Retargets `Complete`:
 * a kind pill is now a new read, so pressing one asks for that kind rather than
 * narrowing the list (the narrowed list is `KindRead`).
 */
export const AppComplete: Story = {
  args: { subjectLabel: 'Acme CRM', viewpoint: 'app', state: readyState(APP_ITEMS) },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByTestId('activity-count-line')).toHaveTextContent(/^4 events since/);
    await userEvent.click(canvas.getByRole('button', { name: /Filters/ }));
    await expect(canvas.getByText(/^Choosing a kind reads again/)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Assignments 2' }));
    await expect(args.onCategoryChange).toHaveBeenCalledWith('access');
  },
};

/** One kind read from Okta: the list and count are that kind's, and its chip clears it with a read. */
export const KindRead: Story = {
  args: {
    subjectLabel: 'Acme CRM',
    viewpoint: 'app',
    category: 'access',
    state: readyState(
      APP_ITEMS.filter((item) => item.kind === 'access'),
      null,
      { category: { kind: 'access', at: 'okta' } },
    ),
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByTestId('activity-count-line')).toHaveTextContent(/^2 events since/);
    await expect(canvas.getByText('Kind: Assignments')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Clear Kind: Assignments' }));
    await expect(args.onCategoryChange).toHaveBeenCalledWith(null);
  },
};

/** A kind Okta's filter cannot ask for alone, picked out of the read, and why. */
export const KindPickedOut: Story = {
  args: {
    subjectLabel: 'Acme CRM',
    viewpoint: 'app',
    category: 'other',
    state: readyState([], '/api/v1/logs?after=FAKE', {
      category: { kind: 'other', at: 'panel', reason: 'no-clause' },
    }),
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(/^Okta's filter cannot ask for Other alone, so those events were picked/),
    ).toBeVisible();
  },
};

/** The opening read is landing pages: which page of how many, and no press yet. */
export const Reading: Story = {
  args: {
    subjectLabel: 'Acme CRM',
    viewpoint: 'app',
    state: readyState(APP_ITEMS, '/api/v1/logs?after=FAKE', {
      reading: { pages: 1, maxPages: 3, opening: true },
      stopped: null,
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId('activity-count-line')).toHaveTextContent(
      '4 events read so far, newest first. Reading page 2 of up to 3.',
    );
    await expect(canvas.queryByRole('button', { name: 'Read 3 more pages' })).toBeNull();
  },
};

/**
 * The opening read stopped at its 3 pages: no totals, how far back it reached,
 * and the one press past it with its cost. Retargets `MorePages` and
 * `ReadTheRest`.
 */
export const Capped: Story = {
  args: {
    subjectLabel: 'Acme CRM',
    viewpoint: 'app',
    state: readyState(APP_ITEMS, '/api/v1/logs?after=FAKEcursor'),
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByTestId('activity-count-line')).toHaveTextContent(
      /^4 events read, newest first, back to .+\. Older events were not read\.$/,
    );
    await expect(canvas.getByText('A read stops every 3 pages.')).toBeVisible();
    await expect(canvas.getByText(/^Reads up to 3 more pages of the System Log/)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: /Filters/ }));
    await expect(canvas.getByRole('button', { name: 'Assignments' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Read 3 more pages' }));
    await expect(args.onReadMore).toHaveBeenCalledTimes(1);
  },
};

/** A read stopped from the activity bar: what was read stays, and why it is short is said. Retargets `ReadTheRestCapped`. */
export const Stopped: Story = {
  args: {
    subjectLabel: 'Acme CRM',
    viewpoint: 'app',
    state: readyState(APP_ITEMS, '/api/v1/logs?after=FAKE', { stopped: 'cancelled' }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('The read was stopped from the activity bar.')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Read 3 more pages' })).toBeVisible();
  },
};

/** Stopped from the activity bar before a page landed. */
export const StoppedBeforeAPage: Story = {
  args: { state: { kind: 'stopped' } },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText('The read was stopped')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Read again' }));
    await expect(args.onRetry).toHaveBeenCalledTimes(1);
  },
};

/** A rule's burst folds into one story; opening it lists the people it added. */
export const GroupBurst: Story = {
  args: {
    subjectLabel: 'Finance – AP',
    viewpoint: 'group',
    state: readyState(GROUP_ITEMS),
    scopeNote: undefined,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('14 people added')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Show details of 14 people added' }));
    await expect(canvas.getByText('Jordan Wu')).toBeVisible();
  },
};

/** An event opened in place: its facts, its attribution evidence, its pivots. */
export const EventOpened: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Show details of Removed from Contractors' }),
    );
    const facts = canvas.getByText('Attributed as').closest('dl') as HTMLElement;
    await expect(within(facts).getByText(/client user agent is Azuqua/)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Everything in this request' }));
    await expect(args.onPivot).toHaveBeenCalledWith(
      expect.objectContaining({ by: 'transaction', id: 'YFAKEwf01' }),
    );
  },
};

/** The timeline on, over the whole window. */
export const Timeline: Story = {
  args: { initialView: 'timeline' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('group', { name: /^Timeline\./ })).toBeVisible();
  },
};

/** The timeline while another page exists: the unread part is hatched, not empty. */
export const TimelinePartlyRead: Story = {
  args: {
    initialView: 'timeline',
    state: readyState(USER_ITEMS.slice(0, 9), '/api/v1/logs?after=FAKE'),
  },
  play: async ({ canvas }) => {
    // The timeline and the list's foot offer the same one press.
    await expect(canvas.getAllByRole('button', { name: 'Read 3 more pages' })).toHaveLength(2);
  },
};

/** Reading the first page. */
export const Loading: Story = {
  args: { state: { kind: 'loading', maxPages: 3 } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Reading the System Log: page 1 of up to 3.')).toBeVisible();
  },
};

/** Nothing changed in the window. */
export const NoChanges: Story = { args: { state: readyState([]) } };

/** The admin role cannot read the System Log. */
export const Forbidden: Story = {
  args: { state: { kind: 'forbidden' } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Your admin role can't read the System Log")).toBeVisible();
    await expect(canvas.queryByRole('alert')).toBeNull();
  },
};

/** The read failed. */
export const Failed: Story = { args: { state: { kind: 'failed' } } };

/** No Okta tab connected. */
export const NoTab: Story = { args: { state: { kind: 'idle' }, connected: false } };

/** The About picture over the list, for the stories where the two follow each other. */
const ABOUT_PICTURE = (
  <AboutPicture
    name="Priya Natarajan"
    state={readyState(USER_ITEMS)}
    now={{ groups: null, apps: null, grantsByGroup: {} }}
    ruleNames={new Map([['0prFAKEdeptfin', 'Dept is Finance']])}
  />
);

/** The current row: the one holding the picture's selection. */
const currentRow = (root: HTMLElement) =>
  root.querySelector<HTMLElement>('li[aria-current="true"]');

/**
 * With a picture: it opens on a selection and the list marks the row holding
 * it; no timeline toggle is offered, since the picture draws every fact.
 */
export const PictureSelectsRow: Story = {
  args: { picture: ABOUT_PICTURE },
  play: async ({ canvas, canvasElement }) => {
    await waitFor(() => expect(currentRow(canvasElement)).not.toBeNull());
    await expect(canvas.queryByRole('button', { name: 'Timeline' })).toBeNull();
    // Show in list lands on the row and focuses its header.
    await userEvent.click(canvas.getByRole('button', { name: 'Show in list' }));
    await waitFor(() =>
      expect(currentRow(canvasElement)?.contains(document.activeElement)).toBe(true),
    );
  },
};

/** Opening a row in the list selects its events on the picture. */
export const RowSelectsPicture: Story = {
  args: { picture: ABOUT_PICTURE },
  play: async ({ canvas, canvasElement }) => {
    await waitFor(() => expect(currentRow(canvasElement)).not.toBeNull());
    const rows = [...canvasElement.querySelectorAll<HTMLElement>('li[data-entry-id]')];
    const oldest = rows[rows.length - 1];
    await expect(oldest).not.toHaveAttribute('aria-current');
    await userEvent.click(within(oldest).getAllByRole('button', { expanded: false })[0]);
    await waitFor(() => expect(oldest).toHaveAttribute('aria-current', 'true'));
    await expect(canvas.getByRole('slider').getAttribute('aria-valuetext')).toMatch(
      /Password, factors and status: /,
    );
  },
};

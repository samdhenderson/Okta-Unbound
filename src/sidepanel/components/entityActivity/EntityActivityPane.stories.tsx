import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import EntityActivityPane from './EntityActivityPane';
import AboutPicture from './about/AboutPicture';
import { toActivityItems } from '../../activity/activityItems';
import { ACTIVITY_EVENTS } from '../apps/detail/appDetail.fixtures';
import { resetStorageSeed } from '../../../../.storybook/mocks/chrome';
import { GROUP_ITEMS, readyState, USER_ITEMS } from './entityActivity.fixtures';

/** The docked sheet: the section holding the Close button; it is named by its sentence. */
const findEventSheet = async (canvas: {
  findByRole: (r: 'button', o: { name: string }) => Promise<HTMLElement>;
}) => {
  const sheet = (await canvas.findByRole('button', { name: 'Close' })).closest('section');
  if (!sheet) throw new Error('no sheet');
  return sheet;
};

const APP_ITEMS = toActivityItems(ACTIVITY_EVENTS, {
  viewpoint: 'app',
  subjectId: '0oaFAKEacmecrm',
});

/**
 * An entity's Activity pane: the shared pane behind the App, User and Group rungs' Activity
 * tabs. A filter bar, one status line, the list (or a histogram, on an investigation) and a
 * docked sheet for the event you open. The status line replaces the former count line, scope
 * note and read-cost text: while older events remain it says how far back the read reaches and
 * gives no total.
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
          'What happened to an entity, who or what did it, and when, over a chosen window of ' +
          'the System Log. Each row is written from the page’s point of view.\n\n' +
          'The opening read covers the chosen range and kind, up to 3 pages, drawn as each ' +
          'page lands; past that, *Read 3 more pages* goes on from where it stopped. Counts ' +
          'are totals only once the window is read to its start. A role that cannot read the ' +
          'System Log gets an empty state that says so, not an error.',
      },
    },
  },
  // The storage fake outlives a story: last-used filters from one would restore into the next.
  beforeEach: () => resetStorageSeed(),
  args: {
    subjectLabel: 'Priya Natarajan',
    state: readyState(USER_ITEMS),
    connected: true,
    viewpoint: 'user',
    surface: 'user-about',
    oktaOrigin: 'https://example.okta.com',
    preset: '90d',
    onPresetChange: fn(),
    onCategoryChange: fn(),
    emptyTitle: (since: string) => `No changes since ${since}`,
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
    await expect(canvas.getByTestId('activity-status-line')).toHaveTextContent(/^14 events since/);
    await expect(canvas.getAllByText(/^Workflows via /).length).toBeGreaterThan(0);
    await expect(canvas.getByText('Rule Dept is Finance')).toBeVisible();
    await expect(canvas.getByText('Unbound')).toBeVisible();
  },
};

/**
 * The whole window read: a total, and per-kind counts in the Filters panel. Choosing a kind
 * is a read of Okta, so it is passed on rather than narrowing the list.
 */
export const AppComplete: Story = {
  args: { subjectLabel: 'Acme CRM', viewpoint: 'app', state: readyState(APP_ITEMS) },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByTestId('activity-status-line')).toHaveTextContent(/^4 events since/);
    await userEvent.click(canvas.getByRole('button', { name: 'Filters' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Kind' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Assignments 2' }));
    await expect(args.onCategoryChange).toHaveBeenCalledWith('access');
  },
};

/** One kind read from Okta: its chip names it, and removing the chip reads again. */
export const KindRead: Story = {
  args: {
    subjectLabel: 'Acme CRM',
    viewpoint: 'app',
    state: readyState(
      APP_ITEMS.filter((item) => item.kind === 'access'),
      null,
      { category: { kind: 'access', at: 'okta' } },
    ),
  },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Filters' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Kind' }));
    await userEvent.click(await canvas.findByRole('button', { name: /^Assignments \d/ }));
    await expect(args.onCategoryChange).toHaveBeenCalledWith('access');
    await expect(canvas.getByRole('button', { name: 'Remove Kind: Assignments' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Remove Kind: Assignments' }));
    await expect(args.onCategoryChange).toHaveBeenLastCalledWith(null);
  },
};

/** A kind Okta's filter cannot ask for alone, picked out of the read: the chip's title says why. */
export const KindPickedOut: Story = {
  args: {
    subjectLabel: 'Acme CRM',
    viewpoint: 'app',
    state: readyState(APP_ITEMS, '/api/v1/logs?after=FAKE', {
      category: { kind: 'access', at: 'panel', reason: 'no-clause' },
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Filters' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Kind' }));
    // Uncounted values are the same toggle button as counted ones.
    await userEvent.click(await canvas.findByRole('button', { name: 'Assignments' }));
    await expect(
      await canvas.findByTitle(
        /^Okta's filter cannot ask for Assignments alone, so those events were picked/,
      ),
    ).toBeVisible();
  },
};

/** The opening read is landing pages: which page, never of how many, and no press yet. */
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
    await expect(canvas.getByTestId('activity-status-line')).toHaveTextContent(
      '4 events · reading page 2',
    );
    await expect(canvas.getByTestId('activity-status-line')).not.toHaveTextContent('of 3');
    await expect(canvas.queryByRole('button', { name: /^Read 3 more pages/ })).toBeNull();
  },
};

/**
 * The opening read stopped at its 3 pages: no total, how far back it reached, and the one
 * press past it with its cost.
 */
export const Capped: Story = {
  args: {
    subjectLabel: 'Acme CRM',
    viewpoint: 'app',
    state: readyState(APP_ITEMS, '/api/v1/logs?after=FAKEcursor'),
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByTestId('activity-status-line')).toHaveTextContent(
      /^4 events read · back to .+/,
    );
    await expect(canvas.getByTestId('activity-status-line')).not.toHaveTextContent('since');
    await userEvent.click(canvas.getAllByRole('button', { name: /^Read 3 more pages/ })[0]);
    await expect(args.onReadMore).toHaveBeenCalledTimes(1);
  },
};

/** A read stopped from the activity bar: what was read stays, how far back it reaches, one press. */
export const Stopped: Story = {
  args: {
    subjectLabel: 'Acme CRM',
    viewpoint: 'app',
    state: readyState(APP_ITEMS, '/api/v1/logs?after=FAKE', { stopped: 'cancelled' }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/stopped from the activity bar/)).toBeNull();
    await expect(canvas.getByTestId('activity-status-line')).toHaveTextContent(/read · back to /);
    await expect(canvas.getAllByRole('button', { name: /^Read 3 more pages/ })).toHaveLength(1);
  },
};

/** Stopped from the activity bar before a page landed. */
export const StoppedBeforeAPage: Story = {
  args: { state: { kind: 'stopped' } },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText('Read stopped')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Read again' }));
    await expect(args.onRetry).toHaveBeenCalledTimes(1);
  },
};

/** A rule's burst folds into one story; opening it lists the people it added. */
export const GroupBurst: Story = {
  args: {
    subjectLabel: 'Finance – AP',
    viewpoint: 'group',
    surface: 'group',
    state: readyState(GROUP_ITEMS),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('14 people added')).toBeVisible();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Show the events in 14 people added' }),
    );
    await expect(canvas.getByText('Jordan Wu')).toBeVisible();
  },
};

/** Opening a row docks the sheet: the event's facts, its attribution evidence, its pivots. */
export const EventOpened: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Removed from Contractors/ }));
    const sheet = await findEventSheet(canvas);
    await expect(within(sheet).getAllByText(/Azuqua/).length).toBeGreaterThan(0);
    await userEvent.click(within(sheet).getByRole('button', { name: 'Request and session' }));
    await userEvent.click(within(sheet).getByRole('button', { name: "This request's events" }));
    await expect(args.onPivot).toHaveBeenCalledWith(
      expect.objectContaining({ by: 'transaction', id: 'YFAKEwf01' }),
    );
  },
};

/** Typing narrows the list after a pause; the status line says how many of the read remain. */
export const SearchNarrows: Story = {
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Search events' }), 'Contractors');
    await waitFor(() =>
      expect(canvas.getByTestId('activity-status-line')).toHaveTextContent(/^\d+ of 14 events/),
    );
    await expect(canvas.getByRole('button', { name: /^Removed from Contractors/ })).toBeVisible();
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Search events' }), 'zzzznomatch');
    await expect(await canvas.findByText('Nothing matches.')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Clear' }));
    await waitFor(() =>
      expect(canvas.getByTestId('activity-status-line')).toHaveTextContent(/^14 events since/),
    );
  },
};

/**
 * An open event that the filters then hide closes its sheet, and focus returns to the list.
 * Searching is the filter here; the sheet's own *Only this* does the same.
 */
export const SheetClosesWhenFiltersHideIt: Story = {
  play: async ({ canvas, canvasElement }) => {
    const rows = [...canvasElement.querySelectorAll<HTMLElement>('li[data-row-id] > button')];
    const other = rows.find((row) => !/Contractors/.test(row.textContent ?? ''));
    if (!other) throw new Error('no row');
    await userEvent.click(other);
    await findEventSheet(canvas);
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Search events' }), 'Contractors');
    await waitFor(() => expect(canvas.queryByRole('button', { name: 'Close' })).toBeNull());
  },
};

/** A facet applied from the panel narrows the list and shows as a chip that removes it. */
export const FacetWithChip: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Filters' }));
    await userEvent.click(await canvas.findByRole('button', { name: /^Refused \d/ }));
    await expect(canvas.getByRole('button', { name: 'Remove Outcome: Refused' })).toBeVisible();
    await expect(canvas.getByTestId('activity-status-line')).toHaveTextContent(
      /^\d+ of 14 events since/,
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Remove Outcome: Refused' }));
    await expect(canvas.getByTestId('activity-status-line')).toHaveTextContent(/^14 events since/);
  },
};

/** A saved view: save the filters in force, clear them, then apply the view by its pill. */
export const SavedViewApplied: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Filters' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Exclude Refused' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Save as view' }));
    const pill = await canvas.findByRole('button', { name: /^Not Refused/ });
    await userEvent.click(canvas.getByRole('button', { name: 'Clear filters' }));
    await expect(canvas.getByTestId('activity-status-line')).toHaveTextContent(/^14 events since/);
    await userEvent.click(pill);
    await expect(canvas.getByRole('button', { name: 'Remove Not: Refused' })).toBeVisible();
  },
};

/** The sheet follows the arrow keys through the list; Escape closes it and returns to the row. */
export const SheetFollowsArrows: Story = {
  play: async ({ canvas, canvasElement }) => {
    const first = canvasElement.querySelector<HTMLElement>('li[data-row-id] > button');
    if (!first) throw new Error('no row');
    await userEvent.click(first);
    const sheet = await findEventSheet(canvas);
    const before = sheet.querySelector('header p')?.textContent;
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(sheet.querySelector('header p')?.textContent).not.toBe(before));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Previous event' }));
    await waitFor(() => expect(sheet.querySelector('header p')?.textContent).toBe(before));
    // Escape from the list closes the sheet, and focus stays on the opened row.
    canvasElement.querySelector<HTMLElement>('li[data-opened="true"] > button')?.focus();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.queryByRole('button', { name: 'Close' })).toBeNull());
    await waitFor(() => expect(document.activeElement?.closest('li[data-row-id]')).not.toBeNull());
  },
};

/** An investigation's histogram: keying a bucket and pressing Enter sets the Window chip. */
export const HistogramSetsWindow: Story = {
  args: { histogram: true, surface: 'investigation' },
  play: async ({ canvas }) => {
    const slider = await canvas.findByRole('slider', { name: 'Events over time' });
    slider.focus();
    await userEvent.keyboard('{ArrowLeft}{Enter}');
    await expect(await canvas.findByRole('button', { name: /^Remove Window:/ })).toBeVisible();
    await expect(canvas.getByTestId('activity-status-line')).toHaveTextContent(
      /^\d+ of 14 events since/,
    );
  },
};

/** Partly read: how far back, no total, and the panel lists names without counts. */
export const PartlyReadNoCounts: Story = {
  args: { state: readyState(USER_ITEMS.slice(0, 9), '/api/v1/logs?after=FAKE') },
  play: async ({ canvas }) => {
    const line = canvas.getByTestId('activity-status-line');
    await expect(line).toHaveTextContent(/^9 events read · back to /);
    await expect(line).not.toHaveTextContent('since');
    await userEvent.click(canvas.getByRole('button', { name: 'Filters' }));
    const outcome = await canvas.findByRole('list', { name: 'Outcome' });
    await expect(within(outcome).getByRole('button', { name: 'Refused' })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: /^Refused \d/ })).toBeNull();
  },
};

/** The first page is being read: the page, no total, and no zero count. */
export const Loading: Story = {
  args: { state: { kind: 'loading', maxPages: 3 } },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByText('Reading page 1')).toBeVisible();
    await expect(canvasElement).not.toHaveTextContent('of 3');
    await expect(canvasElement).not.toHaveTextContent('0 events');
  },
};

/** A page is in and the next is being read, nothing landed yet: one reading line, no count. */
export const ReadingNothingLanded: Story = {
  args: {
    state: readyState([], '/api/v1/logs?after=FAKE', {
      reading: { pages: 0, maxPages: 3, opening: true },
      stopped: null,
    }),
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByTestId('activity-status-line')).toHaveTextContent(/^Reading page 1$/);
    await expect(canvasElement).not.toHaveTextContent('0 events');
    await expect(canvasElement).not.toHaveTextContent('of 3');
  },
};

/** Nothing changed in the window: the title carries the date; no retention sentence repeats it. */
export const NoChanges: Story = {
  args: { state: readyState([]) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^No changes since /)).toBeVisible();
    await expect(canvas.queryByText('Okta keeps 90 days.')).toBeNull();
  },
};

/** The admin role cannot read the System Log. */
export const Forbidden: Story = {
  args: { state: { kind: 'forbidden' } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Your admin role can't read the System Log")).toBeVisible();
    await expect(canvas.queryByRole('alert')).toBeNull();
  },
};

/** The read failed and a retry can change it (a rate limit): the true reason, and Retry. */
export const Failed: Story = {
  args: { state: { kind: 'failed', failure: { code: 'rate-limited' } } },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('Activity did not load.');
    await expect(canvas.getByRole('alert')).toHaveTextContent('Okta’s rate limit was reached.');
    await userEvent.click(canvas.getByRole('button', { name: 'Retry' }));
    await expect(args.onRetry).toHaveBeenCalledTimes(1);
  },
};

/** The read failed and a retry would get the same answer (a 4xx): the reason, and no Retry. */
export const FailedNotRetryable: Story = {
  args: { state: { kind: 'failed', failure: { code: 'refused', status: 422 } } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('Okta refused the request (422).');
    await expect(canvas.queryByRole('button', { name: 'Retry' })).toBeNull();
  },
};

/** No Okta tab connected. */
export const NoTab: Story = {
  args: { state: { kind: 'idle' }, connected: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('No Okta tab')).toBeVisible();
  },
};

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
    await userEvent.click(within(oldest).getAllByRole('button')[0]);
    await waitFor(() => expect(oldest).toHaveAttribute('aria-current', 'true'));
    await expect(canvas.getByRole('slider').getAttribute('aria-valuetext')).toMatch(
      /Password, factors and status: /,
    );
  },
};

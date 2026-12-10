import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import ActivityEntryRow from './ActivityEntryRow';
import { RuleNamesContext } from './ruleNames';
import {
  GRANT_FOLD,
  LONG,
  MISSING,
  NOTABLE,
  PLAIN,
  REFUSED,
  ROUTINE,
  RULE_FOLD,
  UNMAPPED,
} from './activityRow.fixtures';

/** One row of an Activity list: an event, or a fold of several. */
const meta = {
  title: 'Components/App screens/Activity/ActivityEntryRow',
  component: ActivityEntryRow,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    viewport: { defaultViewport: 'sidepanelCompact' },
    docs: {
      description: {
        component:
          'Two lines: the sentence and the time, then the actor, the place and, for an event no template states, the raw type.\n\n' +
          'Rank never rests on paint: a refusal has the alert glyph and a `Refused` badge, a notable event a bar and a semibold sentence, a routine one a single line. The accessible name starts `Refused.` or `Notable.`.',
      },
    },
  },
  decorators: [
    (Story, { parameters }) => (
      <RuleNamesContext.Provider value={new Map([['0prFAKEdeptfin', 'Dept is Finance']])}>
        <ul
          className={`rounded-md border border-neutral-200 bg-white ${parameters.narrow ? 'w-80' : ''}`}
        >
          {Story()}
        </ul>
      </RuleNamesContext.Provider>
    ),
  ],
  args: {
    entry: { type: 'event', item: PLAIN },
    viewpoint: 'user',
    onOpen: fn(),
    onToggle: fn(),
  },
} satisfies Meta<typeof ActivityEntryRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A landed change by a person: the sentence, then who and where from. */
export const Event: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Added to Finance – AP/ }));
    await expect(args.onOpen).toHaveBeenCalledWith(PLAIN.id);
    await expect(canvas.getByText('Denver')).toBeVisible();
    await expect(canvas.queryByRole('button', { expanded: false })).toBeNull();
  },
};

/** A refused sign-in: the alert glyph, the badge and what was attempted, not a success. */
export const RefusedEvent: Story = {
  args: { entry: { type: 'event', item: REFUSED } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: /^Refused\. Signing in/ })).toBeVisible();
    await expect(canvas.getByText('Refused')).toBeVisible();
  },
};

/** A tier-1 type that landed: the bar and a semibold sentence; "Notable." is said first. */
export const NotableTier1: Story = {
  args: { entry: { type: 'event', item: NOTABLE } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: /^Notable\. / })).toBeVisible();
    await expect(canvas.queryByText('Refused')).toBeNull();
  },
};

/** A routine type: one compact line, the actor beside the sentence. */
export const TierThree: Story = {
  args: { entry: { type: 'event', item: ROUTINE } },
  play: async ({ canvas }) => {
    const row = canvas.getByRole('listitem');
    await expect(within(row).getByText(/Self/)).toBeVisible();
    await expect(within(row).queryByText('Denver')).toBeNull();
  },
};

/** No template states the type: the raw type is printed once, and wraps. */
export const UnmappedType: Story = {
  args: { entry: { type: 'event', item: UNMAPPED } },
  play: async ({ canvas }) => {
    await expect(
      canvas.getAllByText('application.provision.user.deactivate_stalled_retry'),
    ).toHaveLength(1);
    // A background job has no client, so no place is claimed or denied.
    await expect(canvas.queryByText('Not logged')).toBeNull();
  },
};

/** The log named neither an actor nor a place. */
export const MissingActorAndPlace: Story = {
  args: { entry: { type: 'event', item: MISSING } },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByText('Not logged')).toHaveLength(2);
  },
};

/** A fold holding refusals: the badge, a headline with the count, and what the events share. */
export const FoldCollapsed: Story = {
  args: { entry: RULE_FOLD, viewpoint: 'group' },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText('Refused')).toBeVisible();
    await expect(canvas.getByText('Same rule, same day')).toBeVisible();
    await expect(canvas.getByText('14 events read')).toBeVisible();
    const chevron = canvas.getByRole('button', { expanded: false });
    await userEvent.click(chevron);
    await expect(args.onToggle).toHaveBeenCalledTimes(1);
  },
};

/** A fold, open: the chevron reports it. The list draws the members as rows. */
export const FoldOpen: Story = {
  args: { entry: RULE_FOLD, viewpoint: 'group', isExpanded: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { expanded: true })).toBeVisible();
  },
};

/** Long names at 320px: the actor truncates, the sentence wraps to two lines, the time stays. */
export const Narrow: Story = {
  args: { entry: { type: 'event', item: LONG } },
  parameters: { narrow: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Bartholomew/)).toBeVisible();
  },
};

/** Hover and focus on the row reach the pane: the picture rings the row's events. */
export const PointsOnHoverAndFocus: Story = {
  args: { entry: { type: 'event', item: PLAIN }, onPoint: fn(), onHover: fn() },
  play: async ({ canvas, args }) => {
    const press = canvas.getByRole('button', { name: /^Added to Finance – AP/ });
    await userEvent.hover(press);
    await expect(args.onPoint).toHaveBeenLastCalledWith([PLAIN.id]);
    await expect(args.onHover).toHaveBeenLastCalledWith(PLAIN.published);
    await userEvent.unhover(press);
    await expect(args.onPoint).toHaveBeenLastCalledWith(null);
    (args.onPoint as ReturnType<typeof fn>).mockClear();
    await userEvent.tab();
    await expect(press).toHaveFocus();
    await expect(args.onPoint).toHaveBeenLastCalledWith([PLAIN.id]);
  },
};

/** The current row says so on its focusable button, and the button adds no tooltip. */
export const CurrentRow: Story = {
  args: { entry: { type: 'event', item: PLAIN }, current: true },
  play: async ({ canvas }) => {
    const press = canvas.getByRole('button', { name: /^Added to Finance – AP/ });
    await expect(press).toHaveAttribute('aria-current', 'true');
    await expect(press.getAttribute('title')).toBe('');
  },
};

/** A fold led by a landed tier-1 event is not "Refused" because a member was: it says "1 refused". */
export const FoldLedByLandedEvent: Story = {
  args: { entry: GRANT_FOLD, viewpoint: 'actor' },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText('Refused')).toBeNull();
    await expect(canvas.getByRole('button', { name: /^Notable\. / })).toBeVisible();
    await expect(canvas.getByText(/1 refused/)).toBeVisible();
  },
};

import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, userEvent, within } from 'storybook/test';
import PoliciesChapter from './policies';
import { CHAPTER_PARAMETERS, awaitShow, readerCanvas, withGuideShell } from './chapterStory';

/** The Policies chapter, in the shell, rail on Policies. */
const meta = {
  title: 'Components/User guide/Chapters/Policies',
  component: PoliciesChapter,
  decorators: [withGuideShell('policies')],
  parameters: CHAPTER_PARAMETERS,
} satisfies Meta<typeof PoliciesChapter>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * The chapter as a reader sees it: the count line the tab states above its
 * cards, then the first policy open and the rest closed.
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    await expect(await canvas.findByText(/Showing 3 of 3/)).toBeVisible();
  },
};

/**
 * The show, with motion on: the count line counts up while three closed cards
 * land, the first opens and its rules cascade in, then the refusal rises as the
 * still. The play waits for the run to finish and pins the still: its caption,
 * and the empty state on the lit stage (the reader scene below shows the same
 * one, so the query is scoped to the show).
 */
export const Show: Story = {
  parameters: { ...CHAPTER_PARAMETERS, motion: 'on' },
  play: async ({ canvasElement }) => {
    await awaitShow(canvasElement);
    const show = canvasElement.querySelector<HTMLElement>('[data-show-state]');
    if (!show) throw new Error('the chapter has no show');
    const stage = within(show);
    await expect(stage.getByTestId('guide-caption')).toHaveTextContent(
      'When your role cannot read policies, the tab says Okta refused, not that the org is empty.',
    );
    await expect(
      stage.getByRole('heading', { name: 'Policies are not readable by this admin role' }),
    ).toBeVisible();
    await expect(stage.queryByRole('heading', { name: 'Any two factors' })).toBeNull();
  },
};

/**
 * Clicking a row opens that policy's page in the scene below: its rules, and the
 * header summary the panel's rung states. Retargeted from "opening a second card
 * closes the first" when a row stopped expanding in place.
 */
export const RowOpensRung: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    await canvas.findAllByRole('button', { name: 'Open policy' });
    const rows = canvas.getAllByRole('button', { name: 'Open policy' });
    await expect(rows[2]).toHaveAccessibleDescription('Default Policy');
    await userEvent.click(rows[2]);
    await expect(canvas.getByText(/here for Default Policy/)).toBeVisible();
    await expect(canvas.getAllByTestId('policy-rules-list').length).toBeGreaterThan(0);
    // Nothing on the list expands in place.
    await expect(canvas.queryByRole('button', { expanded: true })).toBeNull();
  },
};

/**
 * Hovering a legend line lights the card its number marks, and hovering the
 * card lights the line. Focus counts too: tabbing to a card's toggle lights its
 * line without a pointer.
 */
export const LegendLit: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const line = await canvas.findByText(/Legacy VPN is switched off/);
    const target = canvasElement.querySelector(
      '[data-testid="guide-body"] [data-spot="list:2"]:not(span)',
    );
    if (!target) throw new Error('the Legacy VPN card has no hot target wrapper');

    await userEvent.hover(line);
    await expect(line).toHaveAttribute('data-lit');
    await expect(target).toHaveAttribute('data-lit');

    await userEvent.unhover(line);
    await expect(line).not.toHaveAttribute('data-lit');
    await expect(target).not.toHaveAttribute('data-lit');

    await userEvent.hover(target);
    await expect(line).toHaveAttribute('data-lit');
    await userEvent.unhover(target);

    // React hears `focusin`, and a headless window may not be focused, so
    // `.focus()` alone is not enough to reach the handler.
    await fireEvent.focusIn(canvas.getAllByRole('button', { name: 'Open policy' })[1]);
    await expect(line).toHaveAttribute('data-lit');
    await expect(target).toHaveAttribute('data-lit');
  },
};

/**
 * The choreography, with motion on: the shell's arrival sequence, then a row
 * pressed so its policy's page fills the scene below. Watch it in the browser;
 * the assertions only pin the end state.
 */
export const Choreography: Story = {
  parameters: { ...CHAPTER_PARAMETERS, motion: 'on' },
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const rows = await canvas.findAllByRole('button', { name: 'Open policy' });
    await userEvent.click(rows[1]);
    await expect(canvas.getByText(/here for Legacy VPN/)).toBeVisible();
  },
};

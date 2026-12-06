import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import AppsChapter from './apps';
import { CHAPTER_PARAMETERS, awaitShow, readerCanvas, withGuideShell } from './chapterStory';

/** The Apps chapter, in the shell, rail on Apps. */
const meta = {
  title: 'Components/User guide/Chapters/Apps',
  component: AppsChapter,
  decorators: [withGuideShell('apps')],
  parameters: CHAPTER_PARAMETERS,
} satisfies Meta<typeof AppsChapter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The chapter as a reader sees it. */
export const Default: Story = {};

/**
 * The show plays through to its still: a person's four apps, each with the
 * way they got it. Under the headless runner the still renders at once; the
 * play is the gate for the pose.
 */
export const Show: Story = {
  parameters: { ...CHAPTER_PARAMETERS, motion: 'on' },
  play: async ({ canvasElement }) => {
    await awaitShow(canvasElement);
    const show = canvasElement.querySelector<HTMLElement>('[data-show-state]');
    if (!show) throw new Error('the chapter has no show');
    const stage = within(show);
    await expect(stage.getByTestId('guide-caption')).toHaveTextContent(
      'Open a person, and every app names the route she got it by.',
    );
    // Four rows, each with its source chip: two direct, two through a group.
    await expect(stage.getAllByText('Direct')).toHaveLength(2);
    await expect(stage.getAllByText('Via group')).toHaveLength(2);
    await expect(stage.getByText('Through GitHub - Engineering')).toBeVisible();
    // The pane's own accounting line stands over the rows, as it does in the panel.
    await expect(stage.getByText('2 direct · 2 via group')).toBeVisible();
  },
};

/** A group's app row opens on its chevron and shows the push target; the frame holds it. */
export const GroupAppOpened: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    // The Access pane's subhead stands over the rows, counting them.
    await expect(canvas.getByText('Assigned apps (2)')).toBeVisible();
    const chevron = await canvas.findByRole('button', {
      name: 'Show details for GitHub Enterprise',
    });
    // Both rows sit in one list, as the panel's Access pane keeps them.
    const list = chevron.closest('ul') as HTMLElement;
    await expect(list.querySelectorAll(':scope > li')).toHaveLength(2);
    await userEvent.click(chevron);
    await expect(chevron).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByText('Writes into engineering. Priority 0.')).toBeVisible();
  },
};

/** A person's app row opens and names the group that grants it. */
export const UserAppOpened: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const chevron = await canvas.findByRole('button', { name: 'Show how Slack is granted' });
    // All four rows sit in one list, as the panel's Apps pane keeps them.
    const list = chevron.closest('ul') as HTMLElement;
    await expect(list.querySelectorAll(':scope > li')).toHaveLength(4);
    await userEvent.click(chevron);
    await expect(chevron).toHaveAttribute('aria-expanded', 'true');
    // Every row's disclosure stays mounted while closed, so scope to this row.
    const row = within(chevron.closest('li') as HTMLElement);
    await expect(row.getByText('Granted through')).toBeVisible();
    await expect(row.getByText('Engineering - All')).toBeVisible();
  },
};

/** An inventory row opens on its header, the way the real Apps list row does. */
export const InventoryRowOpened: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const chevron = await canvas.findByRole('button', { name: 'Expand Salesforce' });
    await userEvent.click(chevron);
    await expect(chevron).toHaveAttribute('aria-expanded', 'true');
    const panel = document.getElementById(
      chevron.getAttribute('aria-controls') as string,
    ) as HTMLElement;
    await expect(within(panel).getByText('Application ID')).toBeVisible();
  },
};

/**
 * The link between a legend row and its marker's target, with motion on so the
 * ring and the background fade rather than snap. Hover the sentence and the row
 * lights; hover the row and the sentence lights; leave, and both rest. The row
 * is a list item with no wrapper of its own, so its list carries the lit
 * number and paints the ring on that position.
 */
export const LegendLinked: Story = {
  parameters: { motion: 'on' },
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const sentence = await canvas.findByText(/Slack is assigned only: members can sign in/);
    await userEvent.hover(sentence);
    await expect(sentence).toHaveAttribute('data-lit', 'true');
    const row = canvas
      .getByRole('button', { name: 'Show details for Slack' })
      .closest('li') as HTMLElement;
    const list = row.parentElement as HTMLElement;
    await expect(list).toHaveAttribute('data-lit', '2');
    await userEvent.unhover(sentence);
    await expect(sentence).not.toHaveAttribute('data-lit');
    await expect(list).not.toHaveAttribute('data-lit');

    await userEvent.hover(row);
    await expect(sentence).toHaveAttribute('data-lit', 'true');
    await expect(list).toHaveAttribute('data-lit', '2');
    await userEvent.unhover(row);
    await expect(sentence).not.toHaveAttribute('data-lit');
    await expect(list).not.toHaveAttribute('data-lit');
  },
};

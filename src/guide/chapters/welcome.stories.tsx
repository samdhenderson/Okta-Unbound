import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import WelcomeChapter from './welcome';
import { CHAPTERS } from '../chapters';
import { CHAPTER_PARAMETERS, awaitShow, readerCanvas, withGuideShell } from './chapterStory';

/** The Welcome chapter, in the shell, rail on Welcome. */
const meta = {
  title: 'Guide/Chapters/welcome',
  component: WelcomeChapter,
  decorators: [withGuideShell('welcome')],
  parameters: CHAPTER_PARAMETERS,
} satisfies Meta<typeof WelcomeChapter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The chapter as a reader sees it, the show already on its still. */
export const Default: Story = {};

/**
 * The overture, with motion on: the headline's words arrive, then every
 * chapter lands under it as a tile, one at a time. The play waits for the
 * show to finish so axe sees settled pixels, then reads the still, which is
 * also the contract with the dock: one `data-guide-seat` per chapter, named
 * by its title, because that is what `Dock.formFromRail` flies from on the
 * reader's first scroll.
 */
export const Overture: Story = {
  parameters: { ...CHAPTER_PARAMETERS, motion: 'on' },
  play: async ({ canvasElement }) => {
    await awaitShow(canvasElement);
    const stage = canvasElement.querySelector<HTMLElement>('[data-show-state]');
    if (!stage) throw new Error('No show on the page');
    await expect(stage).toHaveAttribute('data-show-state', 'done');
    await expect(stage.querySelectorAll('[data-guide-seat]')).toHaveLength(CHAPTERS.length);
    for (const def of CHAPTERS) {
      const tile = stage.querySelector(`[data-guide-seat="${def.title}"]`);
      await expect(tile).toBeInTheDocument();
      await expect(tile?.parentElement).toHaveTextContent(def.title);
    }
  },
};

/**
 * Clicking a seat moves the selection and the readout under the rail names the
 * new seat. One rail, because the chord on its palette button is the one this
 * reader's keyboard listens for, so there is no second strip to keep in step.
 */
export const SeatClicked: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const rail = await canvas.findByRole('tablist', { name: 'Main sections' });
    await expect(canvas.queryByRole('tablist', { name: 'Main sections, off a Mac' })).toBeNull();
    const groups = within(rail).getByRole('tab', { name: 'Groups' });
    await userEvent.click(groups);
    await expect(groups).toHaveAttribute('aria-selected', 'true');
    await expect(within(rail).getByRole('tab', { name: 'Home' })).toHaveAttribute(
      'aria-selected',
      'false',
    );
    await expect(canvas.getByText('is the active seat', { exact: false })).toHaveTextContent(
      'Groups is the active seat, so it is the one wearing its name.',
    );
  },
};

/**
 * The marker-to-legend tie, with motion on so the ring and tint ease in.
 * Resting on the rail lights its sentence; resting on the sentence rings the
 * rail. Leaving clears both.
 */
export const MarkerTied: Story = {
  parameters: { ...CHAPTER_PARAMETERS, motion: 'on' },
  play: async ({ canvasElement }) => {
    const scene = canvasElement.querySelector(
      '[data-testid="guide-body"] section[aria-labelledby="scene-navigating-unbound"]',
    );
    if (!scene) throw new Error('Missing the rail scene');
    const find = (selector: string): Element => {
      const hit = scene.querySelector(selector);
      if (!hit) throw new Error(`Missing ${selector}`);
      return hit;
    };
    const target = find('[data-guide-target="1"]');
    const sentence = find('[data-guide-legend="1"]');

    await userEvent.hover(target);
    await expect(sentence).toHaveAttribute('data-hot', 'true');
    await userEvent.unhover(target);
    await expect(sentence).not.toHaveAttribute('data-hot');

    await userEvent.hover(sentence);
    await expect(target).toHaveAttribute('data-hot', 'true');
    await userEvent.unhover(sentence);
    await expect(target).not.toHaveAttribute('data-hot');
  },
};

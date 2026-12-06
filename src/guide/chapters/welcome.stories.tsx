import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import WelcomeChapter from './welcome';
import { CHAPTERS } from '../chapters';
import { CHAPTER_PARAMETERS, awaitShow, readerCanvas, withGuideShell } from './chapterStory';

/** The Welcome chapter, in the shell, rail on Welcome. */
const meta = {
  title: 'Components/User guide/Chapters/Welcome',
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
 * The launchpad is open as the reader arrives. Choosing a section on the spine
 * closes it, the address takes the section's name, and the readout under the
 * frame says what is on screen. The mark opens the launchpad again.
 */
export const SectionChosen: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const goTo = await canvas.findByRole('menu', { name: 'Go to' });
    await expect(within(goTo).getByRole('menuitem', { name: 'Home' })).toBeVisible();
    await userEvent.click(within(goTo).getByRole('menuitem', { name: 'Groups' }));
    // The spine stays mounted (inert) once folded; the launchpad's column goes.
    await waitFor(() =>
      expect(canvas.queryByRole('searchbox', { name: 'Search Okta' })).not.toBeInTheDocument(),
    );
    // The address crossfades: the old path holds for one beat, then the new one lands.
    await waitFor(() =>
      expect(
        within(canvas.getByRole('navigation', { name: 'Address' })).getByText('Groups'),
      ).toHaveAttribute('aria-current', 'page'),
    );
    await expect(canvas.getByText('is on screen', { exact: false })).toHaveTextContent(
      'Groups is on screen, and the address says so.',
    );
    const mark = canvas.getByRole('button', { name: 'Menu' });
    await userEvent.click(mark);
    await expect(mark).toHaveAttribute('aria-expanded', 'true');
    await expect(await canvas.findByRole('searchbox', { name: 'Search Okta' })).toBeVisible();
  },
};

/**
 * The marker-to-legend tie, with motion on so the ring and tint ease in.
 * Resting on the panel top lights its sentence; resting on the sentence rings
 * the frame. Leaving clears both.
 */
export const MarkerTied: Story = {
  parameters: { ...CHAPTER_PARAMETERS, motion: 'on' },
  play: async ({ canvasElement }) => {
    const scene = canvasElement.querySelector(
      '[data-testid="guide-body"] section[aria-labelledby="scene-navigating-unbound"]',
    );
    if (!scene) throw new Error('Missing the panel top scene');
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

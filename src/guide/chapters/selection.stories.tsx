import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import SelectionChapter from './selection';
import { CHAPTER_PARAMETERS, awaitShow, readerCanvas, withGuideShell } from './chapterStory';

/** The Selection chapter, in the shell, rail on Selection. */
const meta = {
  title: 'Components/User guide/Chapters/Selection',
  component: SelectionChapter,
  decorators: [withGuideShell('selection')],
  parameters: CHAPTER_PARAMETERS,
} satisfies Meta<typeof SelectionChapter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The chapter as a reader sees it. */
export const Default: Story = {};

/**
 * The show plays through to its still: the profile verb's confirm over the
 * Actions pane, quoting what the preflight measured, with the count strip and
 * the Selection tab both saying five. Motion on, so the beats actually step;
 * the play waits for the last one before it looks.
 */
export const Show: Story = {
  parameters: { ...CHAPTER_PARAMETERS, motion: 'on' },
  play: async ({ canvasElement }) => {
    await awaitShow(canvasElement);
    const show = within(canvasElement.querySelector<HTMLElement>('.guide-show') as HTMLElement);
    await expect(
      show.getByText(
        'Set a profile attribute counts first, then the confirm quotes what it found.',
      ),
    ).toBeInTheDocument();
    await expect(
      show.getByRole('dialog', { name: 'Set one profile attribute on these users' }),
    ).toBeInTheDocument();
    await expect(
      show.getByText('3 of 4 users will have Department set to Advertising'),
    ).toBeInTheDocument();
    await expect(
      show.getByRole('button', { name: /4 users and 1 group selected/ }),
    ).toBeInTheDocument();
  },
};

/**
 * The first basket is live. Unticking a person drops the count in the strip
 * above; Clear on the group section asks, then empties it; with nothing left
 * the count is gone from the panel top and the pane states the absence in
 * the panel's own words; Put them back restores the five.
 */
export const BasketThinned: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const scene = within(canvas.getByRole('region', { name: 'The Basket' }));
    await expect(
      scene.getByRole('button', { name: /4 users and 1 group selected/ }),
    ).toBeInTheDocument();

    const removes = scene.getAllByRole('button', { name: /^Remove / });
    await userEvent.click(removes[0]);
    await expect(
      scene.getByRole('button', { name: /3 users and 1 group selected/ }),
    ).toBeInTheDocument();

    // Clear the group section: the pane asks first, inside the frame.
    await userEvent.click(scene.getByRole('button', { name: 'Clear groups' }));
    const dialog = within(await scene.findByRole('dialog'));
    await userEvent.click(dialog.getByRole('button', { name: 'Clear' }));
    await expect(scene.queryByRole('dialog')).not.toBeInTheDocument();
    await expect(scene.getByRole('button', { name: /^3 users selected$/ })).toBeInTheDocument();

    // Untick the rest: the count goes absent, not to zero, and the pane says so
    // in the panel's own words. Refresh stays in the same pixel either way.
    for (const button of scene.getAllByRole('button', { name: /^Remove / })) {
      await userEvent.click(button);
    }
    await expect(scene.queryByRole('button', { name: /selected/ })).not.toBeInTheDocument();
    await expect(scene.getByText('Nothing selected')).toBeInTheDocument();
    await expect(scene.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();

    await userEvent.click(scene.getByRole('button', { name: 'Put them back' }));
    await expect(
      scene.getByRole('button', { name: /4 users and 1 group selected/ }),
    ).toBeInTheDocument();
    await expect(scene.queryByRole('button', { name: 'Put them back' })).not.toBeInTheDocument();
  },
};

/**
 * The profile verb's confirm opens on click, inside the frame, and quotes what
 * the preflight measured; Cancel closes it, and the next click reopens it.
 */
export const ConfirmOpened: Story = {
  play: async ({ canvasElement }) => {
    // The show's still holds the same confirm, so every query stays below it.
    const canvas = readerCanvas(canvasElement);
    // The Actions scene lists the same verb; only the run scene opens it.
    const scene = within(canvas.getByRole('region', { name: 'Preflight' }));
    await userEvent.click(
      scene.getByRole('button', { name: 'Set one profile attribute on these users' }),
    );

    const dialog = within(
      await canvas.findByRole('dialog', { name: 'Set one profile attribute on these users' }),
    );
    await expect(
      dialog.getByText('3 of 4 users will have Department set to Advertising'),
    ).toBeInTheDocument();
    // Inverted: this write is undoable (BULK_UPDATE_USER_PROFILE), and the confirm
    // used to say it was not. The sentence is now derived from that entry.
    await expect(dialog.getByText(/^Undoable: History keeps/)).toBeInTheDocument();
    await expect(
      dialog.getByRole('button', { name: 'Set a profile attribute' }),
    ).toBeInTheDocument();

    await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
    await expect(canvas.queryByRole('dialog')).not.toBeInTheDocument();

    // Reopens on the next click, and is left open so the story shows the confirm.
    await userEvent.click(
      scene.getByRole('button', { name: 'Set one profile attribute on these users' }),
    );
    await expect(
      await canvas.findByRole('dialog', { name: 'Set one profile attribute on these users' }),
    ).toBeInTheDocument();
  },
};

/**
 * Each marked element and its legend line light each other, and Load grows the
 * count above the collections card. Motion on, so the ring and the tint run as
 * a reader sees them; the assertions read the `data-lit` flag and the count's
 * own accessible name, neither of which depends on it.
 */
export const MarkersLightTheirLines: Story = {
  parameters: { ...CHAPTER_PARAMETERS, motion: 'on' },
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const body = canvasElement.querySelector<HTMLElement>(
      '[data-testid="guide-body"]',
    ) as HTMLElement;
    const spot = (id: string) => body.querySelectorAll(`[data-spot="${id}"]`);
    // The target is the one in the frame and the line the one in the legend,
    // whichever the scene puts first.
    const pair = (id: string) => {
      const all = Array.from(spot(id)) as HTMLElement[];
      const inFrame = (el: HTMLElement) => el.closest('.guide-scene-figure') !== null;
      return [all.find(inFrame), all.find((el) => !inFrame(el))] as HTMLElement[];
    };
    const [verbTarget, verbLine] = pair('verb:1');
    const [otherTarget, otherLine] = pair('verb:2');

    // Element to line.
    await userEvent.hover(verbTarget);
    await expect(verbTarget).toHaveAttribute('data-lit');
    await expect(verbLine).toHaveAttribute('data-lit');
    await expect(otherTarget).not.toHaveAttribute('data-lit');
    await expect(otherLine).not.toHaveAttribute('data-lit');
    await userEvent.unhover(verbTarget);
    await expect(verbLine).not.toHaveAttribute('data-lit');

    // Line to element, and a scene's number one does not light another's.
    await userEvent.hover(otherLine);
    await expect(otherTarget).toHaveAttribute('data-lit');
    await expect(verbTarget).not.toHaveAttribute('data-lit');
    for (const el of Array.from(spot('basket:2'))) await expect(el).not.toHaveAttribute('data-lit');
    await userEvent.unhover(otherLine);

    // Load ticks the collection's rows back into the basket, and the count in
    // the strip above the card says so. Loading the same one again leaves the
    // count where it is, because the basket keys on the entity.
    const [countStrip] = pair('keep:1');
    const countOf = () =>
      within(countStrip).queryByRole('button', { name: /selected$/ })?.textContent ?? null;
    await expect(countOf()).toBe(null);
    const rows = canvas.getAllByTestId('guide-collection');
    const load = (row: HTMLElement) =>
      userEvent.click(within(row).getByRole('button', { name: /^Load / }));
    await load(rows[0]);
    await expect(countOf()).toBe('5');
    await load(rows[0]);
    await expect(countOf()).toBe('5');
    await load(rows[1]);
    await expect(countOf()).toBe('20');
  },
};

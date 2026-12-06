import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import LaunchpadChapter from './launchpad';
import { CHAPTER_PARAMETERS, awaitShow, withGuideShell } from './chapterStory';

/** The Launchpad chapter, in the shell, rail on Launchpad. */
const meta = {
  title: 'Components/User guide/Chapters/Launchpad',
  component: LaunchpadChapter,
  decorators: [withGuideShell('launchpad')],
  parameters: CHAPTER_PARAMETERS,
} satisfies Meta<typeof LaunchpadChapter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One reader scene by its heading, so a play never reaches into the other. */
function sceneNamed(canvasElement: HTMLElement, id: string): HTMLElement {
  const scene = canvasElement.querySelector<HTMLElement>(
    `[data-testid="guide-body"] section[aria-labelledby="scene-${id}"]`,
  );
  if (!scene) throw new Error(`Missing the ${id} scene`);
  return scene;
}

/** The chapter as a reader sees it: both launchpads open inside their frames. */
export const Default: Story = {};

/**
 * The show, played through: the still is the launchpad over Home, the rows
 * from the org under their kind, and the last caption under the stage. The
 * headless runner loads no motion scale, so the still is up at once; the play
 * is the gate for the pose.
 */
export const Show: Story = {
  parameters: { ...CHAPTER_PARAMETERS, motion: 'on' },
  play: async ({ canvasElement }) => {
    await awaitShow(canvasElement);
    const show = canvasElement.querySelector<HTMLElement>('[data-show-state]');
    await expect(show).not.toBeNull();
    if (!show) return;
    const stage = within(show);
    await expect(stage.getByTestId('guide-caption')).toHaveTextContent(
      'Rows from your org, grouped by kind, each heading counting its matches.',
    );
    await expect(stage.getByRole('button', { name: 'Menu' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    const menu = stage.getByRole('menu', { name: 'Search results' });
    for (const kind of ['Groups', 'Users', 'Apps', 'Rules']) {
      await expect(within(menu).getByRole('group', { name: kind })).toBeVisible();
    }
    await expect(stage.getByRole('searchbox', { name: 'Search Okta' })).toHaveValue('eng');
    // The panel the launchpad opened over: Home's tasks.
    await expect(stage.getByRole('tablist', { name: 'Tasks by kind' })).toBeInTheDocument();
  },
};

/**
 * Choosing a section on the spine closes the launchpad and moves the address:
 * the frame is the panel's own top, so the pick does what it does there.
 */
export const SectionChosen: Story = {
  play: async ({ canvasElement }) => {
    const scene = within(sceneNamed(canvasElement, 'launch-view'));
    const goTo = await scene.findByRole('menu', { name: 'Go to' });
    await expect(within(goTo).getByRole('menuitem', { name: 'Groups' })).toBeVisible();
    await userEvent.click(within(goTo).getByRole('menuitem', { name: 'Users' }));
    // The spine stays mounted (inert) once folded; the launchpad's column goes.
    await waitFor(() =>
      expect(scene.queryByRole('searchbox', { name: 'Search Okta' })).not.toBeInTheDocument(),
    );
    // The address crossfades: the old path holds for one beat, then the new one lands.
    await waitFor(() =>
      expect(
        within(scene.getByRole('navigation', { name: 'Address' })).getByText('Users'),
      ).toHaveAttribute('aria-current', 'page'),
    );
    await expect(scene.getByRole('button', { name: 'Menu' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  },
};

/**
 * The second frame's stand-in search. Two characters and the org rows step
 * aside, with the line saying how many it needs; the third brings them back,
 * after the "searching" beat when motion is on.
 */
export const SearchBeat: Story = {
  parameters: { motion: 'on' },
  play: async ({ canvasElement }) => {
    const scene = within(sceneNamed(canvasElement, 'org-search'));
    const field = await scene.findByRole('searchbox', { name: 'Search Okta' });
    await waitFor(() => expect(scene.getByRole('group', { name: 'Groups' })).toBeVisible());

    await userEvent.clear(field);
    await userEvent.type(field, 'en');
    await expect(scene.queryByRole('group', { name: 'Groups' })).not.toBeInTheDocument();
    await expect(scene.getByText('Type 3 characters to search the org.')).toBeVisible();

    await userEvent.type(field, 'g');
    await waitFor(() => expect(scene.getByRole('group', { name: 'Groups' })).toBeVisible());
    await expect(scene.queryByText('Searching the org')).not.toBeInTheDocument();
  },
};

/**
 * The legend ties, with motion on: resting on the first legend row is where a
 * reader starts, and the launch view is reachable without a pointer: Down from
 * the field enters the items, Right from its end crosses to the spine, Escape
 * closes and hands focus back to the mark.
 * The tie is CSS, so the play only puts the pointer and the focus where a
 * reader would.
 */
export const LegendTied: Story = {
  parameters: { motion: 'on' },
  play: async ({ canvasElement }) => {
    const element = sceneNamed(canvasElement, 'launch-view');
    const scene = within(element);
    const hint = element.querySelector<HTMLElement>('[data-guide-hint="goto"]');
    await expect(hint).not.toBeNull();
    if (hint) await userEvent.hover(hint);

    const field = await scene.findByRole('searchbox', { name: 'Search Okta' });
    await userEvent.click(field);
    await userEvent.keyboard('{ArrowDown}');
    const actions = scene.getByRole('menu', { name: 'Actions' });
    await expect(within(actions).getAllByRole('menuitem')[0]).toHaveFocus();
    // Right from the end of the field crosses to the spine, on the section on screen.
    await userEvent.click(field);
    await userEvent.keyboard('{ArrowRight}');
    await expect(
      within(scene.getByRole('menu', { name: 'Go to' })).getByRole('menuitem', { name: 'Groups' }),
    ).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await expect(scene.getByRole('button', { name: 'Menu' })).toHaveFocus();
  },
};

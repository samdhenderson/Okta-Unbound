import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import HomeChapter from './home';
import { CHAPTER_PARAMETERS, awaitShow, readerCanvas, withGuideShell } from './chapterStory';
import { sceneId } from '../shell/sceneRegistry';

/**
 * One reader scene, by its title. A scene's region and the card inside it are
 * both regions, so a scene is found by its id rather than its role.
 */
function scene(canvasElement: HTMLElement, title: string) {
  const found = canvasElement.querySelector<HTMLElement>(`#${sceneId(title)}`);
  if (!found) throw new Error(`No scene titled ${title}`);
  return found;
}

/** The Home chapter, in the shell, rail on Home. */
const meta = {
  title: 'Guide/Chapters/home',
  component: HomeChapter,
  decorators: [withGuideShell('home')],
  parameters: CHAPTER_PARAMETERS,
} satisfies Meta<typeof HomeChapter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The chapter as a reader sees it. */
export const Default: Story = {};

/**
 * The show, played through: the still is Priya's page, its cards stepped
 * aside once Access was chosen, and Access answered under it, ending on the clause she fails in the rule
 * that fills GitHub - Engineering, with the follow-ups. The headless runner
 * loads no motion scale, so the still is up at once; the play is the gate for
 * the pose.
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
      'No. GitHub Enterprise is assigned to GitHub - Engineering, and Priya Achterberg fails one clause of the rule that fills it: user.department == "Engineering".',
    );
    await expect(stage.queryByRole('list', { name: 'Suggested questions' })).toBeNull();
    await expect(stage.getByRole('region', { name: 'Welcome' })).toBeVisible();
    const ask = stage.getByRole('region', { name: 'Ask' });
    await expect(ask).toHaveTextContent('No. Priya Achterberg isn’t assigned GitHub Enterprise.');
    await expect(ask).toHaveTextContent('Priya Achterberg fails one clause:');
    await expect(ask).toHaveTextContent('user.department == "Engineering"');
  },
};

/**
 * Tapping a value in the answer moves the follow-ups: before, only Build is
 * offered; after, Find and Build both carry the tapped value.
 */
export const AnswerValueTapped: Story = {
  play: async ({ canvasElement }) => {
    const ask = within(scene(canvasElement, 'Sentence and Answer'));
    await expect(ask.queryByRole('button', { name: /^Find users where / })).toBeNull();
    const [values] = ask.getAllByRole('button', { name: 'Values' });
    await userEvent.click(values);
    const split = ask.getByRole('group', { name: /^Ask about one .* value/ });
    await userEvent.click(within(split).getAllByRole('button')[0]);
    await expect(
      await ask.findByRole('button', { name: /^Find users where .+ = .+/ }),
    ).toBeVisible();
  },
};

/** Pins unpin with an Undo, and come back where they were. */
export const PinsHandled: Story = {
  play: async ({ canvasElement }) => {
    const pinned = within(scene(canvasElement, 'Pins'));
    const rowsOf = () =>
      within(pinned.getByRole('list', { name: 'Pins' })).getAllByRole('listitem');
    await expect(rowsOf()).toHaveLength(3);
    await userEvent.click(pinned.getByRole('button', { name: 'Unpin Amara Okonkwo' }));
    await expect(pinned.getByText('Unpinned Amara Okonkwo.')).toBeVisible();
    await expect(rowsOf()).toHaveLength(2);
    await userEvent.click(pinned.getByRole('button', { name: 'Undo' }));
    const rows = rowsOf();
    await expect(rows).toHaveLength(3);
    await expect(rows[1]).toHaveTextContent('Amara Okonkwo');
    await expect(pinned.getByRole('button', { name: 'Open Amara Okonkwo' })).toHaveFocus();
  },
};

/**
 * The marker-to-legend tie, with motion on so the ring and tint ease in.
 * Resting on the framed cards lights their sentence; resting on a sentence
 * rings its frame. Leaving clears both, and one scene's tie never lights another.
 */
export const MarkerTied: Story = {
  parameters: { ...CHAPTER_PARAMETERS, motion: 'on' },
  play: async ({ canvasElement }) => {
    const concierge = scene(canvasElement, 'Concierge');
    const find = (selector: string): Element => {
      const hit = concierge.querySelector(selector);
      if (!hit) throw new Error(`Missing ${selector}`);
      return hit;
    };
    const target = (n: number) => find(`[data-guide-target="${n}"]`);
    const sentence = (n: number) => find(`[data-guide-legend="${n}"]`);

    await userEvent.hover(target(2));
    await expect(sentence(2)).toHaveAttribute('data-hot', 'true');
    await expect(sentence(1)).not.toHaveAttribute('data-hot');
    await userEvent.unhover(target(2));
    await expect(sentence(2)).not.toHaveAttribute('data-hot');

    await userEvent.hover(sentence(1));
    await expect(target(1)).toHaveAttribute('data-hot', 'true');
    await expect(target(2)).not.toHaveAttribute('data-hot');
    await userEvent.unhover(sentence(1));
    await expect(target(1)).not.toHaveAttribute('data-hot');

    const elsewhere = scene(canvasElement, 'Search').querySelector('[data-guide-target="1"]');
    if (!elsewhere) throw new Error('Missing the Search scene target');
    await userEvent.hover(elsewhere);
    await expect(sentence(1)).not.toHaveAttribute('data-hot');
    await userEvent.unhover(elsewhere);
  },
};

/** The search field takes typing and clears itself; nothing is fetched. */
export const SearchTyped: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const field = await canvas.findByRole('textbox', { name: 'Search groups, apps, users, rules' });
    await userEvent.type(field, 'amara');
    await expect(field).toHaveValue('amara');
    await userEvent.click(canvas.getByRole('button', { name: 'Clear' }));
    await expect(field).toHaveValue('');
  },
};

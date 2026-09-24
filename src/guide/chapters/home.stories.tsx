import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import HomeChapter from './home';
import { CHAPTER_PARAMETERS, awaitShow, readerCanvas, withGuideShell } from './chapterStory';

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
 * The show, played through: the still is the jump bar with "eng" in it and
 * three hits under it, the org findings, and the dormant-access report row on
 * the reports card stating its count and holding its names behind it, with the
 * last caption under the stage. The headless runner loads no motion scale, so
 * the still is up at once; the play is the gate for the pose.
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
      'Reports answer with names. This one counted 1 app group whose membership has not moved in 3 years.',
    );
    await expect(
      stage.getByRole('textbox', { name: 'Search groups, apps, users, rules' }),
    ).toHaveValue('eng');
    await expect(stage.getByRole('status')).toHaveTextContent('3 results');
    await expect(
      stage.getByRole('button', { name: /^Engineering - All .* open in Groups$/ }),
    ).toBeVisible();
    const report = stage.getByRole('button', {
      name: /App access with no membership change in 6 months/,
    });
    await expect(report).toHaveAttribute('aria-expanded', 'false');
    await expect(report).toHaveTextContent(/^1/);
  },
};

/**
 * A report row opens on click and names its findings, on the same card the
 * other reports sit on. Motion on, because the opening is the subject: the
 * panel rises in and the names cascade under the caveat, and the number the row
 * states is the number of names that arrive.
 */
export const ReportOpened: Story = {
  parameters: { ...CHAPTER_PARAMETERS, motion: 'on' },
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const row = await canvas.findByRole('button', { name: /Empty groups nothing fills/ });
    await userEvent.click(row);
    await expect(row).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByText(/Findings, not a delete list/)).toBeInTheDocument();
    const panel = canvas.getByTestId('guide-report-group-cleanup');
    const names = within(panel).getAllByRole('button', { name: 'Open this group' });
    const stated = Number(row.textContent?.match(/^\d+/)?.[0]);
    await expect(names).toHaveLength(stated);
  },
};

/**
 * The marker-to-legend tie, with motion on so the ring and tint ease in.
 * Resting on a framed report lights its sentence; resting on a sentence rings
 * its report. Leaving clears both, and one scene's tie never lights another.
 */
export const MarkerTied: Story = {
  parameters: { ...CHAPTER_PARAMETERS, motion: 'on' },
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const scene = canvas.getByRole('region', { name: 'Reports' });
    const find = (selector: string): Element => {
      const hit = scene.querySelector(selector);
      if (!hit) throw new Error(`Missing ${selector}`);
      return hit;
    };
    const target = (n: number) => find(`[data-guide-target="${n}"]`);
    const sentence = (n: number) => find(`[data-guide-legend="${n}"]`);
    await expect(target(1)).toBeInTheDocument();

    await userEvent.hover(target(1));
    await expect(sentence(1)).toHaveAttribute('data-hot', 'true');
    await expect(sentence(2)).not.toHaveAttribute('data-hot');
    await userEvent.unhover(target(1));
    await expect(sentence(1)).not.toHaveAttribute('data-hot');

    await userEvent.hover(sentence(3));
    await expect(target(3)).toHaveAttribute('data-hot', 'true');
    await expect(target(1)).not.toHaveAttribute('data-hot');
    await userEvent.unhover(sentence(3));
    await expect(target(3)).not.toHaveAttribute('data-hot');

    const elsewhere = canvas
      .getByRole('region', { name: 'Launcher' })
      .querySelector('[data-guide-target="1"]');
    if (!elsewhere) throw new Error('Missing the Jump scene target');
    await userEvent.hover(elsewhere);
    await expect(sentence(1)).not.toHaveAttribute('data-hot');
    await userEvent.unhover(elsewhere);
  },
};

/** The MFA launcher opens to a chooser, and typing narrows it locally. */
export const MfaLauncherOpened: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: /MFA coverage/ }));
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Filter groups' }), 'aws prod');
    await expect(canvas.getByRole('button', { description: 'AWS Prod - ReadOnly' })).toBeVisible();
    await expect(
      canvas.queryByRole('button', { description: 'Sales - All' }),
    ).not.toBeInTheDocument();
  },
};

/** The jump bar's field takes typing and clears itself; nothing is fetched. */
export const JumpBarTyped: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const field = await canvas.findByRole('textbox', { name: 'Search groups, apps, users, rules' });
    await userEvent.type(field, 'amara');
    await expect(field).toHaveValue('amara');
    await userEvent.click(canvas.getByRole('button', { name: 'Clear' }));
    await expect(field).toHaveValue('');
  },
};

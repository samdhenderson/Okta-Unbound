import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import GroupsChapter from './groups';
import { CHAPTER_PARAMETERS, awaitShow, readerCanvas, withGuideShell } from './chapterStory';

/** The Groups chapter, in the shell, rail on Groups. */
const meta = {
  title: 'Guide/Chapters/groups',
  component: GroupsChapter,
  decorators: [withGuideShell('groups')],
  parameters: CHAPTER_PARAMETERS,
} satisfies Meta<typeof GroupsChapter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The chapter as a reader sees it. */
export const Default: Story = {};

/**
 * The show played through with motion on: the still is the group opened to its
 * Members source card, with the pills and the attributed rule settled on the
 * real split.
 */
export const Show: Story = {
  parameters: { ...CHAPTER_PARAMETERS, motion: 'on' },
  play: async ({ canvasElement }) => {
    await awaitShow(canvasElement);
    const show = canvasElement.querySelector<HTMLElement>('[data-show-state]');
    if (!show) throw new Error('the chapter has no show');
    const stage = within(show);
    await expect(stage.getByTestId('guide-caption')).toHaveTextContent(
      'Members draws the split as one pill per source, and names the rule those members are attributed to.',
    );
    await expect(stage.getByRole('tabpanel', { name: 'Overview' })).toBeInTheDocument();
    // The filter bar the Members drawer draws: the "All" pill, and a pill per
    // source carrying its label, count and share.
    await expect(stage.getByRole('button', { name: /^All \d+$/ })).toBeVisible();
    await expect(stage.getByRole('button', { name: /^Manual \d+ \(\d+%\)$/ })).toBeVisible();
    await expect(stage.getByRole('heading', { name: 'Attributed to' })).toBeVisible();
    await expect(stage.queryByText('Expand Engineering - All')).toBeNull();
  },
};

/**
 * The Members scene frames one card, the way the tab draws it: the source
 * filter bar, and this group's notes about the rule its members are attributed
 * to, all on the same surface.
 */
export const MembersSource: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    await expect(await canvas.findByRole('heading', { name: 'Source' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: /^All \d+$/ })).toBeVisible();
    await expect(canvas.getByRole('button', { name: /^Manual \d+ \(\d+%\)$/ })).toBeVisible();
    await expect(canvas.getByRole('heading', { name: 'Attributed to' })).toBeVisible();
    const ruleRow = canvas.getByRole('button', { name: /^Open rule .+ in the Rules tab$/ });
    await expect(ruleRow).toBeVisible();
    await expect(ruleRow).toHaveTextContent('Okta-attributed');
  },
};

/** A list row's chevron opens its preview; the frame holds it. */
export const RowOpened: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const chevron = await canvas.findByRole('button', { name: 'Expand Engineering - All' });
    await userEvent.click(chevron);
    await expect(chevron).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByText('Group ID')).toBeVisible();
  },
};

/** Add opens the add-member dialog inside the verbs frame. */
export const AddMemberOpened: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    // Two strips carry an Add: this group's verbs, then the cohort strip in
    // the health scenes. The dialog belongs to the first.
    const [add] = await canvas.findAllByRole('button', { name: /^Add$/ });
    await userEvent.click(add);
    const dialog = await canvas.findByRole('dialog');
    await expect(dialog).toHaveAccessibleName(/Engineering - All/);
  },
};

/**
 * The marker-to-legend tie in the list scene, with motion on so the ring and
 * tint ease in. Resting on a framed row lights its sentence; resting on the
 * sentence rings the row. Leaving clears both.
 */
export const MarkerTied: Story = {
  parameters: { ...CHAPTER_PARAMETERS, motion: 'on' },
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    // Every scene numbers its markers from 1, so the first match is the list scene's.
    const find = (selector: string): Element =>
      canvas.getAllByText((_: string, node: Element | null) => node?.matches(selector) ?? false)[0];
    const target = (n: number) => find(`[data-guide-target="${n}"]`);
    const sentence = (n: number) => find(`[data-guide-legend="${n}"]`);
    await expect(target(1)).toBeInTheDocument();

    await userEvent.hover(target(1));
    await expect(sentence(1)).toHaveAttribute('data-hot', 'true');
    await expect(sentence(2)).not.toHaveAttribute('data-hot');
    await userEvent.unhover(target(1));
    await expect(sentence(1)).not.toHaveAttribute('data-hot');

    await userEvent.hover(sentence(2));
    await expect(target(2)).toHaveAttribute('data-hot', 'true');
    await expect(target(1)).not.toHaveAttribute('data-hot');
    await userEvent.unhover(sentence(2));
    await expect(target(2)).not.toHaveAttribute('data-hot');
  },
};

/**
 * A row opened with motion on: the preview rises in behind the disclosure, and
 * closing it keeps the preview mounted so the disclosure can clip it shut.
 */
export const RowOpenedMoving: Story = {
  parameters: { ...CHAPTER_PARAMETERS, motion: 'on' },
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const chevron = await canvas.findByRole('button', { name: 'Expand Engineering - All' });
    await userEvent.click(chevron);
    await expect(chevron).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByText('Group ID')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Collapse Engineering - All' }));
    await expect(chevron).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.getByText('Group ID')).toBeInTheDocument();
  },
};

/* ------------------------------------------------------------------------ */
/* The health scenes (`parts/groupHealth`)                                   */
/* ------------------------------------------------------------------------ */

/** The enrollment card opens on click and names all three buckets, over the members scanned. */
export const EnrollmentOpened: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const toggle = await canvas.findByRole('button', {
      name: 'Show the bucket breakdown for MFA enrollment',
    });
    await userEvent.click(toggle);
    await expect(
      canvas.getByRole('button', { name: 'Hide the bucket breakdown for MFA enrollment' }),
    ).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByText('No factors enrolled')).toBeVisible();
    await expect(canvas.getByText('Two or more factors')).toBeVisible();
  },
};

/** More opens the tier on the cohort strip, and the filter-scoped verb carries its count. */
export const CohortVerbOpened: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    // The chapter has two strips with a More: the group's verbs, then the
    // cohort strip. The cohort verb is behind the last one.
    const more = canvas.getAllByRole('button', { name: 'More' }).at(-1)!;
    await userEvent.click(more);
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(
      canvas.getByRole('button', { name: /Set attribute on 5 members/ }),
    ).toBeInTheDocument();
  },
};

/**
 * The health scenes' own choreography, with motion on: open the enrollment card
 * and its three count lines cascade in behind the disclosure, one beat apart.
 * Stories run motion-off by default, so this is the one place it plays; the
 * assertion is the same as `EnrollmentOpened`, the cascade is the subject.
 */
export const Choreographed: Story = {
  parameters: { motion: 'on' },
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const toggle = await canvas.findByRole('button', {
      name: 'Show the bucket breakdown for MFA enrollment',
    });
    await userEvent.click(toggle);
    await expect(canvas.getByText('No factors enrolled')).toBeVisible();
    await expect(canvas.getByText('One factor')).toBeVisible();
    await expect(canvas.getByText('Two or more factors')).toBeVisible();
  },
};

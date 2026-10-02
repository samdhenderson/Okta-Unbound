import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import RulesChapter from './rules';
import { CHAPTER_PARAMETERS, awaitShow, readerCanvas, withGuideShell } from './chapterStory';

/** The Rules chapter, in the shell, rail on Rules. */
const meta = {
  title: 'Guide/Chapters/rules',
  component: RulesChapter,
  decorators: [withGuideShell('rules')],
  parameters: CHAPTER_PARAMETERS,
} satisfies Meta<typeof RulesChapter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The chapter as a reader sees it, the show already on its still. */
export const Default: Story = {};

/**
 * The show, with motion on: three rows land, the condition is read against
 * Tomas, the person flips to Amara, then Deactivate's finished preview cascades
 * in. The play waits for the still and asserts what it holds: the last caption,
 * the open preview, its headline figure, and Amara still pressed.
 */
export const Show: Story = {
  parameters: { ...CHAPTER_PARAMETERS, motion: 'on' },
  play: async ({ canvasElement }) => {
    await awaitShow(canvasElement);
    const show = within(canvasElement.querySelector<HTMLElement>('.guide-show') as HTMLElement);
    await expect(
      show.getByText(/held by this rule alone\. Nobody is removed; they stay\./),
    ).toBeInTheDocument();
    const dialog = show.getByRole('dialog', { name: 'Deactivate rule?' });
    await expect(within(dialog).getByText('Held by this rule alone')).toBeInTheDocument();
    await expect(within(dialog).getByText(/held by this rule alone$/)).toBeInTheDocument();
    await expect(show.getByRole('button', { name: 'Amara' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  },
};

/**
 * The choreography with motion on: the list's rows cascade in after their
 * stage, and the ledger rises in afresh when the person changes. Same
 * assertions as `PersonSwitched`; the motion is the subject.
 */
export const Choreography: Story = {
  parameters: { ...CHAPTER_PARAMETERS, motion: 'on' },
  play: async ({ canvasElement }) => {
    await awaitShow(canvasElement);
    const canvas = readerCanvas(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Amara' }));
    await expect(canvas.getByRole('button', { name: 'Amara' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(canvas.getByText(/the rule matches her/)).toBeVisible();
  },
};

/** The ledger's raw toggle flips to the tenant's own expression text and back. */
export const RawExpressionShown: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const [toggle] = await canvas.findAllByRole('button', { name: 'Raw expression' });
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  },
};

/**
 * Picking Amara re-evaluates both ledgers and the first legend line follows: the
 * GitHub rule matches her, where it did not match Tomas. The two assertions are
 * the same pair as before, read off the rewritten verdict sentences.
 */
export const PersonSwitched: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    await expect(canvas.getByText(/settles the rule: no match/)).toBeVisible();
    await expect(canvas.getAllByText('Rule does not match').length).toBeGreaterThan(0);
    await userEvent.click(canvas.getByRole('button', { name: 'Amara' }));
    await expect(canvas.getByRole('button', { name: 'Amara' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(canvas.getByRole('button', { name: 'Tomas' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(canvas.getByText(/the rule matches her/)).toBeVisible();
    await expect(canvas.getAllByText('Rule matches this user').length).toBeGreaterThan(0);
  },
};

/**
 * Resting the pointer on a marked row lights its legend line, and resting on the
 * line lights the row. Both halves are asserted through the `data-hot` attribute
 * each side sets, not through a class.
 */
export const LegendLinked: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const line = canvas.getByText(/The status is a word, not a colour/);
    const row = canvas.getByRole('heading', { name: /Interns/ }).closest('[data-hot]');
    if (!row) throw new Error('The Interns row is not wrapped in a linked frame');

    await userEvent.hover(row);
    await expect(line).toHaveAttribute('data-hot', 'true');
    await userEvent.unhover(row);
    await expect(line).toHaveAttribute('data-hot', 'false');

    await userEvent.hover(line);
    await expect(row).toHaveAttribute('data-hot', 'true');
    await userEvent.unhover(line);
    await expect(row).toHaveAttribute('data-hot', 'false');
  },
};

/**
 * The row verb: Preview impact writes nothing, so it opens the read-only
 * preview whose footer offers Close and no Deactivate.
 */
export const PreviewOpened: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Preview impact' }));
    const dialog = await canvas.findByRole('dialog', { name: 'Rule impact preview' });
    await expect(within(dialog).getByText('Held by this rule alone')).toBeVisible();
    await expect(within(dialog).getByRole('button', { name: 'Close' })).toBeVisible();
  },
};

/**
 * The tier verb: Deactivate lives behind More on the rule's own strip, and the
 * dialog it opens is the confirm. Cancel closes it without writing.
 */
export const ImpactOpened: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'More' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Deactivate rule' }));
    const dialog = await canvas.findByRole('dialog', { name: 'Deactivate rule?' });
    await expect(dialog).toBeVisible();
    await expect(within(dialog).getByText('Held by this rule alone')).toBeVisible();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await expect(
      canvas.queryByRole('dialog', { name: 'Deactivate rule?' }),
    ).not.toBeInTheDocument();
  },
};

/** Review merge opens the merge confirm, naming the rules it retires. */
export const MergeOpened: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Review merge' }));
    // The confirm is a `Modal`, portalled to the document body, outside the reader body.
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: /^Merge 2 rules into /,
    });
    await expect(dialog).toBeVisible();
    await expect(within(dialog).getByRole('region', { name: 'Retiring 1 rule' })).toBeVisible();
  },
};

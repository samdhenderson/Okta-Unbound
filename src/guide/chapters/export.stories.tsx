import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import ExportChapter from './export';
import { CHAPTER_PARAMETERS, awaitShow, readerCanvas, withGuideShell } from './chapterStory';

/** The Export chapter, in the shell, rail on Export. */
const meta = {
  title: 'Components/User guide/Chapters/Export',
  component: ExportChapter,
  decorators: [withGuideShell('export')],
  parameters: CHAPTER_PARAMETERS,
} satisfies Meta<typeof ExportChapter>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * The "Columns and Run" scene. Two scenes draw the export footer, so a query for
 * its Preview button is scoped to the one whose Preview is wired.
 */
function runScene(canvasElement: HTMLElement): ReturnType<typeof within> {
  return within(readerCanvas(canvasElement).getByRole('region', { name: 'Columns and Run' }));
}

/** The chapter as a reader sees it. */
export const Default: Story = {};

/**
 * The show plays through to its still: the Users export configured, the
 * clause in the filter box with its match count under it, Department and
 * Title ticked on, and the preview table in the columns that are on. Motion
 * on, so the beats actually step; the play waits for the last one before it
 * looks.
 */
export const Show: Story = {
  parameters: { ...CHAPTER_PARAMETERS, motion: 'on' },
  play: async ({ canvasElement }) => {
    await awaitShow(canvasElement);
    const show = within(canvasElement.querySelector<HTMLElement>('.guide-show') as HTMLElement);
    await expect(
      show.getByText('Preview lays out the first rows in the columns you left on.'),
    ).toBeInTheDocument();
    await expect(show.getByRole('textbox', { name: 'Value, condition 1' })).toHaveValue('Legal');
    await expect(show.getByTestId('export-filter-compiled')).toHaveTextContent(
      'search=profile.department eq "Legal"',
    );
    await expect(show.getByRole('status')).toHaveTextContent('7 rows match.');
    await expect(show.getByRole('button', { name: 'Department' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(show.getByRole('button', { name: 'Title' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const table = show.getByRole('table');
    await expect(within(table).getByRole('columnheader', { name: 'Department' })).toBeVisible();
  },
};

/** Columns open from their summary, a chip toggles on click and the picker's count follows. */
export const ColumnToggled: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: /^Columns/ }));
    const department = await canvas.findByRole('button', { name: 'Department' });
    await expect(department).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(department);
    await expect(department).toHaveAttribute('aria-pressed', 'true');
  },
};

/** Preview reads the rows again; the table comes back and nothing is downloaded. */
export const PreviewOpened: Story = {
  play: async ({ canvasElement }) => {
    const canvas = runScene(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Preview' }));
    const table = await canvas.findByRole('table');
    await expect(within(table).getByRole('columnheader', { name: 'Email' })).toBeVisible();
  },
};

/**
 * Ticking a column chip redraws the preview under it: Department joins the
 * table's header row without a second Preview.
 */
export const ColumnReachesPreview: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const table = await canvas.findByRole('table');
    await expect(within(table).queryByRole('columnheader', { name: 'Department' })).toBeNull();
    await userEvent.click(await canvas.findByRole('button', { name: /^Columns/ }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Department' }));
    await expect(
      within(await canvas.findByRole('table')).getByRole('columnheader', { name: 'Department' }),
    ).toBeVisible();
  },
};

/**
 * The reveal with motion on: the table rises in again each time Preview is
 * clicked. Same assertions as `PreviewOpened`; the choreography is the subject.
 */
export const PreviewRevealed: Story = {
  parameters: { motion: 'on' },
  play: async ({ canvasElement }) => {
    const canvas = runScene(canvasElement);
    const preview = await canvas.findByRole('button', { name: 'Preview' });
    await userEvent.click(preview);
    const table = await canvas.findByRole('table');
    await expect(within(table).getByRole('columnheader', { name: 'Email' })).toBeVisible();
    await userEvent.click(preview);
    await expect(await canvas.findByRole('table')).toBeVisible();
  },
};

/**
 * Resting the pointer on a marked element lights its legend row, and resting on
 * the row rings the element. Both halves are asserted through the `data-hot`
 * attribute each side sets, not through a class.
 */
export const LegendLinked: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    const usersCard = await canvas.findByRole('button', { name: /^Users/ });
    const row = canvas.getByText(/Users reads the whole org/);

    await userEvent.hover(usersCard);
    await expect(row).toHaveAttribute('data-hot', 'true');
    await userEvent.unhover(usersCard);
    await expect(row).not.toHaveAttribute('data-hot');

    await userEvent.hover(row);
    await expect(usersCard.closest('[data-hot="true"]')).not.toBeNull();
    await userEvent.unhover(row);
    await expect(row).not.toHaveAttribute('data-hot');
  },
};

/**
 * The selection export lives behind the strip's tier, as it does on the Groups
 * tab: More reveals Export, which opens Selected Groups on this tab rather than
 * a dialog over the list.
 */
export const SelectionExportInTier: Story = {
  play: async ({ canvasElement }) => {
    const canvas = readerCanvas(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'More' }));
    const exportVerb = await canvas.findByRole('button', { name: 'Export' });
    await expect(exportVerb).toBeVisible();
    await userEvent.click(exportVerb);
    await expect(canvas.queryByRole('dialog')).not.toBeInTheDocument();
  },
};

import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import ExportFooter from './ExportFooter';

/**
 * The Export configure view's sticky footer. It states the row count, or the one
 * reason Preview and Download are off, and holds both buttons.
 */
const meta = {
  title: 'Components/App screens/Export/ExportFooter',
  component: ExportFooter,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Sticky above the activity bar (`--activity-h`), it publishes its own height as ' +
          '`--export-footer-h` on its tab panel. The message is one sentence from a typed ' +
          'reason code; Preview and Download are off exactly when a block is present.',
      },
    },
  },
  args: {
    block: null,
    count: { kind: 'counted', count: 37, hasMore: false, raw: false },
    busy: false,
    onPreview: fn(),
    onDownload: fn(),
    isActive: true,
    sticky: false,
  },
} satisfies Meta<typeof ExportFooter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The filter's match count, with both verbs on. */
export const Counted: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent('37 rows match.');
    await userEvent.click(canvas.getByRole('button', { name: 'Download CSV' }));
    await expect(args.onDownload).toHaveBeenCalled();
  },
};

/** A full first page: the total is at least the page. */
export const AtLeastAPage: Story = {
  args: { count: { kind: 'counted', count: 200, hasMore: true, raw: false } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent(
      'At least 200 rows match.',
    );
  },
};

/** A hand-typed expression: the line says what Okta returned, not that the filter matched. */
export const HandTyped: Story = {
  args: { count: { kind: 'counted', count: 12, hasMore: false, raw: true } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent(
      'Okta returns 12 rows for this expression.',
    );
  },
};

/** The count could not be read: the line says so rather than showing 0. */
export const CountUnread: Story = {
  args: { count: { kind: 'unread' } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent(
      'The match count could not be read from Okta.',
    );
  },
};

/** An unfinished condition blocks both verbs, and the footer names it. */
export const FilterIncomplete: Story = {
  args: { block: { code: 'filter-incomplete', label: 'Department', issue: 'empty-value' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Finish the filter: Department. Enter a value.',
    );
    await expect(canvas.getByRole('button', { name: 'Download CSV' })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: 'Preview' })).toBeDisabled();
  },
};

/** Okta rejected the filter: Download is off with that reason. */
export const FilterRejected: Story = {
  args: { block: { code: 'filter-rejected' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Okta rejected the filter. Fix it to download.',
    );
    await expect(canvas.getByRole('button', { name: 'Download CSV' })).toBeDisabled();
  },
};

/** Every column is off. */
export const NoColumns: Story = {
  args: { block: { code: 'no-columns' } },
};

/** A fetch is in flight: both buttons show their spinner. */
export const Busy: Story = {
  args: { busy: true },
};

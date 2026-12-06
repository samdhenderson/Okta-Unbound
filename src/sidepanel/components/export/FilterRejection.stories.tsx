import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import FilterRejection from './FilterRejection';

/** Okta's own 400 for the Export filter, as text: its summary, then each cause. */
const meta = {
  title: 'Components/App screens/Export/FilterRejection',
  component: FilterRejection,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: {
    rejection: {
      summary: 'Invalid search criteria.',
      causes: ['Invalid search criteria. lastLogin is not a searchable property.'],
    },
  },
} satisfies Meta<typeof FilterRejection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A summary and one cause. */
export const WithCause: Story = {};

/** No summary at all: the line says Okta gave none rather than showing a blank. */
export const NoReason: Story = {
  args: { rejection: { summary: '', causes: [] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent(
      'Okta rejected this filter and gave no reason.',
    );
  },
};

/** Markup in Okta's text is shown as text, never rendered. */
export const HostileText: Story = {
  args: {
    rejection: {
      summary: '<img src=x onerror=alert(1)>',
      causes: ['<b>not bold</b>'],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('<b>not bold</b>')).toBeVisible();
    await expect(canvasElement.querySelector('img')).toBeNull();
  },
};

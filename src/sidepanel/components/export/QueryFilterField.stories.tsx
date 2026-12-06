import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import QueryFilterField from './QueryFilterField';
import { appsDescriptor } from '../../export/descriptors/apps';

const qFilter = appsDescriptor.filter.kind === 'q' ? appsDescriptor.filter : null;

/**
 * The Applications filter: one starts-with field and the sentence stating its
 * reach. No builder and no Advanced, because `q` has no expression language.
 */
const meta = {
  title: 'Components/App screens/Export/QueryFilterField',
  component: QueryFilterField,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: {
    label: qFilter?.label ?? '',
    reach: qFilter?.reach ?? '',
    placeholder: qFilter?.placeholder ?? '',
    value: '',
    onChange: fn(),
    rejection: null,
  },
} satisfies Meta<typeof QueryFilterField>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Empty: the field and its reach sentence. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText(
        'Applications can be narrowed only by how the app name or label begins. Status, sign-on mode and dates are not filterable on this export.',
      ),
    ).toBeVisible();
    await expect(canvas.queryByTestId('export-filter-compiled')).toBeNull();
  },
};

/** A value: the parameter it sends appears under the field. */
export const WithValue: Story = {
  args: { value: 'salesforce' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('export-filter-compiled')).toHaveTextContent(
      'q=salesforce',
    );
  },
};

import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import FilterConditionRow from './FilterConditionRow';
import { USER_FILTER_FIELDS } from '../../export/descriptors/users';
import { conditionIssue, type FilterCondition } from '../../export/filter/compile';

/**
 * One condition of the Export filter builder. The comparison list follows the
 * attribute, and the value control follows its type.
 */
const meta = {
  title: 'Components/App screens/Export/FilterConditionRow',
  component: FilterConditionRow,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: {
    position: 1,
    condition: { id: 'a', path: 'status', op: 'eq', value: 'ACTIVE' },
    fields: USER_FILTER_FIELDS,
    issue: null,
    onChange: fn(),
    onRemove: fn(),
  },
} satisfies Meta<typeof FilterConditionRow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An enum attribute: the value is a list. */
export const EnumValue: Story = {};

/** A text attribute that allows contains. */
export const TextValue: Story = {
  args: { condition: { id: 'a', path: 'profile.email', op: 'co', value: 'example.com' } },
};

/** A day count over a date attribute. */
export const DaysAgo: Story = {
  args: { condition: { id: 'a', path: 'created', op: 'olderThanDays', value: '90' } },
};

/** A fixed date: the browser's date picker. */
export const FixedDate: Story = {
  args: { condition: { id: 'a', path: 'created', op: 'lt', value: '2026-01-31' } },
};

/** An unfinished value names its issue under the field. */
export const WithIssue: Story = {
  args: {
    condition: { id: 'a', path: 'profile.department', op: 'eq', value: '' },
    issue: 'empty-value',
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('Enter a value.')).toBeVisible();
  },
};

/**
 * Driven by real state: picking Created offers only the comparisons Okta
 * documents for it, and removing reports the row.
 */
export const PickingAnAttribute: Story = {
  render: (args) => {
    const Harness = () => {
      const [condition, setCondition] = useState<FilterCondition>(args.condition);
      const field = USER_FILTER_FIELDS.find((f) => f.path === condition.path);
      return (
        <FilterConditionRow
          {...args}
          condition={condition}
          issue={conditionIssue(field, condition)}
          onChange={(patch) => setCondition((prev) => ({ ...prev, ...patch }))}
        />
      );
    };
    return <Harness />;
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.selectOptions(
      canvas.getByRole('combobox', { name: 'Attribute, condition 1' }),
      'created',
    );
    const comparison = canvas.getByRole('combobox', { name: 'Comparison, condition 1' });
    const offered = Array.from(comparison.querySelectorAll('option')).map((o) => o.textContent);
    await expect(offered).toEqual(['more than', 'before']);
    await userEvent.click(canvas.getByRole('button', { name: 'Remove condition 1' }));
    await expect(args.onRemove).toHaveBeenCalled();
  },
};

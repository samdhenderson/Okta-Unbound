import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import FilterBuilder, { type FilterBuilderProps } from './FilterBuilder';
import { USER_FILTER_FIELDS } from '../../export/descriptors/users';
import { compileDraft, type FilterDraft } from '../../export/filter/compile';

const NOW = new Date('2026-11-25T12:00:00.000Z');

const TWO_CONDITIONS: FilterDraft = {
  join: 'and',
  conditions: [
    { id: 'a', path: 'status', op: 'eq', value: 'ACTIVE' },
    { id: 'b', path: 'created', op: 'olderThanDays', value: '90' },
  ],
};

/** Static props for a builder holding `draft`. */
function propsFor(draft: FilterDraft): FilterBuilderProps {
  const compiled = compileDraft(USER_FILTER_FIELDS, draft, NOW);
  return {
    param: 'search',
    fields: USER_FILTER_FIELDS,
    draft,
    issues: compiled.issues,
    compiled: compiled.expression,
    mode: 'builder',
    rawText: '',
    refusal: null,
    placeholder: 'status eq "ACTIVE"',
    profile: { status: 'ready', fields: [], withheld: 0 },
    rejection: null,
    advancedOpen: false,
    onAdvancedOpenChange: fn(),
    onAdd: fn(),
    onChange: fn(),
    onRemove: fn(),
    onJoin: fn(),
    onRawText: fn(),
    onRestoreConditions: fn(),
  };
}

/**
 * The Export filter as conditions: attribute, comparison and value rows drawn
 * only from what the export declares, the compiled expression shown as sent,
 * and the raw expression behind Advanced.
 */
const meta = {
  title: 'Components/App screens/Export/FilterBuilder',
  component: FilterBuilder,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Controlled by `useExportFilter`. Each comparison offered carries a doc citation in ' +
          'the descriptor; a day count compiles to a fixed date, shown in the compiled line. ' +
          'Once Advanced is edited by hand the conditions are set aside.',
      },
    },
  },
  args: propsFor(TWO_CONDITIONS),
} satisfies Meta<typeof FilterBuilder>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two conditions, the join picker, and the compiled line with the fixed date. */
export const TwoConditions: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('export-filter-compiled')).toHaveTextContent(
      'search=status eq "ACTIVE" and created lt "2026-08-27T00:00:00.000Z"',
    );
    await expect(canvas.getByRole('combobox', { name: 'Combine conditions' })).toHaveValue('and');
  },
};

/** No conditions: the whole list is exported. */
export const Empty: Story = {
  args: propsFor({ join: 'and', conditions: [] }),
};

/** A contains under three characters: the row says why, and it is not sent. */
export const ValidationError: Story = {
  args: propsFor({
    join: 'and',
    conditions: [
      { id: 'a', path: 'status', op: 'eq', value: 'ACTIVE' },
      { id: 'b', path: 'profile.email', op: 'co', value: 'ex' },
    ],
  }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Contains needs 3 or more characters.')).toBeVisible();
    await expect(canvas.getByTestId('export-filter-compiled')).toHaveTextContent(
      'search=status eq "ACTIVE"',
    );
  },
};

/** Okta's 400 for the expression, with its causes, under the filter. */
export const OktaRejected: Story = {
  args: {
    ...propsFor({ join: 'and', conditions: [] }),
    mode: 'raw',
    rawText: 'lastLogin lt "2026-08-27T00:00:00.000Z"',
    rejection: {
      summary: 'Invalid search criteria.',
      causes: ['Invalid search criteria. lastLogin is not a searchable property.'],
    },
    advancedOpen: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('export-filter-rejection')).toHaveTextContent(
      'Okta rejected this filter: Invalid search criteria.',
    );
    await expect(
      canvas.getByText('Invalid search criteria. lastLogin is not a searchable property.'),
    ).toBeVisible();
  },
};

/** A preset whose text the conditions cannot show opens in Advanced, with the reason. */
export const PresetInAdvanced: Story = {
  args: {
    ...propsFor({ join: 'and', conditions: [] }),
    mode: 'raw',
    rawText: '(status eq "ACTIVE" or status eq "STAGED") and profile.department eq "Sales"',
    refusal: 'syntax',
    advancedOpen: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText(/This preset's filter cannot be shown as conditions/),
    ).toBeVisible();
    await expect(canvas.getByRole('textbox', { name: 'Okta search expression' })).toHaveValue(
      '(status eq "ACTIVE" or status eq "STAGED") and profile.department eq "Sales"',
    );
  },
};

/** The org's custom attributes could not be read: the list says so. */
export const SchemaUnreadable: Story = {
  args: { profile: { status: 'unreadable' } },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(
        'Custom attributes are not listed: the profile schema could not be read.',
      ),
    ).toBeVisible();
  },
};

/** Driven by real state: Advanced opens and the hand-typed text takes over. */
export const AdvancedOpened: Story = {
  render: (args) => {
    const Harness = () => {
      const [open, setOpen] = useState(false);
      const [raw, setRaw] = useState<string | null>(null);
      return (
        <FilterBuilder
          {...args}
          advancedOpen={open}
          onAdvancedOpenChange={setOpen}
          mode={raw === null ? 'builder' : 'raw'}
          rawText={raw ?? ''}
          onRawText={setRaw}
          onRestoreConditions={() => setRaw(null)}
        />
      );
    };
    return <Harness />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: /^Advanced/ }));
    const box = canvas.getByRole('textbox', { name: 'Okta search expression' });
    await userEvent.clear(box);
    await userEvent.type(box, 'profile.title sw "VP"');
    await expect(canvas.getByText(/edited by hand/)).toBeVisible();
    await expect(canvas.getByTestId('export-filter-compiled')).toHaveTextContent(
      'search=profile.title sw "VP"',
    );
  },
};

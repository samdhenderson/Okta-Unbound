import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import ValueChip from './ValueChip';

/** The rule builder's inline value token. */
const meta = {
  title: 'Components/Design system/ValueChip',
  component: ValueChip,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The inline value token in a rule builder sentence row. A real button that opens a ' +
          '`Popover`: pass `expanded`, `hasPopup` and `controls` for the popup ARIA and a `ref` ' +
          'for the popover’s `returnFocusTo`.\n\n' +
          '`attribute` is a mono chip on `neutral-100` that keeps a non-`user.` source prefix; ' +
          '`step` is a white chip with a leading ▸ that tucks under the chip before it; `empty` ' +
          'is a dashed `primary-text` slot; `raw` is a dashed mono chip for a fragment kept as ' +
          'written. `tone="warning"` repaints an attribute the schema does not have. The label ' +
          'is untrusted tenant text: rendered as text, never truncated, wrapped when too long, ' +
          'with a `title` past 32 characters.',
      },
    },
  },
  argTypes: {
    variant: { description: '`attribute`, `step`, `empty` or `raw`.' },
    label: { description: 'The visible text. Untrusted; rendered as text, never truncated.' },
    tone: {
      description: '`warning` for an unknown attribute. Omit for the variant’s own surface.',
    },
    onClick: { description: 'Open the chip’s popover.' },
    expanded: { description: 'Whether the popover is open — `aria-expanded`.' },
    hasPopup: { description: 'Kind of popup — `aria-haspopup`. `Popover` is a `dialog`.' },
    controls: { description: 'The popover’s DOM id — `aria-controls`. Only while open.' },
    ariaLabel: { description: 'Overrides the accessible name; must contain the visible label.' },
    title: { description: 'Native tooltip. Defaults to the label when it is long.' },
    ref: { description: 'Ref to the button — the popover’s `returnFocusTo`.' },
  },
  args: {
    variant: 'attribute',
    label: 'user.department',
    onClick: fn(),
    hasPopup: 'dialog',
    expanded: false,
  },
} satisfies Meta<typeof ValueChip>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An attribute: mono, on `neutral-100`. */
export const Attribute: Story = {};

/** A non-`user.` source keeps its prefix. */
export const AppUserAttribute: Story = { args: { label: 'appuser.roles' } };

/** An attribute the org’s schema does not have. */
export const UnknownAttribute: Story = { args: { label: 'user.costCentre', tone: 'warning' } };

/** A function step, tucked under the attribute before it. */
export const StepAfterAttribute: Story = {
  render: (args) => (
    <span className="flex flex-wrap items-center gap-1.5">
      <ValueChip {...args} variant="attribute" label="user.email" />
      <ValueChip {...args} variant="step" label="part after “@”" />
      <ValueChip {...args} variant="step" label="lower case" />
    </span>
  ),
};

/** An empty slot, asking for the value. */
export const Empty: Story = { args: { variant: 'empty', label: 'Choose an attribute' } };

/** A fragment the Visual view cannot show, kept as written. */
export const Raw: Story = {
  args: {
    variant: 'raw',
    label: 'Time.now("America/Chicago") > user.lastLogin',
    title: 'Kept as written. Click to edit in Text',
  },
};

/** A long attribute name wraps inside a narrow row instead of truncating, and carries a title. */
export const LongAttributeWraps: Story = {
  args: { label: 'appuser.extensionAttribute_customerSuccessRegionalOwnershipCode' },
  render: (args) => (
    <div className="w-48 rounded-md border border-neutral-200 bg-white p-2">
      <ValueChip {...args} />
    </div>
  ),
};

/** Open: `aria-expanded` set while its popover shows. */
export const Expanded: Story = { args: { expanded: true } };

import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import SuggestionList from './SuggestionList';
import type { Suggestion } from '../../../../shared/rules/builder/suggest';

const LIST_ID = 'story-suggestions';

const attributeItems: Suggestion[] = [
  {
    id: 'attribute:department',
    kind: 'attribute',
    label: 'department',
    detail: 'string',
    title: 'Department',
    insertText: 'department',
  },
  {
    id: 'attribute:deskLocation',
    kind: 'attribute',
    label: 'deskLocation',
    detail: 'string',
    title: 'Desk location',
    insertText: 'deskLocation',
  },
  { id: 'attribute:devices', kind: 'attribute', label: 'devices', insertText: 'devices' },
];

const functionItems: Suggestion[] = [
  {
    id: 'function:String.toLowerCase',
    kind: 'function',
    label: 'lowercased',
    detail: 'String.toLowerCase',
    insertText: 'String.toLowerCase()',
    caretOffset: 19,
  },
  {
    id: 'function:String.toUpperCase',
    kind: 'function',
    label: 'uppercased',
    detail: 'String.toUpperCase',
    insertText: 'String.toUpperCase()',
    caretOffset: 19,
  },
  {
    id: 'function:String.append',
    kind: 'function',
    label: 'String.append',
    insertText: 'String.append()',
    caretOffset: 14,
  },
];

/** The condition editor's completion listbox, shown on its own. */
const meta = {
  title: 'Components/App screens/Rules/Builder/SuggestionList',
  component: SuggestionList,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'The listbox beneath the rule builder’s condition editor. It offers profile attributes ' +
          'after `user.` — name, Okta title, and type when the org schema has loaded — and dialect ' +
          'functions on a bare identifier, labelled in plain English over their Okta name.\n\n' +
          'Rows are never focused: the editor points at the active one with ' +
          '`aria-activedescendant`, so the caret stays where the reader is typing. The list ' +
          'renders in flow, not as an overlay; a polite status line says how many rows it offers.',
      },
    },
  },
  decorators: [
    (Story) => (
      <div className="w-[360px]">
        <Story />
      </div>
    ),
  ],
  args: {
    id: LIST_ID,
    expanded: true,
    items: attributeItems,
    activeIndex: -1,
    optionId: (index: number) => `${LIST_ID}-${index}`,
    accept: fn(),
  },
  argTypes: {
    id: { description: 'The listbox `id`, which the field’s `aria-controls` names.' },
    expanded: { description: 'Whether the list is showing. The status line stays mounted.' },
    items: { description: 'The suggestions to offer.' },
    activeIndex: { description: 'Index of the active row; `-1` when none is.' },
    optionId: { description: 'The `id` of the row at an index.' },
    accept: { description: 'Accept the row at an index.' },
  },
} satisfies Meta<typeof SuggestionList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Attributes after `user.de`: the third row has no schema type, so it states none. */
export const Attributes: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const listbox = canvas.getByRole('listbox', { name: 'Suggestions' });
    const options = within(listbox).getAllByRole('option');
    await expect(options).toHaveLength(3);
    await expect(options[0]).toHaveAttribute('aria-selected', 'false');
    await expect(canvas.getByRole('status')).toHaveTextContent('3 suggestions offered');

    await userEvent.pointer({ keys: '[MouseLeft>]', target: options[1] });
    await expect(args.accept).toHaveBeenCalledWith(1);
  },
};

/** One row active, pointed at by the field rather than focused. */
export const ActiveRow: Story = {
  args: { activeIndex: 1 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const active = canvas.getByRole('option', { selected: true });
    await expect(active).toHaveAttribute('id', `${LIST_ID}-1`);
    await expect(active).toHaveTextContent('deskLocation');
  },
};

/** Functions: plain-English label over the Okta name; an unlabelled function shows its name. */
export const Functions: Story = {
  args: { items: functionItems, activeIndex: 0 },
};

/** Collapsed: the listbox is hidden and the status line is empty. */
export const Collapsed: Story = {
  args: { expanded: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('listbox')).not.toBeInTheDocument();
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement();
  },
};

import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import ChoiceCard from './ChoiceCard';

/** One option in a small set of mutually exclusive choices. */
const meta = {
  title: 'Components/Design system/ChoiceCard',
  component: ChoiceCard,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'One option in a small set of mutually exclusive choices, drawn as a card with a ' +
          'radio dot, a label and an optional description. The selected card takes the ' +
          'primary wash and a filled dot, and reports its state through `aria-pressed`.\n\n' +
          'The caller owns the set: it lays the cards out, keeps exactly one selected and ' +
          'moves the selection in `onSelect`.',
      },
    },
  },
  argTypes: {
    label: { description: 'The name of the choice.' },
    description: {
      description: 'One truncating line under the label, such as an example of the choice.',
    },
    selected: { description: 'Whether this card is the chosen one in its set.' },
    onSelect: { description: 'Called when the card is pressed.' },
  },
  args: {
    label: 'Email',
    description: 'jane.doe@example.com',
    selected: false,
    onSelect: fn(),
  },
  decorators: [
    (Story) => (
      <div className="w-[200px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ChoiceCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The resting card: an empty dot, and a press that asks to be selected. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const card = canvas.getByRole('button', { name: /Email/ });
    await expect(card).toHaveAttribute('aria-pressed', 'false');

    await userEvent.click(card);
    await expect(args.onSelect).toHaveBeenCalledTimes(1);
  },
};

/** The chosen card: primary wash, filled dot. */
export const Selected: Story = {
  args: { selected: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: /Email/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  },
};

/** A label alone, for a choice that needs no example. */
export const WithoutDescription: Story = {
  args: { label: 'Username', description: undefined },
};

/** A description wider than the card truncates on one line. */
export const LongDescription: Story = {
  args: { label: 'Name and email', description: 'Jane Doe <jane.doe@example.com>' },
};

const OPTIONS = [
  { id: 'name', label: 'Full name', description: 'Jane Doe' },
  { id: 'email', label: 'Email', description: 'jane.doe@example.com' },
  { id: 'login', label: 'Username', description: 'Okta login' },
];

const ChoiceSet = () => {
  const [chosen, setChosen] = useState('email');
  return (
    <div className="grid grid-cols-2 gap-2">
      {OPTIONS.map((option) => (
        <ChoiceCard
          key={option.id}
          label={option.label}
          description={option.description}
          selected={option.id === chosen}
          onSelect={() => setChosen(option.id)}
        />
      ))}
    </div>
  );
};

/** A set the caller owns: pressing one card moves the selection off the other. */
export const InASet: Story = {
  decorators: [
    (Story) => (
      <div className="w-[360px]">
        <Story />
      </div>
    ),
  ],
  render: () => <ChoiceSet />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const email = canvas.getByRole('button', { name: /Email/ });
    const fullName = canvas.getByRole('button', { name: /Full name/ });
    await expect(email).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(fullName);
    await expect(fullName).toHaveAttribute('aria-pressed', 'true');
    await expect(email).toHaveAttribute('aria-pressed', 'false');
  },
};

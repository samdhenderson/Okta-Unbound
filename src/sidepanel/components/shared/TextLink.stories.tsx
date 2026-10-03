import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import TextLink from './TextLink';

/** The chromeless inline text control — a phrase in a line of text that acts. */
const meta = {
  title: 'Shared/TextLink',
  component: TextLink,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'A real `<button>` that reads as a phrase: no box, no padding, no minimum height, so ' +
          'it fits inside a 20px line without moving it.\n\n' +
          'Four tones (`neutral` for a path segment, `muted` for metadata that acts, `primary` ' +
          'for an offer, `danger` for the one fix to a fault), three sizes (`sm` 12px, `md` 14px, ' +
          '`lg` 16px) and three weights. Reach for `Button variant="link"` instead when the ' +
          'control sits in a row of buttons and must match their height.',
      },
    },
  },
  argTypes: {
    children: { description: 'Visible content; its text is the accessible name.' },
    onClick: { description: 'Activation handler.' },
    tone: { description: 'Ink. Defaults to `primary`.' },
    size: { description: 'Type size. Defaults to `md`.' },
    weight: { description: 'Font weight. Defaults to `medium`.' },
    title: { description: 'Native tooltip.' },
    ariaLabel: {
      description: 'Overrides the accessible name; must contain the visible text.',
    },
    className: { description: 'Layout classes only (gap, height, padding, truncation).' },
  },
  args: { children: 'Groups', onClick: fn() },
} satisfies Meta<typeof TextLink>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The default `primary` tone. */
export const Default: Story = {};

/** Every tone, side by side. */
export const Tones: Story = {
  render: (args) => (
    <div className="flex items-center gap-4">
      <TextLink {...args} tone="neutral" weight="regular">
        Groups
      </TextLink>
      <TextLink {...args} tone="muted">
        00gFAKEeng00001
      </TextLink>
      <TextLink {...args} tone="primary">
        Show here
      </TextLink>
      <TextLink {...args} tone="danger" size="sm" weight="semibold">
        Sign in
      </TextLink>
    </div>
  ),
};

import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import VisibilityToggle from './VisibilityToggle';

/** The module page's controls: show private and internal members, expand or collapse every entry. */
const meta = {
  title: 'Components/Docs site/Internals/VisibilityToggle',
  component: VisibilityToggle,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Controlled. Expand all and Collapse all appear together, and only when the page passes both handlers. `note` says what the toggle would reveal; without it the line reads "This module has none."',
      },
    },
  },
  args: {
    checked: false,
    note: '2 file-local declarations on this page',
    onChange: fn(),
    onExpandAll: fn(),
    onCollapseAll: fn(),
  },
  argTypes: {
    checked: { description: 'Whether private and internal members show.' },
    onExpandAll: { description: 'Absent when no entry on the page has detail to expand.' },
  },
} satisfies Meta<typeof VisibilityToggle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Unchecked: Story = {};

export const Checked: Story = { args: { checked: true } };

export const NothingToReveal: Story = { args: { note: undefined } };

export const NoExpandButtons: Story = {
  args: { onExpandAll: undefined, onCollapseAll: undefined },
};

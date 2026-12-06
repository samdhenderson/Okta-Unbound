import type { Meta, StoryObj } from '@storybook/react-vite';
import KindBadge, { VisibilityBadge } from './KindBadge';

/** The kind and visibility marks beside an Internals name. */
const meta = {
  title: 'Components/Docs site/Internals/KindBadge',
  component: KindBadge,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'An export carries only its kind. An `internal` or `private` entry gets a dashed visibility mark before the kind. `VisibilityBadge` is the mark on its own, used by member rows.',
      },
    },
  },
  argTypes: {
    kind: { description: 'What the declaration is.' },
    visibility: { description: 'Exports carry no visibility mark.' },
  },
} satisfies Meta<typeof KindBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Exported: Story = { args: { kind: 'function' } };

export const Internal: Story = { args: { kind: 'constant', visibility: 'internal' } };

export const PrivateMember: Story = { args: { kind: 'variable', visibility: 'private' } };

export const VisibilityOnly: Story = {
  args: { kind: 'class' },
  render: () => (
    <span className="flex gap-2">
      <VisibilityBadge visibility="internal" />
      <VisibilityBadge visibility="private" />
      <VisibilityBadge visibility="export" />
    </span>
  ),
};

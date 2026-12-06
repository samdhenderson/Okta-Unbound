import type { Meta, StoryObj } from '@storybook/react-vite';
import MemberFactList from './MemberFactList';

/** A titled label/value list inside a member row's disclosure. */
const meta = {
  title: 'Components/App screens/Members/MemberFactList',
  component: MemberFactList,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          "The Profile and Lifecycle blocks of a member row's disclosure. It renders exactly " +
          'the rows it is given — the caller decides which facts earn a row — and renders ' +
          'nothing at all for an empty list rather than a heading over no rows.',
      },
    },
  },
  argTypes: {
    title: { description: 'The block heading, e.g. Profile or Lifecycle.' },
    facts: { description: 'The rows, in display order. Empty renders nothing.' },
  },
  args: {
    title: 'Lifecycle',
    facts: [
      { key: 'created', label: 'Created', value: 'Mar 4, 2024' },
      { key: 'activated', label: 'Activated', value: 'Mar 5, 2024' },
      { key: 'lastLogin', label: 'Last Login', value: 'Never' },
    ],
  },
} satisfies Meta<typeof MemberFactList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Lifecycle dates, plain text. */
export const Lifecycle: Story = {};

/** Profile attributes, monospace values as they appear in Okta. */
export const Profile: Story = {
  args: {
    title: 'Profile',
    facts: [
      { key: 'department', label: 'Department', value: 'Engineering', mono: true },
      { key: 'title', label: 'Title', value: 'Developer', mono: true },
    ],
  },
};

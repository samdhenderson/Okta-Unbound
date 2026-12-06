import type { Meta, StoryObj } from '@storybook/react-vite';
import Prose from './Prose';
import { moduleFixture } from './internalsFixture';

/** Markdown from a doc comment, set in the Internals pages' type and with their links. */
const meta = {
  title: 'Components/Docs site/Internals/Prose',
  component: Prose,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Links arrive already resolved by the generator. `size` picks the type scale; `inline` drops the paragraph box for a table cell or a row. An empty string renders nothing.',
      },
    },
  },
  argTypes: {
    size: { control: 'inline-radio', options: ['sm', 'md', 'lg'] },
    inline: { description: 'One line inside a table cell or a row.' },
  },
} satisfies Meta<typeof Prose>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Description: Story = { args: { children: moduleFixture.description, size: 'lg' } };

export const BulletedRemarks: Story = { args: { children: moduleFixture.remarks } };

export const Inline: Story = {
  args: {
    inline: true,
    size: 'sm',
    children: 'Floors a pinned page header’s scope, see [useRulesData](#e-useRulesData).',
  },
};

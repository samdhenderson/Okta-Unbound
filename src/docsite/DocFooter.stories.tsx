import type { Meta, StoryObj } from '@storybook/react-vite';
import DocFooter from './DocFooter';

/** Previous and next page links at the end of a generated docs page. */
const meta = {
  title: 'Components/Docs site/DocFooter',
  component: DocFooter,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The next page is a card and the previous page a small link, as in the guide’s continue card. Either side may be absent, and with neither the footer renders nothing.',
      },
    },
  },
  argTypes: {
    prev: { description: 'The page before this one in the sidebar.' },
    next: { description: 'The page after this one in the sidebar.' },
  },
} satisfies Meta<typeof DocFooter>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Both: Story = {
  args: {
    prev: { id: 'documentation-architecture', title: 'Architecture' },
    next: { id: 'documentation-state-management', title: 'State management' },
  },
};

export const FirstPage: Story = {
  args: { next: { id: 'documentation-claims', title: 'Claims' } },
};

export const LastPage: Story = {
  args: { prev: { id: 'documentation-features', title: 'Feature register' } },
};

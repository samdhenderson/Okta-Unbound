import type { Meta, StoryObj } from '@storybook/react-vite';
import PipelineDiagram from './PipelineDiagram';

/**
 * The request path from the side panel to Okta, one linked card per stage. Each stage links to the
 * doc that owns it, and to its Internals page when one is passed.
 */
const meta = {
  title: 'Components/Docs site/PipelineDiagram',
  component: PipelineDiagram,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Four stages in a row when the container is wide and a stack when it is narrow. The stages are a list of links, so a screen reader reads each one by name. The Okta stage links nowhere.',
      },
    },
  },
  argTypes: {
    internals: {
      description:
        'Internals page ids (without `--docs`) for the side panel, background and content script stages.',
    },
  },
} satisfies Meta<typeof PipelineDiagram>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DocsOnly: Story = {};

export const WithInternals: Story = {
  args: {
    internals: {
      sidePanel: 'internals-hooks',
      background: 'internals-background',
      content: 'internals-content',
    },
  },
};

import type { Meta, StoryObj } from '@storybook/react-vite';
import DocGroups from './DocGroups';
import { siteMapFixture } from './siteMapFixture';

/** Every group of the site map, with each page linked beside what it is for. */
const meta = {
  title: 'Components/Docs site/DocGroups',
  component: DocGroups,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    // heading-order disabled: the groups are page-fragment headings (`h3`) under the `h2` the
    // hosting page supplies, and a story has no ancestor `h2`.
    a11y: { config: { rules: [{ id: 'heading-order', enabled: false }] } },
    docs: {
      description: {
        component:
          'Rendered from `.storybook/generated/site-map.json`. A group whose pages carry a status (the decision records) starts folded and badges each record.',
      },
    },
  },
  argTypes: {
    map: { description: 'The generated site map.' },
  },
} satisfies Meta<typeof DocGroups>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { map: siteMapFixture } };

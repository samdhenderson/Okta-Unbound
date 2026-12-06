import type { Meta, StoryObj } from '@storybook/react-vite';
import DocGroupOverview from './DocGroupOverview';
import { siteMapFixture } from './siteMapFixture';

/** The body of a folder's overview page. */
const meta = {
  title: 'Components/Docs site/DocGroupOverview',
  component: DocGroupOverview,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'A group with `overview: true` in `docs/site.manifest.json` gets a generated page: a `DocHeader` with the group title and summary, then this list.',
      },
    },
  },
  argTypes: {
    pages: { description: "The group's pages, from the generated site map." },
  },
} satisfies Meta<typeof DocGroupOverview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { pages: siteMapFixture.groups[0].pages } };

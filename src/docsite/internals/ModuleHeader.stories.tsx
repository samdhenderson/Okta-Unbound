import type { Meta, StoryObj } from '@storybook/react-vite';
import ModuleHeader from './ModuleHeader';
import { moduleFixture } from './internalsFixture';

/** The top of a module page: breadcrumb, name, source path, description, remarks, and the facts list. */
const meta = {
  title: 'Components/Docs site/Internals/ModuleHeader',
  component: ModuleHeader,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The facts list reads "Explained in" when the file’s header names a doc and "Part of" when the page falls back to its folder’s doc. A module with no importers or imports says so.',
      },
    },
  },
  argTypes: {
    data: { description: 'The module page data; the header reads everything above the entries.' },
  },
} satisfies Meta<typeof ModuleHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { data: moduleFixture } };

export const ExplainedByHeader: Story = {
  args: {
    data: {
      ...moduleFixture,
      explainedIn: {
        source: 'header',
        docs: [
          {
            label: 'State management',
            section: 'Hooks',
            href: '?path=/docs/documentation-state-management--docs',
            path: 'docs/state-management.md',
          },
        ],
      },
    },
  },
};

export const DataShapes: Story = {
  args: {
    data: {
      ...moduleFixture,
      dataShapes: true,
      remarks: undefined,
      usedBy: [],
      dependsOn: [],
    },
  },
};

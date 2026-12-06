import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import ModulePage from './ModulePage';
import { moduleFixture } from './internalsFixture';
import type { ModuleData } from './types';

/** One source module's Internals page: header, toggle, At a glance, then entries grouped by kind. */
const meta = {
  title: 'Components/Docs site/Internals/ModulePage',
  component: ModulePage,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Rendered from the generator’s JSON. File-local and `@internal` declarations are hidden until "Show private and internal members" is checked; the choice is kept in localStorage across pages.',
      },
    },
  },
  argTypes: {
    data: { description: 'Everything the page shows, from the generator.' },
  },
} satisfies Meta<typeof ModulePage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { data: moduleFixture } };

const bare: ModuleData = {
  ...moduleFixture,
  remarks: undefined,
  seeAlso: undefined,
  usedBy: [],
  dependsOn: [],
  prev: undefined,
  next: undefined,
};

export const NoRelations: Story = { args: { data: bare } };

export const ExpandAll: Story = {
  args: { data: moduleFixture },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByText('Parameters')).not.toBeInTheDocument();

    await userEvent.click(canvas.getByRole('button', { name: 'Expand all' }));
    expect((await canvas.findAllByText('Parameters')).length).toBeGreaterThan(0);

    await userEvent.click(canvas.getByRole('button', { name: 'Collapse all' }));
    expect(canvas.queryByText('Parameters')).not.toBeInTheDocument();
  },
};

export const ShowInternal: Story = {
  args: { data: moduleFixture },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('checkbox', { name: /Show private and internal members/ });
    try {
      expect(canvas.queryByRole('heading', { name: 'isoFetchedAt' })).not.toBeInTheDocument();

      await userEvent.click(toggle);
      expect(await canvas.findByRole('heading', { name: 'isoFetchedAt' })).toBeInTheDocument();
    } finally {
      window.localStorage.setItem('unbound-docs:show-internal', '0');
      window.dispatchEvent(new window.Event('unbound-docs:show-internal'));
    }
  },
};

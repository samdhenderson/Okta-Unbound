import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import RefList from './RefList';
import { moduleFixture } from './internalsFixture';

/** The "Used by" and "Depends on" chips on a module page. */
const meta = {
  title: 'Components/Docs site/Internals/RefList',
  component: RefList,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'A reference with a page is a link; one without is plain text. Every item past the eighth waits behind "Show all".',
      },
    },
  },
  argTypes: {
    refs: { description: 'The modules to list.' },
  },
} satisfies Meta<typeof RefList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Few: Story = { args: { refs: moduleFixture.usedBy ?? [] } };

export const Folds: Story = {
  args: { refs: moduleFixture.dependsOn ?? [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const total = moduleFixture.dependsOn?.length ?? 0;
    const lastLabel = moduleFixture.dependsOn?.[total - 1]?.label ?? '';
    expect(canvas.queryByText(lastLabel)).not.toBeInTheDocument();

    await userEvent.click(canvas.getByRole('button', { name: `Show all ${total}` }));
    expect(canvas.getByText(lastLabel)).toBeInTheDocument();

    await userEvent.click(canvas.getByRole('button', { name: 'Show fewer' }));
    expect(canvas.queryByText(lastLabel)).not.toBeInTheDocument();
  },
};

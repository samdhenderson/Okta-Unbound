import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import AppActionBar from './AppActionBar';

/** The app detail rung's action-bar wrapper. */
const meta = {
  title: 'Components/App screens/Apps/Detail/AppActionBar',
  component: AppActionBar,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The one place the app rung declares page verbs. Today it declares none — every ' +
          'candidate fails a question in `docs/action-bars.md`, enumerated in the module doc — ' +
          'and an empty strip is not drawn, so the rung carries no band of padding above ' +
          'nothing.',
      },
    },
  },
  args: { appLabel: 'Acme CRM' },
} satisfies Meta<typeof AppActionBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No verbs, no strip. */
export const NoVerbs: Story = {
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-testid="app-action-bar"]')).toBeNull();
  },
};

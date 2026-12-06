import type { Meta, StoryObj } from '@storybook/react-vite';
import ActivityBar from './ActivityBar';
import { inSidePanelFrame } from '../../../.storybook/decorators';

/**
 * Container that wires `useActivityBar` (scheduler + progress context state) to
 * the pure `ActivityBarView`. Renders idle here since the global decorator
 * provides empty Scheduler/Progress context with no in-flight activity.
 */
const meta = {
  title: 'Components/App screens/Sidepanel/Operations/ActivityBar',
  component: ActivityBar,
  tags: ['autodocs'],
  // The bar is `position: fixed` to the panel bottom; frame it so it renders in
  // view here and in autodocs instead of escaping to the bottom of a blank page.
  decorators: [inSidePanelFrame],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Container for the unified activity bar. Wires `useActivityBar` — the merge of ' +
          'scheduler state, operation progress and the single Cancel path — to the pure ' +
          '`ActivityBarView`.',
      },
    },
  },
} satisfies Meta<typeof ActivityBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Idle state derived from the default (empty) Scheduler/Progress context. */
export const Default: Story = {};

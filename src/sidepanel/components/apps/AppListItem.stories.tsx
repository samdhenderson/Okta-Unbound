import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import SelectModeScope from '../shared/SelectModeScope';
import AppListItem from './AppListItem';
import type { OktaAppListItem } from '../../../shared/schemas/okta';

const salesforce = {
  id: '0oaFAKE0001',
  name: 'salesforce',
  label: 'Salesforce',
  status: 'ACTIVE',
  signOnMode: 'SAML_2_0',
  created: '2026-01-15T09:00:00.000Z',
  lastUpdated: '2026-06-02T11:30:00.000Z',
} as OktaAppListItem;

/** One application as a list row: a click opens its detail rung. */
const meta = {
  title: 'Components/App screens/Apps/AppListItem',
  component: AppListItem,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The display label, its status and sign-on mode in the words the rung header uses, ' +
          'the app key and the created date. The row has one action — it opens the app — and ' +
          'nothing expands in place. In Select mode a tap ticks it instead.',
      },
    },
  },
  argTypes: {
    app: { description: 'The app to render.' },
    selected: {
      description:
        "Whether this app is in the selection basket; a ticked row paints ListRow's selected state.",
    },
    onToggleSelect: {
      description: 'Tick or untick this app. Omitted ⇒ no mark renders at all.',
    },
    onOpenDetail: { description: "Open the app's detail rung — the row's one action." },
  },
  args: { app: salesforce, onOpenDetail: fn() },
} satisfies Meta<typeof AppListItem>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An active SAML app: words, not codes, and no chevron. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Active')).toBeInTheDocument();
    await expect(canvas.getByText('SAML 2.0')).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: 'Expand Salesforce' })).toBeNull();
  },
};

/** An inactive app — neutral status badge. */
export const Inactive: Story = {
  args: {
    app: {
      id: '0oaFAKE0002',
      name: 'workday',
      label: 'Workday HR',
      status: 'INACTIVE',
      signOnMode: 'SAML_2_0',
      created: '2026-03-01T09:00:00.000Z',
    } as OktaAppListItem,
  },
};

/** A lenient row where Okta returned only the id: the label falls back, no status is printed. */
export const MinimalFields: Story = {
  args: { app: { id: '0oaFAKE0009' } as OktaAppListItem },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByText('UNKNOWN')).toBeNull();
  },
};

/** A click on the row opens the app's detail rung. */
export const OpensDetail: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'View app details' }));
    await expect(args.onOpenDetail).toHaveBeenCalledWith(salesforce);
  },
};

/** Enter on the focused row opens it too: the overlay is a real button. */
export const KeyboardOpens: Story = {
  play: async ({ canvas, args }) => {
    canvas.getByRole('button', { name: 'View app details' }).focus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onOpenDetail).toHaveBeenCalledWith(salesforce);
  },
};

/**
 * In Select mode a tap ticks the row rather than opening the app. The name says
 * which app (`Select Salesforce`).
 */
export const Selectable: Story = {
  decorators: [
    (Story) => (
      <SelectModeScope mode={{ active: true, exit: () => undefined }}>
        <Story />
      </SelectModeScope>
    ),
  ],
  args: { onToggleSelect: fn() },
  play: async ({ args, canvas }) => {
    const box = canvas.getByRole('checkbox', { name: 'Select Salesforce' });
    await expect(box).not.toBeChecked();
    await userEvent.click(box);
    await expect(args.onToggleSelect).toHaveBeenCalledWith(salesforce.id);
    await expect(args.onOpenDetail).not.toHaveBeenCalled();
  },
};

/**
 * Ticked, at rest. The selection mark stays drawn outside Select mode — or a
 * pick would vanish while scrolling — and the card takes `ListRow`'s `selected`
 * state.
 */
export const Selected: Story = {
  args: { onToggleSelect: fn(), selected: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('checkbox', { name: 'Select Salesforce' })).toBeChecked();
  },
};

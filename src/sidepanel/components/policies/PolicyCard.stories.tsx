import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import SelectModeScope from '../shared/SelectModeScope';
import PolicyCard from './PolicyCard';
import type { OktaPolicyListItem } from '../../../shared/schemas/okta';

/** An obviously-fake app authentication policy. */
const samplePolicy = {
  id: 'rstFAKE000000000001',
  name: 'Any two factors',
  status: 'ACTIVE',
  type: 'ACCESS_POLICY',
  priority: 1,
  description: 'Requires two factors for high-risk applications',
  system: false,
} as OktaPolicyListItem;

/**
 * One app authentication policy as a list row; a click opens the policy's rung.
 */
const meta = {
  title: 'Components/App screens/Policies/PolicyCard',
  component: PolicyCard,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'The policy name, its status (Active or Inactive), evaluation priority, a `System` ' +
          'badge for Okta-managed policies and the description. The row has one action: a ' +
          "click opens the policy's rung, where its rules are read. Nothing expands " +
          'in place, and the card renders no mutation affordance at all.',
      },
    },
  },
  argTypes: {
    policy: { description: 'The validated policy to display.' },
    onOpen: { description: "Open the policy's rung, called with its id." },
    selected: {
      description:
        "Whether this policy is in the selection basket; a ticked card paints ListRow's selected state.",
    },
    onToggleSelect: {
      description: 'Tick or untick this policy. Omitted ⇒ no checkbox renders at all.',
    },
  },
  args: {
    policy: samplePolicy,
    onOpen: fn(),
  },
} satisfies Meta<typeof PolicyCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** At rest — a row, with no disclosure and no chevron. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Active')).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: /Show rules/ })).not.toBeInTheDocument();
  },
};

/** An Okta-managed catch-all policy: `System` badge, no description. */
export const SystemPolicy: Story = {
  args: {
    policy: {
      id: 'rstFAKE000000000003',
      name: 'Default Policy',
      status: 'ACTIVE',
      type: 'ACCESS_POLICY',
      priority: 99,
      system: true,
    } as OktaPolicyListItem,
  },
};

/** A deactivated policy — neutral status pill, in the panel's word. */
export const Inactive: Story = {
  args: {
    policy: {
      ...samplePolicy,
      id: 'rstFAKE000000000002',
      status: 'INACTIVE',
    } as OktaPolicyListItem,
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('Inactive')).toBeInTheDocument();
  },
};

/** A status Okta did not report is withheld, never printed as a code. */
export const StatusNotReported: Story = {
  args: { policy: { ...samplePolicy, status: undefined } as OktaPolicyListItem },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText('UNKNOWN')).not.toBeInTheDocument();
    await expect(canvas.queryByText('Active')).not.toBeInTheDocument();
  },
};

/** A click anywhere on the row opens the policy's rung. */
export const ClickOpens: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Open policy' }));
    await expect(args.onOpen).toHaveBeenCalledWith(samplePolicy.id);
  },
};

/** Enter on the focused row opens it too: the overlay is a real button. */
export const KeyboardOpens: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    canvas.getByRole('button', { name: 'Open policy' }).focus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onOpen).toHaveBeenCalledWith(samplePolicy.id);
  },
};

/**
 * Two policies sharing a display name, different ids: each row opens its own
 * policy, and its description names which one it is.
 */
export const DuplicateNamesStayDistinguishable: Story = {
  render: (args) => (
    <div className="space-y-2">
      <PolicyCard {...args} policy={{ ...samplePolicy, id: 'rstFAKE000000000001' }} />
      <PolicyCard {...args} policy={{ ...samplePolicy, id: 'rstFAKE000000000004' }} />
    </div>
  ),
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = canvas.getAllByRole('button', { name: 'Open policy' });
    await expect(rows).toHaveLength(2);
    await expect(rows[0]).toHaveAccessibleDescription('Any two factors');
    await userEvent.click(rows[1]);
    await expect(args.onOpen).toHaveBeenCalledWith('rstFAKE000000000004');
  },
};

/**
 * The checkbox needs the same `relative z-10` escape hatch as the trailing
 * `IconButton`, since the header is already a `StretchedButton` overlay —
 * without it the checkbox would sit under the overlay and be unclickable.
 */
export const Selectable: Story = {
  // Rows are ticked in their list's Select mode; this pins that mode on.
  decorators: [
    (Story) => (
      <SelectModeScope mode={{ active: true, exit: () => undefined }}>
        <Story />
      </SelectModeScope>
    ),
  ],
  args: { onToggleSelect: fn() },
  play: async ({ args, canvas }) => {
    const box = canvas.getByRole('checkbox', { name: 'Select Any two factors' });
    await expect(box).not.toBeChecked();

    await userEvent.click(box);
    await expect(args.onToggleSelect).toHaveBeenCalledWith(samplePolicy.id);
  },
};

/**
 * Ticked, at rest. The selection mark stays drawn outside Select mode — or a
 * pick would vanish while scrolling — and the card
 * takes `ListRow`'s `selected` state.
 */
export const Selected: Story = {
  args: { onToggleSelect: fn(), selected: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('checkbox', { name: 'Select Any two factors' })).toBeChecked();
  },
};

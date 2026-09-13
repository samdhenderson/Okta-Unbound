import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import PolicyCard from './PolicyCard';
import { resetEntityCache } from '../../cache/entityCache';
import type { OktaPolicyListItem, OktaPolicyRule } from '../../../shared/schemas/okta';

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

/** Rules returned when the card is expanded. */
const sampleRules = [
  { id: '0prFAKE000000000001', name: 'Trusted device, no prompt', status: 'ACTIVE', priority: 1 },
  {
    id: '0prFAKE000000000002',
    name: 'Catch-all Rule',
    status: 'ACTIVE',
    priority: 2,
    system: true,
  },
] as OktaPolicyRule[];

/**
 * Expandable, strictly read-only card for a single app authentication policy.
 */
const meta = {
  title: 'Policies/PolicyCard',
  component: PolicyCard,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Collapsed it shows the policy name, status pill, evaluation priority, a `System` ' +
          "badge for Okta-managed policies and the description. Expanding fetches the policy's " +
          'rules through the entity cache, so re-expanding costs no second request. The card ' +
          'is strictly read-only — it renders no mutation affordance at all.',
      },
    },
  },
  argTypes: {
    policy: { description: 'The validated policy to display.' },
    loadRules: { description: "Fetches a policy's rules (the tab passes `api.getPolicyRules`)." },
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
    loadRules: fn(async () => sampleRules),
  },
  beforeEach: () => {
    // Rules are cached per policy id in a module-level cache that outlives a story.
    resetEntityCache();
  },
} satisfies Meta<typeof PolicyCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Collapsed — nothing has been fetched yet. */
export const Default: Story = {};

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

/** A deactivated policy — neutral status pill. */
export const Inactive: Story = {
  args: {
    policy: {
      ...samplePolicy,
      id: 'rstFAKE000000000002',
      status: 'INACTIVE',
    } as OktaPolicyListItem,
  },
};

/** Expanded, with the lazily-fetched rules and the policy's copyable id. */
export const Expanded: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Show rules for Any two factors' }));
    await waitFor(() => expect(canvas.getByText('Trusted device, no prompt')).toBeInTheDocument());
    await expect(
      canvas.getByRole('button', {
        name: `Copy policy id for Any two factors (${samplePolicy.id})`,
      }),
    ).toBeInTheDocument();
  },
};

/**
 * Clicking anywhere in the header toggles the disclosure, not just the trailing
 * `IconButton`. The overlay's accessible name is the shorter `Show rules`, so the
 * two controls do not announce as one message doubled.
 */
export const HeaderClickToggles: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Show rules' }));
    await waitFor(() => expect(canvas.getByText('Trusted device, no prompt')).toBeInTheDocument());
    await expect(canvas.getByRole('button', { name: 'Hide rules' })).toBeInTheDocument();
  },
};

/** The keyboard path: the trailing `IconButton` carries `aria-expanded` and opens on Enter. */
export const KeyboardToggles: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole('button', { name: 'Show rules for Any two factors' });
    toggle.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.getByText('Trusted device, no prompt')).toBeInTheDocument());
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  },
};

/** Expanded when the rules fetch fails — the inline `danger` state. */
export const RulesLoadFailure: Story = {
  args: {
    loadRules: fn(async () => {
      throw new Error('Policy rules unavailable');
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Show rules for Any two factors' }));
    await waitFor(() => expect(canvas.getByText(/Could not load rules/)).toBeInTheDocument());
  },
};

/**
 * Two policies sharing a display name, different ids. The copy controls fold the id
 * into their accessible names and stay distinguishable; the disclosure controls do not.
 */
export const DuplicateNamesStayDistinguishable: Story = {
  render: (args) => (
    <div className="space-y-2">
      <PolicyCard {...args} policy={{ ...samplePolicy, id: 'rstFAKE000000000001' }} />
      <PolicyCard {...args} policy={{ ...samplePolicy, id: 'rstFAKE000000000004' }} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggles = canvas.getAllByRole('button', { name: 'Show rules for Any two factors' });
    expect(toggles).toHaveLength(2);
    await userEvent.click(toggles[0]);
    await userEvent.click(toggles[1]);

    await expect(
      canvas.getByRole('button', {
        name: 'Copy policy id for Any two factors (rstFAKE000000000001)',
      }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole('button', {
        name: 'Copy policy id for Any two factors (rstFAKE000000000004)',
      }),
    ).toBeInTheDocument();
  },
};

/**
 * The checkbox needs the same `relative z-10` escape hatch as the trailing
 * `IconButton`, since the header is already a `StretchedButton` overlay —
 * without it the checkbox would sit under the overlay and be unclickable.
 */
export const Selectable: Story = {
  args: { onToggleSelect: fn() },
  play: async ({ args, canvas }) => {
    const box = canvas.getByRole('checkbox', { name: 'Select Any two factors' });
    await expect(box).not.toBeChecked();

    await userEvent.click(box);
    await expect(args.onToggleSelect).toHaveBeenCalledWith(samplePolicy.id);
  },
};

/**
 * Ticked. The checkbox is drawn unconditionally — `REVEAL_ON_HOVER` exempts an
 * active control, or a selection would vanish while scrolling — and the card
 * takes `ListRow`'s `selected` state.
 */
export const Selected: Story = {
  args: { onToggleSelect: fn(), selected: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('checkbox', { name: 'Select Any two factors' })).toBeChecked();
  },
};

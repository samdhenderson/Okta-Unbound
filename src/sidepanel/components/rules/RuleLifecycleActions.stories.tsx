import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import RuleLifecycleActions from './RuleLifecycleActions';
import type { FormattedRule } from '../../../shared/types';

const rule = (over: Partial<FormattedRule> = {}): FormattedRule => ({
  id: '00rFAKE0000000000001',
  name: 'Engineering – Auto-assign by department',
  status: 'ACTIVE',
  condition: 'user.department == "Engineering"',
  conditionExpression: 'user.department == "Engineering"',
  groupIds: ['00g1a2b3c4d5e6f7g8h9', '00g9z8y7x6w5v4u3t2s1'],
  groupNames: ['Engineering – All', 'Slack – Eng Channel'],
  userAttributes: ['department'],
  created: '2024-01-15T09:00:00.000Z',
  lastUpdated: '2026-06-01T14:30:00.000Z',
  ...over,
});

/** The rule strip's disclosure tier: the verbs that change real memberships. */
const meta = {
  title: 'Components/App screens/Rules/RuleLifecycleActions',
  component: RuleLifecycleActions,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'What sits behind **More** on the rule rung. Shown here on its own; in the app it is the `expansion` slot of `RuleActionBar`.\n\n' +
          'Both lifecycle verbs live here because both change what Okta does to real memberships. Each states only what Okta documents, and nothing about what deactivating does to existing members, which Okta does not document. Only one of the two is ever offered — the other is not something you can do to a rule in this state, so it is absent rather than disabled.',
      },
    },
  },
  args: {
    rule: rule(),
    isLifecycleLoading: false,
    isConfirmingActivate: false,
    onRequestActivate: fn(),
    onCancelActivate: fn(),
    onConfirmActivate: fn(),
    onRequestDeactivate: fn(),
  },
  argTypes: {
    rule: { description: 'The rule these verbs act on.' },
    isLifecycleLoading: {
      description: 'True while a confirmed write is in flight — disables every trigger.',
    },
    isConfirmingActivate: { description: 'Whether the activation confirm is armed.' },
  },
} satisfies Meta<typeof RuleLifecycleActions>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An ACTIVE rule: the lifecycle row offers the destructive verb, and states what it does. */
export const Active: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: /Deactivate rule/ })).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: /Activate rule/ })).not.toBeInTheDocument();
    await expect(canvas.getByText(/Stops the rule assigning users/)).toBeInTheDocument();
    await expect(canvas.queryByText(/stays|removes nobody/)).not.toBeInTheDocument();
  },
};

/** An INACTIVE rule: the consequence sentence names the groups this rule would start filling. */
export const Inactive: Story = {
  args: { rule: rule({ status: 'INACTIVE' }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: /Activate rule/ })).toBeInTheDocument();
    await expect(canvas.getByText(/Adds every matching user to 2 groups/)).toBeInTheDocument();
    await expect(canvas.queryByText(/removes nobody/)).not.toBeInTheDocument();
  },
};

/** The activation confirm states what activating does, in the band's own words. */
export const ConfirmingActivate: Story = {
  args: { rule: rule({ status: 'INACTIVE' }), isConfirmingActivate: true },
  play: async ({ canvasElement }) => {
    const dialog = within(canvasElement.ownerDocument.body).getByRole('dialog');
    await expect(dialog).toHaveTextContent(/will start adding every user its condition matches/);
    await expect(dialog).toHaveTextContent(/Only inactive rules can be edited/);
    await expect(dialog).not.toHaveTextContent(/only ever adds|does not remove/);
  },
};

/** A confirmed write is in flight — every trigger is disabled until it settles. */
export const LifecycleRunning: Story = {
  args: { isLifecycleLoading: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: /Deactivate rule/ })).toBeDisabled();
  },
};

/**
 * No replacement-rule row: target groups are edited in place from the card, so the
 * tier's old *Add target group* verb and its "creates a replacement rule" line are gone.
 */
export const NoReplacementRuleVerb: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.queryByRole('button', { name: 'Add target group' }),
    ).not.toBeInTheDocument();
    await expect(canvas.queryByText(/Creates a replacement rule/)).not.toBeInTheDocument();
  },
};

/** Arming and dismissing the confirm, with the write firing only on the second press. */
export const ConfirmGatesTheWrite: Story = {
  name: 'The confirm actually gates the write',
  args: { rule: rule({ status: 'INACTIVE' }) },
  render: (args) => {
    // eslint-disable-next-line react-hooks/rules-of-hooks -- a story render fn is a component
    const [armed, setArmed] = useState(false);
    return (
      <RuleLifecycleActions
        {...args}
        isConfirmingActivate={armed}
        onRequestActivate={() => setArmed(true)}
        onCancelActivate={() => setArmed(false)}
        onConfirmActivate={() => {
          setArmed(false);
          args.onConfirmActivate();
        }}
      />
    );
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(canvas.getByRole('button', { name: /Activate rule/ }));
    await userEvent.click(body.getByRole('button', { name: 'Cancel' }));
    await expect(args.onConfirmActivate).not.toHaveBeenCalled();

    await userEvent.click(canvas.getByRole('button', { name: /Activate rule/ }));
    await userEvent.click(body.getByRole('button', { name: 'Activate' }));
    await expect(args.onConfirmActivate).toHaveBeenCalled();
  },
};

/** The 360px panel floor: each consequence sentence wraps above its button rather than crowding it. */
export const Narrow: Story = {
  parameters: { viewport: { value: 'sidepanelCompact' } },
};

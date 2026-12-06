import type { Meta, StoryObj } from '@storybook/react-vite';
import EntityIdentity from './EntityIdentity';

/**
 * The fact rows of the header's expanded identity region. Built by a per-entity descriptor
 * function (`groupIdentity`, `userIdentity`) rather than hand-written at a call site, so
 * every entity kind speaks the same vocabulary.
 */
const meta = {
  title: 'Components/Design system/EntityIdentity',
  component: EntityIdentity,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          "Renders the `rows` of an `EntityIdentityDescriptor` to the design system's secondary-text contract, with a `metric`'s value emphasised and an `id` through the shared `CopyableId`. Facts inside a row wrap together, separated by a middot.\n\n" +
          "An **empty row is dropped** rather than rendered as blank space, and a `status` fact is a demoted dot-plus-label rather than the header's loud trailing badge — which stays reserved for `danger`. It renders rows only: the name, badge and Okta link belong to the header's title row.",
      },
    },
  },
  argTypes: {
    rows: { description: 'The descriptor’s fact rows, in render order. Empty rows are dropped.' },
  },
} satisfies Meta<typeof EntityIdentity>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A group with everything Okta reported: id, counts, both timestamps. */
export const Group: Story = {
  args: {
    rows: [
      [{ kind: 'id', value: '00gFAKE1a2b3c4d5e6', copyLabel: 'Copy group id' }],
      [
        { kind: 'metric', icon: 'users', value: '1,284', label: 'members' },
        { kind: 'metric', icon: 'bolt', value: '2', label: 'rules' },
        { kind: 'metric', icon: 'link', value: '3', label: 'references' },
      ],
      [
        { kind: 'text', icon: 'clock', text: 'Created 12 Mar 2021' },
        { kind: 'text', text: 'Updated 4 days ago' },
      ],
    ],
  },
};

/** The same group before its rules load: the rule facts are absent rather than zero. */
export const GroupBeforeRulesLoad: Story = {
  args: {
    rows: [
      [{ kind: 'id', value: '00gFAKE1a2b3c4d5e6', copyLabel: 'Copy group id' }],
      [{ kind: 'metric', icon: 'users', value: '1,284', label: 'members' }],
      [{ kind: 'text', icon: 'clock', text: 'Created 12 Mar 2021' }],
    ],
  },
};

/** Singular labels — the builder decides `member` vs `members`, not this component. */
export const SingleMember: Story = {
  args: {
    rows: [
      [{ kind: 'id', value: '00gFAKE1a2b3c4d5e6', copyLabel: 'Copy group id' }],
      [{ kind: 'metric', icon: 'users', value: '1', label: 'member' }],
    ],
  },
};

/** A user rung: the same vocabulary, a different builder, with `ACTIVE` demoted to a dot-marked fact. */
export const User: Story = {
  args: {
    rows: [
      [
        { kind: 'status', variant: 'success', text: 'ACTIVE' },
        { kind: 'id', value: '00uFAKE9z8y7x6w5v', copyLabel: 'Copy user id' },
      ],
      [
        { kind: 'metric', icon: 'users', value: '42', label: 'groups' },
        { kind: 'metric', icon: 'bolt', value: '3', label: 'rules' },
      ],
      [
        { kind: 'text', icon: 'clock', text: 'Last login 2 days ago' },
        { kind: 'text', text: 'Created 2 Feb 2022' },
      ],
    ],
  },
};

/** Several statuses at once: each is a dot-marked fact, so they wrap with the row instead of reserving a column each. */
export const MultipleStatuses: Story = {
  args: {
    rows: [
      [
        { kind: 'status', variant: 'success', text: 'ACTIVE' },
        { kind: 'status', variant: 'warning', text: 'PASSWORD_EXPIRED' },
        { kind: 'id', value: '00uFAKE9z8y7x6w5v', copyLabel: 'Copy user id' },
      ],
      [{ kind: 'metric', icon: 'users', value: '42', label: 'groups' }],
    ],
  },
};

/** The same several-status row at the narrowest supported width. */
export const MultipleStatusesNarrow: Story = {
  args: MultipleStatuses.args,
  parameters: { viewport: { value: 'sidepanelCompact' } },
};

/** A user who has never signed in — a stated answer, not a missing one. */
export const NeverSignedIn: Story = {
  args: {
    rows: [
      [{ kind: 'id', value: '00uFAKE9z8y7x6w5v', copyLabel: 'Copy user id' }],
      [{ kind: 'metric', icon: 'users', value: '0', label: 'groups' }],
      [{ kind: 'text', icon: 'clock', text: 'Last login never' }],
    ],
  },
};

/** At 360px the facts wrap within their rows rather than pushing the panel sideways. */
export const Narrow: Story = {
  args: Group.args,
  parameters: { viewport: { value: 'sidepanelCompact' } },
};

/** Every row empty: renders nothing, so the header's region collapses to zero height. */
export const Empty: Story = {
  args: { rows: [[], []] },
};

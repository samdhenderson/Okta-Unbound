import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import HeaderSummary from './HeaderSummary';
import type { EntitySummary } from './identityDescriptor';

/** The panel widths every story is drawn at: the floor, a common width, and a wide panel. */
const WIDTHS = [320, 400, 560] as const;

/**
 * The summary as the header frames it, at each of {@link WIDTHS}: the same gutter, so the
 * container query sees the width the panel would give it.
 */
const AtWidths: React.FC<{ summary: EntitySummary }> = ({ summary }) => (
  <div className="flex flex-col gap-4">
    {WIDTHS.map((width) => (
      <figure key={width} className="m-0">
        <figcaption className="mb-1 text-[11px] text-neutral-500">{width}px panel</figcaption>
        <div
          data-frame
          className="overflow-hidden border border-neutral-200 bg-white px-(--sp-gutter) pt-1 pb-3.5"
          style={{ width }}
        >
          <HeaderSummary summary={summary} />
        </div>
      </figure>
    ))}
  </div>
);

/**
 * Every value is whole in every frame: present once per width, and no element inside a
 * frame is wider than the box it sits in.
 */
const expectWhole = async (canvasElement: HTMLElement, values: string[]) => {
  const canvas = within(canvasElement);
  for (const value of values) {
    await expect(canvas.getAllByText(value, { exact: false })).toHaveLength(WIDTHS.length);
  }
  const frames = canvasElement.querySelectorAll<HTMLElement>('[data-frame]');
  for (const frame of frames) {
    for (const el of frame.querySelectorAll<HTMLElement>('*')) {
      await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth + 1);
    }
    await expect(frame.scrollWidth).toBeLessThanOrEqual(frame.clientWidth);
  }
};

/** The page header's per-entity summary. */
const meta = {
  title: 'Components/Design system/HeaderSummary',
  component: HeaderSummary,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'What the page header says about an entity, drawn from its descriptor’s `summary`. A **lead** (a status dot and word, then the traits that say what kind of thing it is), up to four **counts** (`value label`, each kept whole), and an optional **notice** in its tone.\n\n' +
          'Nothing truncates: every part wraps. A container query stacks the counts under the lead in a narrow header and puts them on its line, behind a rule, once the header is wider than 26rem. Each story shows one entity at a 320, 400 and 560px panel.',
      },
    },
  },
  argTypes: {
    summary: { description: 'The lead, counts and notice, built by the entity’s builder.' },
  },
  render: (args) => <AtWidths summary={args.summary} />,
} satisfies Meta<typeof HeaderSummary>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A group: its type leads; members and the two kinds of rule count follow. */
export const Group: Story = {
  args: {
    summary: {
      lead: { mark: { tone: 'primary', text: 'Okta group' }, traits: [] },
      counts: [
        { value: '1,284', label: 'members' },
        { value: '2', label: 'assigning rules' },
        { value: '3', label: 'rule references' },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    await expectWhole(canvasElement, ['Okta group', '1,284', 'assigning rules', 'rule references']);
  },
};

/** A user whose password expired: the status in words, when they last signed in, the counts. */
export const User: Story = {
  args: {
    summary: {
      lead: {
        mark: { tone: 'warning', text: 'Password expired' },
        traits: ['Last sign-in 12 days ago'],
      },
      counts: [
        { value: '42', label: 'groups' },
        { value: '7', label: 'apps' },
        { value: '1', label: 'membership rule' },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    await expectWhole(canvasElement, [
      'Password expired',
      'Last sign-in 12 days ago',
      'membership rule',
    ]);
  },
};

/** A locked-out user who never signed in: the danger mark is set in the danger ink. */
export const UserLockedOut: Story = {
  args: {
    summary: {
      lead: { mark: { tone: 'danger', text: 'Locked out' }, traits: ['Never signed in'] },
      counts: [{ value: '3', label: 'groups' }],
    },
  },
  play: async ({ canvasElement }) => {
    await expectWhole(canvasElement, ['Locked out', 'Never signed in', 'groups']);
  },
};

/** A SAML app whose signing certificate expires soon: the notice says so in full. */
export const App: Story = {
  args: {
    summary: {
      lead: { mark: { tone: 'success', text: 'Active' }, traits: ['SAML 2.0'] },
      counts: [
        { value: '6', label: 'assigned groups' },
        { value: '1,204', label: 'individual assignments' },
      ],
      notice: {
        tone: 'warning',
        text: 'Signing certificate expires in 12 days, Fri, Mar 12, 2027',
      },
    },
  },
  play: async ({ canvasElement }) => {
    await expectWhole(canvasElement, [
      'SAML 2.0',
      'individual assignments',
      'Signing certificate expires in 12 days, Fri, Mar 12, 2027',
    ]);
  },
};

/** An OpenID Connect app whose certificate has expired, with only its group count read. */
export const AppCertificateExpired: Story = {
  args: {
    summary: {
      lead: { mark: { tone: 'success', text: 'Active' }, traits: ['OpenID Connect'] },
      counts: [{ value: '12', label: 'assigned groups' }],
      notice: { tone: 'danger', text: 'Signing certificate expired Tue, Mar 2, 2027' },
    },
  },
  play: async ({ canvasElement }) => {
    await expectWhole(canvasElement, [
      'OpenID Connect',
      'Signing certificate expired Tue, Mar 2, 2027',
    ]);
  },
};

/** A Broken rule: the danger mark, its counts, and why it matters. */
export const RuleBroken: Story = {
  args: {
    summary: {
      lead: { mark: { tone: 'danger', text: 'Broken' }, traits: [] },
      counts: [
        { value: '2', label: 'target groups' },
        { value: '3', label: 'attributes read' },
        { value: '1', label: 'conflict' },
      ],
      notice: {
        tone: 'danger',
        text: 'Okta marks this rule invalid and can no longer evaluate it. It can only be deleted.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    await expectWhole(canvasElement, [
      'Broken',
      'attributes read',
      'Okta marks this rule invalid and can no longer evaluate it. It can only be deleted.',
    ]);
  },
};

/** The rule builder on an existing rule: the rule's lead and counts, and where the draft lives. */
export const RuleDraft: Story = {
  args: {
    summary: {
      lead: { mark: { tone: 'warning', text: 'Inactive' }, traits: [] },
      counts: [{ value: '1', label: 'target group' }],
      notice: { tone: 'info', text: 'Draft, held in this panel only and never saved to disk.' },
    },
  },
  play: async ({ canvasElement }) => {
    await expectWhole(canvasElement, [
      'Inactive',
      'Draft, held in this panel only and never saved to disk.',
    ]);
  },
};

/** A policy: no counts, so the lead carries its kind, priority and origin. */
export const Policy: Story = {
  args: {
    summary: {
      lead: {
        mark: { tone: 'success', text: 'Active' },
        traits: ['Account management', 'Priority 1', 'System policy'],
      },
      counts: [],
    },
  },
  play: async ({ canvasElement }) => {
    await expectWhole(canvasElement, ['Account management', 'Priority 1', 'System policy']);
  },
};

/** Nothing to say: renders nothing, so the header draws no region. */
export const Empty: Story = {
  args: { summary: { lead: { traits: [] }, counts: [] } },
  render: (args) => (
    <div data-testid="empty">
      <HeaderSummary summary={args.summary} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('empty')).toBeEmptyDOMElement();
  },
};

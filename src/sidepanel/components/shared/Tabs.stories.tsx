import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import Tabs, { type TabItem, type TabsVariant } from './Tabs';
import { tabIdFor } from './tabIds';

const SECTION_TABS: TabItem[] = [
  { key: 'account', label: 'Account' },
  { key: 'org', label: 'Org' },
  { key: 'contact', label: 'Contact' },
  { key: 'custom', label: 'Custom', count: 7 },
  { key: 'all', label: 'All' },
];

/** A strip carrying glyphs, and badging only the counts that have something to report. */
const COMPARISON_TABS: TabItem[] = [
  { key: 'overview', label: 'Overview', icon: 'chart' },
  { key: 'groups', label: 'Groups', icon: 'users', count: 3, countDisplay: 'nonzero' },
  { key: 'apps', label: 'Apps', icon: 'app', count: 12, countDisplay: 'nonzero' },
  { key: 'attributes', label: 'Attributes', icon: 'list', count: 0, countDisplay: 'nonzero' },
];

const COMPOSITION_TABS: TabItem[] = [
  { key: 'attrs', label: 'Attributes', count: 9 },
  { key: 'mfa', label: 'MFA factors' },
];

/** Accessible tab bar: `underline`, `icons` and `spine`. */
const meta = {
  title: 'Components/Design system/Tabs',
  component: Tabs,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component:
          'Accessible tab bar (`underline`, `icons`, `spine`). It renders the strip only — callers own the panels and toggle them on the active key — and implements the ARIA tablist pattern with roving `tabindex` and arrow/Home/End navigation. `spine` is a vertical tablist with a `foot` slot below it; with `panelId` every tab carries an id the caller’s tabpanel can be labelled by.',
      },
    },
  },
  argTypes: {
    tabs: { description: 'Tabs to render, in display order.' },
    activeKey: { description: 'Key of the currently selected tab.' },
    onChange: { description: 'Invoked with the newly selected tab key.' },
    variant: {
      description:
        '`underline` (default) for section navigation; `icons` for a compact glyph-over-label strip inside a panel.',
    },
    ariaLabel: { description: 'Accessible label for the tablist (e.g. “User profile sections”).' },
    className: { description: 'Extra classes merged onto the tablist container.' },
  },
  args: {
    tabs: SECTION_TABS,
    activeKey: 'account',
    onChange: () => {},
  },
} satisfies Meta<typeof Tabs>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Controlled wrapper so the tabs actually switch in the story. */
const ControlledTabs = ({
  tabs,
  initial,
  variant,
  width,
}: {
  tabs: TabItem[];
  initial: string;
  variant: TabsVariant;
  width: number;
}) => {
  const [active, setActive] = useState(initial);
  return (
    <div style={{ width }}>
      <Tabs
        tabs={tabs}
        activeKey={active}
        onChange={setActive}
        variant={variant}
        ariaLabel="Demo"
      />
      <p className="text-sm text-neutral-600" style={{ padding: 12 }}>
        Active: <strong>{active}</strong>
      </p>
    </div>
  );
};

/** Underline variant — section navigation inside a card. */
export const Underline: Story = {
  render: () => (
    <ControlledTabs tabs={SECTION_TABS} initial="account" variant="underline" width={340} />
  ),
};

/** A compact two-way toggle inside a section — the same strip at a small width. */
export const UnderlineCompact: Story = {
  render: () => (
    <ControlledTabs tabs={COMPOSITION_TABS} initial="attrs" variant="underline" width={260} />
  ),
};

/** A tab's `icon` renders before its label, and `countDisplay: 'nonzero'` suppresses a count of `0`. */
export const UnderlineWithIcons: Story = {
  render: () => (
    <ControlledTabs tabs={COMPARISON_TABS} initial="overview" variant="underline" width={480} />
  ),
};

/** Four bare labels at the narrowest panel width, where the strip still fits its track without scrolling. */
export const UnderlineCompactPanel: Story = {
  parameters: { layout: 'padded' },
  render: () => (
    <ControlledTabs
      tabs={COMPARISON_TABS.map(({ icon: _icon, count: _count, countDisplay: _cd, ...tab }) => tab)}
      initial="groups"
      variant="underline"
      width={330}
    />
  ),
};

/** The `icons` variant: a glyph over a small label, for choosing a category inside a panel. */
export const Icons: Story = {
  render: () => (
    <ControlledTabs
      tabs={[
        {
          key: 'attributes',
          label: 'Attributes',
          icon: 'user-list',
          tooltip: 'Conditions on a user attribute',
        },
        { key: 'groups', label: 'Groups', icon: 'users', tooltip: 'Group membership' },
        { key: 'tests', label: 'Tests', icon: 'filter', tooltip: 'Start from a test' },
        { key: 'structure', label: 'Structure', icon: 'list', tooltip: 'Nest conditions' },
      ]}
      initial="attributes"
      variant="icons"
      width={300}
    />
  ),
};

/**
 * The tablist driven from the keyboard: Right and Home move selection and follow
 * focus, which is the automatic-activation half of the ARIA pattern.
 */
export const KeyboardNavigation: Story = {
  render: () => (
    <ControlledTabs tabs={SECTION_TABS} initial="account" variant="underline" width={340} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const account = canvas.getByRole('tab', { name: 'Account' });
    account.focus();

    await userEvent.keyboard('{ArrowRight}');
    await expect(canvas.getByRole('tab', { name: 'Org' })).toHaveAttribute('aria-selected', 'true');

    await userEvent.keyboard('{Home}');
    await expect(canvas.getByRole('tab', { name: 'Account' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  },
};

const SPINE_KINDS: TabItem[] = [
  { key: 'users', label: 'Users', icon: 'user' },
  { key: 'groups', label: 'Groups', icon: 'users' },
  { key: 'apps', label: 'Apps', icon: 'app' },
  { key: 'rules', label: 'Rules', icon: 'bolt' },
  { key: 'policies', label: 'Policies', icon: 'shield' },
];

/** A spine inside the container it is drawn for: the body is the tabpanel its tab labels. */
const SpineDemo = ({ initial, foot }: { initial: string; foot?: React.ReactNode }) => {
  const [active, setActive] = useState(initial);
  return (
    <div className="flex w-[448px] rounded-md border border-neutral-200 bg-white">
      <Tabs
        tabs={SPINE_KINDS}
        activeKey={active}
        onChange={setActive}
        variant="spine"
        ariaLabel="Tasks by kind"
        panelId="demo-spine-panel"
        foot={foot}
      />
      <div
        role="tabpanel"
        id="demo-spine-panel"
        aria-labelledby={tabIdFor('demo-spine-panel', active)}
        className="min-w-0 flex-1 p-3 text-sm text-neutral-700"
      >
        Rows for <strong>{active}</strong>.
      </div>
    </div>
  );
};

/**
 * The `spine` variant: kinds down the left edge, the selected kind a gap in the
 * track joined to the body by its neighbours' shoulders, and a foot that fills the
 * rest of the column. Up/Down/Home/End move the selection; the body is the
 * tabpanel named by the selected tab.
 */
export const Spine: Story = {
  parameters: { layout: 'padded' },
  render: () => <SpineDemo initial="users" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = canvas.getByRole('tablist', { name: 'Tasks by kind' });
    await expect(list).toHaveAttribute('aria-orientation', 'vertical');
    canvas.getByRole('tab', { name: 'Users' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    await expect(canvas.getByRole('tab', { name: 'Groups' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(canvas.getByRole('tabpanel', { name: 'Groups' })).toHaveTextContent('groups');
    await userEvent.keyboard('{End}');
    await expect(canvas.getByRole('tabpanel', { name: 'Policies' })).toBeInTheDocument();
  },
};

/** The last kind selected: the foot opens with the join's top line. */
export const SpineLastSelected: Story = {
  parameters: { layout: 'padded' },
  render: () => <SpineDemo initial="policies" />,
};

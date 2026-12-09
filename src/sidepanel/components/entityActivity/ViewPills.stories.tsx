import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import ViewPills, { type ViewPillsProps } from './ViewPills';
import { BUILT_IN_VIEWS, makeLabelOf, viewNameOf, type BuiltInViewId } from './activityFilterEdits';
import type { SavedView } from '../../activity/savedViewStore';

const labelOf = makeLabelOf([]);

const view = (id: string, over: Partial<SavedView> = {}): SavedView => ({
  id,
  surface: 'user-about',
  preset: '7d',
  filters: { lens: null, outcome: { include: ['refused'], exclude: [] } },
  createdAt: 1,
  ...over,
});

const nameOf: ViewPillsProps['nameOf'] = (v) =>
  viewNameOf(v, (key, value) =>
    key === 'actor' && value === '00uFAKEmarcus' ? 'Marcus Lee' : labelOf(key, value),
  );

/**
 * The views under the filter bar: three built-in lenses, the views the reader saved, and `+`
 * to save the filters in force. A saved view's name is built from its filters at render time.
 */
const meta = {
  title: 'Components/App screens/Activity/ViewPills',
  component: ViewPills,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    viewport: { defaultViewport: 'sidepanelCompact' },
    docs: {
      description: {
        component:
          'Pills for the built-in views, then the reader’s saved views, then `+`.\n\n' +
          'A saved view’s name is generated from its filters and range when it renders; nothing ' +
          'typed is stored. An id no event named prints truncated, in mono. A view applies in ' +
          'one press and is removed in two (its menu, then Remove). When the store refuses a ' +
          'save, the pill row says why in a few words, from the store’s code.',
      },
    },
  },
  args: {
    builtIns: BUILT_IN_VIEWS,
    saved: [],
    active: null,
    nameOf,
    onApply: fn(),
    onRemove: fn(),
  },
} satisfies Meta<typeof ViewPills>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The three built-in views; Sign-in trouble reads again and says so. */
export const Default: Story = {
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('button', { name: 'Sign-in trouble' })).toHaveAttribute(
      'title',
      '≤ 3 requests',
    );
    await expect(canvas.queryByRole('button', { name: 'Save as view' })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Refused' }));
    await expect(args.onApply).toHaveBeenCalledWith('refused');
  },
};

/** One built-in pressed. */
export const Pressed: Story = {
  args: { active: 'refused' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Refused' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  },
};

/** Saved views: a named actor, and an id no event named, in mono. */
export const SavedViews: Story = {
  args: {
    saved: [
      view('v1', {
        filters: {
          lens: null,
          actorIds: { include: ['00uFAKEmarcus'], exclude: [] },
          outcome: { include: ['refused'], exclude: [] },
        },
      }),
      view('v2', {
        preset: '30d',
        filters: { lens: null, actorIds: { include: ['00uFAKEnobodyknows'], exclude: [] } },
      }),
    ],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('button', { name: 'Marcus Lee · Refused · 7 days' }),
    ).toBeVisible();
    await expect(canvas.getByRole('button', { name: '00uFAKEnob… · 30 days' })).toBeVisible();
  },
};

/** A long name stays on one line at 320px; the pill row scrolls. */
export const LongNamesNarrow: Story = {
  parameters: { viewport: { defaultViewport: 'sidepanelCompact' } },
  decorators: [(Story) => <div style={{ width: 320 }}>{Story()}</div>],
  args: {
    saved: [
      view('v1', {
        filters: {
          lens: 'admin-changes',
          kinds: { include: ['membership', 'access', 'lifecycle'], exclude: [] },
          actorIds: { include: ['00uFAKEmarcus'], exclude: [] },
        },
      }),
    ],
    onSave: fn(),
  },
};

/** `+` is offered only while the filters in force match no view. */
export const SaveOffered: Story = {
  args: { onSave: fn() },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Save as view' }));
    await expect(args.onSave).toHaveBeenCalledTimes(1);
  },
};

/** The store refused the save: its code, in the fewest words. */
export const SaveRefused: Story = {
  args: { onSave: fn(), refusal: 'too-many' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent('Limit is 20 views');
  },
};

/** Save adds a pill, a press applies it, its menu removes it. */
export const SaveAndApplyView: Story = {
  render: function Render(args) {
    const [saved, setSaved] = useState<SavedView[]>([]);
    const [active, setActive] = useState<string | null>(null);
    return (
      <ViewPills
        {...args}
        saved={saved}
        active={active}
        onSave={saved.length === 0 ? () => setSaved([view('v1')]) : undefined}
        onApply={(v) => setActive(typeof v === 'string' ? (v as BuiltInViewId) : v.id)}
        onRemove={(id) => setSaved((all) => all.filter((x) => x.id !== id))}
      />
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Save as view' }));
    const pill = await canvas.findByRole('button', { name: 'Refused · 7 days' });
    await userEvent.click(pill);
    await expect(pill).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(canvas.getByRole('button', { name: 'Options for Refused · 7 days' }));
    const menu = within(canvas.getByRole('menu', { name: 'Options for Refused · 7 days' }));
    await userEvent.click(menu.getByRole('menuitem', { name: 'Remove' }));
    await expect(canvas.queryByRole('button', { name: 'Refused · 7 days' })).toBeNull();
  },
};

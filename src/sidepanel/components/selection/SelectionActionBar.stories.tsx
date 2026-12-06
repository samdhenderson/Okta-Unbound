import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import SelectionActionBar from './SelectionActionBar';

/** The Selection rung's verb strip: `Save as collection` in the row, `Clear all` behind **More**. */
const meta = {
  title: 'Components/App screens/Selection/SelectionActionBar',
  component: SelectionActionBar,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          '`docs/action-bars.md`’s questions put the two whole-page verbs in different places. ' +
          '**`Save as collection`** is the strip’s one `primary`: its object is the whole basket, ' +
          'opening the modal counts as acting, and nothing is destroyed — a saved collection can ' +
          'simply be deleted again — so it stays in the row.\n\n' +
          '**`Clear all`** fails the third question: nothing re-ticks the basket for you, so a second ' +
          'press cannot undo the first. It goes behind **More**, hand-drawn in the tier rather than ' +
          'declared as an `ActionDescriptor`, because the consequence sentence beside the button ' +
          '(`Empties every partition. There is no undo.`) is exactly what a descriptor cannot carry — ' +
          'the same reason `UserLifecycleActions` hand-draws Suspend.\n\n' +
          'The band outlives an empty basket. An org with saved collections has something to search ' +
          'and something to load even with nothing ticked, so the two verbs are omitted individually ' +
          'rather than taking the search field down with them. Only a page with neither a basket nor ' +
          'a collection renders nothing at all — a verb with no object is omitted, never disabled.',
      },
    },
  },
  args: {
    total: 12,
    hasCollections: false,
    query: '',
    onQueryChange: fn(),
    onSaveCollection: fn(),
    onClearAll: fn(),
    // Nothing scrolls in a story, so the strip renders at its resting geometry.
    sticky: false,
  },
  argTypes: {
    total: { description: 'How many entities are in the basket. `0` omits both verbs.' },
    hasCollections: {
      description: 'Whether the org has any saved collection. Keeps the band alive at `total: 0`.',
    },
    query: { description: 'Current search text. `’’` means no filter.' },
    onQueryChange: { description: 'Called as the reader types.' },
    onSaveCollection: { description: 'Opens the save-a-collection modal.' },
    onClearAll: { description: 'Empty the whole basket. Wired to `useSelection().clearAll`.' },
    sticky: {
      description: 'Pin the strip below the header. `false` in stories — nothing scrolls.',
    },
  },
} satisfies Meta<typeof SelectionActionBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing ticked and nothing saved — no verbs, nothing to search, so no band. */
export const Empty: Story = {
  args: { total: 0, hasCollections: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button')).not.toBeInTheDocument();
    await expect(canvas.queryByRole('searchbox')).not.toBeInTheDocument();
  },
};

/**
 * Nothing ticked, but the org has saved collections. The band survives for the
 * search field; both verbs are absent because neither has an object — not
 * present-and-disabled.
 */
export const EmptyBasketWithCollections: Story = {
  args: { total: 0, hasCollections: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('searchbox', { name: 'Search the selection and saved collections' }),
    ).toBeInTheDocument();
    await expect(
      canvas.queryByRole('button', { name: 'Save as collection' }),
    ).not.toBeInTheDocument();
    // No tier content either, so the strip does not render a More onto a dead region.
    await expect(canvas.queryByRole('button', { name: 'More' })).not.toBeInTheDocument();
  },
};

/** A single-kind basket — the strip is identical whatever the basket holds; only the count varies. */
export const OneKind: Story = {
  args: { total: 12 },
};

/** A basket spanning several kinds — `Clear all`'s object is the whole basket regardless. */
export const MixedKinds: Story = {
  args: { total: 47 },
};

/** `Save as collection` is in the row, and pressing it opens the modal rather than saving in place. */
export const SaveIsInTheRow: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const save = canvas.getByRole('button', { name: 'Save as collection' });
    await expect(save).toBeInTheDocument();

    await userEvent.click(save);
    await expect(args.onSaveCollection).toHaveBeenCalled();
    // Saving is the page's primary and never hides behind the tier.
    await expect(args.onClearAll).not.toHaveBeenCalled();
  },
};

/** Typing in the sub-row reports every keystroke to the page that owns the query. */
export const SearchReportsTyping: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(
      canvas.getByRole('searchbox', { name: 'Search the selection and saved collections' }),
      'mark',
    );
    await expect(args.onQueryChange).toHaveBeenCalled();
  },
};

/** A large partition — the confirm modal's count is still stated in full, not rounded or hedged. */
export const LargePartition: Story = {
  args: { total: 1834 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'More' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Clear all' }));
    await expect(
      canvas.getByText('Clear all 1,834 entities? This cannot be undone.'),
    ).toBeInTheDocument();
  },
};

/**
 * `More` is a real disclosure into the tier, and the tier's `Clear all` opens a
 * confirm modal stating the consequence in plain language before anything is
 * cleared.
 */
export const ConfirmClearAll: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const more = canvas.getByRole('button', { name: 'More' });
    await expect(more).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(more);
    await expect(more).toHaveAttribute('aria-expanded', 'true');

    await userEvent.click(canvas.getByRole('button', { name: 'Clear all' }));
    const dialog = within(canvas.getByRole('dialog', { name: 'Clear all selected entities?' }));
    await expect(
      dialog.getByText('Clear all 12 entities? This cannot be undone.'),
    ).toBeInTheDocument();

    await userEvent.click(dialog.getByRole('button', { name: 'Clear all' }));
  },
};

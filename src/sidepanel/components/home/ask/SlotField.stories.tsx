import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import SlotField from './SlotField';

const joe = { kind: 'user' as const, id: '00uFAKE0000000000001', name: 'Joe Park' };
const jon = { kind: 'user' as const, id: '00uFAKE0000000000002', name: 'Jon Ruiz' };
const ana = { kind: 'user' as const, id: '00uFAKE0000000000003', name: 'Ana Silva' };

const meta = {
  title: 'Home/Ask/SlotField',
  component: SlotField,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'One user, group or app hole in an Ask sentence, as its own type-ahead, in its kind’s ' +
          'colour. Opened, the field becomes the top of a panel of matches that grows out of it; with nothing typed it suggests what the reader has been near — the open ' +
          'page, pins, recents — and never fills the slot itself: the reader picks, or types to ' +
          'search with the same type-ahead the jump bar uses.',
      },
    },
  },
  // Room under the field for the list it hangs.
  decorators: [
    (Story) => (
      <div className="relative min-h-64">
        <Story />
      </div>
    ),
  ],
  args: {
    kind: 'user',
    placeholder: 'someone',
    active: true,
    takeFocus: true,
    listOpen: true,
    suggestions: [
      { ref: jon, source: 'pin' },
      { ref: ana, source: 'recent' },
    ],
    searchEnabled: true,
    onOpen: fn(),
    onClose: fn(),
    onPick: fn(),
    onClear: fn(),
  },
} satisfies Meta<typeof SlotField>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An app slot, open: the field and its panel in the app colour. */
export const AppSlot: Story = {
  args: {
    kind: 'app',
    placeholder: 'an app',
    suggestions: [
      {
        ref: { kind: 'app', id: '0oaFAKE0000000000001', name: 'Salesforce' },
        source: 'recent',
      },
    ],
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('option', { name: /Salesforce/ }),
    ).toBeInTheDocument();
  },
};

/** Open: pins and recents offered as options, picked with the pointer. */
export const Suggestions: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('combobox', { name: 'Search users: someone' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await userEvent.click(canvas.getByRole('option', { name: /Jon Ruiz/ }));
    await expect(args.onPick).toHaveBeenCalledWith(jon);
  },
};

/** The keyboard: arrows move the pointed-at option, focus stays in the field, Enter picks. */
export const Keyboard: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('combobox', { name: 'Search users: someone' });
    await expect(field).toHaveFocus();
    const [first, second] = canvas.getAllByRole('option');
    await expect(field).toHaveAttribute('aria-activedescendant', first.id);
    await userEvent.keyboard('{ArrowDown}');
    await expect(field).toHaveAttribute('aria-activedescendant', second.id);
    await expect(field).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onPick).toHaveBeenCalledWith(ana);
  },
};

/** Escape closes the slot. */
export const Escape: Story = {
  play: async ({ args }) => {
    await userEvent.keyboard('{Escape}');
    await expect(args.onClose).toHaveBeenCalledTimes(1);
  },
};

/** Not the open slot: an empty field with its noun as the placeholder, and no list. */
export const Closed: Story = {
  args: { active: false, takeFocus: false },
  play: async ({ args, canvasElement }) => {
    const field = within(canvasElement).getByRole('combobox', { name: 'Search users: someone' });
    await expect(field).toHaveAttribute('placeholder', 'someone');
    await expect(field).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(field);
    await expect(args.onOpen).toHaveBeenCalled();
  },
};

/** Nothing to suggest yet. */
export const NothingToSuggest: Story = {
  args: { suggestions: [], search: async () => [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent(
      'Type to search users.',
    );
  },
};

/** Nothing to suggest, and no search for this kind in this build: it says both. */
export const NoSearch: Story = {
  args: { suggestions: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent(
      'Nothing to suggest, and this panel can’t search users.',
    );
  },
};

/** A typed search, answered and picked. */
export const SearchResults: Story = {
  args: {
    suggestions: [],
    search: async () => [
      { kind: 'user', id: ana.id, name: ana.name, secondary: 'ana@example.com' },
    ],
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('combobox', { name: 'Search users: someone' }), 'ana');
    await userEvent.click(
      await canvas.findByRole('option', { name: /Ana Silva/ }, { timeout: 3000 }),
    );
    await expect(args.onPick).toHaveBeenCalledWith(ana);
  },
};

/** Under the search threshold: it says how far there is to go, rather than an empty list. */
export const TooShort: Story = {
  args: { suggestions: [], search: async () => [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('combobox', { name: 'Search users: someone' }), 'an');
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Keep typing: a search starts at 3 characters.',
    );
  },
};

/** A typed search that matched nothing. */
export const NoMatch: Story = {
  args: { suggestions: [], search: async () => [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('combobox', { name: 'Search users: someone' }), 'zed');
    await waitFor(
      () => expect(canvas.getByRole('status')).toHaveTextContent('No users match “zed”.'),
      { timeout: 3000 },
    );
  },
};

/** A typed search that failed: nothing is matched, and it says so. */
export const SearchFailed: Story = {
  args: {
    suggestions: [],
    search: () => Promise.reject(new Error('offline')),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('combobox', { name: 'Search users: someone' }), 'ana');
    await waitFor(
      () =>
        expect(canvas.getByRole('status')).toHaveTextContent(
          'The search failed. Nothing was matched.',
        ),
      { timeout: 3000 },
    );
  },
};

/** A filled slot reopened: its name is the placeholder, and it can be cleared from here. */
export const Filled: Story = {
  args: { value: joe },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('combobox', { name: 'Search users: someone' })).toHaveAttribute(
      'placeholder',
      'Joe Park',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Clear user' }));
    await expect(args.onClear).toHaveBeenCalledTimes(1);
  },
};

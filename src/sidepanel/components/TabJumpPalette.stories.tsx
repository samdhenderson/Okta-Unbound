import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import TabJumpPalette from './TabJumpPalette';
import type { JumpResult } from '../hooks/useJumpResolver';

/** ⌘K jump-to palette for the panel's nine top-level sections. */
const meta = {
  title: 'Sidepanel/TabJumpPalette',
  component: TabJumpPalette,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          "⌘K jump-to palette for the side panel's nine top-level sections, and the " +
          'keyboard route to the same destinations the icon rail offers. Sections filter synchronously ' +
          'on a case-insensitive substring of the label; org entities (groups, apps, rules, ' +
          'policies, users) are handed in by the `CommandPalette` container on their own ' +
          'debounced schedule, so a section jump never waits on an org search.\n\n' +
          'Navigation is roving focus, not a combobox: Down leaves the field for the first ' +
          'result, Up/Down move within one flat row list (Up off the top returns to the ' +
          'field), Enter or Space activates, Escape closes. Every entity prop is optional: ' +
          'omit them and this is the sections-only palette, which is why these stories mock ' +
          'nothing.',
      },
    },
  },
  argTypes: {
    isOpen: { description: 'When false the palette closes and leaves the accessible tree.' },
    onClose: { description: 'Invoked on Escape, overlay click, close button, and after a pick.' },
    activeTab: { description: 'The section on screen, marked `aria-current="page"`.' },
    onSelect: { description: "Called with the chosen section id: the icon rail's own handler." },
  },
  args: {
    isOpen: true,
    onClose: fn(),
    activeTab: 'home',
    onSelect: fn(),
  },
} satisfies Meta<typeof TabJumpPalette>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three kinds, so the section boundaries and their provenance marks are visible. */
const ENTITY_RESULTS: JumpResult[] = [
  { kind: 'group', id: '00gFAKE0000000000001', name: 'Engineering', secondary: 'All engineers' },
  { kind: 'app', id: '0oaFAKE0000000000001', name: 'Salesforce' },
  { kind: 'rule', id: '0prFAKE0000000000001', name: 'Feeds Engineering', secondary: 'Active' },
  { kind: 'user', id: '00uFAKE0000000000001', name: 'Ada Lovelace', secondary: 'ada@example.com' },
];

/** Freshly opened: the unfiltered list of every section in the rail. */
export const Default: Story = {};

/** Opened from a different section, so a different row carries the "Current" marker. */
export const ActiveSectionMarked: Story = {
  args: { activeTab: 'policies' },
};

/** "or" appears mid-label in every match, which is the substring (not prefix) behaviour. */
export const Filtered: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = await canvas.findByRole('searchbox', { name: 'Search sections' });
    await userEvent.type(field, 'or');

    // Named, not just counted: a bare count rots the moment a section is added.
    // Explorer also matches, but it is withheld from this build by `FEATURE_FLAGS`,
    // so the palette never lists it.
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent('2 sections'));
    await expect(canvas.getByRole('button', { name: /Export/ })).toBeVisible();
    await expect(canvas.getByRole('button', { name: /History/ })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: /Groups/ })).not.toBeInTheDocument();
  },
};

/** No section matches: the shared `EmptyState`, not a blank panel. */
export const Empty: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = await canvas.findByRole('searchbox', { name: 'Search sections' });
    await userEvent.type(field, 'zzz');
    await canvas.findByText('No sections match');
  },
};

/** Both halves at once: sections on top, then org results grouped by kind. */
export const WithEntityResults: Story = {
  args: {
    onEntityQueryChange: fn(),
    entityMode: 'results',
    entityResults: ENTITY_RESULTS,
    canReach: () => true,
    sectionMeta: {
      group: { fromSnapshot: false, complete: true },
      app: { fromSnapshot: true, complete: true },
      rule: { fromSnapshot: true, complete: true },
      user: { fromSnapshot: false, complete: true },
    },
    onEntitySelect: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByRole('button', { name: /^Home/ })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Engineering, open in Groups' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Salesforce, open in Apps' })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Ada Lovelace, open in Users' })).toBeVisible();

    // A heading is separated structurally, not textually: it is the one `<li>`
    // in the list holding no control at all.
    const heading = (name: string) =>
      canvas
        .getAllByRole('listitem')
        .find((li) => !li.querySelector('a, button') && li.textContent?.startsWith(name));

    await expect(heading('Apps')).toHaveTextContent('from snapshot');
    await expect(heading('Rules')).toHaveTextContent('from snapshot');
    await expect(heading('Users')).toHaveTextContent('live');
  },
};

/** Mid-search: the spinner is in the field and the previous rows are held. */
export const EntitySearching: Story = {
  args: {
    onEntityQueryChange: fn(),
    entityMode: 'searching',
    entityResults: ENTITY_RESULTS,
    canReach: () => true,
    onEntitySelect: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Held across a refining search rather than emptied mid-word.
    await expect(canvas.getByRole('button', { name: 'Engineering, open in Groups' })).toBeVisible();
  },
};

/** The org search failed: a `danger` banner, not a list that reads as "nothing". */
export const EntityError: Story = {
  args: {
    onEntityQueryChange: fn(),
    entityMode: 'error',
    entityResults: [],
    entityError: 'Search failed. Check the connection to Okta and try again.',
    canReach: () => true,
    onEntitySelect: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('alert')).toHaveTextContent('Search failed');
  },
};

/** A snapshot walk that has not finished: the heading says so. */
export const PartialSnapshot: Story = {
  args: {
    onEntityQueryChange: fn(),
    entityMode: 'results',
    entityResults: [ENTITY_RESULTS[1]],
    canReach: () => true,
    sectionMeta: { app: { fromSnapshot: true, complete: false } },
    onEntitySelect: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/partial snapshot/)).toBeVisible();
  },
};

/** Below the character floor: the palette says what it is waiting for. */
export const BelowMinChars: Story = {
  args: {
    onEntityQueryChange: fn(),
    entityMode: 'idle',
    entityResults: [],
    canReach: () => true,
    onEntitySelect: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = await canvas.findByRole('searchbox', { name: 'Search sections' });
    // `ex`, not `en`: it has to be a query that actually matches a section, or
    // this asserts the empty state and calls it "sections still filter".
    await userEvent.type(field, 'ex');

    // Sections still filter instantly at two characters; only the org search waits.
    await expect(canvas.getByRole('button', { name: /^Export/ })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: /^Home/ })).not.toBeInTheDocument();
    await expect(canvas.getByText('Type 3 characters to search the org.')).toBeVisible();
  },
};

/** A kind this build cannot open renders a working Okta link, not a control that refuses. */
export const UnreachableKind: Story = {
  args: {
    onEntityQueryChange: fn(),
    entityMode: 'results',
    entityResults: ENTITY_RESULTS,
    canReach: () => false,
    oktaOrigin: 'https://example.okta.com',
    onEntitySelect: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The whole row becomes the link, rather than a link nested inside the row's
    // button, which is a `nested-interactive` violation axe caught here.
    const link = canvas.getByRole('link', { name: 'Engineering, open in Okta' });
    await expect(link).toHaveAttribute(
      'href',
      'https://example.okta.com/admin/group/00gFAKE0000000000001',
    );
    await expect(link.querySelector('a, button')).toBeNull();

    // A rule has no admin-console route, so it stays a plain row rather than
    // gaining a link that goes nowhere.
    await expect(canvas.queryByRole('link', { name: /Feeds Engineering/ })).toBeNull();
  },
};

/** The roving-focus model: Down enters the list, Down moves, Enter jumps and closes. */
export const KeyboardNavigation: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const field = await canvas.findByRole('searchbox', { name: 'Search sections' });
    await userEvent.click(field);

    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(field).not.toHaveFocus());

    await userEvent.keyboard('{Enter}');
    await expect(args.onSelect).toHaveBeenCalledTimes(1);
    await expect(args.onClose).toHaveBeenCalled();
  },
};

/** Commands sit below every section under their own heading, and Enter runs one. */
export const WithCommands: Story = {
  args: {
    commands: [
      { id: 'guide', label: 'Open the user guide', icon: 'book', run: fn() },
      { id: 'feedback', label: 'Send feedback', icon: 'external-link', run: fn() },
    ],
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const field = await canvas.findByRole('searchbox', { name: 'Search sections' });

    await expect(canvas.getByText('Commands')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Open the user guide' })).toBeVisible();

    await userEvent.type(field, 'guide{Enter}');

    await expect(args.commands?.[0].run).toHaveBeenCalledTimes(1);
    await expect(args.onClose).toHaveBeenCalled();
    await expect(args.onSelect).not.toHaveBeenCalled();
  },
};

/** Closed: the palette renders nothing at all. */
export const Closed: Story = {
  args: { isOpen: false },
};

/** Motion enabled, so the entrance runs at its real duration. No `play`: it would race. */
export const MotionShowcase: Story = {
  parameters: { motion: 'on' },
  globals: { viewport: { value: 'sidepanelDefault' } },
};

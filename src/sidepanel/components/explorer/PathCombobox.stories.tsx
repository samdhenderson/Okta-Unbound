/**
 * Stories for the Explorer's path field.
 *
 * Every story here drives the keyboard, because the keyboard is the feature: a
 * combobox that renders correctly and cannot be operated without a mouse has not
 * been built. Each story is a real controlled consumer, so what the field does to
 * the value — where the caret lands, which region an accepted row replaces — is
 * visible in the rendered text rather than asserted against a spy.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within, fn, waitFor } from 'storybook/test';
import React from 'react';
import PathCombobox from './PathCombobox';
import type { HoleCandidate } from '@/sidepanel/apiCatalog/suggest';

/**
 * Ids for a `{groupId}` hole, one per source.
 *
 * Supplied as a prop rather than fetched: the field never talks to the org, and
 * that separation is what makes these stories worth writing.
 */
const GROUP_CANDIDATES: readonly HoleCandidate[] = [
  { kind: 'group', id: '00gFAKE000000000001', label: 'Engineering', source: 'tab' },
  {
    kind: 'group',
    id: '00gFAKE000000000002',
    label: 'Engineering Leads',
    secondary: 'Rule-fed',
    source: 'snapshot',
  },
  { kind: 'group', id: '00gFAKE000000000003', label: 'Support', source: 'search' },
];

/** A controlled host, so accepting a row actually rewrites the field. */
const Host: React.FC<{ initial?: string; candidates?: readonly HoleCandidate[] }> = ({
  initial = '',
  candidates,
}) => {
  const [value, setValue] = React.useState(initial);
  return (
    <div className="p-4 w-[420px]">
      <PathCombobox
        value={value}
        onChange={setValue}
        onSend={fn()}
        canSend
        placeholder="/api/v1/apps"
        candidates={candidates}
      />
    </div>
  );
};

const meta = {
  title: 'Components/App screens/Explorer/PathCombobox',
  component: PathCombobox,
  parameters: { layout: 'centered' },
  // Every story renders its own controlled `Host`; these satisfy the prop
  // contract for the args table and are not what the stories drive.
  args: { value: '', onChange: fn(), onSend: fn(), canSend: true },
} satisfies Meta<typeof PathCombobox>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Closed on arrival. A list that opens itself covers the page nobody asked it to. */
export const Closed: Story = {
  render: () => <Host initial="/api/v1/users" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('combobox', { name: 'API path' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await expect(canvas.queryByRole('listbox')).not.toBeInTheDocument();
  },
};

/** Focusing an empty field browses the whole catalog, under its headings. */
export const BrowsingOnFocus: Story = {
  render: () => <Host />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('combobox', { name: 'API path' }));

    const listbox = await canvas.findByRole('listbox', { name: 'Path suggestions' });
    await expect(within(listbox).getByText('Users')).toBeInTheDocument();
    await expect(within(listbox).getAllByRole('option').length).toBeGreaterThan(5);
  },
};

/** Typing narrows to what matches, and the first row is pointed at, not focused. */
export const NarrowingByPath: Story = {
  render: () => <Host />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('combobox', { name: 'API path' });
    await userEvent.type(field, '/api/v1/groups/rules');

    const options = within(await canvas.findByRole('listbox')).getAllByRole('option');
    await expect(options[0]).toHaveTextContent('/api/v1/groups/rules');
    // Focus stayed in the field: the caret is the suggester's only input.
    await expect(field).toHaveFocus();
  },
};

/** Arrow keys move the active descendant while focus stays put. */
export const PointingWithArrows: Story = {
  render: () => <Host />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('combobox', { name: 'API path' });
    await userEvent.type(field, '/api/v1/groups');
    await userEvent.keyboard('{ArrowDown}');

    const options = within(await canvas.findByRole('listbox')).getAllByRole('option');
    await expect(field).toHaveAttribute('aria-activedescendant', options[1].id);
    await expect(options[1]).toHaveAttribute('aria-selected', 'true');
    await expect(field).toHaveFocus();

    await userEvent.keyboard('{End}');
    await expect(field).toHaveAttribute('aria-activedescendant', options[options.length - 1].id);
  },
};

/** Enter accepts while the list is open — it does not send. */
export const AcceptingWithEnter: Story = {
  render: () => <Host />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('combobox', { name: 'API path' });
    await userEvent.type(field, '/api/v1/groups/rul');
    await userEvent.keyboard('{Enter}');

    await waitFor(() => expect(field).toHaveValue('/api/v1/groups/rules'));
  },
};

/** A path with a hole leaves that hole selected, so the next keystroke replaces it. */
export const SelectingTheFirstHole: Story = {
  render: () => <Host />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('combobox', { name: 'API path' }) as HTMLInputElement;
    // Typed as a word rather than as a path: `{` is userEvent's own escape
    // character, and the point of the story is what the field does with the hole.
    await userEvent.type(field, 'factors');
    await userEvent.keyboard('{Enter}');

    await waitFor(() =>
      expect(field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0)).toBe(
        '{userId}',
      ),
    );
  },
};

/** After a `?`, the list turns into this endpoint's parameters. */
export const SuggestingParameters: Story = {
  render: () => <Host />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('combobox', { name: 'API path' });
    await userEvent.type(field, '/api/v1/logs?');

    const listbox = await canvas.findByRole('listbox');
    await expect(within(listbox).getByText('Paging')).toBeInTheDocument();
    await expect(within(listbox).getByText('limit')).toBeInTheDocument();
  },
};

/** Escape closes the list and keeps every character that was typed. */
export const EscapeClosesWithoutClearing: Story = {
  render: () => <Host />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('combobox', { name: 'API path' });
    await userEvent.type(field, '/api/v1/gr');
    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(canvas.queryByRole('listbox')).not.toBeInTheDocument());
    await expect(field).toHaveValue('/api/v1/gr');

    // Alt+Down brings it back, which is the standard way back into a closed list.
    await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
    await expect(await canvas.findByRole('listbox')).toBeInTheDocument();
  },
};

/** Clicking a row accepts it, even though the click lands after a blur would. */
export const AcceptingWithTheMouse: Story = {
  render: () => <Host />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('combobox', { name: 'API path' });
    await userEvent.type(field, '/api/v1/logs');

    const listbox = await canvas.findByRole('listbox');
    await userEvent.click(within(listbox).getAllByRole('option')[0]);

    await waitFor(() => expect(field).toHaveValue('/api/v1/logs'));
  },
};

/**
 * A hole offers ids, cheapest source first: the tab you have open, then the org
 * snapshot, then a search that costs a request.
 */
export const FillingAHole: Story = {
  render: () => <Host candidates={GROUP_CANDIDATES} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('combobox', { name: 'API path' });

    // Past the last segment the catalog could still be completing, the field is
    // standing in `{groupId}` and offers ids instead of paths.
    await userEvent.type(field, '/api/v1/groups/Eng');

    const listbox = await canvas.findByRole('listbox');
    await expect(within(listbox).getByText('The page you have open')).toBeInTheDocument();

    const options = within(listbox).getAllByRole('option');
    await expect(options[0]).toHaveTextContent('Engineering');
    await expect(options[0]).toHaveTextContent('Open in your tab');

    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(field).toHaveValue('/api/v1/groups/00gFAKE000000000001'));
  },
};

/** No candidates found is an empty list, not a claim that the org has none. */
export const AHoleWithNothingFound: Story = {
  render: () => <Host candidates={[]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('combobox', { name: 'API path' });
    await userEvent.type(field, '/api/v1/groups/zzz');

    await expect(canvas.queryByRole('listbox')).not.toBeInTheDocument();
    await expect(field).toHaveAttribute('aria-expanded', 'false');
  },
};

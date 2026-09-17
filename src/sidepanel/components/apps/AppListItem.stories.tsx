import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import AppListItem from './AppListItem';
import type { AppAssignmentCounts } from '../../hooks/useOktaApi/appOperations';
import type { OktaAppListItem } from '../../../shared/schemas/okta';

const salesforce = {
  id: '0oaFAKE0001',
  name: 'salesforce',
  label: 'Salesforce',
  status: 'ACTIVE',
  signOnMode: 'SAML_2_0',
  created: '2026-01-15T09:00:00.000Z',
  lastUpdated: '2026-06-02T11:30:00.000Z',
} as OktaAppListItem;

/** A single expandable, read-only row in the Applications list. */
const meta = {
  title: 'Apps/AppListItem',
  component: AppListItem,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Collapsed it shows the display label, status badge, sign-on mode, app key and ' +
          'created date. Expanding reveals the ids and dates, an "Open in Okta" deep link ' +
          "built from the validated org origin, and the app's assignment counts — fetched " +
          'only once the row is open, then cached by app id.',
      },
    },
  },
  argTypes: {
    app: { description: 'The app to render.' },
    oktaOrigin: {
      description: 'Okta org origin, enabling the "Open in Okta" deep link when present.',
    },
    fetchAssignmentCounts: {
      description:
        "Loads this app's assignment counts; called only once the row is expanded. Must be stable.",
    },
    selected: {
      description:
        "Whether this app is in the selection basket; a ticked row paints ListRow's selected state.",
    },
    onToggleSelect: {
      description: 'Tick or untick this app. Omitted ⇒ no checkbox renders at all.',
    },
  },
  args: {
    app: salesforce,
    oktaOrigin: 'https://example.okta.com',
    fetchAssignmentCounts: fn(async (): Promise<AppAssignmentCounts | null> => ({
      users: 128,
      groups: 4,
    })),
  },
} satisfies Meta<typeof AppListItem>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An active SAML app with a full set of metadata. */
export const Default: Story = {};

/** Expanded — the detail grid, the copyable id, and the lazily-fetched assignment counts. */
export const Expanded: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Expand Salesforce' }));
    await waitFor(() =>
      expect(
        canvas.getByRole('button', {
          name: `Copy application id for Salesforce (${salesforce.id})`,
        }),
      ).toBeInTheDocument(),
    );
    await waitFor(() => expect(canvas.getByText('128 users')).toBeInTheDocument());
  },
};

/** Two app instances sharing a display label: the copy control folds the id into its accessible name, so they stay distinguishable. */
export const DuplicateLabelsStayDistinguishable: Story = {
  render: (args) => (
    <div className="space-y-2">
      <AppListItem {...args} app={{ ...salesforce, id: '0oaFAKE0001' }} />
      <AppListItem {...args} app={{ ...salesforce, id: '0oaFAKE0099' }} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggles = canvas.getAllByRole('button', { name: 'Expand Salesforce' });
    expect(toggles).toHaveLength(2);
    await userEvent.click(toggles[0]);
    await userEvent.click(toggles[1]);

    await waitFor(() =>
      expect(
        canvas.getByRole('button', { name: 'Copy application id for Salesforce (0oaFAKE0001)' }),
      ).toBeInTheDocument(),
    );
    await expect(
      canvas.getByRole('button', { name: 'Copy application id for Salesforce (0oaFAKE0099)' }),
    ).toBeInTheDocument();
  },
};

/** An inactive app — neutral status badge. */
export const Inactive: Story = {
  args: {
    app: {
      id: '0oaFAKE0002',
      name: 'workday',
      label: 'Workday HR',
      status: 'INACTIVE',
      signOnMode: 'SAML_2_0',
      created: '2026-03-01T09:00:00.000Z',
    } as OktaAppListItem,
  },
};

/** A lenient row where Okta returned only the id — the label falls back to it. */
export const MinimalFields: Story = {
  args: { app: { id: '0oaFAKE0009' } as OktaAppListItem },
};

/** No org origin known yet — the "Open in Okta" link hides itself. */
export const NoOktaOrigin: Story = {
  args: { oktaOrigin: undefined },
};

/** Assignment counts are unavailable (the count walk failed). */
export const AssignmentCountsUnavailable: Story = {
  args: {
    app: { ...salesforce, id: '0oaFAKE0011' } as OktaAppListItem,
    fetchAssignmentCounts: fn(async (): Promise<AppAssignmentCounts | null> => null),
  },
};

/**
 * Clicking anywhere in the header toggles the row, not just the trailing
 * `IconButton`. The overlay's accessible name is the shorter `Show details`, so
 * the two controls do not announce as one message doubled.
 */
export const HeaderClickToggles: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Show details' }));
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: 'Collapse Salesforce' })).toHaveAttribute(
        'aria-expanded',
        'true',
      ),
    );
    await expect(canvas.getByRole('button', { name: 'Hide details' })).toBeInTheDocument();
  },
};

/**
 * The keyboard path the header used to lack: tabbing reaches the header overlay
 * and Enter expands the row. Only the trailing `IconButton` carries
 * `aria-expanded`, so exactly one control announces the disclosure state.
 */
export const KeyboardExpandsTheHeader: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const header = canvas.getByRole('button', { name: 'Show details' });
    await expect(header).not.toHaveAttribute('aria-expanded');

    header.focus();
    await expect(header).toHaveFocus();
    await userEvent.keyboard('{Enter}');

    await waitFor(() =>
      expect(canvas.getByRole('button', { name: 'Collapse Salesforce' })).toHaveAttribute(
        'aria-expanded',
        'true',
      ),
    );
    await waitFor(() => expect(canvas.getByText('128 users')).toBeInTheDocument());
  },
};

/**
 * Space activates the header overlay too, and a second press collapses it — the
 * trailing `IconButton` follows the same state back to `false`.
 */
export const SpaceCollapsesAgain: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    canvas.getByRole('button', { name: 'Show details' }).focus();
    await userEvent.keyboard(' ');
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: 'Collapse Salesforce' })).toHaveAttribute(
        'aria-expanded',
        'true',
      ),
    );

    canvas.getByRole('button', { name: 'Hide details' }).focus();
    await userEvent.keyboard(' ');
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: 'Expand Salesforce' })).toHaveAttribute(
        'aria-expanded',
        'false',
      ),
    );
  },
};

/**
 * The checkbox needs the overlay's `relative z-10` escape hatch, since the
 * header is a `StretchedButton`: without it the checkbox would sit under the
 * overlay and clicking it would expand the row instead of ticking it. The name
 * says which app (`Select Salesforce`).
 */
export const Selectable: Story = {
  args: { onToggleSelect: fn() },
  play: async ({ args, canvas }) => {
    const box = canvas.getByRole('checkbox', { name: 'Select Salesforce' });
    await expect(box).not.toBeChecked();

    await userEvent.click(box);
    await expect(args.onToggleSelect).toHaveBeenCalledWith(salesforce.id);
    // Ticking is not expanding: the checkbox sits above the header overlay.
    await expect(canvas.getByRole('button', { name: 'Expand Salesforce' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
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
    await expect(canvas.getByRole('checkbox', { name: 'Select Salesforce' })).toBeChecked();
  },
};

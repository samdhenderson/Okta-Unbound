import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import ContextBar from './ContextBar';
import Button from './shared/Button';
import { selectionStore } from '../selection/selectionStore';

/**
 * Slim merged context header: a connection status wire, one identity row, and
 * a trailing Refresh control.
 */
const meta = {
  title: 'Sidepanel/ContextBar',
  component: ContextBar,
  tags: ['autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          "One line of top chrome: a hue-coded connection wire along the panel's top edge, the " +
          "live Okta tab's entity name, and the session-chrome controls (the Selection count, " +
          'then Refresh). The wire costs no layout height at rest and thickens into a labelled ' +
          'strip with a real Reconnect control when the connection is down.\n\n' +
          'It describes the **live tab**, never what the panel is browsing — the browsed ' +
          "entity's name reaches Refresh's accessible name and tooltip only. Presentational: " +
          'refresh and selection behaviour belong to the caller.',
      },
    },
  },
  argTypes: {
    pageType: { description: 'Detected page type; drives the label fallback and dot colour.' },
    entityName: { description: 'Display name of the detected entity, if resolved.' },
    connectionStatus: { description: 'Connection state to the Okta tab.' },
    isLoading: { description: 'Whether page context is still resolving.' },
    error: { description: 'Connection/context error message, or `null` when healthy.' },
    onRefresh: {
      description: 'Re-read whatever the panel is showing, and re-probe the live context.',
    },
    handoff: {
      description:
        "The live Okta tab's entity, offered to be opened in the panel. Rendered into the identity region in place of the plain name.",
    },
    onAcceptHandoff: { description: 'Open the offered entity in the panel.' },
    onDismissHandoff: { description: 'Decline the offer, for that entity only.' },
    refreshSubjectName: {
      description:
        "What Refresh will act on, in the reader's words. Reaches the control's tooltip and accessible name only — never visible text in the band.",
    },
    onReconnect: {
      description:
        'Reload the Okta tab to re-establish the content script, then re-detect. Shown only on error.',
    },
  },
  args: {
    pageType: 'group',
    entityName: 'Engineering Team',
    connectionStatus: 'connected',
    isLoading: false,
    error: null,
    onRefresh: fn(),
    onReconnect: fn(),
  },
} satisfies Meta<typeof ContextBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A resolved group page. */
export const Default: Story = {};

/**
 * The refresh control names its subject in its tooltip and accessible name only — the
 * band's visible readout stays about the live Okta tab, which may be a different entity.
 */
export const RefreshNamesItsSubject: Story = {
  args: {
    entityName: 'Engineering Team',
    refreshSubjectName: 'Payments Team',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const refresh = canvas.getByRole('button', { name: 'Refresh Payments Team' });
    await expect(refresh).toBeEnabled();
    await expect(refresh).toHaveAttribute('title', 'Refresh Payments Team');

    // The subject is not visible anywhere in the band — only the live tab's
    // entity is, and the two are deliberately different here.
    await expect(canvasElement).toHaveTextContent('Engineering Team');
    await expect(canvasElement).not.toHaveTextContent('Payments Team');
  },
};

/**
 * With no rung claiming the control (a section that has registered no subject),
 * the name degrades to a bare *Refresh* rather than to a deictic guess.
 */
export const RefreshUnclaimed: Story = {
  args: { refreshSubjectName: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
  },
};

/** A resolved user page (accent dot). */
export const UserPage: Story = {
  args: {
    pageType: 'user',
    entityName: 'Jordan Rivera',
  },
};

/** Context still resolving. */
export const Loading: Story = {
  args: {
    isLoading: true,
    connectionStatus: 'connecting',
    entityName: undefined,
  },
};

/** Connection/context error: the wire thickens into its labelled strip. */
export const ErrorState: Story = {
  args: {
    entityName: undefined,
    error: 'Can’t reach the Okta tab — reload it to reconnect.',
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    // The recovery control is a real, named, keyboard-reachable button — the
    // status light it replaces was `role="img"` with nothing to press, and the
    // separate Reconnect button it replaces displaced Refresh when it appeared.
    const reconnect = canvas.getByRole('button', { name: 'Reconnect' });
    reconnect.focus();
    await expect(reconnect).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onReconnect).toHaveBeenCalled();

    // Hue is not the only carrier: the strip states it in words.
    await expect(canvas.getByText('Not connected to the Okta tab')).toBeInTheDocument();
  },
};

/**
 * Refresh keeps its place whether the connection is healthy or down: the recovery
 * control lives in the band above the row, and the identity region absorbs the
 * change.
 */
export const ControlsDoNotMoveOnFailure: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Present and named identically in the healthy state rendered here;
    // `ErrorState` renders the same control beside a Reconnect added in a
    // different band. Position itself is not assertable in this runner.
    await expect(canvas.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
  },
};

/**
 * With no tab to reconnect to, the strip states the status and offers nothing — an
 * action known to be impossible is omitted, not shipped disabled.
 */
export const ErrorWithNoTabToReconnect: Story = {
  args: {
    entityName: undefined,
    error: 'Can’t reach the Okta tab — reload it to reconnect.',
    onReconnect: undefined,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Not connected to the Okta tab')).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: 'Reconnect' })).not.toBeInTheDocument();
  },
};

/**
 * The handoff offer: the identity region morphs into a pressable version of the name
 * it already shows, and Refresh does not move.
 */
export const HandoffGroup: Story = {
  args: {
    handoff: { kind: 'group', id: '00gFAKE0001', name: 'Payments Team' },
    onAcceptHandoff: fn(),
    onDismissHandoff: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole('button', { name: /Open Payments Team in Groups/ }));
    await expect(args.onAcceptHandoff).toHaveBeenCalled();

    // Refresh is still exactly the control it was.
    await expect(canvas.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
  },
};

/** The user case. */
export const HandoffUser: Story = {
  args: {
    pageType: 'user',
    handoff: { kind: 'user', id: '00uFAKE0001', name: 'user@example.com' },
    onAcceptHandoff: fn(),
    onDismissHandoff: fn(),
  },
};

/** An app, proving the affordance is not user-only. */
export const HandoffApp: Story = {
  args: {
    pageType: 'app',
    handoff: { kind: 'app', id: '0oaFAKE0001', name: 'Salesforce' },
    onAcceptHandoff: fn(),
    onDismissHandoff: fn(),
  },
};

/**
 * The offer's full life: it appears, declining hides it for that entity only, and
 * pointing the live Okta tab at a different one brings it back.
 */
export const HandoffDismissAndReturn: Story = {
  render: function HandoffLifecycle(args) {
    const [live, setLive] = useState({ id: '00gFAKE0001', name: 'Payments Team' });
    const [dismissedId, setDismissedId] = useState<string | null>(null);

    return (
      <div>
        <ContextBar
          {...args}
          entityName={live.name}
          handoff={live.id === dismissedId ? null : { kind: 'group', id: live.id, name: live.name }}
          onDismissHandoff={() => setDismissedId(live.id)}
        />
        {/* Stands in for the reader navigating the live Okta tab. */}
        <Button
          size="sm"
          className="m-2"
          onClick={() => setLive({ id: '00gFAKE0002', name: 'Finance Team' })}
        >
          Move the live tab
        </Button>
      </div>
    );
  },
  args: { onAcceptHandoff: fn(), onDismissHandoff: fn() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(
      canvas.getByRole('button', { name: /Open Payments Team in Groups/ }),
    ).toBeInTheDocument();

    await userEvent.click(canvas.getByRole('button', { name: 'Dismiss Payments Team' }));
    await expect(
      canvas.queryByRole('button', { name: /Open Payments Team in Groups/ }),
    ).not.toBeInTheDocument();

    await userEvent.click(canvas.getByRole('button', { name: 'Move the live tab' }));
    await expect(
      canvas.getByRole('button', { name: /Open Finance Team in Groups/ }),
    ).toBeInTheDocument();
  },
};

/**
 * Nothing to hand over: an admin console page carries no entity, so the region falls
 * back to its plain readout rather than a control that would only refuse.
 */
export const HandoffAbsentOnAdminPage: Story = {
  args: {
    pageType: 'admin',
    entityName: undefined,
    handoff: null,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Okta Admin')).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: /^Open / })).not.toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: /^Dismiss / })).not.toBeInTheDocument();
  },
};

/**
 * Session chrome, both members (ADR-0005). The Selection count sits left of
 * Refresh and grows leftward out of flow, so a label that changes on every tick
 * never moves Refresh. Position is not assertable in this runner, so this story
 * pins what is: both controls present, and Refresh's name unchanged beside a count.
 */
export const SessionChrome: Story = {
  args: { onOpenSelection: fn() },
  beforeEach: () => {
    selectionStore.clearAll();
    selectionStore.toggle({ kind: 'user', id: '00uFAKE0001', name: 'Dana Example' });
    selectionStore.toggle({ kind: 'user', id: '00uFAKE0002', name: 'Rowan Example' });
    selectionStore.toggle({ kind: 'group', id: '00gFAKE0001', name: 'Payments Team' });
    return () => selectionStore.clearAll();
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    // The whole breakdown is in the accessible name at rest, so the hover
    // expansion reveals a convenience, never the only route to a fact.
    await expect(
      canvas.getByRole('button', { name: '2 users and 1 group selected' }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();

    // Not proven here: the hover breakdown is drawn over this button, so a panel
    // that took pointer events would swallow the click. This runner loads no CSS,
    // so the click lands regardless; what code enforces is the panel's permanent
    // `pointer-events-none`.
    await userEvent.click(canvas.getByRole('button', { name: '2 users and 1 group selected' }));
    await expect(args.onOpenSelection).toHaveBeenCalledTimes(1);
  },
};

/**
 * Nothing ticked: the count is **absent, not `(0)`** (`docs/claims.md`), and Refresh
 * is alone in the trailing group.
 */
export const SessionChromeWithEmptyBasket: Story = {
  args: { onOpenSelection: fn() },
  beforeEach: () => {
    selectionStore.clearAll();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: /selected$/ })).not.toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
  },
};

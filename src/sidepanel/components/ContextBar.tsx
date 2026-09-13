/**
 * @module sidepanel/components/ContextBar
 * @description One line of chrome: what the live Okta tab is on, and the refresh
 * that acts on it.
 *
 * The bar is one line — a subject (a name) and the two verbs. Per-entity identity
 * belongs to `PageHeader` in the content below, never here: this bar's subject is
 * the live tab, not a record to transcribe.
 *
 * **Connection is a wire, not a row.** A hairline spans the panel's top edge,
 * carrying hue at rest and costing zero layout height (absolutely positioned inside
 * the row's own top padding). Degraded, it thickens and discloses a labelled strip
 * holding the keyboard-reachable *Reconnect* control. Two properties follow: the
 * trailing verb group never moves (`shrink-0`, with everything variable to its left
 * or in a band above), and hue is never the only carrier — the status is stated in
 * words through a `role="status"` line at all times.
 *
 * **The identity region morphs; the verbs do not.** When the live Okta tab is on
 * something the panel can open, the region turns into the offer to open it — the
 * same name made pressable, plus a control to decline — and costs no extra row. It
 * offers and never navigates, declining is scoped to that one entity, and a
 * different entity brings the offer back. The logic lives in
 * {@link module:sidepanel/hooks/useEntityHandoff}; this component renders it.
 */
import React from 'react';
import { Button, IconButton } from './shared';
import Icon from './shared/Icon';
import SelectionSummary from '../selection/SelectionSummary';
import { KIND_ICON, destinationLabel } from './home/jumpDestinations';
import type { ConnectionStatus } from '../hooks/useOktaTabContext';
import type { PageType } from '../hooks/useOktaPageContext';
import type { HandoffOffer } from '../hooks/useEntityHandoff';

/** Props for {@link ContextBar}. */
interface ContextBarProps {
  /** Detected page type; drives the label fallback and dot colour. */
  pageType: PageType;
  /** Display name of the detected entity, if resolved. */
  entityName?: string;
  /** Connection state to the Okta tab. */
  connectionStatus: ConnectionStatus;
  /** Whether page context is still resolving. */
  isLoading: boolean;
  /** Connection/context error message, or `null` when healthy. */
  error: string | null;
  /** Re-read whatever the panel is showing, and re-probe the live context. */
  onRefresh: () => void;
  /**
   * What {@link ContextBarProps.onRefresh} will act on, in the reader's words —
   * `Payments Team`, `the apps list`. Supplied by the rung on screen through
   * `useRefreshSubject`; `undefined` when no rung has claimed the control.
   *
   * Reaches the control's `title` and accessible name and **nothing else**. Never
   * rendered as visible text, a badge or a count: this band's readout describes the
   * live Okta tab, and printing the browsed entity's name beside it converges two
   * subjects the shell keeps apart.
   */
  refreshSubjectName?: string | null;
  /**
   * Reload the Okta tab to re-establish the content script, then re-detect. The
   * control lives in the status wire's disclosed strip and appears only while there
   * is a connection error. Omit when there is no tab to reconnect to.
   */
  onReconnect?: () => void;

  /**
   * Open the surface that reviews and prunes the selection basket.
   *
   * Omit it and no selection control is drawn at all — a verb with no wired
   * handler is not shipped disabled, it is left out (`docs/claims.md`). The
   * control is also absent whenever the basket is empty, which is
   * `SelectionSummaryButton`'s own rule rather than this prop's.
   */
  onOpenSelection?: () => void;
  /**
   * The live Okta tab's entity, offered to be opened in the panel, or `null`/omitted
   * when there is nothing to hand over. Rendered **into the identity region**, in
   * place of the plain name, so it costs no row of its own.
   */
  handoff?: HandoffOffer | null;
  /** Open the offered entity in the panel. Required when `handoff` is supplied. */
  onAcceptHandoff?: () => void;
  /** Decline the offer for that entity only. Required when `handoff` is supplied. */
  onDismissHandoff?: () => void;
}

// One distinct hue per detected entity kind. `warning` reads as a *category* here,
// not a severity: it is the only token visually distinct from the group/user/app
// trio, and danger is reserved for the disconnected state.
const WIRE_COLOR: Record<PageType, string> = {
  group: 'var(--color-primary)',
  user: 'var(--color-accent)',
  app: 'var(--color-success)',
  policy: 'var(--color-warning)',
  admin: 'var(--color-neutral-500)',
  unknown: 'var(--color-neutral-500)',
};

const NO_ENTITY_LABEL: Record<PageType, string> = {
  group: 'No group selected',
  user: 'No user selected',
  app: 'No app selected',
  policy: 'No policy detected',
  admin: 'Okta Admin',
  unknown: 'No context',
};

/**
 * Renders the slim merged context header: a status wire, one identity row, and
 * the trailing verb group. Presentational — refresh, reconnect, the handoff offer
 * and the refresh subject are owned by the caller (`App`).
 */
const ContextBar: React.FC<ContextBarProps> = ({
  pageType,
  entityName,
  connectionStatus,
  isLoading,
  error,
  onRefresh,
  refreshSubjectName,
  onReconnect,
  onOpenSelection,
  handoff,
  onAcceptHandoff,
  onDismissHandoff,
}) => {
  const displayName = error
    ? 'Not connected'
    : isLoading
      ? 'Loading…'
      : entityName || NO_ENTITY_LABEL[pageType];

  const isSettling = connectionStatus === 'connecting' || isLoading;

  const wireColor = error
    ? 'var(--color-danger)'
    : isSettling
      ? 'var(--color-warning)'
      : WIRE_COLOR[pageType];

  const connectionText = error ? 'Disconnected' : isSettling ? 'Connecting…' : 'Connected';

  // Only a genuine failure thickens the wire into a strip: disclosing a band for a
  // probe still settling would move the panel's top edge on every live navigation.
  const degraded = Boolean(error);

  // Names the subject, never renders it. See `refreshSubjectName`'s doc.
  const refreshLabel = refreshSubjectName ? `Refresh ${refreshSubjectName}` : 'Refresh';

  return (
    // No border of its own: this is the first band of the top-chrome slab. The rail
    // beneath it carries the one rule that closes the slab (see `TabNavigation`).
    <div className="relative bg-white" style={{ fontFamily: 'var(--font-primary)' }}>
      {/* The status wire. `absolute` so it paints inside the row's own top padding
          and costs no layout height at rest. Purely visual, hence `aria-hidden`: the
          status reaches assistive technology in words through the `role="status"`
          line below, not through this hue. */}
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 transition-all duration-(--dur-instant) ease-(--ease-standard) ${degraded ? 'h-1.5' : 'h-1'} ${isSettling ? 'animate-pulse' : ''}`}
        style={{ backgroundColor: wireColor }}
      />
      <span className="sr-only" role="status">
        {connectionText}
      </span>

      {/* Degraded, the wire thickens into a labelled strip carrying the recovery
          control — the status and the remedy as one object. `.disclose` animates
          `grid-template-rows`, so layout never jumps to make room. */}
      <div className="disclose" data-open={degraded ? 'true' : 'false'}>
        <div>
          <div className="px-(--sp-gutter) pt-2 pb-1.5 flex items-center gap-(--sp-inline) bg-danger-light">
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-danger-text">
              Not connected to the Okta tab
            </span>
            {onReconnect && (
              <Button
                variant="secondary"
                size="sm"
                icon="refresh"
                onClick={onReconnect}
                title="Reload the Okta tab to re-establish the connection"
              >
                Reconnect
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="px-(--sp-gutter) py-1.5 flex items-center gap-2">
        {/* The identity region, which morphs rather than growing. Both forms are
            `flex-1 min-w-0` and truncate, so the trailing verb group never moves. */}
        {handoff ? (
          <div className="min-w-0 flex-1 flex items-center gap-(--sp-inline)">
            <Button
              variant="ghost"
              size="sm"
              icon={KIND_ICON[handoff.kind]}
              onClick={onAcceptHandoff}
              className="min-w-0"
              // The visible label is a noun, so on its own it says nothing about
              // what pressing it does — and `title` on an element with content
              // becomes the accessible description, not the name.
              ariaLabel={`Open ${handoff.name} in ${destinationLabel(handoff.kind)}`}
              title={`Open ${handoff.name} in ${destinationLabel(handoff.kind)}`}
            >
              <span className="min-w-0 truncate">{handoff.name}</span>
              <Icon type="handoff" size="sm" />
            </Button>
            <IconButton
              label={`Dismiss ${handoff.name}`}
              onClick={onDismissHandoff}
              variant="ghost"
              size="sm"
              title="Keep browsing what is on screen"
            >
              <Icon type="close" size="sm" />
            </IconButton>
          </div>
        ) : (
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-neutral-900">
            {displayName}
          </span>
        )}

        {/* This group is `shrink-0` and always in the same pixel, so the control
            under the reader's pointer never changes identity. */}
        <div className="relative flex items-center gap-1 shrink-0">
          {/* Session chrome, left of Refresh (ADR-0005). Its count changes on every tick
              anywhere in the panel, so it grows leftward and out of flow over the
              identity region rather than reflowing the row: Refresh stays in the
              same pixel and the band gains no height. It subscribes to the basket
              itself, so a tick repaints one number rather than the shell. */}
          {onOpenSelection && <SelectionSummary onOpen={onOpenSelection} />}
          <IconButton
            label={refreshLabel}
            onClick={onRefresh}
            variant="ghost"
            size="sm"
            title={refreshLabel}
          >
            <Icon type="refresh" size="sm" className={isLoading ? 'animate-spin' : ''} />
          </IconButton>
        </div>
      </div>
    </div>
  );
};

export default ContextBar;

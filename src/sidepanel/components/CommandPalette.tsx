/**
 * @module sidepanel/components/CommandPalette
 * @description The ⌘K palette's data half: everything
 * {@link module:sidepanel/components/TabJumpPalette} renders but does not own.
 *
 * The split keeps the palette itself a props-in component, renderable in stories and
 * tests with no API client, IndexedDB, or navigation context.
 *
 * This component is mounted at the shell for the whole session, because the ⌘K
 * listener has to be — so "mounted" says nothing about whether the user is looking
 * at it, and its cost is gated on `isOpen` twice: `enabled: isOpen` on the resolver,
 * so a query left in the field does not keep fanning out over the org from a closed
 * dialog, and `isOpen` again at the shell, feeding
 * {@link module:sidepanel/contexts/OrgEntityIndexContext}'s `enabled`.
 */
import React, { useCallback, useMemo } from 'react';
import TabJumpPalette, { type CommandRow, type SectionMeta } from './TabJumpPalette';
import { useOktaApi } from '../hooks/useOktaApi';
import { useEntitySearchSources } from '../hooks/useEntitySearchSources';
import { useJumpResolver, JUMP_SEARCH_MIN_CHARS, type JumpKind } from '../hooks/useJumpResolver';
import { useEntityNavigation } from '../contexts/NavigationContext';
import { useOrgEntityIndex } from '../contexts/OrgEntityIndexContext';
import { navigationTarget } from './home/jumpDestinations';
import type { JumpResult } from '../hooks/useJumpResolver';
import type { TabType } from '../tabs';

/**
 * The kinds ⌘K searches — every kind the panel can open. Module-level because
 * {@link module:sidepanel/hooks/useEntitySearchSources} memoizes on this reference;
 * an inline literal would re-issue the whole fan-out on every render.
 */
const PALETTE_JUMP_KINDS = ['group', 'app', 'rule', 'policy', 'user'] as const;

/** Props for {@link CommandPalette}. */
export interface CommandPaletteProps {
  /** Whether the palette is open. Gates every cost this component can incur. */
  isOpen: boolean;
  /** Close the palette. Typically `useCommandPalette().close`. */
  onClose: () => void;
  /** Open the user guide in a new tab. Rendered as a command row. */
  onOpenGuide: () => void;
  /**
   * Play Home's greeting again and offer the guide once more. Rendered as a
   * command row.
   */
  onReplayWelcome: () => void;
  /** The section currently on screen. */
  activeTab: TabType;
  /** Jump to a section — the same handler the icon rail uses. */
  onSelect: (tab: TabType) => void;
  /** Live Okta tab the background routes through. */
  targetTabId: number | null;
  /** Connected org origin. Scopes the snapshot read and the Okta fallback links. */
  oktaOrigin?: string | null;
}

/** Wire the ⌘K palette to the org. */
const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  onOpenGuide,
  onReplayWelcome,
  activeTab,
  onSelect,
  targetTabId,
  oktaOrigin,
}) => {
  const nav = useEntityNavigation();

  // No `onResult`/`onProgress`: the facade memoizes its operations on those
  // callbacks' identities, and this surface has nowhere to render either.
  const api = useOktaApi({ targetTabId, oktaOrigin: oktaOrigin ?? undefined });

  // The shell's one mount, read here rather than opened here — `App` passes this
  // palette's `isOpen` into the provider's `enabled`, so a closed palette drives no
  // sync of its own.
  const index = useOrgEntityIndex();

  const { searchers, fetchers } = useEntitySearchSources({
    api,
    index,
    kinds: PALETTE_JUMP_KINDS,
  });

  const jump = useJumpResolver({ index, searchers, fetchers, enabled: isOpen });

  const { setQuery, clear } = jump;

  const handleClose = useCallback(() => {
    // Re-opening starts clean, matching the sections half.
    clear();
    onClose();
  }, [clear, onClose]);

  const handleEntitySelect = useCallback(
    (result: JumpResult) => {
      nav.navigateTo({ type: navigationTarget(result.kind), id: result.id });
    },
    [nav],
  );

  const canReach = useCallback(
    (kind: JumpKind) => nav.canNavigateTo(navigationTarget(kind)),
    [nav],
  );

  // Which sections can say "from snapshot", and which of those are still
  // provisional. Users and policies are always live: users are not stored at all,
  // and policies are not a snapshot collection.
  const sectionMeta = useMemo<Partial<Record<JumpKind, SectionMeta>>>(
    () => ({
      group: { fromSnapshot: false, complete: true },
      rule: { fromSnapshot: true, complete: index.isAuthoritative('rule') },
      app: { fromSnapshot: true, complete: index.isAuthoritative('app') },
      policy: { fromSnapshot: false, complete: true },
      user: { fromSnapshot: false, complete: true },
    }),
    [index],
  );

  // The verbs with no destination, listed after the sections. Memoized on the
  // handlers so the palette's row list keeps its identity between renders.
  const commands = useMemo<ReadonlyArray<CommandRow>>(
    () => [
      { id: 'open-guide', label: 'Open the user guide', icon: 'book', run: onOpenGuide },
      {
        id: 'replay-welcome',
        label: 'Replay the welcome',
        icon: 'sparkles',
        run: onReplayWelcome,
      },
    ],
    [onOpenGuide, onReplayWelcome],
  );

  return (
    <TabJumpPalette
      isOpen={isOpen}
      onClose={handleClose}
      activeTab={activeTab}
      onSelect={onSelect}
      onEntityQueryChange={setQuery}
      entityMode={jump.mode}
      entityResults={jump.results}
      entityError={jump.error}
      onEntitySelect={handleEntitySelect}
      canReach={canReach}
      sectionMeta={sectionMeta}
      commands={commands}
      oktaOrigin={oktaOrigin}
      entityMinChars={JUMP_SEARCH_MIN_CHARS}
    />
  );
};

export default CommandPalette;

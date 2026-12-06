/**
 * @module sidepanel/components/panelTop/launchpadModel
 * @description The shapes the launchpad renders, shared by its presentational pieces and the
 * hooks that feed them.
 *
 * @remarks
 * - Every verb arrives as one of these with its handler attached, so a verb with no wired
 *   handler cannot be expressed. It is simply not in the list (`docs/claims.md`, "Absent is
 *   not zero").
 *
 * @see docs/page-shell.md
 */
import type { IconType } from '../shared/Icon';
import type { JumpKind } from '../../hooks/useJumpResolver';
import { TAB_DEFS, type TabType } from '../../tabs';
import type { OktaSession } from './resolveOktaContext';

/** One section in the launchpad's **Go to** grid. `TabDef` satisfies it. */
export interface LaunchpadSection {
  /** The section's tab id, handed back on select. */
  id: TabType;
  /** Visible label. */
  label: string;
  /** Glyph from the shared `Icon` registry. */
  icon: IconType;
}

/**
 * A verb with no destination: an entity action ("Open in new tab") or a panel
 * command ("Open the user guide"). The launchpad closes itself after `run`.
 */
export interface LaunchpadVerb {
  /** Stable id, for keys and tests. */
  id: string;
  /** Visible label, and the text panel-command search matches on. */
  label: string;
  /** Glyph from the shared `Icon` registry. */
  icon: IconType;
  /** What choosing the verb does. */
  run: () => void;
  /**
   * The verb opens (or is about) an Okta tab: it wears the `okta-ring` glyph,
   * and pointing at it lifts the ring in the panel top's Okta context.
   */
  opensOkta?: boolean;
}

/** An entity the launchpad can open: a recent, or a search result. */
export interface LaunchpadEntity {
  /** Which kind of entity, deciding the type tag. */
  kind: JumpKind;
  /** The Okta id. */
  id: string;
  /** Primary line. */
  name: string;
  /** Secondary line, such as a description or an email. Omitted when there is none. */
  secondary?: string;
}

/** `kind:id`: one entity's identity across recents, results and the Okta tab. */
export type LaunchpadEntityKey = `${JumpKind}:${string}`;

/** The identity key for an entity. */
export function entityKeyOf(entity: Pick<LaunchpadEntity, 'kind' | 'id'>): LaunchpadEntityKey {
  return `${entity.kind}:${entity.id}`;
}

/** Singular type tag shown at a row's right edge. */
export const KIND_TAG: Readonly<Record<JumpKind, string>> = {
  group: 'Group',
  user: 'User',
  app: 'App',
  rule: 'Rule',
  policy: 'Policy',
};

/** One row in search mode: an entity to open, or a panel command to run. */
export type LaunchpadResultItem =
  { type: 'entity'; entity: LaunchpadEntity } | { type: 'command'; command: LaunchpadVerb };

/**
 * What a result group's count is allowed to say. Every source behind a group is
 * a capped read, so a full page cannot be read as the whole population
 * (`docs/claims.md`, "A page is not a total").
 *
 * - `none`: no figure (the Recent list, which is not an answer to the query).
 * - `all`: the sources returned less than a page, so these are every match.
 * - `first`: a source returned a full page; these are the first `n` rows and nothing is said
 *   about the rest.
 */
export type LaunchpadGroupCount =
  { kind: 'none' } | { kind: 'all'; n: number } | { kind: 'first'; n: number };

/** One eyebrowed group of search rows. */
export interface LaunchpadResultGroup {
  /** Stable id: an entity kind, `recent`, or `panel`. */
  id: JumpKind | 'recent' | 'panel';
  /** Eyebrow text. */
  label: string;
  /** The rows, already ordered. Never empty: an empty group is omitted. */
  items: ReadonlyArray<LaunchpadResultItem>;
  /** What the right edge of the eyebrow states. */
  count: LaunchpadGroupCount;
}

/**
 * Where search stands, for the line under the results.
 *
 * - `idle`: the box is empty; Recent shows.
 * - `below-floor`: fewer characters than the org search acts on.
 * - `id-ready`: the box holds an Okta id, which resolves on Enter. Never "nothing matches":
 *   an id has not been looked up until then.
 * - `searching`: the org search is in flight.
 * - `settled`: the search has answered (possibly with nothing).
 * - `error`: the search failed.
 */
export type LaunchpadSearchStatus =
  'idle' | 'below-floor' | 'id-ready' | 'searching' | 'settled' | 'error';

/**
 * The session the launchpad's head describes. The colour of the session line is chosen from
 * this, never from the line's text.
 */
export type LaunchpadSessionKind = 'live' | 'readonly' | 'expiring' | 'lost' | 'none';

/**
 * **Go to**: every section, Selection included. The selection count reaches Selection only
 * while something is ticked; Go to is how saved Collections are reached with nothing ticked
 * (an empty selection opens on Collections). Read by the panel and by the user guide's
 * frames, so the two list the same sections.
 */
export const LAUNCHPAD_SECTIONS: ReadonlyArray<LaunchpadSection> = TAB_DEFS;

/** The head's session line and its ink, per session state. */
export const LAUNCHPAD_SESSION_LINE: Readonly<
  Record<OktaSession, { kind: LaunchpadSessionKind; line: string }>
> = {
  live: { kind: 'live', line: 'Connected to the Okta tab' },
  connecting: { kind: 'none', line: 'Connecting to the Okta tab' },
  'no-tab': { kind: 'none', line: 'Open an Okta admin page in this window' },
  unreachable: { kind: 'none', line: 'Can’t reach the Okta tab · reload it to reconnect' },
  'signed-out': { kind: 'lost', line: 'Session ended · sign in on the Okta tab' },
};

/** The Okta tab's entity, when it differs from the panel's. */
export interface LaunchpadOffer {
  /** The entity's display name. */
  name: string;
  /** Bring the Okta tab's entity into the panel. */
  onShowHere: () => void;
}

/** Flatten groups into the one index space the highlight moves through. */
export function flattenGroups(
  groups: ReadonlyArray<LaunchpadResultGroup>,
): ReadonlyArray<LaunchpadResultItem> {
  return groups.flatMap((group) => group.items);
}

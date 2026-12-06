/**
 * @module sidepanel/components/panelTop/launchpadSearch
 * @description Pure derivations behind the launchpad's search mode: which line to show under
 * the results, and how the resolver's flat rows become the eyebrowed groups the launchpad
 * renders.
 *
 * @remarks
 * - I/O-free, so the rules are testable without an API client. The hook that feeds them is
 *   {@link module:sidepanel/components/panelTop/useLaunchpadSearch}.
 *
 * @see docs/page-shell.md
 */
import type { JumpKind, JumpMode, JumpResult } from '../../hooks/useJumpResolver';
import type {
  LaunchpadEntity,
  LaunchpadGroupCount,
  LaunchpadResultGroup,
  LaunchpadSearchStatus,
  LaunchpadVerb,
} from './launchpadModel';

/**
 * The most rows any one search source returns: the live `q=` searches send `limit=20`, and the
 * snapshot's `searchByName` and the policy filter cap at the same figure. A group at or past
 * it may be holding rows back.
 */
export const SEARCH_PAGE_SIZE = 20;

/**
 * Result groups in render order. Fixed rather than sorted by count: a list whose groups
 * reorder as you type is unreadable.
 */
export const RESULT_GROUP_ORDER: ReadonlyArray<{ kind: JumpKind; label: string }> = [
  { kind: 'group', label: 'Groups' },
  { kind: 'user', label: 'Users' },
  { kind: 'app', label: 'Apps' },
  { kind: 'rule', label: 'Rules' },
  { kind: 'policy', label: 'Policies' },
];

/** The answer a search last settled on, and the query it answered. */
export interface SettledSearch {
  /** The trimmed query the resolver actually ran. */
  needle: string;
  /** How it ended. */
  mode: Extract<JumpMode, 'results' | 'error'>;
  /** Its rows (empty on `error`). */
  results: ReadonlyArray<JumpResult>;
}

/** Inputs to {@link deriveSearchStatus}. */
export interface SearchStatusInput {
  /** The trimmed query in the box. */
  trimmed: string;
  /** Whether that query is a well-formed Okta id (resolved on Enter). */
  isIdQuery: boolean;
  /** What the resolver is doing now. */
  mode: JumpMode;
  /** The last settled answer, or `null` before any. */
  settled: SettledSearch | null;
  /** Shortest name query the org search acts on. */
  minChars: number;
}

/**
 * Where search stands. A settled answer only counts when it answered the query in the box:
 * rows for "eng" must not be described as the answer to "engi".
 */
export function deriveSearchStatus({
  trimmed,
  isIdQuery,
  mode,
  settled,
  minChars,
}: SearchStatusInput): LaunchpadSearchStatus {
  if (trimmed === '') return 'idle';
  const answered = settled !== null && settled.needle === trimmed;
  if (answered && settled.mode === 'error') return 'error';
  if (isIdQuery) {
    if (answered) return 'settled';
    return mode === 'resolving' ? 'searching' : 'id-ready';
  }
  if (trimmed.length < minChars) return 'below-floor';
  return answered ? 'settled' : 'searching';
}

/** A resolver row as the launchpad shows it. */
export function toLaunchpadEntity(result: JumpResult): LaunchpadEntity {
  return {
    kind: result.kind,
    id: result.id,
    name: result.name,
    ...(result.secondary ? { secondary: result.secondary } : {}),
  };
}

/** What a group's eyebrow may state about `n` rows from capped sources. */
export function groupCount(n: number, pageSize: number = SEARCH_PAGE_SIZE): LaunchpadGroupCount {
  return n >= pageSize ? { kind: 'first', n } : { kind: 'all', n };
}

/** Inputs to {@link buildResultGroups}. */
export interface BuildResultGroupsInput {
  /** The trimmed query. Empty shows Recent. */
  trimmed: string;
  /** Entity rows to group: the settled rows, held while a refinement runs. */
  results: ReadonlyArray<JumpResult>;
  /** Recently opened entities, current one already excluded. */
  recents: ReadonlyArray<LaunchpadEntity>;
  /** Panel commands, matched on label. */
  commands: ReadonlyArray<LaunchpadVerb>;
}

/**
 * Group search rows for the launchpad: Groups → Users → Apps → Rules → Policies, then the
 * Panel commands whose label matches. Empty groups are omitted. With an empty query, the one
 * group is Recent.
 */
export function buildResultGroups({
  trimmed,
  results,
  recents,
  commands,
}: BuildResultGroupsInput): LaunchpadResultGroup[] {
  if (trimmed === '') {
    if (recents.length === 0) return [];
    return [
      {
        id: 'recent',
        label: 'Recent',
        items: recents.map((entity) => ({ type: 'entity' as const, entity })),
        count: { kind: 'none' },
      },
    ];
  }

  const groups: LaunchpadResultGroup[] = [];
  for (const { kind, label } of RESULT_GROUP_ORDER) {
    const forKind = results.filter((result) => result.kind === kind);
    if (forKind.length === 0) continue;
    groups.push({
      id: kind,
      label,
      items: forKind.map((result) => ({
        type: 'entity' as const,
        entity: toLaunchpadEntity(result),
      })),
      count: groupCount(forKind.length),
    });
  }

  const needle = trimmed.toLowerCase();
  const matched = commands.filter((command) => command.label.toLowerCase().includes(needle));
  if (matched.length > 0) {
    groups.push({
      id: 'panel',
      label: 'Panel',
      items: matched.map((command) => ({ type: 'command' as const, command })),
      // A local, complete list: every match is here.
      count: { kind: 'all', n: matched.length },
    });
  }
  return groups;
}

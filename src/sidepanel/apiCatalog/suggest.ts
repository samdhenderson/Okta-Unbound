/**
 * @module sidepanel/apiCatalog/suggest
 * @description What to offer for a given field value and caret position, and what
 * the field becomes when one of those offers is accepted.
 *
 * Deliberately pure and React-free. The combobox that renders this owns focus,
 * ARIA and keys; every decision about *what the list says* is decided here, where
 * it can be tested without a DOM and where the awkward cases — a caret in the
 * middle of a parameter name, a value already typed, a query string the reader
 * moved back into — are ordinary function calls rather than typing simulations.
 *
 * The field is read as three regions, decided by the caret and the first `?`:
 *
 * - at or before the `?`, the reader is editing the **path**;
 * - after it and before a segment's `=`, a **parameter name**;
 * - after that `=`, that parameter's **value**.
 *
 * Nothing here consults the org, the live tab, or the network. Filling a `{hole}`
 * needs all three and is a separate mode, added on top of this one.
 */
import { CATALOG_GROUPS, CATALOG_GROUP_LABEL } from './groups';
import {
  findEndpoint,
  parseHoles,
  matchesTemplate,
  HOLE_KINDS,
  type HoleKind,
} from './pathTemplate';
import { CATALOG_ENDPOINTS } from './registry';
import { resolveParams } from './resolve';
import type { CatalogEndpoint, CatalogParam, ParamGroup } from './types';

/** Which region of the field the caret is in. */
export type SuggestMode = 'path' | 'param-name' | 'param-value' | 'hole';

/**
 * One id the reader could put in a hole, supplied by the caller.
 *
 * The candidates come from three places — the Okta tab that is open, the org
 * snapshot already in memory, and a name search — and this module knows about
 * none of them. It is handed a list and decides which rows to show, so the
 * awkward part stays testable without a network, a tab, or a snapshot.
 */
export interface HoleCandidate {
  /** What this candidate is, matched against the hole's kind. */
  readonly kind: HoleKind;
  /** The id that goes into the path. */
  readonly id: string;
  /** What to call it. */
  readonly label: string;
  /** A second line: a status, a login, a description. */
  readonly secondary?: string;
  /** Where it came from, which is also what the row's right edge says. */
  readonly source: 'tab' | 'snapshot' | 'search';
}

/** What each source is called at the right edge of a row. */
const SOURCE_LABEL: Readonly<Record<HoleCandidate['source'], string>> = {
  tab: 'Open in your tab',
  snapshot: 'From the org snapshot',
  search: 'Found by search',
};

/** Heading each source's run opens with. */
const SOURCE_HEADING: Readonly<Record<HoleCandidate['source'], string>> = {
  tab: 'The page you have open',
  snapshot: 'Already loaded',
  search: 'Search results',
};

/** Source order: free first, then free, then the one that costs a request. */
const SOURCE_RANK: ReadonlyArray<HoleCandidate['source']> = ['tab', 'snapshot', 'search'];

/** The largest number of rows a single list will carry. */
export const MAX_ROWS = 50;

/** One offered row. Presentation-neutral: no icons, no class names, no elements. */
export interface SuggestRow {
  /** Stable within one suggestion, for React keys and `aria-activedescendant`. */
  readonly id: string;
  /** What the row is, which the renderer turns into a glyph. */
  readonly kind: 'endpoint' | 'param' | 'value' | 'hole';
  /** The primary line. */
  readonly label: string;
  /** The explanatory second line, when there is one. */
  readonly secondary?: string;
  /** The right-edge mark — a method, a default, a maximum. */
  readonly trailing?: string;
  /** Heading this row opens a run under. Only the first row of a run carries one. */
  readonly heading?: string;
  /** Text that replaces the region when this row is accepted. */
  readonly insert: string;
  /**
   * Range within {@link SuggestRow.insert} to leave selected — a `{hole}` the
   * reader is expected to overtype. Absent means "put the caret at the end".
   */
  readonly select?: readonly [number, number];
  /** Whether accepting this row should leave the list open in the next mode. */
  readonly reopen?: true;
}

/** Everything the combobox needs for one keystroke. */
export interface Suggestion {
  /** Which region the caret is in. */
  readonly mode: SuggestMode;
  /**
   * The hole the caret is standing in, when it is standing in one. The caller
   * reads this to decide what to go and fetch — which is why it carries the kind
   * and the text typed so far, not just a token name.
   */
  readonly hole?: { readonly token: string; readonly kind: HoleKind; readonly query: string };
  /** Start of the region an accepted row replaces. */
  readonly replaceFrom: number;
  /** End of that region. */
  readonly replaceTo: number;
  /** The rows to show, already ordered and capped at {@link MAX_ROWS}. */
  readonly rows: readonly SuggestRow[];
  /** Whether more rows matched than are being shown. */
  readonly truncated: boolean;
}

/** Group display order, as a rank, so rows sort into the browse order. */
const GROUP_RANK = new Map(CATALOG_GROUPS.map((group, index) => [group.id, index]));

/**
 * Parameter headings in the order they are offered.
 *
 * Paging first because `limit` is the parameter that turns a truncated answer
 * into a complete one, and the reason most requests need a second attempt.
 */
const PARAM_GROUP_RANK: readonly ParamGroup[] = [
  'Paging',
  'Filtering',
  'Embedding',
  'Time',
  'Other',
];

/**
 * Where a row sits in the match order: what the reader typed is a prefix of the
 * path, appears anywhere in it, appears only in the words behind it, or nowhere.
 *
 * A plain object rather than a `const enum`, which this build transpiles per file
 * and cannot inline.
 */
const TIER = { prefix: 0, substring: 1, keyword: 2, miss: 3 } as const;

/** One of {@link TIER}'s ranks. */
type Tier = (typeof TIER)[keyof typeof TIER];

/**
 * How well one endpoint answers what has been typed.
 *
 * @param endpoint - The candidate.
 * @param query - Lower-cased text the reader has typed into the path region.
 */
function tierFor(endpoint: CatalogEndpoint, query: string): Tier {
  const path = endpoint.path.toLowerCase();
  if (path.startsWith(query)) return TIER.prefix;
  if (path.includes(query)) return TIER.substring;

  const words = [...(endpoint.keywords ?? []), endpoint.summary].join(' ').toLowerCase();
  return words.includes(query) ? TIER.keyword : TIER.miss;
}

/**
 * Attach a heading to the first row of each run of same-group rows.
 *
 * @param rows - Rows already in display order, each carrying its heading text.
 * @returns The same rows, with `heading` on run openers only.
 * @remarks One flat array, headings riding on rows, rather than a nested
 * structure: `activeIndex` stays index arithmetic, and a heading can never become
 * the active descendant because it is not a row.
 */
function withHeadings<T extends { heading?: string }>(rows: T[]): T[] {
  let previous: string | undefined;
  return rows.map((row) => {
    const heading = row.heading !== previous ? row.heading : undefined;
    previous = row.heading;
    return { ...row, heading };
  });
}

/**
 * Build the row for one endpoint, with its first hole pre-selected.
 *
 * @param endpoint - The endpoint to offer.
 */
function endpointRow(endpoint: CatalogEndpoint): SuggestRow {
  const [firstHole] = parseHoles(endpoint.path);
  return {
    id: `endpoint-${endpoint.id}`,
    kind: 'endpoint',
    label: endpoint.path,
    secondary: endpoint.summary,
    trailing: endpoint.method,
    heading: CATALOG_GROUP_LABEL[endpoint.group],
    insert: endpoint.path,
    // Selecting the first hole means the next keystroke overtypes it, which is
    // the only affordance that makes a path with three ids typable in one pass.
    ...(firstHole ? { select: [firstHole.start, firstHole.end] as const } : {}),
  };
}

/**
 * The hole the caret is standing in, if it is standing in one.
 *
 * Two shapes count as a hole, and they are the same thing at different moments.
 * The literal `{groupId}` a just-accepted path left selected is one. So is the
 * segment the reader is overtyping it with: `/api/v1/groups/eng` is, at the
 * caret, the `{groupId}` of `/api/v1/groups/{groupId}/users` — it is recognised
 * by finding a catalog template that matches the path with this one segment
 * treated as a wildcard, then asking whether that template calls this position a
 * hole.
 *
 * @param path - The path region, query string excluded.
 * @param position - The caret, as an offset into `path`.
 * @returns The hole, its kind, the text typed into it, and where it sits.
 */
function holeAtCaret(
  path: string,
  position: number,
): { token: string; kind: HoleKind; query: string; bounds: [number, number] } | null {
  const segments = path.split('/');

  // Locate the segment the caret is in, and where it starts.
  let start = 0;
  let index = 0;
  for (; index < segments.length; index += 1) {
    const end = start + segments[index].length;
    if (position <= end) break;
    start = end + 1;
  }
  if (index >= segments.length) return null;

  const segment = segments[index];
  if (segment === '') return null;

  // A path the catalog could still be completing is a path, not a hole. Without
  // this, `/api/v1/groups/rules` reads as a `{groupId}` being typed — it matches
  // that template as surely as an id would — and the endpoint list disappears
  // halfway through typing the endpoint's own name. A literal `{token}` is
  // exempt: braces are never the start of a real path.
  const literalHole = segment.startsWith('{');
  if (
    !literalHole &&
    CATALOG_ENDPOINTS.some((candidate) =>
      candidate.path.toLowerCase().startsWith(path.toLowerCase()),
    )
  ) {
    return null;
  }

  // Ask the catalog whether this position is a hole, with this segment wild.
  const probe = [...segments];
  probe[index] = '\u0000';
  const endpoint = CATALOG_ENDPOINTS.find((candidate) =>
    matchesTemplate(probe.join('/'), candidate.path),
  );
  if (!endpoint) return null;

  const templateSegment = endpoint.path.split('/')[index];
  if (!templateSegment?.startsWith('{')) return null;

  const token = templateSegment.slice(1, -1);
  return {
    token,
    kind: HOLE_KINDS[token] ?? 'unknown',
    query: segment,
    bounds: [start, start + segment.length],
  };
}

/**
 * Offer ids for the hole the caret is standing in.
 *
 * The candidates arrive already fetched. This decides only which of them answer
 * the hole, in what order, and under which heading — free sources before the one
 * that costs a request, so the cheapest answer is the one under the cursor.
 *
 * @param candidates - Everything the caller found, of every kind.
 * @param hole - The hole, its kind, and what has been typed into it.
 * @param bounds - Where the hole sits in the field.
 */
function suggestHole(
  candidates: readonly HoleCandidate[],
  hole: { token: string; kind: HoleKind; query: string },
  bounds: readonly [number, number],
): Suggestion {
  const query = hole.query.toLowerCase();
  const typedIsHole = query.startsWith('{');

  const matched = candidates
    .filter((candidate) => candidate.kind === hole.kind)
    .filter(
      (candidate) =>
        typedIsHole ||
        query === '' ||
        candidate.label.toLowerCase().includes(query) ||
        candidate.id.toLowerCase().startsWith(query),
    )
    .sort(
      (a, b) =>
        SOURCE_RANK.indexOf(a.source) - SOURCE_RANK.indexOf(b.source) ||
        a.label.localeCompare(b.label),
    );

  return {
    mode: 'hole',
    hole,
    replaceFrom: bounds[0],
    replaceTo: bounds[1],
    rows: withHeadings(
      matched.slice(0, MAX_ROWS).map((candidate) => ({
        id: `hole-${candidate.source}-${candidate.id}`,
        kind: 'hole' as const,
        label: candidate.label,
        secondary: candidate.id,
        trailing: SOURCE_LABEL[candidate.source],
        heading: SOURCE_HEADING[candidate.source],
        insert: candidate.id,
      })),
    ),
    truncated: matched.length > MAX_ROWS,
  };
}

/** Offer endpoints for what has been typed into the path region. */
function suggestPath(value: string, replaceTo: number): Suggestion {
  const query = value.slice(0, replaceTo).trim().toLowerCase();
  const browsing = query === '' || query === '/';

  const scored = CATALOG_ENDPOINTS.map((endpoint) => ({
    endpoint,
    tier: browsing ? TIER.prefix : tierFor(endpoint, query),
  }))
    .filter((candidate) => candidate.tier !== TIER.miss)
    .sort(
      (a, b) =>
        a.tier - b.tier ||
        (GROUP_RANK.get(a.endpoint.group) ?? 0) - (GROUP_RANK.get(b.endpoint.group) ?? 0) ||
        a.endpoint.path.localeCompare(b.endpoint.path) ||
        a.endpoint.method.localeCompare(b.endpoint.method),
    );

  return {
    mode: 'path',
    replaceFrom: 0,
    replaceTo,
    rows: withHeadings(
      scored.slice(0, MAX_ROWS).map((candidate) => endpointRow(candidate.endpoint)),
    ),
    truncated: scored.length > MAX_ROWS,
  };
}

/** Parameter names already present in the query string, outside the edited segment. */
function namesInUse(
  query: string,
  editedFrom: number,
  editedTo: number,
  offset: number,
): Set<string> {
  const used = new Set<string>();
  let cursor = 0;
  for (const segment of query.split('&')) {
    const start = offset + cursor;
    cursor += segment.length + 1;
    if (start === editedFrom || (start < editedTo && start + segment.length > editedFrom)) continue;
    const name = segment.split('=')[0];
    if (name) used.add(name);
  }
  return used;
}

/** Build the row for one parameter name. */
function paramRow(param: CatalogParam): SuggestRow {
  const takesValue = param.kind !== 'none';
  return {
    id: `param-${param.name}`,
    kind: 'param',
    label: param.name,
    secondary: param.description,
    trailing: param.defaultValue ? `default ${param.defaultValue}` : undefined,
    heading: param.group,
    insert: takesValue ? `${param.name}=` : param.name,
    // Reopen on a parameter whose values can be enumerated: the reader asked for
    // `sortOrder`, and the two things it accepts are the next thing they need.
    ...(takesValue && (param.values || param.defaultValue || param.max) ? { reopen: true } : {}),
  };
}

/** Rows for the values one parameter accepts, or none when they cannot be enumerated. */
function valueRows(param: CatalogParam): SuggestRow[] {
  if (param.kind === 'enum') {
    return (param.values ?? []).map((option) => ({
      id: `value-${param.name}-${option}`,
      kind: 'value' as const,
      label: option,
      secondary: option === param.defaultValue ? 'The default' : undefined,
      insert: option,
    }));
  }

  if (param.kind === 'number') {
    // Exactly two rows, and both are facts about this endpoint: what Okta uses
    // when the parameter is absent, and the largest value it will accept.
    const rows: SuggestRow[] = [];
    if (param.defaultValue !== undefined) {
      rows.push({
        id: `value-${param.name}-default`,
        kind: 'value',
        label: param.defaultValue,
        secondary: 'What this endpoint uses when the parameter is absent',
        insert: param.defaultValue,
      });
    }
    if (param.max !== undefined && String(param.max) !== param.defaultValue) {
      rows.push({
        id: `value-${param.name}-max`,
        kind: 'value',
        label: String(param.max),
        secondary: 'The largest value this endpoint accepts',
        insert: String(param.max),
      });
    }
    return rows;
  }

  return [];
}

/**
 * What to offer for the field as it currently stands.
 *
 * @param value - The whole field.
 * @param caret - The caret's character offset, which decides the mode.
 * @returns The mode, the region an accepted row replaces, and the rows.
 * @example
 * ```ts
 * suggest('/api/v1/groups/00gFAKE.../users?', 34).mode;  // 'param-name'
 * ```
 */
export function suggest(
  value: string,
  caret: number,
  candidates: readonly HoleCandidate[] = [],
): Suggestion {
  const position = Math.max(0, Math.min(caret, value.length));
  const questionMark = value.indexOf('?');

  if (questionMark === -1 || position <= questionMark) {
    const pathEnd = questionMark === -1 ? value.length : questionMark;
    const hole = holeAtCaret(value.slice(0, pathEnd), position);
    if (hole) {
      return suggestHole(candidates, hole, hole.bounds);
    }
    return suggestPath(value, pathEnd);
  }

  const queryStart = questionMark + 1;
  const ampersandBefore = value.lastIndexOf('&', position - 1);
  const segmentStart = Math.max(
    queryStart,
    ampersandBefore === -1 ? queryStart : ampersandBefore + 1,
  );
  const ampersandAfter = value.indexOf('&', position);
  const segmentEnd = ampersandAfter === -1 ? value.length : ampersandAfter;

  const segment = value.slice(segmentStart, segmentEnd);
  const equals = segment.indexOf('=');
  const endpoint = findEndpoint(value.slice(0, questionMark));
  const params = endpoint ? resolveParams(endpoint.id) : [];

  if (equals === -1 || position <= segmentStart + equals) {
    const nameEnd = segmentStart + (equals === -1 ? segment.length : equals);
    const typed = value.slice(segmentStart, nameEnd).toLowerCase();
    const used = namesInUse(value.slice(queryStart), segmentStart, segmentEnd, queryStart);

    const matched = params
      .filter((param) => param.repeatable || !used.has(param.name))
      .filter((param) => param.name.toLowerCase().startsWith(typed))
      .sort(
        (a, b) =>
          PARAM_GROUP_RANK.indexOf(a.group) - PARAM_GROUP_RANK.indexOf(b.group) ||
          a.name.localeCompare(b.name),
      );

    return {
      mode: 'param-name',
      replaceFrom: segmentStart,
      replaceTo: nameEnd,
      rows: withHeadings(matched.slice(0, MAX_ROWS).map(paramRow)),
      truncated: matched.length > MAX_ROWS,
    };
  }

  const name = segment.slice(0, equals);
  const param = params.find((candidate) => candidate.name === name);
  const typed = value.slice(segmentStart + equals + 1, segmentEnd).toLowerCase();

  const rows = (param ? valueRows(param) : []).filter((row) =>
    row.label.toLowerCase().startsWith(typed),
  );

  return {
    mode: 'param-value',
    replaceFrom: segmentStart + equals + 1,
    replaceTo: segmentEnd,
    rows,
    truncated: false,
  };
}

/** The field after a row is accepted: its new text, and where the caret lands. */
export interface Accepted {
  /** The whole field, rewritten. */
  readonly value: string;
  /** Where the caret goes. */
  readonly caret: number;
  /** Text to leave selected, when the row named a range to overtype. */
  readonly selection?: readonly [number, number];
  /** Whether the list should stay open, in whatever mode the new caret implies. */
  readonly reopen: boolean;
}

/**
 * Accept one row, splicing its text over the region the suggestion named.
 *
 * @param value - The field as it stands.
 * @param suggestion - The suggestion the row came from.
 * @param row - The accepted row.
 * @returns The rewritten field and the caret, ready to hand to the input.
 * @remarks Only the named region moves. Accepting a path never touches a query
 * string the reader has already written, and never adds a `?` they did not ask
 * for — a path they are still editing is not a request they are ready to send.
 */
export function accept(value: string, suggestion: Suggestion, row: SuggestRow): Accepted {
  const before = value.slice(0, suggestion.replaceFrom);
  const after = value.slice(suggestion.replaceTo);
  const start = before.length;

  return {
    value: `${before}${row.insert}${after}`,
    caret: start + (row.select ? row.select[0] : row.insert.length),
    ...(row.select ? { selection: [start + row.select[0], start + row.select[1]] as const } : {}),
    reopen: row.select !== undefined || row.reopen === true,
  };
}

/**
 * The preview's copy (and the group scope's, `scopeCopy`): every reason code
 * reaches a sentence, every scoped count names its group, and no sentence hedges (`docs/claims.md` — assert or withhold, never qualify).
 */
import { describe, expect, it } from 'vitest';
import type { MemberLossUndeterminedReason } from '../../../../../shared/rules/builder/preview/stepDown';
import {
  CANDIDATE_WITHHELD_TEXT,
  CHANGED_WITHHELD_TEXT,
  changedHeading,
  checkedLine,
  COUNT_WITHHELD_TEXT,
  FAILURE_TEXT,
  IDLE_TEXT,
  IMPACT_NONE_TEXT,
  IMPACT_WITHHELD_TEXT,
  LOSS_UNDETERMINED_TEXT,
  matchSummary,
  needsScopeText,
  NO_TARGETS_TEXT,
  NOT_CONNECTED_TEXT,
  notEvaluatedLine,
  ONE_HOP_TEXT,
  PINNED_FAILURE_TEXT,
  PINNED_VERDICT,
  pinnedLoadingText,
  pinnedPrompt,
  pinnedStatusNote,
  progressText,
  PUSH_APPS_SCOPE_TEXT,
  SECTION_DESCRIPTION,
  snapshotAgeText,
  STALE_TEXT,
  TILE_WITHHELD_TEXT,
  undecidedLossLine,
} from './previewCopy';
import type { PreviewCoverage, ScopeCoverage } from './previewOutcome';
import {
  heldModeText,
  modeText,
  ORG_TOTALS_WITHHELD_TEXT,
  SCOPE_OFFER_TEXT,
  scopedTilesText,
  sizeFailedText,
  sizeText,
  sizingText,
  staleAttributesText,
  tooLargeText,
} from './scopeCopy';

/** Words and marks that qualify a claim instead of stating or withholding it. */
const HEDGE =
  /\b(probably|likely|unlikely|approximately|approx|roughly|around|about|maybe|perhaps|possibly|might|may|estimated?|seems?|appears?)\b|~|\?/i;

const coverage = (over: Partial<PreviewCoverage>): PreviewCoverage => ({
  origin: 'search',
  checked: 1204,
  candidatesComplete: true,
  exclusionsComplete: true,
  scope: null,
  groupNamesOverCap: false,
  ...over,
});

const SALES = { id: '00gFAKE0000000000003', name: 'Sales' };
const scope = (over: Partial<ScopeCoverage>): ScopeCoverage => ({
  group: SALES,
  memberCount: 1240,
  mode: 'full',
  stop: 'finished',
  ...over,
});

/** Every sentence the module can produce, labelled for a readable failure. */
const sentences: Array<[string, string]> = [
  ...Object.entries(COUNT_WITHHELD_TEXT).map(([k, v]) => [`count:${k}`, v] as [string, string]),
  ...Object.entries(TILE_WITHHELD_TEXT).map(([k, v]) => [`tile:${k}`, v] as [string, string]),
  ...Object.entries(CHANGED_WITHHELD_TEXT).map(([k, v]) => [`changed:${k}`, v] as [string, string]),
  ...Object.entries(LOSS_UNDETERMINED_TEXT).map(([k, v]) => [`loss:${k}`, v] as [string, string]),
  ...Object.keys(CANDIDATE_WITHHELD_TEXT).map(
    (k) =>
      [`candidate:${k}`, needsScopeText(k as keyof typeof CANDIDATE_WITHHELD_TEXT)] as [
        string,
        string,
      ],
  ),
  ...Object.entries(FAILURE_TEXT).map(([k, v]) => [`failure:${k}`, v] as [string, string]),
  ...Object.entries(IMPACT_WITHHELD_TEXT).map(([k, v]) => [`impact:${k}`, v] as [string, string]),
  ...Object.entries(IMPACT_NONE_TEXT).map(([k, v]) => [`impact-none:${k}`, v] as [string, string]),
  ...Object.entries(PINNED_FAILURE_TEXT).map(([k, v]) => [`pinned:${k}`, v] as [string, string]),
  ...Object.entries(PINNED_VERDICT).flatMap(
    ([k, v]) =>
      [
        [`verdict:${k}:label`, v.label],
        [`verdict:${k}:sentence`, v.sentence],
      ] as Array<[string, string]>,
  ),
  ['idle', IDLE_TEXT],
  ['not-connected', NOT_CONNECTED_TEXT],
  ['one-hop', ONE_HOP_TEXT],
  ['push-scope', PUSH_APPS_SCOPE_TEXT],
  ['description', SECTION_DESCRIPTION],
  ['stale', STALE_TEXT],
  ['no-targets', NO_TARGETS_TEXT],
  ['checked:search', checkedLine(coverage({}))],
  ['checked:rosters', checkedLine(coverage({ origin: 'rosters' }))],
  ['checked:partial', checkedLine(coverage({ candidatesComplete: false }))],
  ['checked:union', checkedLine(coverage({ origin: 'union' }))],
  [
    'checked:over-cap',
    checkedLine(
      coverage({ origin: 'rosters', candidatesComplete: false, groupNamesOverCap: true }),
    ),
  ],
  ...(['finished', 'capped', 'cancelled', 'failed', 'rows-dropped'] as const).flatMap((stop) =>
    (['full', 'projected'] as const).map(
      (mode) =>
        [
          `checked:scope:${stop}:${mode}`,
          checkedLine(
            coverage({ origin: 'group-scope', scope: scope({ stop, mode }), checked: 600 }),
          ),
        ] as [string, string],
    ),
  ),
  [
    'checked:scope:matches',
    checkedLine(coverage({ origin: 'group-scope', scope: scope({}) }), 312),
  ],
  ['scope:offer', SCOPE_OFFER_TEXT],
  ['scope:org-totals', ORG_TOTALS_WITHHELD_TEXT],
  ['scope:sizing', sizingText('Sales')],
  ['scope:size-failed', sizeFailedText('Sales')],
  ['scope:too-large', tooLargeText('Everyone', 140_000)],
  ['scope:size', sizeText('Sales', 1240)],
  ['scope:size-empty', sizeText('Sales', 0)],
  ['scope:size-unread', sizeText('Sales', null)],
  ['scope:mode-full', modeText('full', 1240)],
  ['scope:mode-projected', modeText('projected', 40_000)],
  ['scope:mode-unsized', modeText('projected', null)],
  ['scope:held-full', heldModeText(scope({}))],
  ['scope:held-projected', heldModeText(scope({ mode: 'projected' }))],
  ['scope:stale-one', staleAttributesText('Sales', ['costCenter'])],
  ['scope:stale-many', staleAttributesText('Sales', ['costCenter', 'title'])],
  ['scope:tiles', scopedTilesText('Sales')],
  ['not-evaluated', notEvaluatedLine(3, 'group-membership-fn')],
  ['match-summary', matchSummary(12, 3)],
  [
    'progress:start',
    progressText({ kind: 'reads', progress: { legsDone: 0, legsTotal: 0, rowsRead: 0 } }),
  ],
  [
    'progress:reads',
    progressText({ kind: 'reads', progress: { legsDone: 2, legsTotal: 5, rowsRead: 400 } }),
  ],
  [
    'progress:scope',
    progressText({ kind: 'scope', groupName: 'Sales', read: 600, memberCount: 1240 }),
  ],
  [
    'progress:scope-unsized',
    progressText({ kind: 'scope', groupName: 'Sales', read: 600, memberCount: null }),
  ],
  ['changed:none', changedHeading(0, { state: 'known', n: 0 })],
  ['changed:all', changedHeading(4, { state: 'known', n: 4 })],
  ['changed:first', changedHeading(20, { state: 'known', n: 312 })],
  ['changed:withheld', changedHeading(20, { state: 'withheld', reason: 'removal-unverified' })],
  ['changed:empty-withheld', changedHeading(0, { state: 'withheld', reason: 'members-not-read' })],
  [
    'undecided',
    undecidedLossLine(['membership-attribution-unknown'] as MemberLossUndeterminedReason[]),
  ],
  ['pinned:prompt', pinnedPrompt('Ada Example')],
  ['pinned:loading', pinnedLoadingText('Ada Example')],
  ['pinned:status-out', pinnedStatusNote('SUSPENDED', 'out')],
  ['pinned:status-unverified', pinnedStatusNote('SUSPENDED', 'unverified')],
  ['snapshot:age', snapshotAgeText('3 days ago')],
  ['snapshot:never', snapshotAgeText(null)],
];

describe('previewCopy', () => {
  it.each(sentences)('%s is a non-empty sentence with no hedge', (_label, text) => {
    expect(text.trim().length).toBeGreaterThan(0);
    expect(text).not.toMatch(HEDGE);
  });

  it('states the total only when it is known', () => {
    expect(changedHeading(20, { state: 'known', n: 312 })).toBe(
      'Showing the first 20 of 312 changes.',
    );
    const withheld = changedHeading(20, { state: 'withheld', reason: 'losses-undetermined' });
    expect(withheld).toMatch(/^Showing 20\. /);
    expect(withheld).not.toMatch(/of \d/);
  });

  it('says every scoped count as a count of the named group', () => {
    expect(
      checkedLine(coverage({ origin: 'group-scope', scope: scope({}), checked: 1240 }), 312),
    ).toBe('Of the 1,240 members of Sales, 312 match.');
    expect(sizeText('Sales', 1240)).toBe('Sales has 1,240 members: 7 pages of 200.');
  });

  it('states exactly how far a stopped walk got, and no total', () => {
    expect(
      checkedLine(
        coverage({
          origin: 'group-scope',
          scope: scope({ stop: 'capped' }),
          checked: 10_000,
          candidatesComplete: false,
        }),
      ),
    ).toBe(
      'Read 10,000 members of Sales, then stopped at the 10,000-member limit, so no total is stated.',
    );
  });
});

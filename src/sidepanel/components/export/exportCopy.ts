/**
 * @module sidepanel/components/export/exportCopy
 * @description Every sentence the Export tab derives from a typed reason code.
 *
 * @remarks
 * - Gates read codes (`ExportBlock`, `ConditionIssue`, `ParseRefusal`, `ExportCountState`).
 *   This module is the one place those codes become words, so the copy can be rewritten
 *   without moving a gate.
 *
 * @see docs/claims.md
 */
import type { ExportBlock } from '../../export/exportBlock';
import type { ExportCountState } from '../../export/exportCount';
import type { ConditionIssue } from '../../export/filter/compile';
import type { ParseRefusal } from '../../export/filter/parse';
import type { ExportColumn } from '../../export/types';

/**
 * The plural noun a tick count reads with. A descriptor's `label` is plural
 * (`'users'`), which misreads at one; the count is exact and only the noun agrees.
 */
export function tickedNoun(count: number, label: string): string {
  return count === 1 ? label.replace(/s$/, '') : label;
}

/**
 * The one-line summary shown while the column picker is closed: which columns
 * the file will hold, in catalog order, or that none are on.
 */
export function columnSummary(catalog: ExportColumn<unknown>[], enabled: Set<string>): string {
  const on = catalog.filter((column) => enabled.has(column.id)).map((column) => column.label);
  if (on.length === 0) return 'No columns are on: turn at least one on.';
  return `${on.length} of ${catalog.length} on: ${on.join(', ')}`;
}

/** What a condition row says under its value when it cannot compile. */
export const ISSUE_COPY: Record<ConditionIssue, string> = {
  'unknown-attribute': 'Pick an attribute.',
  'unsupported-operator': 'Pick a comparison this attribute supports.',
  'empty-value': 'Enter a value.',
  'contains-too-short': 'Contains needs 3 or more characters.',
  'not-whole-days': 'Enter a whole number of days, from 1.',
  'not-a-date': 'Pick a date.',
  'not-a-number': 'Enter a number, such as 42 or 3.5.',
  'not-a-listed-value': 'Pick one of the listed values.',
};

/** Why a saved preset's filter opened in Advanced instead of as conditions. */
export const REFUSAL_COPY: Record<ParseRefusal, string> = {
  syntax: 'it uses grouping, negation or syntax the conditions cannot show',
  'mixed-joins': 'it mixes "and" with "or"',
  'unknown-attribute': 'it names an attribute the conditions do not offer for this export',
  'unsupported-operator': 'it uses a comparison the conditions do not offer for that attribute',
  'value-shape': 'a value is not in the form the conditions write for that attribute',
};

/** The sentence for a saved preset whose filter opened in Advanced. */
export function refusalSentence(reason: ParseRefusal): string {
  return `This preset's filter cannot be shown as conditions: ${REFUSAL_COPY[reason]}. It is sent exactly as saved.`;
}

/** The footer's sentence for the one reason Preview and Download are off. */
export function blockSentence(block: ExportBlock): string {
  switch (block.code) {
    case 'no-tab':
      return 'Connect an Okta tab to export.';
    case 'no-context':
      return 'Choose what to export from first.';
    case 'filter-incomplete':
      return `Finish the filter: ${block.label}. ${ISSUE_COPY[block.issue]}`;
    case 'filter-rejected':
      return 'Okta rejected the filter. Fix it to download.';
    case 'filter-checking':
      return 'Checking the filter with Okta…';
    case 'no-columns':
      return 'Turn on at least one column.';
    case 'snapshot-reading':
      return 'The org snapshot is still being read.';
    case 'snapshot-unavailable':
      return 'This report has no answer to export yet.';
  }
}

/** `1 row` / `5 rows`. */
function rows(count: number): string {
  return count === 1 ? '1 row' : `${count} rows`;
}

/** The footer's count sentence, when nothing blocks the export. */
export function countSentence(state: ExportCountState): string {
  switch (state.kind) {
    case 'checking':
      return 'Counting matches…';
    case 'counted': {
      const figure = state.hasMore ? `At least ${rows(state.count)}` : rows(state.count);
      if (state.raw)
        return `Okta returns ${figure.charAt(0).toLowerCase()}${figure.slice(1)} for this expression.`;
      if (state.count === 0 && !state.hasMore) return 'No rows match.';
      const verb = state.count === 1 && !state.hasMore ? 'matches' : 'match';
      return `${figure} ${verb}.`;
    }
    case 'unread':
      return 'The match count could not be read from Okta.';
    case 'cohort':
      return `Reads exactly the ${state.count} ticked ${state.noun}.`;
    case 'scoped':
      return `Exports exactly the ${state.count} ${state.noun} from ${state.from}.`;
    case 'snapshot':
      return `${rows(state.count)} in this report.`;
    case 'unprobed':
      return 'No filter: every row is exported.';
  }
}

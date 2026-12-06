/**
 * @module guide/chapters/parts/ruleBuilder/previewScope
 * @description The finished group walk the Rules chapter's preview scene shows, and the sentence
 * its legend quotes from the walk's numbers.
 * @see docs/guide.md
 */
import type { BuilderPreviewView } from '../../../../sidepanel/components/rules/builder/preview/useBuilderPreview';
import { GITHUB_EXPRESSION, scopeOutcome } from '../ruleBuilderFixtures';

/** The group-scoped answer for the GitHub rule, worked out over Engineering's members. */
const outcome = scopeOutcome(GITHUB_EXPRESSION);

/** The preview's state: a finished group walk, re-decided for the text on screen. */
export const scopeView: BuilderPreviewView = {
  kind: 'done',
  outcome,
  expression: GITHUB_EXPRESSION,
  stale: false,
  previewQuote: null,
};

/** The step-down's opening sentence, said for the numbers the walk worked out. */
export const MATCH_LINE = (() => {
  const { matches, wouldBe } = outcome.stepDown;
  const group = outcome.coverage.scope?.group.name ?? 'the group';
  const read = `The walk read all ${outcome.coverage.checked} members of ${group}`;
  const matched = matches.state === 'known' ? `, and ${matches.n} match` : '';
  const below =
    wouldBe.state === 'withheld' && wouldBe.reason === 'status-scope-unverified'
      ? ' The rows below wait on which user statuses a rule reaches, which has not been checked against a live org, so each names that instead of a number.'
      : '';
  return `${read}${matched}.${below}`;
})();

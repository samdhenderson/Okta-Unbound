/**
 * @module sidepanel/components/rules/builder/useRuleLint
 * @description The builder rung's lint: what the draft is checked against
 * ({@link useRuleLintContext}) and the findings for the text as it settles
 * ({@link useRuleLint}).
 *
 * @remarks
 * - The context is assembled from what the panel already holds (the rung's schema query,
 *   the tab's loaded rules, the org snapshot's groups) and fetches nothing. A field the
 *   context lacks makes its lints silent, never clean.
 * - The groups ride along only when the snapshot's groups walk completed. A name-based
 *   reference's count, and the pin fix built from it, are exact only over every group the
 *   name could match, so a partial list is withheld rather than passed.
 * - The preview's held users ride along once a preview or scan has them
 *   (`useBuilderPreview`'s `population`), for the data-backed lints: case variants and
 *   zero matches. They are counted, never read for.
 * - A finished preview's candidates answer only for the text that read them: an edit drops
 *   them until the preview runs again, while a held scan answers each settled text afresh.
 * - The text is linted once it has been still for the debounce (250 ms). Findings carry
 *   spans into the text they were computed from, so a span or fix is only applied while
 *   that text is still the editor's ({@link RuleLint.current}).
 *
 * @see docs/claims.md
 */
import { useCallback, useMemo } from 'react';
import { createDoc } from '../../../../shared/rules/builder/document';
import { applyPatches, type TextPatch } from '../../../../shared/rules/builder/patch';
import {
  lint,
  type Finding,
  type HeldPopulation,
  type LintContext,
} from '../../../../shared/rules/builder/lint';
import type { FormattedRule } from '../../../../shared/types';
import type { OktaUserProfileSchema } from '../../../../shared/schemas/okta';
import { useOrgSnapshot } from '../../../cache/useOrgSnapshot';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue';
import type { RawOktaGroup } from '../../groups/groupSummary';

/** How long the text must be still before it is linted. */
const LINT_DEBOUNCE_MS = 250;

/**
 * Codes the list does not show. An empty editor is a starting state, not a
 * fault (the footer already says `Empty`), so it gets no row.
 */
const UNLISTED_CODES: ReadonlySet<Finding['code']> = new Set(['empty']);

/** Options for {@link useRuleLintContext}. */
export interface UseRuleLintContextOptions {
  /** The org's default user-profile schema, or `null` while it has not loaded. */
  schema: OktaUserProfileSchema | null;
  /** The org's loaded group rules; omitted when the host has none to offer. */
  rules?: readonly FormattedRule[];
  /** The rule being edited; `null` for a new rule. */
  rule: FormattedRule | null;
  /**
   * The draft's name and target groups as they stand (`useRuleEnvelope`), for a new
   * rule too. Memoise it; absent, the envelope lints are silent.
   */
  envelope?: { readonly name: string; readonly groupIds: readonly string[] };
  /** The Okta org origin, which keys the snapshot's groups. */
  oktaOrigin?: string | null;
  /**
   * The users the builder's preview already holds (`useBuilderPreview`), or
   * `null`/absent while none are. Absent, the data-backed lints are silent.
   */
  population?: HeldPopulation | null;
}

/**
 * Assemble the lint context from what the panel already holds.
 *
 * @param options - See {@link UseRuleLintContextOptions}.
 * @returns A memoised context.
 */
export function useRuleLintContext({
  schema,
  rules,
  rule,
  oktaOrigin,
  envelope,
  population,
}: UseRuleLintContextOptions): LintContext {
  // Read only: a null tab id makes `sync` a no-op, so the builder never drives a walk.
  const snapshot = useOrgSnapshot<RawOktaGroup>('groups', oktaOrigin, null, { enabled: false });
  const { rows, complete, isReading } = snapshot;

  const groups = useMemo(() => {
    if (isReading || !complete) return undefined;
    const named: { id: string; name: string }[] = [];
    for (const group of rows) {
      const name = group.profile?.name;
      // A group whose name was not carried makes the list incomplete for name matching.
      if (!name) return undefined;
      named.push({ id: group.id, name });
    }
    return named;
  }, [rows, complete, isReading]);

  return useMemo<LintContext>(
    () => ({
      schema,
      rules,
      groups,
      ruleId: rule?.id,
      envelope,
      population,
    }),
    [schema, rules, groups, rule, envelope, population],
  );
}

/** The editor operations a finding's location and fix need. */
export interface LintEditor {
  /** Focus the editor and select `[start, end)`. */
  selectRange: (start: number, end: number) => void;
  /** Replace the editor text and land the caret at `caret`. */
  edit: (next: string, caret: number) => void;
}

/** What {@link useRuleLint} returns. */
export interface RuleLint {
  /** The findings the list shows, for the text as last linted. */
  findings: readonly Finding[];
  /** Whether the findings' spans and fixes point into the editor's current text. */
  current: boolean;
  /** The text the findings were computed from. */
  lintedSource: string;
  /** Select a finding's span in the editor. A no-op while the findings are not current. */
  locate: (finding: Finding) => void;
  /** Apply a finding's fix as one edit. A no-op while the findings are not current. */
  applyFix: (finding: Finding) => void;
}

/**
 * Where the caret lands after a set of non-overlapping patches: just past the last
 * one's inserted text, in the patched text's coordinates.
 *
 * @param patches - The fix's patches.
 * @returns The caret offset.
 */
function caretAfterPatches(patches: readonly TextPatch[]): number {
  const sorted = [...patches].sort((a, b) => a.start - b.start);
  let shift = 0;
  let caret = 0;
  for (const patch of sorted) {
    caret = patch.start + shift + patch.text.length;
    shift += patch.text.length - (patch.end - patch.start);
  }
  return caret;
}

/**
 * Lint the draft as it settles, and wire each finding to the editor.
 *
 * @param source - The editor text.
 * @param ctx - What the draft is checked against; memoise it ({@link useRuleLintContext}).
 * @param editor - The editor operations a location or a fix uses.
 * @returns The findings, whether they match the current text, and their actions.
 */
export function useRuleLint(source: string, ctx: LintContext, editor: LintEditor): RuleLint {
  const lintedSource = useDebouncedValue(source, LINT_DEBOUNCE_MS);
  const doc = useMemo(() => createDoc(lintedSource), [lintedSource]);
  const findings = useMemo(
    () => lint(doc, ctx).filter((finding) => !UNLISTED_CODES.has(finding.code)),
    [doc, ctx],
  );
  const current = lintedSource === source;
  const { selectRange, edit } = editor;

  const locate = useCallback(
    (finding: Finding) => {
      if (current && finding.span) selectRange(finding.span[0], finding.span[1]);
    },
    [current, selectRange],
  );

  const applyFix = useCallback(
    (finding: Finding) => {
      if (!current || !finding.fix) return;
      const patched = applyPatches(source, finding.fix.patches);
      if (patched.ok) edit(patched.text, caretAfterPatches(finding.fix.patches));
    },
    [current, source, edit],
  );

  return { findings, current, lintedSource, locate, applyFix };
}

/**
 * @module sidepanel/components/shared/GroupReferenceChip
 * @description One group an `isMemberOf*` clause named, rendered as a small
 * primary-tinted chip beneath a leaf clause in {@link ClauseLedgerClause}.
 *
 * The satisfied/unsatisfied glyph appears only when the caller says a
 * {@link module:shared/ruleEvaluator.RuleGroupContext} was supplied
 * ({@link GroupReferenceChipProps.hasContext}); without one, `reference.satisfied`
 * would read as a verdict on membership nobody checked, so no glyph renders.
 *
 * `reference.value` and `matchedGroupName` are untrusted tenant data: rendered
 * through React's escaping only, and never logged.
 */
import React from 'react';
import Icon from './Icon';
import CopyIconButton from './CopyIconButton';
import type { GroupNameResolver } from './RuleExpressionText';
import type { ClauseGroupReference } from '../../../shared/rules/explainExpression';

/** Props for {@link GroupReferenceChip}. */
export interface GroupReferenceChipProps {
  /** The group reference to render — one argument of an `isMemberOf*` call. */
  reference: ClauseGroupReference;
  /**
   * Whether a {@link module:shared/ruleEvaluator.RuleGroupContext} was supplied for
   * this explanation. Gates the satisfied/unsatisfied glyph.
   */
  hasContext: boolean;
  /**
   * Names a `match: 'id'` reference's raw group id. Omitted or returning
   * `undefined`, the chip falls back to the raw id in mono.
   */
  resolveGroupName?: GroupNameResolver;
}

/** One reference's label, and whether it should render in the mono pattern style. */
interface ChipLabel {
  readonly text: string;
  readonly mono: boolean;
}

/**
 * The chip's label for one reference. A group actually matched
 * (`matchedGroupName`) always wins. Absent that, `id` resolves through the host's
 * resolver or falls back to the raw id, `name` is already a human label, and the
 * three pattern kinds name a pattern rather than a group, so they render as
 * mono-quoted phrases.
 */
function chipLabel(
  reference: ClauseGroupReference,
  resolveGroupName?: GroupNameResolver,
): ChipLabel {
  if (reference.matchedGroupName) return { text: reference.matchedGroupName, mono: false };

  switch (reference.match) {
    case 'id': {
      const resolved = resolveGroupName?.(reference.value);
      return resolved ? { text: resolved, mono: false } : { text: reference.value, mono: true };
    }
    case 'name':
      return { text: reference.value, mono: false };
    case 'nameStartsWith':
      return { text: `startsWith "${reference.value}"`, mono: true };
    case 'nameContains':
      return { text: `contains "${reference.value}"`, mono: true };
    case 'nameRegex':
      return { text: `matches "${reference.value}"`, mono: true };
  }
}

/**
 * One group reference from an `isMemberOf*` clause, as a small chip.
 *
 * @example
 * ```tsx
 * <GroupReferenceChip reference={reference} hasContext resolveGroupName={resolveGroupName} />
 * ```
 */
const GroupReferenceChip: React.FC<GroupReferenceChipProps> = ({
  reference,
  hasContext,
  resolveGroupName,
}) => {
  const label = chipLabel(reference, resolveGroupName);

  return (
    <span className="border-primary-highlight bg-primary-light text-primary-text inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium">
      {hasContext &&
        (reference.satisfied ? (
          <>
            <Icon type="check" size="xs" className="text-success" />
            <span className="sr-only">Matched</span>
          </>
        ) : (
          <>
            <Icon type="minus" size="xs" className="text-neutral-400" />
            <span className="sr-only">Not matched</span>
          </>
        ))}
      <span className={label.mono ? 'font-mono' : ''}>{label.text}</span>
      {reference.match === 'id' && (
        <CopyIconButton
          value={reference.value}
          label={`Copy group id ${reference.value}`}
          className="shrink-0"
        />
      )}
    </span>
  );
};

export default GroupReferenceChip;

/**
 * @module sidepanel/components/users/comparison/CauseWorklistRow
 * @description One row of the cause worklist: a group, the rule it hinges on, the evidence, and
 * the way into the full clause checklist.
 *
 * @remarks
 * - Pure: no I/O, no logging.
 * - An undetermined row states its {@link UndeterminedReason} in the neutral palette, never
 *   `danger` or `warning`: nothing resolved to false, the panel could not tell.
 * - Every failing leaf renders through {@link ClauseLedgerClause}, the presentation
 *   `ClauseLedger`'s tree view uses, which surfaces a clause's attribute reads and names group
 *   ids inside the expression text off the same resolver the group lists use.
 * - `groupName`, `ruleName`, `expressionText`, `resolvedValue` and attribute-read values are
 *   untrusted tenant data and PII: render them through React's escaping, and never log them.
 */
import React from 'react';
import { Button, ClauseLedgerClause, type GroupNameResolver } from '../../shared';
import ClauseGroupList from './ClauseGroupList';
import type { AccessCause, UndeterminedReason } from './accessCause';
import type {
  ClauseGroupReference,
  ClauseGroupRequirement,
  LeafClauseNode,
} from '../../../../shared/rules/explainExpression';

/**
 * Reason code → plain language, phrased so no sentence reads as "the user does not
 * qualify". Reason codes are non-sensitive constants, unlike the group and rule
 * names beside them.
 */
const undeterminedReasonText: Record<UndeterminedReason, string> = {
  'unevaluable-clause':
    'A clause in the rule could not be evaluated here, so this user may still qualify.',
  'needs-group-context':
    'The rule depends on other group memberships, which this panel does not have.',
  'ambiguous-attribution':
    'More than one rule could account for this membership, so no single cause can be named.',
  'no-rule-inventory':
    'The rules targeting this group could not be loaded, so nothing could be checked.',
  'no-condition': 'The rule carries no condition to check, so there was nothing to evaluate.',
};

/** Said when the remedy is `cannot-determine` but no reason code came with it. */
const UNDETERMINED_FALLBACK = 'We could not work this one out.';

/** Clauses shown inline before the row defers to the full checklist. */
const CLAUSE_PREVIEW_LIMIT = 3;

/** Props for {@link CauseWorklistRow}. */
interface CauseWorklistRowProps {
  /** The classified difference. Its group and rule names are untrusted: render only. */
  cause: AccessCause;
  /**
   * Opens the full clause checklist for this cause. Omitted (the host cannot
   * navigate there), the row still previews its failing clauses but offers no jump.
   */
  onViewClauses?: (cause: AccessCause) => void;
  /** Display name of the user who LACKS the access, for the prerequisite copy. */
  contextName?: string;
  /**
   * Optional per-prerequisite-group action: the "Add" that grants the group a
   * failing `isMemberOf*` clause asks for. A render prop because only the host
   * can turn a rule's group *reference* into a real `OktaGroup`. Returning `null`
   * for an unresolvable group is expected; the row still names it.
   */
  renderGroupAction?: (reference: ClauseGroupReference) => React.ReactNode;
  /**
   * Optional per-blocking-group action: for a group the user must *leave*.
   * Separate from {@link renderGroupAction} because the two are opposite
   * operations and must never be wired to the same handler by accident.
   */
  renderBlockingGroupAction?: (reference: ClauseGroupReference) => React.ReactNode;
  /**
   * Turns a group id embedded in a rule condition into its name; without it the
   * row shows the raw id. Names ids in both the group lists and the failing
   * clauses' expression text.
   */
  resolveGroupName?: (groupId: string) => string | undefined;
}

/**
 * Every group reference of one polarity across a cause's failing clauses. Read
 * off the clauses, not the cause's `blockingGroups`, which is filtered to the
 * satisfied entries: the list needs the whole excluded set to count the rest.
 */
function referencesOfPolarity(
  cause: AccessCause,
  requirement: ClauseGroupRequirement,
): readonly ClauseGroupReference[] {
  return cause.failingClauses
    .filter((clause) => clause.groupRequirement === requirement)
    .flatMap((clause) => clause.groupReferences ?? []);
}

/**
 * One group on the worklist. Long group and rule names wrap rather than overflow,
 * and carry a `title` so the full value stays readable.
 */
const CauseWorklistRow: React.FC<CauseWorklistRowProps> = ({
  cause,
  onViewClauses,
  contextName,
  renderGroupAction,
  renderBlockingGroupAction,
  resolveGroupName,
}) => (
  <li className="rounded-md border border-neutral-200 bg-white p-(--sp-card)">
    <p className="text-sm font-semibold break-words text-neutral-900" title={cause.groupName}>
      {cause.groupName}
    </p>

    {cause.ruleName && (
      <p className="mt-0.5 text-xs break-words text-neutral-600" title={cause.ruleName}>
        Rule: <span className="font-medium text-neutral-700">{cause.ruleName}</span>
      </p>
    )}

    {cause.remedy === 'cannot-determine' && (
      <p className="mt-2 text-xs text-neutral-700">
        {cause.undeterminedReason
          ? undeterminedReasonText[cause.undeterminedReason]
          : UNDETERMINED_FALLBACK}
      </p>
    )}

    {/* Groups to LEAVE come first: while the user holds an excluded membership
        the rule rejects them whatever else they join. */}
    <ClauseGroupList
      references={referencesOfPolarity(cause, 'non-member')}
      requirement="non-member"
      contextName={contextName}
      resolveGroupName={resolveGroupName}
      renderGroupAction={renderBlockingGroupAction}
    />

    <ClauseGroupList
      references={cause.requiredGroups ?? []}
      requirement="member"
      contextName={contextName}
      resolveGroupName={resolveGroupName}
      renderGroupAction={renderGroupAction}
    />

    <FailingClauses clauses={cause.failingClauses} resolveGroupName={resolveGroupName} />

    {onViewClauses && (
      <Button
        variant="ghost"
        size="sm"
        icon="link"
        className="mt-2"
        title={`Open the clause checklist for ${cause.groupName}`}
        onClick={() => onViewClauses(cause)}
      >
        Open clause checklist
      </Button>
    )}
  </li>
);

/**
 * A name for every group id this row can name, widest source first: the host's
 * resolver knows the comparison's group inventory, and the clause's own
 * references add the ones the evaluator matched. Neither is a fetch.
 */
const clauseGroupNames =
  (clause: LeafClauseNode, resolveGroupName?: GroupNameResolver): GroupNameResolver =>
  (groupId) =>
    resolveGroupName?.(groupId) ??
    clause.groupReferences?.find(
      (reference) => reference.match === 'id' && reference.value === groupId,
    )?.matchedGroupName;

/** The failing-clause evidence, capped: the checklist jump carries the rest. */
const FailingClauses: React.FC<{
  clauses: readonly LeafClauseNode[];
  resolveGroupName?: GroupNameResolver;
}> = ({ clauses, resolveGroupName }) => {
  if (clauses.length === 0) return null;
  const hidden = clauses.length - CLAUSE_PREVIEW_LIMIT;

  return (
    <div className="mt-2">
      <p className="text-xs font-medium text-neutral-600">
        {clauses.length} failing {clauses.length === 1 ? 'clause' : 'clauses'}
      </p>
      <ul className="mt-1 space-y-1">
        {clauses.slice(0, CLAUSE_PREVIEW_LIMIT).map((clause, index) => (
          <li key={`${index}-${clause.expressionText}`}>
            <ClauseLedgerClause
              leaf={clause}
              resolveGroupName={clauseGroupNames(clause, resolveGroupName)}
            />
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <p className="mt-1 text-xs text-neutral-600">
          +{hidden} more failing {hidden === 1 ? 'clause' : 'clauses'}
        </p>
      )}
    </div>
  );
};

export default CauseWorklistRow;

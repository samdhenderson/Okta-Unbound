/**
 * @module sidepanel/components/shared/ClauseLedgerClause
 * @description One {@link module:shared/rules/explainExpression.LeafClauseNode} of
 * a {@link ClauseLedger} tree: what the clause asks, its outcome chip, the group
 * references it named, and the profile evidence that drove it.
 *
 * A leaf carrying a predicate is stated as a sentence by {@link ClausePhrase}
 * *instead of* its expression text, never as well as it; a group-membership clause
 * gets its own plain-language label; anything the explainer could not describe
 * falls back to verbatim text through {@link RuleExpressionText}. The raw
 * expression stays one toggle away in the ledger's raw view.
 *
 * `not-evaluated` renders neutrally with a reason sentence from
 * {@link UNEVALUABLE_REASON_TEXT}, never the `danger` treatment reserved for a
 * clause that genuinely resolved to `false`.
 *
 * Clause text, resolved values, group names and attribute values are untrusted
 * tenant data: rendered through React's escaping and never logged.
 */
import React from 'react';
import Icon, { type IconType } from './Icon';
import RuleExpressionText, { type GroupNameResolver } from './RuleExpressionText';
import StableWidth from './StableWidth';
import GroupReferenceChip from './GroupReferenceChip';
import ClausePhrase from './ClausePhrase';
import { formatRuleValue } from './ruleValueText';
import { UNEVALUABLE_REASON_TEXT } from '../../../shared/rules/unevaluableReasonText';
import {
  type AttributeRead,
  type ClauseStatus,
  type LeafClauseNode,
} from '../../../shared/rules/explainExpression';

/** Props for {@link ClauseLedgerClause}. */
export interface ClauseLedgerClauseProps {
  /** The leaf clause to render. */
  leaf: LeafClauseNode;
  /** Names the group ids inside the clause text and its group references. */
  resolveGroupName?: GroupNameResolver;
}

/** How one {@link ClauseStatus} is presented. */
interface StatusPresentation {
  readonly label: string;
  readonly icon: IconType;
  readonly chipClass: string;
  readonly iconClass: string;
}

/** Clause status → presentation. `not-evaluated` takes the neutral palette. */
const statusPresentation: Record<ClauseStatus, StatusPresentation> = {
  pass: {
    label: 'Pass',
    icon: 'check',
    chipClass: 'border-success-light bg-success-light text-success-text',
    iconClass: 'text-success',
  },
  fail: {
    label: 'Fail',
    icon: 'alert',
    chipClass: 'border-danger-light bg-danger-light text-danger-text',
    iconClass: 'text-danger',
  },
  'not-evaluated': {
    label: 'Not evaluated',
    icon: 'minus',
    chipClass: 'border-neutral-200 bg-neutral-100 text-neutral-700',
    iconClass: 'text-neutral-500',
  },
};

/** The widest label the chip track has to hold — derives from the table, never re-typed. */
const WIDEST_STATUS = Object.values(statusPresentation).reduce((a, b) =>
  b.label.length > a.label.length ? b : a,
);

/** One clause's outcome chip. */
const StatusChip: React.FC<{ presentation: StatusPresentation }> = ({ presentation }) => (
  <span
    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${presentation.chipClass}`}
  >
    <span aria-hidden="true" className="inline-flex">
      <Icon type={presentation.icon} size="sm" className={presentation.iconClass} />
    </span>
    {presentation.label}
  </span>
);

/**
 * Plain-language label for a group-membership clause, in place of its raw EL text.
 * Polarity is stated in words.
 */
const GroupClauseLabel: React.FC<{ leaf: LeafClauseNode }> = ({ leaf }) => {
  const count = leaf.groupReferences?.length ?? 0;
  const noun = count === 1 ? 'this group' : 'any of these groups';

  return (
    <span className="min-w-0 text-xs text-neutral-900">
      {leaf.groupRequirement === 'non-member' ? (
        <>
          <strong>Not</strong> a member of {noun}
        </>
      ) : (
        <>Member of {noun}</>
      )}
    </span>
  );
};

/** One `path → value` evidence line. Absent is never zero. */
const AttributeReadLine: React.FC<{ read: AttributeRead }> = ({ read }) => (
  <p className="text-xs text-neutral-500">
    <span className="font-mono">{read.path}</span> →{' '}
    {read.value === null ? (
      // `null` is what Okta reports for an attribute a user holds no value for
      // (ADR-0004); "not set" is what that means to an admin reading a row.
      <span>not set</span>
    ) : (
      <span className="font-mono text-xs text-neutral-700">{formatRuleValue(read.value)}</span>
    )}
  </p>
);

/**
 * One leaf clause: its text (or plain-language group-membership label), outcome
 * chip, group references, evidence, and reason sentence.
 *
 * @param props - See {@link ClauseLedgerClauseProps}.
 */
const ClauseLedgerClause: React.FC<ClauseLedgerClauseProps> = ({ leaf, resolveGroupName }) => {
  const presentation = statusPresentation[leaf.status];
  const isGroupClause = leaf.groupRequirement !== undefined;

  return (
    <div className="rounded-md border border-neutral-200 bg-white p-(--sp-card)">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        {isGroupClause ? (
          <GroupClauseLabel leaf={leaf} />
        ) : leaf.predicate ? (
          <ClausePhrase predicate={leaf.predicate} className="min-w-0" />
        ) : (
          <RuleExpressionText
            text={leaf.expressionText}
            resolveGroupName={resolveGroupName}
            className="min-w-0"
          />
        )}
        <StableWidth reserve={<StatusChip presentation={WIDEST_STATUS} />} align="end">
          <StatusChip presentation={presentation} />
        </StableWidth>
      </div>

      {/* `groupReferences` is populated only when the explanation was given a
          `RuleGroupContext`, so a reference row always has a real verdict behind it. */}
      {leaf.groupReferences && leaf.groupReferences.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {leaf.groupReferences.map((reference) => (
            <GroupReferenceChip
              key={`${reference.match}-${reference.value}`}
              reference={reference}
              hasContext
              resolveGroupName={resolveGroupName}
            />
          ))}
        </div>
      )}

      {leaf.reads.length > 0 && (
        <div className="mt-2 space-y-0.5">
          {leaf.reads.map((read) => (
            <AttributeReadLine key={read.path} read={read} />
          ))}
        </div>
      )}

      {leaf.reasonCode && (
        <p className="mt-1 text-xs text-neutral-600">{UNEVALUABLE_REASON_TEXT[leaf.reasonCode]}</p>
      )}
    </div>
  );
};

export default ClauseLedgerClause;

/**
 * @module sidepanel/components/shared/ClauseLedgerBranch
 * @description One
 * {@link module:shared/rules/explainExpression.ConnectiveNode} of a
 * {@link ClauseLedger} tree — an `&&`/`||` group, its children indented under a
 * rail, and the Kleene-shortcut sentence when the group's outcome was decided
 * without waiting on every child.
 *
 * Also exports {@link ClauseTreeNodeView}, the leaf-or-branch dispatcher shared by
 * this component's recursion and {@link ClauseLedger}'s root.
 *
 * Both the Kleene note and the truncation warning are keyed off structured fields
 * (`verdict`, `undecidedChildCount`, `decidedByChildIndices`, `truncation`), never
 * re-derived from what has already been rendered.
 */
import React from 'react';
import Eyebrow from './Eyebrow';
import AlertMessage from './AlertMessage';
import ClauseLedgerClause from './ClauseLedgerClause';
import type { GroupNameResolver } from './RuleExpressionText';
import type {
  ClauseTreeNode,
  ClauseTruncation,
  ConnectiveNode,
} from '../../../shared/rules/explainExpression';

/** Props for {@link ClauseLedgerBranch}. */
export interface ClauseLedgerBranchProps {
  /** The connective group to render. */
  node: ConnectiveNode;
  /** Names group ids inside descendant clauses. */
  resolveGroupName?: GroupNameResolver;
}

/** Props for {@link ClauseTreeNodeView}. */
export interface ClauseTreeNodeViewProps {
  /** Either kind of tree node — dispatched to the matching component. */
  node: ClauseTreeNode;
  /** Names group ids inside descendant clauses. */
  resolveGroupName?: GroupNameResolver;
}

/** Connective kind → the eyebrow label naming both its meaning and its operator. */
const CONNECTIVE_LABEL: Record<ConnectiveNode['kind'], string> = {
  and: 'All must match · AND',
  or: 'Any satisfies · OR',
};

/**
 * Which bound dropped something → what the reader is not seeing. A depth collapse
 * still shows the sub-expression and its verdict and has only folded up the
 * structure beneath it; the clause cap has left whole clauses off the screen.
 */
const TRUNCATION_TEXT: Record<ClauseTruncation, string> = {
  depth:
    'Part of this condition is nested deeper than this view expands, so some of it is not shown.',
  'clause-cap':
    'This condition has more clauses than this view lists, so some of them are not shown.',
};

/**
 * The Kleene-shortcut sentence, or `undefined` when none applies — which is
 * whenever nothing was left unevaluated to shortcut, or the group's verdict was
 * not decided by a child. Only a passing OR and a failing AND ever produce one.
 */
function kleeneNote(node: ConnectiveNode): string | undefined {
  if (node.verdict === 'not-evaluated') return undefined;
  if (node.undecidedChildCount === 0) return undefined;
  if (node.decidedByChildIndices.length === 0) return undefined;

  const decidedCount = node.decidedByChildIndices.length;
  const checkWord = node.undecidedChildCount === 1 ? 'check' : 'checks';

  if (node.kind === 'or' && node.verdict === 'pass') {
    const subject =
      decidedCount === 1 ? 'One alternative passes' : `${decidedCount} alternatives pass`;
    return `${subject}, so the OR passes — the unevaluated ${checkWord} cannot change it.`;
  }

  if (node.kind === 'and' && node.verdict === 'fail') {
    const subject =
      decidedCount === 1 ? 'One requirement fails' : `${decidedCount} requirements fail`;
    return `${subject}, so the AND fails — the unevaluated ${checkWord} cannot change it.`;
  }

  return undefined;
}

/**
 * Dispatch one tree node to {@link ClauseLedgerClause} or {@link ClauseLedgerBranch}.
 *
 * @param props - See {@link ClauseTreeNodeViewProps}.
 */
export const ClauseTreeNodeView: React.FC<ClauseTreeNodeViewProps> = ({
  node,
  resolveGroupName,
}) =>
  node.node === 'leaf' ? (
    <ClauseLedgerClause leaf={node} resolveGroupName={resolveGroupName} />
  ) : (
    <ClauseLedgerBranch node={node} resolveGroupName={resolveGroupName} />
  );

/**
 * One connective group: its label, its children indented under a rail, and the
 * Kleene-shortcut note when the structured fields say one applies.
 *
 * @param props - See {@link ClauseLedgerBranchProps}.
 */
const ClauseLedgerBranch: React.FC<ClauseLedgerBranchProps> = ({ node, resolveGroupName }) => {
  const note = kleeneNote(node);

  return (
    <div className="space-y-2">
      <Eyebrow>{CONNECTIVE_LABEL[node.kind]}</Eyebrow>

      <div className="space-y-2 border-l-2 border-neutral-200 pl-3">
        {node.children.map((child, index) => (
          <ClauseTreeNodeView
            // Tree nodes carry no stable id of their own; source order is stable
            // for a given explanation, and this list is never reordered.
            key={index}
            node={child}
            resolveGroupName={resolveGroupName}
          />
        ))}
      </div>

      {note && (
        <p className="mt-2 border-t border-neutral-100 pt-2 text-xs text-neutral-600">{note}</p>
      )}

      {node.truncation && (
        <AlertMessage message={{ text: TRUNCATION_TEXT[node.truncation], type: 'warning' }} />
      )}
    </div>
  );
};

export default ClauseLedgerBranch;

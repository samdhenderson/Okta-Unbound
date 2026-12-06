/**
 * @module sidepanel/components/rules/builder/sentence/RowNotes
 * @description What is said under a row: the refusal of an edit made on it, the lint findings
 * whose span lies in it, the unknown-attribute warning, and the note on how an unset
 * attribute reads.
 *
 * @remarks
 * - The refusal is dismissable, and focus returns to the row.
 * - Each lint finding carries its fix as a link.
 * - The unknown-attribute warning offers **Choose another attribute**.
 * - An `unknown-attribute` finding on the row's subject says what the warning says, so its
 *   fix joins the warning's line instead of a second line.
 */
import React from 'react';
import { AlertMessage, TextLink } from '../../../shared';
import Icon from '../../../shared/Icon';
import type { Finding, LintSeverity } from '../../../../../shared/rules/builder/lint';
import type {
  SentenceGroup,
  SentenceItem,
  SentenceValue,
} from '../../../../../shared/rules/builder/sentence/types';
import { nodeAt } from '../../../../../shared/rules/builder/tree/navigate';
import { UNSET_NOTE } from '../expression/expressionCopy';
import { unsetNoteOf } from '../expression/expressionModel';
import { fixLabel, lintCopy } from '../lintCopy';
import { useSentence } from './sentenceContext';
import { ROW_WARNING } from './sentenceLabels';
import { pathKey, samePath } from './treePaths';

/** Props for {@link RowNotes}. */
interface RowNotesProps {
  /** The row. */
  item: SentenceItem;
  /** Open the subject's picker, for **Choose another attribute**. */
  onChooseSubject?: () => void;
}

const SEVERITY_TONE: Record<LintSeverity, string> = {
  danger: 'text-danger',
  warning: 'text-warning-text',
  info: 'text-primary-text',
};

/** A condition's subject attribute, under any steps. */
function subjectAttribute(item: SentenceItem) {
  if (item.kind !== 'condition') return undefined;
  const base: SentenceValue = item.subject.kind === 'chain' ? item.subject.base : item.subject;
  return base.kind === 'attribute' ? base : undefined;
}

/** One line under a row: an icon toned by severity, the words, and links. */
const NoteLine: React.FC<{ severity: LintSeverity; children: React.ReactNode }> = ({
  severity,
  children,
}) => (
  <p className="flex min-w-0 items-start gap-1.5 text-xs text-neutral-700">
    <Icon
      type={severity === 'info' ? 'book' : 'alert'}
      size="xs"
      className={`mt-0.5 shrink-0 ${SEVERITY_TONE[severity]}`}
    />
    <span className="min-w-0">{children}</span>
  </p>
);

/** The notes under a row. */
const RowNotes: React.FC<RowNotesProps> = ({ item, onChooseSubject }) => {
  const { editing, lint } = useSentence();
  const { notice } = editing;
  const findings = lint?.anchored.byRow.get(pathKey(item.path)) ?? [];
  const fixLink = (finding: Finding) => {
    const label = lint?.current && finding.fix ? fixLabel(finding) : null;
    return label && lint ? (
      <TextLink size="sm" className="ml-1.5" onClick={() => lint.onFix(finding)}>
        {label}
      </TextLink>
    ) : null;
  };
  const attribute = subjectAttribute(item);
  const unknown = attribute?.standing === 'unknown' ? attribute : undefined;
  const merged = unknown ? findings.find((f) => f.code === 'unknown-attribute') : undefined;
  const node = nodeAt(editing.tree, item.path);
  const unset = node ? unsetNoteOf(node) : undefined;
  return (
    <>
      {notice && samePath(notice.path, item.path) && (
        <AlertMessage
          message={{ text: notice.message, type: 'danger' }}
          onDismiss={editing.dismissNotice}
        />
      )}
      {unknown && (
        <NoteLine severity="warning">
          {ROW_WARNING.unknownAttribute(
            unknown.attribute ?? unknown.internal ?? '',
            unknown.source,
          )}
          {onChooseSubject && (
            <TextLink size="sm" className="ml-1.5" onClick={onChooseSubject}>
              {ROW_WARNING.chooseAnother}
            </TextLink>
          )}
          {merged && fixLink(merged)}
        </NoteLine>
      )}
      {findings
        .filter((finding) => finding !== merged)
        .map((finding, i) => (
          <NoteLine key={`${finding.code}-${i}`} severity={finding.severity}>
            {lintCopy(finding, lint?.resolveGroupName)}
            {fixLink(finding)}
          </NoteLine>
        ))}
      {unset && <p className="text-xs text-neutral-600">{UNSET_NOTE[unset]}</p>}
    </>
  );
};

/**
 * The unset note under a condition's root line when the root is a `!` around
 * one attribute (`!user.isContractor`): the root has no row of its own, so
 * its note would otherwise go unsaid.
 *
 * @param props - The root group.
 */
export const RootNotes: React.FC<{ group: SentenceGroup }> = ({ group }) => {
  const { editing } = useSentence();
  const node =
    group.mode === 'none' && !group.implicit ? nodeAt(editing.tree, group.path) : undefined;
  const unset = node ? unsetNoteOf(node) : undefined;
  return unset ? <p className="text-xs text-neutral-600">{UNSET_NOTE[unset]}</p> : null;
};

export default RowNotes;

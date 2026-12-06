/**
 * @module sidepanel/components/users/ProfileSaveModal
 * @description The last thing between an admin's profile edits and a live write to Okta: it
 * restates every change, offers the blast-radius analysis, and confirms.
 *
 * @remarks
 * - Purely presentational. The draft, the diff and the request live in `useProfileEdit`, and the
 *   prediction in `useBlastRadius`.
 * - It restates rather than summarises: every changed attribute with both sides, and the two
 *   states a form cannot show are given words rather than blanks. An unset prior value reads
 *   `— not set`, an emptied new value `— cleared`. Values wrap and never truncate.
 * - `login` gets its own `danger` alert in addition to the overwrite warning
 *   (`DraftChange.changesSignIn` marks it). Every other attribute describes a person, and `login`
 *   is how they get in.
 * - The analysis is opt-in and offered once. The draft cannot change while the modal is open, so
 *   the Analyze button is replaced by its answer.
 * - `BlastRadiusReport` renders nothing under `not-computed`, so it is mounted unconditionally.
 */
import React from 'react';
import { AlertMessage, Badge, Button, Eyebrow, Modal, type GroupNameResolver } from '../shared';
import BlastRadiusReport from './BlastRadiusReport';
import type { BlastRadiusReport as BlastRadiusReportData } from '../../../shared/membership/blastRadiusTypes';
import type { OktaUser } from '../../../shared/types';
import type { RuleGroupContext } from '../../../shared/ruleEvaluator';
import type { DraftChange } from './profileDraft';
import { pluralNoun } from '../../../shared/utils/plural';

/** Props for {@link ProfileSaveModal}. */
export interface ProfileSaveModalProps {
  /**
   * The changes awaiting confirmation. It is the nullable discriminant that opens the
   * modal. `null` closes it; a parent sets it only when the diff is non-empty.
   */
  changes: readonly DraftChange[] | null;
  /** Whose profile this is, for the warning sentence. **PII**, escaped by React and never logged. */
  userName: string;
  /**
   * Dismiss without writing anything. Escape, overlay click and the close button
   * belong to `Modal`, so unlike Cancel they are **not** suppressed while
   * `isSaving`: a parent should ignore a cancel that arrives mid-write.
   */
  onCancel: () => void;
  /** Perform the write. The parent decides whether the modal then closes or stays open with an `error`. */
  onConfirm: () => void;
  /** True while the write is in flight; loads the confirm button and locks Cancel. */
  isSaving: boolean;
  /**
   * The blast-radius report from `useBlastRadius`. `not-computed` until the
   * reader asks, and it renders nothing in that state.
   */
  report: BlastRadiusReportData;
  /** Run the analysis. Costs no API calls; the engine is pure and synchronous. */
  onAnalyze: () => void;
  /** True while the analysis runs; loads the Analyze button. */
  isAnalyzing: boolean;
  /**
   * Names the group ids inside each predicted rule's condition, from
   * `useBlastRadius`'s `resolveGroupName`. Threaded through to the report; this
   * modal fetches nothing.
   */
  resolveGroupName?: GroupNameResolver;
  /**
   * The **post-draft** user, threaded to the report so each rule row can break its
   * condition down clause by clause. It comes from the same commit as the report,
   * so a breakdown cannot describe a different draft than the verdict.
   */
  drafted?: OktaUser;
  /** See {@link drafted}. Omit rather than pass a subset of the memberships. */
  groupContext?: RuleGroupContext;
  /** Message from a previous save attempt that failed, if the parent kept the modal open. */
  error?: string;
}

/**
 * One side of a change. An empty string is a state, not a gap, so it is given
 * the word the admin needs rather than the blank the data has.
 */
const Value: React.FC<{ text: string; side: 'before' | 'after' }> = ({ text, side }) =>
  text === '' ? (
    <em className="text-neutral-500">{side === 'before' ? '— not set' : '— cleared'}</em>
  ) : (
    <span className={side === 'before' ? 'text-neutral-600' : 'font-medium text-neutral-900'}>
      {text}
    </span>
  );

/**
 * One attribute's `before → after` line. The arrow is decorative and carries a
 * spoken equivalent beside it; the values wrap rather than truncating.
 */
const ChangeRow: React.FC<{ change: DraftChange }> = ({ change }) => (
  <li className="px-(--sp-row-x) py-(--sp-row-y)">
    <div className="flex flex-wrap items-center justify-between gap-(--sp-inline)">
      <p className="text-sm font-semibold text-neutral-900">{change.label}</p>
      {change.changesSignIn && <Badge variant="danger">Sign-in</Badge>}
    </div>
    {change.name !== change.label && (
      <p className="font-mono text-xs text-neutral-500">{change.name}</p>
    )}
    <p className="mt-1 text-sm text-pretty break-words">
      <Value text={change.beforeDisplay} side="before" />
      <span aria-hidden="true"> → </span>
      <span className="sr-only"> changes to </span>
      <Value text={change.afterDisplay} side="after" />
    </p>
  </li>
);

/**
 * Confirms a set of profile-attribute edits before they are written to Okta: the
 * overwrite warning, the change list, the optional blast-radius prediction, and
 * the destructive confirm.
 */
const ProfileSaveModal: React.FC<ProfileSaveModalProps> = ({
  changes,
  userName,
  onCancel,
  onConfirm,
  isSaving,
  report,
  onAnalyze,
  isAnalyzing,
  resolveGroupName,
  drafted,
  groupContext,
  error,
}) => {
  const items = changes ?? [];
  const count = items.length;
  const changesSignIn = items.some((change) => change.changesSignIn);
  // The draft is frozen while this modal is open, so a second run could only
  // return the same report.
  const analyzed = report.status !== 'not-computed';

  return (
    <Modal
      isOpen={changes !== null}
      onClose={onCancel}
      title="Save profile changes?"
      // `lg` rather than the confirm-modal default: a computed report's pills,
      // headings and per-group reasons wrap into a column at `md`.
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={isSaving}>
            Cancel
          </Button>
          {/* `danger`, not `primary`: a live overwrite with no undo from here. */}
          <Button variant="danger" loading={isSaving} onClick={onConfirm}>
            Save changes
          </Button>
        </>
      }
    >
      <div className="space-y-(--sp-rung)">
        {error !== undefined && <AlertMessage message={{ type: 'danger', text: error }} />}

        <AlertMessage
          message={{
            type: 'warning',
            text: `${count} ${pluralNoun(count, 'attribute')} on ${userName} will be overwritten in Okta. This is a live write.`,
          }}
        />

        {/* Separate from, and louder than, the overwrite warning. */}
        {changesSignIn && (
          <AlertMessage
            message={{
              type: 'danger',
              text: `This changes how ${userName} signs in. Their current sign-in value stops working as soon as this is saved, and Okta does not announce it — tell them yourself.`,
            }}
          />
        )}

        <section className="space-y-2">
          <Eyebrow as="h3">Changes</Eyebrow>
          <ul className="divide-y divide-neutral-100 rounded-md border border-neutral-200">
            {items.map((change) => (
              <ChangeRow key={change.name} change={change} />
            ))}
          </ul>
        </section>

        <section className="space-y-2">
          <Eyebrow as="h3">Blast radius</Eyebrow>
          <p className="text-xs text-pretty text-neutral-600">
            Group rules read profile attributes, so this edit can move group access.
          </p>
          {!analyzed && (
            <Button
              variant="secondary"
              size="sm"
              icon="chart"
              loading={isAnalyzing}
              onClick={onAnalyze}
            >
              Analyze blast radius
            </Button>
          )}
          {/* Renders nothing at all under `not-computed`, so it needs no gate. */}
          <BlastRadiusReport
            report={report}
            resolveGroupName={resolveGroupName}
            drafted={drafted}
            groupContext={groupContext}
          />
        </section>
      </div>
    </Modal>
  );
};

export default ProfileSaveModal;

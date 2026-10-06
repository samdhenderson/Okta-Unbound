/**
 * @module sidepanel/components/rules/builder/EnvelopeTargets
 * @description The envelope's **Assign to** field: the draft's target groups as
 * removable chips with an `n/100` counter, the group picker that adds one, and the
 * findings that belong to the targets.
 *
 * Three kinds of finding render beneath the chips, each a flat row (the section is the
 * one card) with any fix as one button. With no group search (no Okta tab) the picker is
 * omitted without comment: the rung's one disconnected alert says why.
 *
 * - the target lints (`targets-over-limit`, and `targets-none` on an existing rule —
 *   a new rule's missing targets are the save notice's to say);
 * - the admin-group preflight's results for targets this draft **adds**: a group with
 *   admin roles blocks with a **Remove target** fix, a read Okta refused is stated as
 *   not checked;
 * - a target the draft removes from the rule, with what that does to the people the
 *   rule added (`ruleTargetFacts.removalConsequence`) and **Put back**.
 */
import React from 'react';
import { Button, Eyebrow, SelectionChips } from '../../shared';
import Icon from '../../shared/Icon';
import RuleTargetPicker, { type GroupHit } from '../RuleTargetPicker';
import type { Finding, LintSeverity } from '../../../../shared/rules/builder/lint';
import { MAX_RULE_TARGETS } from '../../../../shared/rules/ruleEdit';
import { removalConsequence } from '../../../../shared/rules/ruleTargetFacts';
import type { RuleConditionFacts } from '../../../../shared/rules/ruleConditionFacts';
import {
  adminNotCheckedText,
  adminTargetBlockText,
  type AdminTargetReport,
} from '../../../selection/verbs/ruleAdminTargets';
import { lintCopy } from './lintCopy';

/** Props for {@link EnvelopeTargets}. */
export interface EnvelopeTargetsProps {
  /** The target group ids as the draft holds them. */
  groupIds: readonly string[];
  /** Targets the draft adds. Only these were read for admin roles. */
  added: readonly string[];
  /** Targets the draft removes from the rule. */
  removed: readonly string[];
  /** Names a group id, or `undefined` when no name is held. */
  nameOf: (groupId: string) => string | undefined;
  /** Stage a group as a target. */
  onAdd: (group: { id: string; name?: string }) => void;
  /** Stage a target's removal. */
  onRemove: (groupId: string) => void;
  /** Search the org's groups by name. Absent (no Okta tab): the picker is omitted. */
  searchGroups?: (query: string) => Promise<GroupHit[]>;
  /** The target lints to show (`targets-*`). */
  findings: readonly Finding[];
  /** What the admin-group preflight has read so far. */
  adminReport: AdminTargetReport;
  /** The facts the admin consequence is worded by. */
  facts: RuleConditionFacts;
}

const TONE: Record<LintSeverity, string> = {
  danger: 'text-danger',
  warning: 'text-warning',
  info: 'text-primary-text',
};

/** Props for {@link FindingRow}. */
interface FindingRowProps {
  /** How much the finding matters; drives the glyph colour. */
  severity: LintSeverity;
  /** The sentence. */
  text: string;
  /** A second, quieter line. */
  detail?: string;
  /** The fix, as one button. */
  action?: { label: string; ariaLabel: string; run: () => void };
}

/** One finding beneath the chips: a flat row on the section's own card, never a card of its own. */
const FindingRow: React.FC<FindingRowProps> = ({ severity, text, detail, action }) => (
  <li>
    <div className="flex items-start gap-2">
      <Icon
        type={severity === 'info' ? 'book' : 'alert'}
        size="sm"
        className={`mt-0.5 shrink-0 ${TONE[severity]}`}
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-neutral-900">{text}</p>
        {detail && <p className="text-xs text-neutral-600">{detail}</p>}
        {action && (
          <Button
            variant="secondary"
            size="sm"
            className="mt-1"
            onClick={action.run}
            ariaLabel={action.ariaLabel}
          >
            {action.label}
          </Button>
        )}
      </div>
    </div>
  </li>
);

/**
 * The **Assign to** field.
 *
 * @param props - See {@link EnvelopeTargetsProps}.
 */
const EnvelopeTargets: React.FC<EnvelopeTargetsProps> = ({
  groupIds,
  added,
  removed,
  nameOf,
  onAdd,
  onRemove,
  searchGroups,
  findings,
  adminReport,
  facts,
}) => {
  const label = (id: string) => nameOf(id) ?? id;
  const over = groupIds.length > MAX_RULE_TARGETS;
  const adminRows = added.flatMap((id) => {
    const found = adminReport.get(id);
    return found && found.kind !== 'clear' ? [{ id, found }] : [];
  });
  const hasRows = findings.length + adminRows.length + removed.length > 0;

  return (
    <div className="space-y-(--sp-inline)">
      <div className="flex items-baseline justify-between gap-2">
        <Eyebrow as="h3">Assign to</Eyebrow>
        <p className={`text-xs tabular-nums ${over ? 'text-danger-text' : 'text-neutral-600'}`}>
          <span aria-hidden="true">{`${groupIds.length}/${MAX_RULE_TARGETS}`}</span>
          <span className="sr-only">{`${groupIds.length} of ${MAX_RULE_TARGETS} target groups`}</span>
        </p>
      </div>

      <SelectionChips
        items={[...groupIds]}
        getKey={(id) => id}
        getLabel={label}
        onRemove={onRemove}
        emptyMessage="No target groups."
      />

      {searchGroups ? (
        <RuleTargetPicker
          searchGroups={searchGroups}
          takenIds={new Set(groupIds)}
          onPick={(group) => onAdd(group)}
        />
      ) : null}

      {hasRows && (
        <ul className="space-y-(--sp-inline)" aria-label="Target group findings">
          {findings.map((finding) => (
            <FindingRow key={finding.code} severity={finding.severity} text={lintCopy(finding)} />
          ))}
          {adminRows.map(({ id, found }) =>
            found.kind === 'admin' ? (
              <FindingRow
                key={id}
                severity="danger"
                text={adminTargetBlockText(label(id), facts)}
                detail={`Roles read: ${found.roles.join(', ')}`}
                action={{
                  label: 'Remove target',
                  ariaLabel: `Remove ${label(id)} from the target groups`,
                  run: () => onRemove(id),
                }}
              />
            ) : found.kind === 'not-checked' ? (
              <FindingRow
                key={id}
                severity="info"
                text={adminNotCheckedText(label(id), found.reason)}
              />
            ) : null,
          )}
          {removed.map((id) => (
            <FindingRow
              key={id}
              severity="warning"
              text={`Removing ${label(id)}. ${removalConsequence(label(id))}`}
              action={{
                label: 'Put back',
                ariaLabel: `Put ${label(id)} back in the target groups`,
                run: () => onAdd({ id }),
              }}
            />
          ))}
        </ul>
      )}
    </div>
  );
};

export default EnvelopeTargets;

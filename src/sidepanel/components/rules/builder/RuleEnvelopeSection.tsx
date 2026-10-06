/**
 * @module sidepanel/components/rules/builder/RuleEnvelopeSection
 * @description The builder rung's envelope (handoff "Envelope (3a)"): the rule's
 * name, which users it applies to, the groups it assigns to, and who it excludes —
 * the `DetailSection` above **Condition**.
 *
 * One white card (`DetailSection`) and no card inside it. Regions are `Eyebrow`s and
 * the name is an `Input` with its own label and hint.
 *
 * - **Name** — the shared `Input`; its hint is the live `n/50` count (trimmed, as Okta
 *   and the planner count it). Its lint findings (`name-too-long`, `name-taken`, and
 *   `name-empty` on an existing rule) are the field's error. A new rule's missing
 *   name is the save notice's to say, once.
 * - **Applies to** — the status scope, stated from the `defaultStatusScope` fact
 *   (`appliesToLine`); while that is pending the line withholds it rather than
 *   guess "Active users".
 * - **Assign to** — {@link EnvelopeTargets}.
 * - **Except** — {@link EnvelopeExclusions}. Its count ({@link EnvelopeTargets} too) is the
 *   rung's to say without a tab: the one disconnected alert, not a line per field.
 *
 * Presentational: the draft is `useRuleEnvelope`'s and the preflight
 * `useAdminTargetCheck`'s, wired by `useBuilderEnvelope`.
 */
import React from 'react';
import { DetailSection, Eyebrow, Input } from '../../shared';
import type { Finding } from '../../../../shared/rules/builder/lint';
import { MAX_RULE_NAME_LENGTH } from '../../../../shared/rules/ruleEdit';
import {
  appliesToLine,
  type RuleConditionFacts,
} from '../../../../shared/rules/ruleConditionFacts';
import type { AdminTargetReport } from '../../../selection/verbs/ruleAdminTargets';
import type { GroupHit } from '../RuleTargetPicker';
import { lintCopy } from './lintCopy';
import { ENVELOPE_UNSTATED_TEXT } from './ruleBuilderCopy';
import EnvelopeTargets from './EnvelopeTargets';
import EnvelopeExclusions from './EnvelopeExclusions';

/** Props for {@link RuleEnvelopeSection}. */
export interface RuleEnvelopeSectionProps {
  /** Whether this is a new rule. A new rule's missing name and targets are not flagged here. */
  isNew: boolean;
  /** The name as the draft holds it. */
  name: string;
  /** Stage a new name. */
  onNameChange: (next: string) => void;
  /** The target group ids as the draft holds them. */
  groupIds: readonly string[];
  /** Targets the draft adds. */
  added: readonly string[];
  /** Targets the draft removes from the rule. */
  removed: readonly string[];
  /** Names a group id, or `undefined` when no name is held. */
  nameOf: (groupId: string) => string | undefined;
  /** Stage a group as a target. */
  onAddTarget: (group: { id: string; name?: string }) => void;
  /** Stage a target's removal. */
  onRemoveTarget: (groupId: string) => void;
  /** Search the org's groups by name. Absent (no Okta tab): no picker. */
  searchGroups?: (query: string) => Promise<GroupHit[]>;
  /** The draft's envelope lint findings (`name-*`, `targets-*`). */
  findings: readonly Finding[];
  /** What the admin-group preflight has read so far. */
  adminReport: AdminTargetReport;
  /** The excluded user ids; `[]` for none; `null` when not loaded. */
  excludedUserIds: readonly string[] | null;
  /** Names an excluded user from data already held. */
  resolveUserName?: (userId: string) => string | undefined;
  /** The facts the status scope and admin consequence are worded by. */
  facts: RuleConditionFacts;
}

/** Codes a new rule leaves to the save notice. */
const NEW_RULE_SILENT: ReadonlySet<Finding['code']> = new Set(['name-empty', 'targets-none']);

/**
 * The envelope section.
 *
 * @param props - See {@link RuleEnvelopeSectionProps}.
 */
const RuleEnvelopeSection: React.FC<RuleEnvelopeSectionProps> = ({
  isNew,
  name,
  onNameChange,
  groupIds,
  added,
  removed,
  nameOf,
  onAddTarget,
  onRemoveTarget,
  searchGroups,
  findings,
  adminReport,
  excludedUserIds,
  resolveUserName,
  facts,
}) => {
  const shown = isNew ? findings.filter((f) => !NEW_RULE_SILENT.has(f.code)) : findings;
  const nameErrors = shown.filter((f) => f.code.startsWith('name-')).map((f) => lintCopy(f));
  const targetFindings = shown.filter((f) => f.code.startsWith('targets-'));
  const length = name.trim().length;
  // Typed, not worded: the scope fact is pending and the exclusions were not read.
  const unstated =
    !isNew && facts.defaultStatusScope.state.status === 'pending' && excludedUserIds === null;

  return (
    <DetailSection
      title="Rule"
      description={
        isNew
          ? 'The new rule’s name and the groups it assigns to.'
          : 'The rule’s name and groups. Changes are staged in this draft until saved.'
      }
    >
      <div className="space-y-(--sp-field)">
        <Input
          label="Name"
          value={name}
          onChange={onNameChange}
          placeholder="Engineering – auto-assign by department"
          error={nameErrors.length > 0 ? nameErrors.join(' ') : undefined}
          hint={`${length}/${MAX_RULE_NAME_LENGTH}`}
        />

        {unstated ? (
          <div className="space-y-(--sp-inline)">
            <Eyebrow as="h3">Applies to and Except</Eyebrow>
            <p className="text-sm text-neutral-600">{ENVELOPE_UNSTATED_TEXT}</p>
          </div>
        ) : (
          <div className="space-y-(--sp-inline)">
            <Eyebrow as="h3">Applies to</Eyebrow>
            <p className="text-sm text-neutral-700">{appliesToLine(facts)}</p>
          </div>
        )}

        <EnvelopeTargets
          groupIds={groupIds}
          added={added}
          removed={removed}
          nameOf={nameOf}
          onAdd={onAddTarget}
          onRemove={onRemoveTarget}
          searchGroups={searchGroups}
          findings={targetFindings}
          adminReport={adminReport}
          facts={facts}
        />

        {!isNew && !unstated && (
          <EnvelopeExclusions userIds={excludedUserIds} resolveUserName={resolveUserName} />
        )}
      </div>
    </DetailSection>
  );
};

export default RuleEnvelopeSection;

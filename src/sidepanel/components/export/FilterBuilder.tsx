/**
 * @module sidepanel/components/export/FilterBuilder
 * @description The Export filter as conditions, compiled live to the expression Okta receives.
 *
 * @remarks
 * - Each {@link FilterConditionRow} is attribute / comparison / value, drawn only from the
 *   export's declared fields (and, for users, the org's custom attributes).
 * - The compiled expression is shown read-only, exactly as it is sent, so it can be pasted
 *   into an audit note.
 * - The raw expression sits behind Advanced. Once it is edited by hand the conditions are
 *   set aside, and the footer says what Okta returned for that expression rather than that
 *   it matched.
 * - Fully controlled: the draft, the raw text and the mode belong to `useExportFilter`.
 *   Okta's 400, when there is one, renders under the filter via {@link FilterRejection}.
 */
import React from 'react';
import { AlertMessage, Button, CollapsibleSection, Select, Textarea } from '../shared';
import type { FilterField } from '../../export/types';
import type {
  DraftIssue,
  FilterCondition,
  FilterDraft,
  FilterJoin,
} from '../../export/filter/compile';
import type { ParseRefusal } from '../../export/filter/parse';
import type { ProfileFieldsState } from '../../hooks/useExportProfileFields';
import FilterConditionRow from './FilterConditionRow';
import FilterRejection from './FilterRejection';
import { refusalSentence } from './exportCopy';

/** Props for {@link FilterBuilder}. */
export interface FilterBuilderProps {
  /** Which query parameter the expression is sent as. */
  param: 'search' | 'filter';
  /** The attributes on offer: declared, then custom. */
  fields: readonly FilterField[];
  /** The rows and their join. */
  draft: FilterDraft;
  /** The rows that cannot compile. */
  issues: readonly DraftIssue[];
  /** The expression the builder compiles to (builder mode). */
  compiled: string;
  /** `builder`, or `raw` once the expression has been edited by hand. */
  mode: 'builder' | 'raw';
  /** The hand-edited expression (raw mode). */
  rawText: string;
  /** Why a preset's text opened in Advanced, or `null`. */
  refusal: ParseRefusal | null;
  /** Example expression for the Advanced box. */
  placeholder: string;
  /** Whether the org's custom attributes are listed, and if not why. `null` when not applicable. */
  profile: ProfileFieldsState | null;
  /** Okta's 400 for the current expression, or `null`. */
  rejection: { summary: string; causes: string[] } | null;
  /** Whether Advanced is open. */
  advancedOpen: boolean;
  onAdvancedOpenChange: (open: boolean) => void;
  onAdd: () => void;
  onChange: (id: string, patch: Partial<Omit<FilterCondition, 'id'>>) => void;
  onRemove: (id: string) => void;
  onJoin: (join: FilterJoin) => void;
  onRawText: (text: string) => void;
  onRestoreConditions: () => void;
  /** Disable every control (no scope chosen yet). */
  disabled?: boolean;
}

/** The line under the attribute list saying whether custom attributes are in it. */
function profileLine(profile: ProfileFieldsState | null): string | null {
  if (!profile) return null;
  switch (profile.status) {
    case 'reading':
      return 'Reading your org’s custom attributes…';
    case 'unreadable':
      return 'Custom attributes are not listed: the profile schema could not be read.';
    case 'ready':
      return profile.withheld > 0
        ? `${profile.withheld} custom ${profile.withheld === 1 ? 'attribute is' : 'attributes are'} not listed: only text, number, true/false and list attributes can be conditions. Use Advanced for the rest.`
        : null;
  }
}

/** The condition builder, compiled line, and Advanced disclosure. */
const FilterBuilder: React.FC<FilterBuilderProps> = (props) => {
  const { draft, mode, disabled = false } = props;
  const issueFor = (id: string) => props.issues.find((entry) => entry.conditionId === id)?.issue;
  const note = profileLine(props.profile);
  const sent = mode === 'raw' ? props.rawText.trim() : props.compiled;

  return (
    <section aria-labelledby="export-filter-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 id="export-filter-heading" className="text-sm font-semibold text-neutral-900">
          Filter
        </h3>
        {mode === 'builder' && draft.conditions.length > 1 && (
          <div className="w-44">
            <Select
              size="sm"
              ariaLabel="Combine conditions"
              value={draft.join}
              onChange={(value) => props.onJoin(value as FilterJoin)}
              options={[
                { value: 'and', label: 'Match all conditions' },
                { value: 'or', label: 'Match any condition' },
              ]}
              disabled={disabled}
            />
          </div>
        )}
      </div>

      {mode === 'raw' ? (
        <AlertMessage
          message={{
            type: 'info',
            text: props.refusal
              ? refusalSentence(props.refusal)
              : 'The expression was edited by hand, so the conditions are set aside.',
          }}
          action={{ label: 'Use the conditions again', onClick: props.onRestoreConditions }}
        />
      ) : (
        <div className="flex flex-col gap-2">
          {draft.conditions.length === 0 && (
            <p className="text-sm text-neutral-600">No conditions: every row is exported.</p>
          )}
          {draft.conditions.map((condition, index) => (
            <FilterConditionRow
              key={condition.id}
              position={index + 1}
              condition={condition}
              fields={props.fields}
              issue={issueFor(condition.id) ?? null}
              onChange={(patch) => props.onChange(condition.id, patch)}
              onRemove={() => props.onRemove(condition.id)}
              disabled={disabled}
            />
          ))}
          {note && <p className="text-xs text-neutral-600">{note}</p>}
          <div>
            <Button
              variant="secondary"
              size="sm"
              icon="plus"
              onClick={props.onAdd}
              disabled={disabled}
            >
              Add condition
            </Button>
          </div>
        </div>
      )}

      <div>
        <p className="text-xs font-medium text-neutral-600" id="export-filter-sent">
          Sent to Okta
        </p>
        <p
          aria-labelledby="export-filter-sent"
          className="mt-1 rounded-md bg-neutral-50 border border-neutral-200 px-3 py-2 font-mono text-xs text-neutral-900 break-all"
          data-testid="export-filter-compiled"
        >
          {sent ? `${props.param}=${sent}` : 'No filter: the whole list is exported.'}
        </p>
      </div>

      {props.rejection && <FilterRejection rejection={props.rejection} />}

      <CollapsibleSection
        title="Advanced: edit the expression"
        open={props.advancedOpen}
        onOpenChange={props.onAdvancedOpenChange}
      >
        <Textarea
          label={`Okta ${props.param} expression`}
          mono
          spellCheck={false}
          rows={3}
          // The field holds what was typed, untrimmed: binding it to the trimmed
          // `sent` would swallow each space as it is pressed.
          value={mode === 'raw' ? props.rawText : props.compiled}
          placeholder={props.placeholder}
          onChange={props.onRawText}
          hint={`Sent as Okta ${props.param}= exactly as written. Okta may ignore an attribute it does not support for this list, so a hand-typed expression's count is what Okta returned, not proof it filtered.`}
          disabled={disabled}
        />
      </CollapsibleSection>
    </section>
  );
};

export default FilterBuilder;

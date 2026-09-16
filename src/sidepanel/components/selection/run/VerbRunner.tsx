/**
 * @module sidepanel/components/selection/run/VerbRunner
 * @description The one surface every basket verb runs through: measure,
 * confirm, run, report.
 *
 * A `Modal` rather than a pushed rung, because a run is a decision with a
 * consequence and the reader should come back to exactly the pane they left
 * (`docs/ux-guidelines.md`). The shared `Modal` carries `role="dialog"`,
 * `aria-modal`, the focus trap, focus restore and Escape-to-close, so none of
 * that is re-implemented here.
 *
 * ## The confirm quotes measurements, never projections
 *
 * For a `write` verb the body is the preflight's own `lines` — per-group facts
 * something actually counted — above the exact cost of the run those facts
 * authorise. A verb with no preflight (a report, a converter) states the cost it
 * derived from the basket and nothing else, because that is all it knows.
 *
 * ## A verb that needs an answer asks for it as data
 *
 * `prepareFields` returns {@link VerbField}s and this renders them with the
 * shared controls — never a hand-rolled input, and never a form built into a
 * verb. The confirm is withheld until every required field is answered, so a
 * verb never has to re-validate its own inputs.
 *
 * ## Closing mid-run does not cancel the run
 *
 * Escape during `measuring` or `running` closes the dialog; the operation keeps
 * going and stays visible in the `ActivityBar`, which is the panel's one
 * cancel control. The body says so rather than letting the reader infer that
 * dismissing a dialog undoes what it started.
 */
import React from 'react';
import { Button, Input, ListRow, LoadingSpinner, Modal, Select } from '../../shared';
import AttributeSpreadBar from '../../groups/detail/AttributeSpreadBar';
import BreakdownReport from '../../members/BreakdownReport';
import { costSentence } from '../../../selection/verbs/costSentence';
import { downloadCSV, generateCSV, sanitizeFilename } from '../../../../shared/utils/csvUtils';
import type { VerbRun } from './useVerbRun';
import type { VerbDetail, VerbField } from '../../../selection/verbs/types';
import type { SelectionBasket } from '../../../selection/selectionStore';

/** Props for {@link VerbRunner}. */
export interface VerbRunnerProps {
  /** The machine driving the run. See {@link module:sidepanel/components/selection/run/useVerbRun}. */
  run: VerbRun;
  /**
   * The live basket, so a verb with no preflight can state the cost it derived
   * from the selection. A verb *with* a preflight quotes what that measured
   * instead, and this is unused.
   */
  basket: SelectionBasket;
}

/**
 * No value is "active" in a run's spread: it states what is there, and nothing
 * in this surface filters against it. Hoisted so the empty set is one object
 * rather than one per render.
 */
const EMPTY_ACTIVE: Set<string> = new Set();

/** Turn a run's detail table into a CSV and hand it to the browser. */
function download(detail: VerbDetail): void {
  const csv = generateCSV(
    [...detail.headers],
    detail.rows.map((row) => [...row]),
  );
  downloadCSV(csv, `${sanitizeFilename(detail.filenameStem)}.csv`);
}

/** Props for {@link ComposeField}. */
interface ComposeFieldProps {
  /** The input to render, as the verb declared it. */
  field: VerbField;
  /** The reader's answer so far. */
  value: string;
  /** Answer this field. */
  onChange: (value: string) => void;
}

/**
 * One declared input, rendered with the shared controls.
 *
 * Three shapes, decided by the field rather than by the verb: a picker whose
 * options carry a spread renders as rows, because a `<select>` can show a label
 * and nothing else and a spread inside one would be data the reader cannot see
 * while choosing; a plain fixed set renders as a `Select`; anything else is an
 * `Input`.
 *
 * A field's own {@link VerbField.distribution} renders above its control and is
 * **inert** — it states what the ticked entities hold now, which is the thing the
 * answer is being chosen against. It is deliberately not clickable-to-fill: the
 * `(none)` row stands for the absence of a value, so a set of rows where one of
 * them cannot be chosen would ship an affordance that does nothing
 * (`docs/claims.md`).
 *
 * @param props - See {@link ComposeFieldProps}.
 */
const ComposeField: React.FC<ComposeFieldProps> = ({ field, value, onChange }) => {
  const spread = field.distribution;

  if (field.options && field.optionLayout === 'list') {
    return (
      <div className="space-y-(--sp-inline)">
        <p className="text-sm font-medium text-neutral-800">{field.label}</p>
        {field.help && <p className="text-xs text-neutral-600">{field.help}</p>}
        {/* The list scrolls inside the dialog rather than with it, so the value
            control below stays in view while the reader looks down the
            attributes. Viewport-relative so a tall window shows more rows and a
            short one does not push the control off the bottom. */}
        <div
          role="radiogroup"
          aria-label={field.label}
          className="max-h-[min(22rem,45vh)] overflow-y-auto space-y-(--sp-inline) pr-0.5"
        >
          {field.options.map((option) => (
            <ListRow
              key={option.value}
              as="button"
              role="radio"
              ariaChecked={option.value === value}
              state={option.value === value ? 'selected' : 'default'}
              density="compact"
              onClick={() => onChange(option.value)}
            >
              <span className="flex items-baseline justify-between gap-(--sp-inline)">
                <span className="truncate text-sm text-neutral-900">{option.label}</span>
                {option.summary && (
                  <span className="shrink-0 text-xs text-neutral-600">{option.summary}</span>
                )}
              </span>
              {option.distribution && (
                <AttributeSpreadBar rows={option.distribution} className="mt-(--sp-inline)" />
              )}
            </ListRow>
          ))}
        </div>
      </div>
    );
  }

  if (field.options) {
    return (
      <div className="space-y-(--sp-inline)">
        {spread && <BreakdownReport rows={[...spread]} activeValues={EMPTY_ACTIVE} />}
        <Select
          label={field.label}
          value={value}
          onChange={onChange}
          options={[
            // The unanswered state is a real state, and it reads as one rather
            // than as a silently pre-picked first option.
            { value: '', label: 'Choose one' },
            ...field.options.map((option) => ({ value: option.value, label: option.label })),
          ]}
        />
        {field.help && <p className="text-xs text-neutral-600">{field.help}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-(--sp-inline)">
      {spread && <BreakdownReport rows={[...spread]} activeValues={EMPTY_ACTIVE} />}
      <Input
        label={field.label}
        // `Input`'s visible label is not `for`-associated, so the name is given
        // explicitly rather than left to the surrounding text.
        ariaLabel={field.label}
        value={value}
        onChange={onChange}
        placeholder={field.placeholder}
        hint={field.help}
        type={field.control === 'number' ? 'number' : 'text'}
      />
    </div>
  );
};

/**
 * The run surface for whichever verb is in flight. Renders nothing while idle.
 *
 * @param props - See {@link VerbRunnerProps}.
 */
const VerbRunner: React.FC<VerbRunnerProps> = ({ run, basket }) => {
  const { verb, stage, preflight, progress, outcome, error, confirm, close } = run;
  const { fields, values, setValue, isComposed, isRefreshing, submitFields } = run;
  if (!verb || stage === 'idle') return null;

  const isWorking = stage === 'preparing' || stage === 'measuring' || stage === 'running';
  const refusal = preflight?.refusal;
  const detail: VerbDetail | undefined = outcome?.detail;
  const cost = preflight?.cost ?? verb.cost(basket);

  const title =
    stage === 'results'
      ? error
        ? 'The run stopped'
        : 'What happened'
      : stage === 'preparing'
        ? 'Loading the options'
        : stage === 'measuring'
          ? 'Measuring first'
          : stage === 'running'
            ? 'Running'
            : verb.title;

  return (
    // A spread needs room to be read; a two-control form does not. The size
    // follows what the verb asked to render rather than being fixed here.
    <Modal
      isOpen
      onClose={close}
      title={title}
      size={fields.some((field) => field.optionLayout === 'list') ? 'md' : 'sm'}
    >
      {stage === 'preparing' && (
        <div className="flex items-start gap-(--sp-field)">
          <LoadingSpinner size="sm" className="mt-0.5 shrink-0" />
          <p className="text-sm text-neutral-700">
            Reading what this org allows and what the selected users hold now, so every attribute
            offered is one you can write and one you can see the spread of.
          </p>
        </div>
      )}

      {stage === 'compose' && (
        <div className="space-y-(--sp-field)">
          {fields.map((field) => (
            <ComposeField
              key={field.id}
              field={field}
              value={values[field.id] ?? ''}
              onChange={(next) => setValue(field.id, next)}
            />
          ))}

          {/* One answer can decide what the next question is, and while that is
              being worked out the form below it is not yet the real form. It is
              said, rather than left to a control that silently changes under the
              reader. */}
          {isRefreshing && (
            <div className="flex items-center gap-(--sp-inline)">
              <LoadingSpinner size="sm" className="shrink-0" />
              <p className="text-xs text-neutral-600">Reading what that attribute accepts…</p>
            </div>
          )}
        </div>
      )}

      {stage === 'measuring' && (
        <div className="flex items-start gap-(--sp-field)">
          <LoadingSpinner size="sm" className="mt-0.5 shrink-0" />
          <div className="space-y-(--sp-inline)">
            <p className="text-sm text-neutral-700">
              Counting what this would change, so the confirmation can state it. Nothing has been
              changed yet.
            </p>
            {progress && <p className="text-xs text-neutral-600">{progress}</p>}
          </div>
        </div>
      )}

      {stage === 'confirm' && (
        <div className="space-y-(--sp-inline)">
          {preflight && preflight.lines.length > 0 && (
            <ul className="space-y-(--sp-inline) text-sm text-neutral-700">
              {preflight.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}

          {preflight && preflight.items === 0 && !refusal && (
            <p className="text-sm text-neutral-700">
              Nothing in this selection needs it. Running it would change nothing.
            </p>
          )}

          {/* A run refused before anything was measured has no cost to quote:
              it is not a run that would be expensive, it is one that is not
              happening. A refusal that *did* measure — the write and capture
              caps — still states what it priced. */}
          {!(refusal && preflight?.items === 0 && cost.requests === 0 && cost.writes === 0) && (
            <p className="text-sm text-neutral-700">{costSentence(cost)}</p>
          )}

          {verb.path === 'write' && !refusal && (
            <p className="text-xs text-danger-text">
              {/* Never "you can undo this": the bulk membership writes are declared
                  un-undoable in `hooks/useUndoAction`, with reasons. */}
              This cannot be undone from here. Putting the members back is a new run with its own
              cost and confirmation.
            </p>
          )}

          {refusal && <p className="text-sm text-danger-text">{refusal.message}</p>}
        </div>
      )}

      {stage === 'running' && (
        <div className="flex items-start gap-(--sp-field)">
          <LoadingSpinner size="sm" className="mt-0.5 shrink-0" />
          <div className="space-y-(--sp-inline)">
            <p className="text-sm text-neutral-700">
              Closing this does not stop the run. It stays visible in the activity bar, which is
              where it can be cancelled.
            </p>
            {progress && <p className="text-xs text-neutral-600">{progress}</p>}
          </div>
        </div>
      )}

      {stage === 'results' && (
        <div className="space-y-(--sp-inline)">
          <p className="text-sm text-neutral-700">{error ?? outcome?.summary}</p>
          {detail && (
            <p className="text-xs text-neutral-600">
              {detail.rows.length.toLocaleString()} rows are available as a CSV.
            </p>
          )}
        </div>
      )}

      <div className="mt-(--sp-rung) flex justify-end gap-(--sp-field)">
        {stage === 'compose' && (
          <>
            <Button variant="secondary" size="sm" onClick={close}>
              Cancel
            </Button>
            {/* Withheld rather than disabled: until the answers are there, there
                is no run to offer (`docs/claims.md`). */}
            {isComposed && (
              <Button variant="primary" size="sm" onClick={submitFields}>
                Continue
              </Button>
            )}
          </>
        )}

        {stage === 'confirm' && (
          <>
            <Button variant="secondary" size="sm" onClick={close}>
              Cancel
            </Button>
            {/* A verb that cannot proceed offers no control to proceed with — it
                is omitted, never shipped disabled (`docs/claims.md`). */}
            {!refusal && (preflight?.items ?? 1) > 0 && (
              <Button
                variant={verb.path === 'write' ? 'danger' : 'primary'}
                size="sm"
                onClick={confirm}
              >
                {verb.label}
              </Button>
            )}
          </>
        )}

        {isWorking && (
          <Button variant="secondary" size="sm" onClick={close}>
            Close
          </Button>
        )}

        {stage === 'results' && (
          <>
            {detail && (
              <Button
                variant="secondary"
                size="sm"
                icon="download"
                onClick={() => download(detail)}
              >
                Download CSV
              </Button>
            )}
            <Button variant="primary" size="sm" onClick={close}>
              Close
            </Button>
          </>
        )}
      </div>
    </Modal>
  );
};

export default VerbRunner;

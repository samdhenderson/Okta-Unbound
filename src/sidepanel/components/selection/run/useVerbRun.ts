/**
 * @module sidepanel/components/selection/run/useVerbRun
 * @description The state machine behind every basket verb: measure, confirm,
 * run, report.
 *
 * One machine serves every verb, because a verb is data
 * (`selection/verbs/types`). The stages exist for one reason each:
 *
 * - **preparing / compose** — a verb that needs an answer from the reader
 *   declares `prepareFields`, and the options are resolved from the org rather
 *   than hard-coded (which profile attributes exist is a schema read, not a
 *   constant). The confirm is not offered until every `required` field holds a
 *   non-blank value, so no verb has to re-check its own inputs.
 *
 *   One answer can decide what the next question is — which profile attribute
 *   you picked decides whether its value is free text, a number or one of a
 *   fixed set. A field marked `refreshesFields` re-runs `prepareFields` with the
 *   answers so far, so the dependent fields are built knowing it. Answers to
 *   fields that do not drive the refresh are dropped, because the question they
 *   answered is not the question now being asked, and `Continue` is withheld
 *   while the list is being rebuilt rather than offered against a stale form.
 * - **measure** — a `write` verb declares a `preflight`, and nothing may be
 *   offered for confirmation until that preflight has *measured* the numbers the
 *   confirm quotes. A confirm that quotes a projection is the confidently-wrong
 *   claim `docs/claims.md` forbids.
 * - **confirm** — the reader agrees to a stated cost. A verb with no preflight
 *   (a report, a converter) states its cost from the basket and skips straight
 *   here.
 * - **running** — progress lines, identifiers and counts only, and the step
 *   list when the verb reports one (`report(message, steps)`).
 * - **results** — what happened, plus the CSV when the run produced rows and
 *   whatever follow-ups the outcome declares.
 *
 * ## One read of the cohort, not one per stage
 *
 * A verb's stages are separate calls over the same selection, and a
 * `refreshesFields` answer re-enters `prepareFields` every time it changes. The
 * run owns a {@link VerbContext.memo} — created on `start`, dropped on `close` —
 * so a verb that reads its cohort once can measure, re-compose and run against
 * that read rather than spending it again at every stage.
 *
 * ## A stop before the measurement is still a refusal
 *
 * A verb resolving its inputs can find that there is nothing to offer — an org
 * defining no attribute it may write, a cohort past what one run can capture. It
 * throws a {@link VerbRefusal} for that, and this renders the refusal rather
 * than a failure: "there is nothing here to do" and "the inputs could not be
 * loaded" are different facts, and a reader told the second when the first is
 * true goes looking for a fault that is not there.
 *
 * ## The write cap lives here, not in the verbs
 *
 * {@link RUN_WRITE_CAP} is enforced once, on the preflight's measured `writes`,
 * so every present and future write verb inherits it and none of them can forget
 * it. Over the cap the run **refuses whole**: it never truncates to fit.
 */
import { useCallback, useRef, useState } from 'react';
import {
  RUN_WRITE_CAP,
  VerbRefusal,
  type BasketVerb,
  type StepLine,
  type VerbContext,
  type VerbField,
  type VerbOutcome,
  type VerbPreflight,
  type VerbReport,
} from '../../../selection/verbs/types';
import { createLogger } from '../../../../shared/utils/logger';

const log = createLogger('VerbRun');

/** Which stage of a run the surface is showing. */
export type RunStage =
  'idle' | 'preparing' | 'compose' | 'measuring' | 'confirm' | 'running' | 'results';

/** Everything the run surface renders from. */
export interface VerbRun {
  /** The verb being run, or `null` when nothing is. */
  verb: BasketVerb | null;
  /** Which stage is on screen. */
  stage: RunStage;
  /** What the preflight measured, once it has. `null` for a verb with none. */
  preflight: VerbPreflight | null;
  /** The inputs this verb asked for, once resolved. Empty for a verb that asks for none. */
  fields: readonly VerbField[];
  /** The reader's answers so far, keyed by field id. */
  values: Record<string, string>;
  /** Answer one field. */
  setValue: (id: string, value: string) => void;
  /** Whether every `required` field holds a non-blank value, and the list is settled. */
  isComposed: boolean;
  /** Whether a `refreshesFields` answer is currently rebuilding the field list. */
  isRefreshing: boolean;
  /** Leave `compose` for the measure-or-confirm the verb's shape calls for. */
  submitFields: () => void;
  /** The latest progress line, or `''` before one arrives. */
  progress: string;
  /**
   * The step list as the verb last reported it, or empty for a verb that
   * reports none. Cleared when a run starts, is confirmed, or closes.
   */
  steps: readonly StepLine[];
  /** What the run reported, once it has. */
  outcome: VerbOutcome | null;
  /** A thrown client error, stated rather than swallowed. */
  error: string | null;
  /** Begin: measure if the verb declares a preflight, else go straight to confirm. */
  start: (verb: BasketVerb) => void;
  /** The reader agreed to the stated cost. */
  confirm: () => void;
  /** Close the surface, whatever stage it is in. */
  close: () => void;
}

/** What {@link useVerbRun} needs in order to build a {@link VerbContext}. */
export interface UseVerbRunOptions {
  /**
   * Builds the live context at the moment a stage needs one, given the reader's
   * answers so far and the run's own scratch space.
   */
  makeContext: (
    report: VerbReport,
    values: Record<string, string>,
    memo: Map<string, unknown>,
  ) => VerbContext;
}

/**
 * The answers a freshly-resolved field list starts with.
 *
 * A field with exactly one option has no decision in it, so it is answered
 * rather than asked — a blank default would make the reader pick the only thing
 * there was. Anything in `keep` wins over that, which is how a refresh holds on
 * to the answer that drove it.
 *
 * @param resolved - The field list as the verb just built it.
 * @param keep - Answers that survive into the new list, keyed by field id.
 */
function seededAnswers(
  resolved: readonly VerbField[],
  keep: Record<string, string>,
): Record<string, string> {
  const seeded: Record<string, string> = {};
  for (const field of resolved) {
    const kept = keep[field.id];
    if (kept !== undefined && kept !== '') {
      seeded[field.id] = kept;
      continue;
    }
    if (field.options?.length === 1) seeded[field.id] = field.options[0].value;
  }
  return seeded;
}

/**
 * A preflight carrying only a refusal — what a stop before any measurement
 * amounts to. Zero cost and zero items, because nothing was measured and
 * nothing will be spent.
 */
function refusedBefore(thrown: VerbRefusal): VerbPreflight {
  return {
    cost: { requests: 0, writes: 0 },
    items: 0,
    lines: [],
    refusal: { code: thrown.code, message: thrown.message },
  };
}

/**
 * Drive one verb through measure → confirm → run → results.
 *
 * @param options - See {@link UseVerbRunOptions}.
 * @returns The machine. See {@link VerbRun}.
 */
export function useVerbRun({ makeContext }: UseVerbRunOptions): VerbRun {
  const [verb, setVerb] = useState<BasketVerb | null>(null);
  const [stage, setStage] = useState<RunStage>('idle');
  const [preflight, setPreflight] = useState<VerbPreflight | null>(null);
  const [progress, setProgress] = useState('');
  const [steps, setSteps] = useState<readonly StepLine[]>([]);
  const [outcome, setOutcome] = useState<VerbOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<readonly VerbField[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [isRefreshing, setIsRefreshing] = useState(false);

  /**
   * Which refresh is the current one. A reader who changes the driving answer
   * twice in quick succession has two resolutions in flight, and only the later
   * one describes the form they are looking at; the earlier one's result is
   * discarded rather than allowed to overwrite it.
   */
  const refreshToken = useRef(0);

  /**
   * The current run's scratch space. Replaced on `start` rather than emptied, so
   * a late resolution from the previous run writes into a map nothing reads.
   */
  const memo = useRef<Map<string, unknown>>(new Map());

  /**
   * The sink every stage's context reports through. A report with no `steps`
   * leaves the list as it stands, so a verb can post a progress line mid-step
   * without restating the steps.
   */
  const report = useCallback<VerbReport>((message, next) => {
    setProgress(message);
    if (next) setSteps(next);
  }, []);

  const close = useCallback(() => {
    setVerb(null);
    setStage('idle');
    setPreflight(null);
    setProgress('');
    setSteps([]);
    setOutcome(null);
    setError(null);
    setFields([]);
    setValues({});
    setIsRefreshing(false);
    refreshToken.current += 1;
    memo.current = new Map();
  }, []);

  /**
   * Run the verb's preflight if it has one, else go straight to the confirm.
   *
   * Takes the reader's answers explicitly rather than reading `values` from
   * state: it is called from the same event that sets the last of them, and a
   * state read there would measure against the previous answer.
   */
  const measureOrConfirm = useCallback(
    (next: BasketVerb, answers: Record<string, string>) => {
      const measure = next.preflight;
      if (!measure) {
        // Nothing to measure: the verb's own `cost` is the whole story, so the
        // reader can agree to it immediately.
        setStage('confirm');
        return;
      }

      setStage('measuring');
      void (async () => {
        try {
          const measured = await measure(makeContext(report, answers, memo.current));
          // The cap is applied to what was measured, never to what was guessed,
          // and it replaces any refusal the verb itself found — being over the
          // cap is the more actionable of the two.
          setPreflight(
            measured.cost.writes > RUN_WRITE_CAP
              ? {
                  ...measured,
                  refusal: {
                    code: 'over-write-cap',
                    message: `This would change ${measured.cost.writes.toLocaleString()} entities, past the ${RUN_WRITE_CAP.toLocaleString()} one run may change. Nothing has been changed. Narrow the selection and run it again.`,
                  },
                }
              : measured,
          );
          setStage('confirm');
        } catch (thrown) {
          if (thrown instanceof VerbRefusal) {
            setPreflight(refusedBefore(thrown));
            setStage('confirm');
            return;
          }
          // Codes and counts only — a verb's error may quote an Okta message.
          log.error('A verb preflight failed', { verb: next.id });
          setError(thrown instanceof Error ? thrown.message : 'The preflight failed.');
          setStage('results');
        }
      })();
    },
    [makeContext, report],
  );

  const start = useCallback(
    (next: BasketVerb) => {
      setVerb(next);
      setPreflight(null);
      setProgress('');
      setSteps([]);
      setOutcome(null);
      setError(null);
      setFields([]);
      setValues({});
      memo.current = new Map();

      const prepare = next.prepareFields;
      if (!prepare) {
        measureOrConfirm(next, {});
        return;
      }

      setStage('preparing');
      void (async () => {
        try {
          const resolved = await prepare(makeContext(report, {}, memo.current));
          setFields(resolved);
          setValues(seededAnswers(resolved, {}));
          setStage('compose');
        } catch (thrown) {
          if (thrown instanceof VerbRefusal) {
            setPreflight(refusedBefore(thrown));
            setStage('confirm');
            return;
          }
          log.error('Resolving a verb’s inputs failed', { verb: next.id });
          setError(thrown instanceof Error ? thrown.message : 'The inputs could not be loaded.');
          setStage('results');
        }
      })();
    },
    [makeContext, measureOrConfirm, report],
  );

  const setValue = useCallback(
    (id: string, value: string) => {
      const answers = { ...values, [id]: value };
      setValues(answers);

      const driver = fields.find((field) => field.id === id);
      const prepare = verb?.prepareFields;
      if (!driver?.refreshesFields || !prepare) return;

      // Only the drivers survive. A dependent answer was given to a question
      // that has just changed shape — carrying it over would silently answer the
      // new question with the old question's answer.
      const keep: Record<string, string> = {};
      for (const field of fields) {
        if (field.refreshesFields) keep[field.id] = answers[field.id] ?? '';
      }

      refreshToken.current += 1;
      const token = refreshToken.current;
      setIsRefreshing(true);
      void (async () => {
        try {
          const resolved = await prepare(makeContext(report, answers, memo.current));
          if (token !== refreshToken.current) return;
          setFields(resolved);
          setValues(seededAnswers(resolved, keep));
        } catch (thrown) {
          if (token !== refreshToken.current) return;
          if (thrown instanceof VerbRefusal) {
            setPreflight(refusedBefore(thrown));
            setStage('confirm');
            return;
          }
          log.error('Re-resolving a verb’s inputs failed', { verb: verb?.id });
          setError(thrown instanceof Error ? thrown.message : 'The inputs could not be loaded.');
          setStage('results');
        } finally {
          if (token === refreshToken.current) setIsRefreshing(false);
        }
      })();
    },
    [fields, values, verb, makeContext, report],
  );

  const isComposed =
    !isRefreshing &&
    fields.every((field) => field.required === false || (values[field.id] ?? '').trim().length > 0);

  const submitFields = useCallback(() => {
    if (verb && isComposed) measureOrConfirm(verb, values);
  }, [verb, isComposed, values, measureOrConfirm]);

  const confirm = useCallback(() => {
    if (!verb) return;
    setStage('running');
    setProgress('');
    setSteps([]);
    void (async () => {
      try {
        const result = await verb.run(
          makeContext(report, values, memo.current),
          preflight ?? undefined,
        );
        setOutcome(result);
      } catch (thrown) {
        log.error('A verb run failed', { verb: verb.id });
        setError(thrown instanceof Error ? thrown.message : 'The run failed.');
      } finally {
        setStage('results');
      }
    })();
  }, [verb, preflight, values, makeContext, report]);

  return {
    verb,
    stage,
    preflight,
    progress,
    steps,
    outcome,
    error,
    fields,
    values,
    setValue,
    isComposed,
    isRefreshing,
    submitFields,
    start,
    confirm,
    close,
  };
}

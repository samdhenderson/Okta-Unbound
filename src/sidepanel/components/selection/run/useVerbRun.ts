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
 *   list when the verb reports one (`report(message, steps)`). The dialog may be
 *   **minimised**: the run goes on, and the activity bar offers to reopen it.
 * - **results** — what happened, plus the CSV when the run produced rows and
 *   whatever follow-ups the outcome declares.
 *
 * ## A confirmed run is never lost
 *
 * Every confirmed run is registered with the panel's run dock
 * ({@link module:sidepanel/components/selection/run/runDock}) under its own id,
 * and reports its progress and outcome there whatever the dialog is doing.
 * Closing the dialog mid-run minimises it rather than discarding it. Starting
 * another verb from the same surface while one runs **detaches** the first: its
 * outcome stays in the dock for the bar to show, and — because every async
 * continuation checks the run token it started under — it can never write its
 * results into the next verb's dialog.
 *
 * ## A failed measurement blocks the write
 *
 * A preflight that throws withholds the confirm, states the error, and offers
 * {@link VerbRun.retry}: the measurement again, never the write. A run that
 * throws offers no retry at all — it may already have written.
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
import { useCallback, useEffect, useRef, useState } from 'react';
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
import { dockRun, undockRun, updateDockedRun } from './runDock';
import { keepOutcome } from './keepOutcome';

const log = createLogger('VerbRun');

/** Which stage of a run the surface is showing. */
export type RunStage =
  'idle' | 'preparing' | 'compose' | 'measuring' | 'confirm' | 'running' | 'results';

/**
 * Which stage a stated error came from. A **code**: the surface decides from it
 * whether a retry is honest — a failed read can be asked again, a failed write
 * cannot, because it may already have landed.
 */
export type RunFailure = 'preparing' | 'measuring' | 'running';

/**
 * What the surface says when a stage throws — chosen by the stage, never the
 * thrown message. A client error can quote an Okta response body, so its text
 * never reaches the screen or the dock; the log gets the verb id only.
 */
export const RUN_FAILURE_COPY: Record<RunFailure, string> = {
  preparing: 'The options could not be loaded from Okta. Nothing has been changed.',
  measuring: 'What this would change could not be measured. Nothing has been changed.',
  running:
    'The run stopped before it reported what it did, so which changes reached Okta is not known. Check in Okta before running it again.',
};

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
  /**
   * The fixed sentence for a stage that threw ({@link RUN_FAILURE_COPY}), or
   * `null`. Never the thrown message.
   */
  error: string | null;
  /** Which stage {@link VerbRun.error} came from, or `null` with no error. */
  failedAt: RunFailure | null;
  /**
   * Whether the dialog is minimised to the activity bar. The run goes on; the
   * bar's **Open** brings it back.
   */
  minimised: boolean;
  /** Begin: measure if the verb declares a preflight, else go straight to confirm. */
  start: (verb: BasketVerb) => void;
  /** The reader agreed to the stated cost. */
  confirm: () => void;
  /**
   * Ask again after a failed read — the inputs or the measurement, never the
   * write. A no-op unless {@link VerbRun.failedAt} is `preparing` or `measuring`.
   */
  retry: () => void;
  /** Send a running or settled run to the activity bar, keeping it going. */
  minimise: () => void;
  /** Bring a minimised run's dialog back. */
  reopen: () => void;
  /**
   * Close the surface. Mid-run this **minimises** instead — closing a dialog
   * never discards a run Okta is still answering.
   */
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

/** Process-wide counter for docked-run ids. Ids are opaque and never persisted. */
let nextRunId = 0;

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
  const [failedAt, setFailedAt] = useState<RunFailure | null>(null);
  const [fields, setFields] = useState<readonly VerbField[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [minimised, setMinimised] = useState(false);

  /**
   * Which refresh is the current one. A reader who changes the driving answer
   * twice in quick succession has two resolutions in flight, and only the later
   * one describes the form they are looking at; the earlier one's result is
   * discarded rather than allowed to overwrite it.
   */
  const refreshToken = useRef(0);

  /**
   * Which run the dialog belongs to. Bumped on every `start`, `close` and
   * detach, and checked by every async continuation before it touches state: a
   * read or a run that settles after the dialog moved on reports to the dock,
   * never into whatever verb is on screen by then.
   */
  const runToken = useRef(0);

  /** The docked run this dialog is showing, or `null` before a confirm. */
  const dockedId = useRef<string | null>(null);

  /** Mirrors of state the unmount cleanup and the dock callbacks need to read. */
  const live = useRef({ stage: 'idle' as RunStage, minimised: false });
  live.current = { stage, minimised };

  /**
   * The current run's scratch space. Replaced on `start` rather than emptied, so
   * a late resolution from the previous run writes into a map nothing reads.
   */
  const memo = useRef<Map<string, unknown>>(new Map());

  /**
   * The sink every pre-run stage's context reports through. A report with no
   * `steps` leaves the list as it stands, so a verb can post a progress line
   * mid-step without restating the steps.
   */
  const report = useCallback<VerbReport>((message, next) => {
    setProgress(message);
    if (next) setSteps(next);
  }, []);

  /**
   * Let go of the docked run without dropping it: its outcome has not been seen,
   * so it stays in the bar, which shows it itself from here on.
   */
  const detach = useCallback(() => {
    const id = dockedId.current;
    if (id === null) return;
    updateDockedRun(id, { visible: false, reopen: undefined, onDismiss: undefined });
    dockedId.current = null;
  }, []);

  /** Reset every piece of dialog state and invalidate every continuation. */
  const reset = useCallback(() => {
    runToken.current += 1;
    refreshToken.current += 1;
    setVerb(null);
    setStage('idle');
    setPreflight(null);
    setProgress('');
    setSteps([]);
    setOutcome(null);
    setError(null);
    setFailedAt(null);
    setFields([]);
    setValues({});
    setIsRefreshing(false);
    setMinimised(false);
    memo.current = new Map();
  }, []);

  const minimise = useCallback(() => {
    setMinimised(true);
    if (dockedId.current !== null) updateDockedRun(dockedId.current, { visible: false });
  }, []);

  const reopen = useCallback(() => {
    setMinimised(false);
    if (dockedId.current !== null) updateDockedRun(dockedId.current, { visible: true });
  }, []);

  const close = useCallback(() => {
    // A run Okta is still answering is sent to the bar, never discarded.
    if (live.current.stage === 'running') {
      minimise();
      return;
    }
    // Closed from its own results: the outcome has been seen.
    if (dockedId.current !== null) {
      undockRun(dockedId.current);
      dockedId.current = null;
    }
    reset();
  }, [minimise, reset]);

  // A surface that unmounts mid-run hands the run to the bar rather than taking
  // it down with it; one that unmounts on a seen outcome drops it.
  useEffect(
    () => () => {
      const id = dockedId.current;
      if (id === null) return;
      const { stage: at, minimised: hidden } = live.current;
      if (at === 'running' || hidden) detach();
      else undockRun(id);
    },
    [detach],
  );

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

      const token = runToken.current;
      setStage('measuring');
      void (async () => {
        try {
          const measured = await measure(makeContext(report, answers, memo.current));
          if (token !== runToken.current) return;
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
          if (token !== runToken.current) return;
          if (thrown instanceof VerbRefusal) {
            setPreflight(refusedBefore(thrown));
            setStage('confirm');
            return;
          }
          // Codes and counts only — a verb's error may quote an Okta message.
          log.error('A verb preflight failed', { verb: next.id });
          setError(RUN_FAILURE_COPY.measuring);
          setFailedAt('measuring');
          setStage('results');
        }
      })();
    },
    [makeContext, report],
  );

  /** Resolve the verb's inputs, or measure straight away when it asks for none. */
  const prepare = useCallback(
    (next: BasketVerb) => {
      const resolve = next.prepareFields;
      if (!resolve) {
        measureOrConfirm(next, {});
        return;
      }

      const token = runToken.current;
      setStage('preparing');
      void (async () => {
        try {
          const resolved = await resolve(makeContext(report, {}, memo.current));
          if (token !== runToken.current) return;
          setFields(resolved);
          setValues(seededAnswers(resolved, {}));
          setStage('compose');
        } catch (thrown) {
          if (token !== runToken.current) return;
          if (thrown instanceof VerbRefusal) {
            setPreflight(refusedBefore(thrown));
            setStage('confirm');
            return;
          }
          log.error('Resolving a verb’s inputs failed', { verb: next.id });
          setError(RUN_FAILURE_COPY.preparing);
          setFailedAt('preparing');
          setStage('results');
        }
      })();
    },
    [makeContext, measureOrConfirm, report],
  );

  const start = useCallback(
    (next: BasketVerb) => {
      // The run this dialog held, if any. Still running, or settled while out of
      // sight: its outcome is unseen, so it moves to the bar. Settled on screen:
      // the reader has read it, so it goes.
      if (dockedId.current !== null) {
        const { stage: at, minimised: hidden } = live.current;
        if (at === 'running' || hidden) detach();
        else {
          undockRun(dockedId.current);
          dockedId.current = null;
        }
      }
      reset();
      setVerb(next);
      prepare(next);
    },
    [detach, prepare, reset],
  );

  const setValue = useCallback(
    (id: string, value: string) => {
      const answers = { ...values, [id]: value };
      setValues(answers);

      const driver = fields.find((field) => field.id === id);
      const resolve = verb?.prepareFields;
      if (!driver?.refreshesFields || !resolve) return;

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
          const resolved = await resolve(makeContext(report, answers, memo.current));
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
          setError(RUN_FAILURE_COPY.preparing);
          setFailedAt('preparing');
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

  const retry = useCallback(() => {
    if (!verb) return;
    if (failedAt === 'preparing') {
      start(verb);
      return;
    }
    if (failedAt !== 'measuring') return;
    setError(null);
    setFailedAt(null);
    setPreflight(null);
    measureOrConfirm(verb, values);
  }, [verb, failedAt, values, start, measureOrConfirm]);

  const confirm = useCallback(() => {
    if (!verb) return;
    runToken.current += 1;
    const token = runToken.current;
    nextRunId += 1;
    const id = `run-${nextRunId}`;
    dockedId.current = id;
    const owns = () => token === runToken.current && dockedId.current === id;

    dockRun({
      id,
      label: preflight?.confirm?.label ?? verb.label,
      state: 'running',
      progress: '',
      outcome: null,
      threw: false,
      visible: true,
      reopen: () => {
        if (owns()) reopen();
      },
      onDismiss: () => {
        if (!owns()) return;
        dockedId.current = null;
        reset();
      },
    });

    setStage('running');
    setMinimised(false);
    setProgress('');
    setSteps([]);

    // The run's own sink: the bar always hears it; the dialog only while it
    // still belongs to this run.
    const runReport: VerbReport = (message, next) => {
      updateDockedRun(id, { progress: message });
      if (token !== runToken.current) return;
      setProgress(message);
      if (next) setSteps(next);
    };

    void (async () => {
      let result: VerbOutcome | null = null;
      let threw = false;
      try {
        result = await verb.run(
          makeContext(runReport, values, memo.current),
          preflight ?? undefined,
        );
      } catch {
        log.error('A verb run failed', { verb: verb.id });
        threw = true;
      }
      updateDockedRun(id, { state: 'settled', outcome: result, threw });
      // Kept with its History run whatever the dialog is doing: closing the
      // dialog never loses the outcome (`keepOutcome`).
      if (result) void keepOutcome(result);
      if (token !== runToken.current) return;
      setOutcome(result);
      setError(threw ? RUN_FAILURE_COPY.running : null);
      setFailedAt(threw ? 'running' : null);
      setStage('results');
    })();
  }, [verb, preflight, values, makeContext, reopen, reset]);

  return {
    verb,
    stage,
    preflight,
    progress,
    steps,
    outcome,
    error,
    failedAt,
    minimised,
    fields,
    values,
    setValue,
    isComposed,
    isRefreshing,
    submitFields,
    start,
    confirm,
    retry,
    minimise,
    reopen,
    close,
  };
}

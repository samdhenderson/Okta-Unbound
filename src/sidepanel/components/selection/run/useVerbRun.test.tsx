/**
 * @module sidepanel/components/selection/run/useVerbRun.test
 * @description Unit tests for the run state machine.
 *
 * The assertions worth having are the ones about *when the reader is offered a
 * button*: a confirm that appears before the preflight has measured, or after a
 * measurement that crossed the write cap, is the confidently-wrong claim this
 * whole surface exists to prevent.
 */
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { RUN_FAILURE_COPY, useVerbRun } from './useVerbRun';
import { dismissDockedRun, dockedRuns, resetRunDock } from './runDock';
import { keepOutcome } from './keepOutcome';

vi.mock('./keepOutcome', () => ({ keepOutcome: vi.fn(async () => undefined) }));
import { RUN_WRITE_CAP, type BasketVerb, type VerbContext } from '../../../selection/verbs/types';

/** A context with nothing live in it — no test here lets a verb reach Okta. */
const makeContext = (
  report: (message: string) => void,
  values: Record<string, string>,
  memo: Map<string, unknown>,
) =>
  ({
    basket: { picked: [] },
    counts: {},
    addMany: vi.fn(),
    report,
    api: {} as VerbContext['api'],
    oktaOrigin: null,
    values,
    memo,
  }) satisfies VerbContext;

/** A verb fixture: everything real except the work. */
function verbOf(overrides: Partial<BasketVerb> & Pick<BasketVerb, 'id'>): BasketVerb {
  return {
    label: overrides.id,
    title: `Do ${overrides.id}`,
    path: 'read',
    needs: ['user'],
    cost: () => ({ requests: 1, writes: 0 }),
    run: vi.fn(async () => ({ status: 'done' as const, summary: 'Done.' })),
    ...overrides,
  };
}

beforeEach(() => resetRunDock());

describe('a verb with no preflight', () => {
  it('goes straight to the confirm — its own cost is the whole story', () => {
    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(verbOf({ id: 'simple' })));
    expect(result.current.stage).toBe('confirm');
    expect(result.current.preflight).toBeNull();
  });

  it('runs on confirm and reports what came back', async () => {
    const run = vi.fn<BasketVerb['run']>(async () => ({
      status: 'done',
      summary: 'Ticked 12 users.',
    }));
    const { result } = renderHook(() => useVerbRun({ makeContext }));

    act(() => result.current.start(verbOf({ id: 'simple', run })));
    act(() => result.current.confirm());

    await waitFor(() => expect(result.current.stage).toBe('results'));
    expect(result.current.outcome?.summary).toBe('Ticked 12 users.');
  });
});

describe('a verb with a preflight', () => {
  it('measures before it offers anything to confirm', async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const verb = verbOf({
      id: 'measured',
      path: 'write',
      preflight: async () => {
        await gate;
        return { cost: { requests: 3, writes: 3 }, items: 3, lines: ['Payments — 3'] };
      },
    });

    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(verb));

    // The window that matters: nothing is offered while the measurement is out.
    expect(result.current.stage).toBe('measuring');
    expect(result.current.preflight).toBeNull();

    await act(async () => {
      release?.();
      await gate;
    });
    await waitFor(() => expect(result.current.stage).toBe('confirm'));
    expect(result.current.preflight?.items).toBe(3);
  });

  it('hands the measurement to the run, so nothing is measured twice', async () => {
    const run = vi.fn<BasketVerb['run']>(async () => ({ status: 'done', summary: 'Done.' }));
    const measured = {
      cost: { requests: 1, writes: 1 },
      items: 1,
      lines: [],
      payload: { seen: 1 },
    };
    const verb = verbOf({ id: 'measured', path: 'write', preflight: async () => measured, run });

    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(verb));
    await waitFor(() => expect(result.current.stage).toBe('confirm'));
    act(() => result.current.confirm());
    await waitFor(() => expect(result.current.stage).toBe('results'));

    expect(run.mock.calls[0]?.[1]).toBe(measured);
  });

  it('refuses whole past the write cap rather than truncating to fit', async () => {
    const verb = verbOf({
      id: 'huge',
      path: 'write',
      preflight: async () => ({
        cost: { requests: RUN_WRITE_CAP + 1, writes: RUN_WRITE_CAP + 1 },
        items: RUN_WRITE_CAP + 1,
        lines: [],
      }),
    });

    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(verb));
    await waitFor(() => expect(result.current.stage).toBe('confirm'));

    expect(result.current.preflight?.refusal?.code).toBe('over-write-cap');
    // The measured number is left intact: the refusal explains itself with it.
    expect(result.current.preflight?.cost.writes).toBe(RUN_WRITE_CAP + 1);
  });

  it('states a failed preflight rather than swallowing it', async () => {
    const verb = verbOf({
      id: 'broken',
      path: 'write',
      preflight: async () => {
        throw new Error('the org said no');
      },
    });

    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(verb));

    await waitFor(() => expect(result.current.stage).toBe('results'));
    // Retargeted: stated by a fixed sentence for the stage, never the thrown text
    // (which can quote an Okta body).
    expect(result.current.error).toBe(RUN_FAILURE_COPY.measuring);
    expect(result.current.error).not.toContain('the org said no');
    expect(result.current.outcome).toBeNull();
  });
});

describe('a verb that asks the reader something', () => {
  const withFields = () =>
    verbOf({
      id: 'asked',
      prepareFields: async () => [
        {
          id: 'attribute',
          label: 'Attribute',
          options: [
            { value: 'department', label: 'Department' },
            { value: 'title', label: 'Title' },
          ],
        },
        { id: 'value', label: 'New value' },
      ],
    });

  it('withholds the confirm until every required field is answered', async () => {
    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(withFields()));
    await waitFor(() => expect(result.current.stage).toBe('compose'));

    expect(result.current.isComposed).toBe(false);
    act(() => result.current.setValue('attribute', 'department'));
    expect(result.current.isComposed).toBe(false);
    act(() => result.current.setValue('value', 'Payments'));
    expect(result.current.isComposed).toBe(true);
  });

  it('treats blank space as unanswered', async () => {
    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(withFields()));
    await waitFor(() => expect(result.current.stage).toBe('compose'));

    act(() => result.current.setValue('attribute', 'department'));
    act(() => result.current.setValue('value', '   '));
    expect(result.current.isComposed).toBe(false);
  });

  it('answers a one-option field rather than asking it', async () => {
    const verb = verbOf({
      id: 'only-one',
      prepareFields: async () => [
        {
          id: 'attribute',
          label: 'Attribute',
          options: [{ value: 'department', label: 'Department' }],
        },
      ],
    });
    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(verb));
    await waitFor(() => expect(result.current.stage).toBe('compose'));

    expect(result.current.values['attribute']).toBe('department');
    expect(result.current.isComposed).toBe(true);
  });

  it('hands the answers to the run', async () => {
    const run = vi.fn<BasketVerb['run']>(async () => ({ status: 'done', summary: 'Done.' }));
    const verb = verbOf({
      id: 'asked',
      run,
      prepareFields: async () => [{ id: 'value', label: 'New value' }],
    });

    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(verb));
    await waitFor(() => expect(result.current.stage).toBe('compose'));
    act(() => result.current.setValue('value', 'Payments'));
    act(() => result.current.submitFields());
    await waitFor(() => expect(result.current.stage).toBe('confirm'));
    act(() => result.current.confirm());
    await waitFor(() => expect(result.current.stage).toBe('results'));

    expect(run.mock.calls[0]?.[0]?.values).toEqual({ value: 'Payments' });
  });
});

describe('close', () => {
  it('leaves nothing from the last run behind', async () => {
    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(verbOf({ id: 'simple' })));
    act(() => result.current.confirm());
    await waitFor(() => expect(result.current.stage).toBe('results'));

    act(() => result.current.close());
    expect(result.current.stage).toBe('idle');
    expect(result.current.verb).toBeNull();
    expect(result.current.outcome).toBeNull();
    expect(result.current.values).toEqual({});
  });
});

describe('a field whose answer decides the next question', () => {
  /**
   * A verb whose value question is built from the attribute already picked —
   * the shape `selection/verbs/definitions/profile` has. `prepareFields` reads
   * the answers so far, exactly as the real one does.
   */
  const dependent = verbOf({
    id: 'dependent',
    prepareFields: async (context) => {
      const attribute = {
        id: 'attribute',
        label: 'Attribute',
        refreshesFields: true,
        options: [
          { value: 'department', label: 'Department' },
          { value: 'division', label: 'Division' },
        ],
      };
      if (context.values.attribute === 'division') {
        return [
          attribute,
          { id: 'value', label: 'New Division', options: [{ value: 'North', label: 'North' }] },
        ];
      }
      if (context.values.attribute === 'department') {
        return [attribute, { id: 'value', label: 'New Department' }];
      }
      return [attribute];
    },
  });

  it('asks again once the driving field is answered', async () => {
    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(dependent));
    await waitFor(() => expect(result.current.stage).toBe('compose'));
    expect(result.current.fields.map((field) => field.id)).toEqual(['attribute']);

    await act(async () => result.current.setValue('attribute', 'division'));

    await waitFor(() =>
      expect(result.current.fields.map((field) => field.id)).toEqual(['attribute', 'value']),
    );
    // The value question is the one that attribute actually asks.
    expect(result.current.fields[1].options).toEqual([{ value: 'North', label: 'North' }]);
    // A sole option is answered rather than asked.
    expect(result.current.values.value).toBe('North');
  });

  it('withholds Continue until the rebuilt form is the real one', async () => {
    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(dependent));
    await waitFor(() => expect(result.current.stage).toBe('compose'));

    // With one unanswered field the form is not composed; answering it must not
    // make it composed while the question it unlocks is still being resolved.
    act(() => {
      result.current.setValue('attribute', 'department');
    });
    expect(result.current.isComposed).toBe(false);

    await waitFor(() => expect(result.current.isRefreshing).toBe(false));
    expect(result.current.fields).toHaveLength(2);
    expect(result.current.isComposed).toBe(false);

    await act(async () => result.current.setValue('value', 'Payments'));
    expect(result.current.isComposed).toBe(true);
  });

  it('drops a dependent answer when the question it answered changes', async () => {
    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(dependent));
    await waitFor(() => expect(result.current.stage).toBe('compose'));

    await act(async () => result.current.setValue('attribute', 'department'));
    await waitFor(() => expect(result.current.fields).toHaveLength(2));
    await act(async () => result.current.setValue('value', 'Payments'));

    await act(async () => result.current.setValue('attribute', 'division'));
    await waitFor(() => expect(result.current.isRefreshing).toBe(false));

    // `Payments` answered "which department", and that is no longer the
    // question. Carrying it over would answer the new one with the old one's
    // answer.
    expect(result.current.values.value).not.toBe('Payments');
    expect(result.current.values.attribute).toBe('division');
  });
});

describe('the run’s scratch space', () => {
  it('is one map across compose, measure and run, so a cohort is read once', async () => {
    const seen: Map<string, unknown>[] = [];
    const verb = verbOf({
      id: 'memoised',
      path: 'write',
      prepareFields: async (context) => {
        seen.push(context.memo);
        context.memo.set('cohort', [{ id: '00uFAKE1' }]);
        return [{ id: 'value', label: 'New value' }];
      },
      preflight: async (context) => {
        seen.push(context.memo);
        return { cost: { requests: 0, writes: 1 }, items: 1, lines: [] };
      },
      run: vi.fn(async (context) => {
        seen.push(context.memo);
        return { status: 'done' as const, summary: 'Done.' };
      }),
    });

    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(verb));
    await waitFor(() => expect(result.current.stage).toBe('compose'));
    act(() => result.current.setValue('value', 'Payments'));
    act(() => result.current.submitFields());
    await waitFor(() => expect(result.current.stage).toBe('confirm'));
    act(() => result.current.confirm());
    await waitFor(() => expect(result.current.stage).toBe('results'));

    expect(seen).toHaveLength(3);
    // Identity, not equality: what the compose stage read is the object the
    // later stages measure and write against.
    expect(seen[1]).toBe(seen[0]);
    expect(seen[2]).toBe(seen[0]);
    expect(seen[2]?.get('cohort')).toEqual([{ id: '00uFAKE1' }]);
  });

  it('is a fresh map for the next run, so nothing is measured against the last one', async () => {
    const seen: Map<string, unknown>[] = [];
    const sizeOnEntry: number[] = [];
    const verb = verbOf({
      id: 'memoised',
      prepareFields: async (context) => {
        seen.push(context.memo);
        sizeOnEntry.push(context.memo.size);
        context.memo.set('cohort', ['stale']);
        return [{ id: 'value', label: 'New value' }];
      },
    });

    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(verb));
    await waitFor(() => expect(result.current.stage).toBe('compose'));
    act(() => result.current.close());
    act(() => result.current.start(verb));
    await waitFor(() => expect(result.current.stage).toBe('compose'));

    expect(seen[1]).not.toBe(seen[0]);
    // The second run started empty: what the first run read is gone, not
    // carried forward into a measurement it does not describe.
    expect(sizeOnEntry).toEqual([0, 0]);
  });
});

describe('a run that reports its steps', () => {
  const PAUSED = { id: 'pause', label: 'Deactivated 0prFAKE1', status: 'done' as const };
  const SAVING = { id: 'save', label: 'Saving 3 target groups…', status: 'active' as const };

  it('shows the list as the verb last reported it, and keeps it across a bare progress line', async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const verb = verbOf({
      id: 'stepped',
      run: async (context) => {
        context.report('', [PAUSED, SAVING]);
        context.report('Saving 2 of 3');
        await gate;
        return { status: 'done', summary: 'Saved.' };
      },
    });

    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(verb));
    act(() => result.current.confirm());

    await waitFor(() => expect(result.current.progress).toBe('Saving 2 of 3'));
    expect(result.current.steps).toEqual([PAUSED, SAVING]);

    await act(async () => release?.());
    await waitFor(() => expect(result.current.stage).toBe('results'));
  });

  it('starts the next run with no steps, so a list never outlives the run that reported it', async () => {
    const verb = verbOf({
      id: 'stepped',
      run: async (context) => {
        context.report('', [PAUSED]);
        return { status: 'done', summary: 'Saved.' };
      },
    });

    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(verb));
    act(() => result.current.confirm());
    await waitFor(() => expect(result.current.steps).toEqual([PAUSED]));

    act(() => result.current.close());
    expect(result.current.steps).toEqual([]);
  });
});

describe('a run that settles after the dialog moved on', () => {
  it('never writes its results into the next verb’s dialog', async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const first = verbOf({
      id: 'first',
      run: async () => {
        await gate;
        return { status: 'done', summary: 'The first run’s outcome.' };
      },
    });
    const second = verbOf({ id: 'second' });

    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(first));
    act(() => result.current.confirm());
    expect(result.current.stage).toBe('running');

    // The reader leaves the first run and opens a second verb before it settles.
    act(() => result.current.close());
    act(() => result.current.start(second));
    expect(result.current.stage).toBe('confirm');

    await act(async () => {
      release?.();
      await gate;
    });

    // The second verb is still on its own confirm: the first run's outcome went
    // somewhere else, not into this dialog.
    expect(result.current.verb?.id).toBe('second');
    expect(result.current.stage).toBe('confirm');
    expect(result.current.outcome).toBeNull();
  });
});

/** A run whose settle the test releases by hand. */
function gatedVerb(id: string, summary: string) {
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const verb = verbOf({
    id,
    run: async (context) => {
      context.report('Removing memberships (1/2)');
      await gate;
      return { status: 'done', summary };
    },
  });
  return { verb, gate, release: () => release?.() };
}

describe('a confirmed run is never lost', () => {
  it('keeps the first run’s outcome in the dock when another verb is started over it', async () => {
    const first = gatedVerb('first', 'The first run’s outcome.');
    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(first.verb));
    act(() => result.current.confirm());
    act(() => result.current.close());
    act(() => result.current.start(verbOf({ id: 'second' })));

    await act(async () => {
      first.release();
      await first.gate;
    });

    const [docked] = dockedRuns();
    expect(docked?.state).toBe('settled');
    expect(docked?.outcome?.summary).toBe('The first run’s outcome.');
    // Its dialog has moved on, so the bar shows the outcome itself.
    expect(docked?.reopen).toBeUndefined();
  });

  it('minimises rather than closes mid-run, and settles into results out of sight', async () => {
    const run = gatedVerb('slow', 'Removed 2 memberships.');
    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(run.verb));
    act(() => result.current.confirm());
    act(() => result.current.close());

    expect(result.current.stage).toBe('running');
    expect(result.current.minimised).toBe(true);
    expect(dockedRuns()[0]).toMatchObject({
      state: 'running',
      visible: false,
      progress: 'Removing memberships (1/2)',
    });

    await act(async () => {
      run.release();
      await run.gate;
    });

    expect(result.current.stage).toBe('results');
    expect(result.current.minimised).toBe(true);
    // Settled while minimised: it waits in the bar until opened or dismissed.
    expect(dockedRuns()[0]).toMatchObject({ state: 'settled', visible: false });

    act(() => dockedRuns()[0]?.reopen?.());
    expect(result.current.minimised).toBe(false);
    expect(result.current.outcome?.summary).toBe('Removed 2 memberships.');

    // Closed from its own results: seen, so it leaves the bar.
    act(() => result.current.close());
    expect(dockedRuns()).toEqual([]);
  });

  it('resets the dialog when a settled run is dismissed from the bar', async () => {
    const run = gatedVerb('slow', 'Done.');
    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(run.verb));
    act(() => result.current.confirm());
    act(() => result.current.minimise());
    await act(async () => {
      run.release();
      await run.gate;
    });

    act(() => dismissDockedRun(dockedRuns()[0]?.id ?? ''));

    expect(dockedRuns()).toEqual([]);
    expect(result.current.stage).toBe('idle');
  });

  it('hands a run to the bar when its surface unmounts mid-run', async () => {
    const run = gatedVerb('slow', 'Done after unmount.');
    const { result, unmount } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(run.verb));
    act(() => result.current.confirm());
    unmount();

    await act(async () => {
      run.release();
      await run.gate;
    });

    expect(dockedRuns()[0]).toMatchObject({ state: 'settled', reopen: undefined });
    expect(dockedRuns()[0]?.outcome?.summary).toBe('Done after unmount.');
  });
});

describe('a measurement that fails', () => {
  it('withholds the confirm and offers the measurement again, never the write', async () => {
    let attempts = 0;
    const run = vi.fn<BasketVerb['run']>();
    const verb = verbOf({
      id: 'flaky',
      path: 'write',
      preflight: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error('Failed to fetch group rules');
        return { cost: { requests: 1, writes: 1 }, items: 1, lines: [] };
      },
      run,
    });

    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(verb));
    await waitFor(() => expect(result.current.failedAt).toBe('measuring'));
    expect(result.current.stage).toBe('results');

    act(() => result.current.retry());
    await waitFor(() => expect(result.current.stage).toBe('confirm'));
    expect(result.current.error).toBeNull();
    expect(result.current.preflight?.items).toBe(1);
    expect(run).not.toHaveBeenCalled();
  });

  it('offers no retry after a run that threw — it may already have written', async () => {
    const verb = verbOf({
      id: 'thrower',
      run: async () => {
        throw new Error('port closed');
      },
    });
    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(verb));
    act(() => result.current.confirm());
    await waitFor(() => expect(result.current.failedAt).toBe('running'));

    act(() => result.current.retry());
    expect(result.current.stage).toBe('results');
    expect(result.current.error).toBe(RUN_FAILURE_COPY.running);
  });
});

describe('a settled run’s outcome', () => {
  it('is handed to History even when the dialog was minimised throughout', async () => {
    const outcome = {
      status: 'done' as const,
      summary: 'Removed 2 memberships.',
      runId: 'run_1',
      tally: { total: 2, done: 2 },
    };
    const verb = verbOf({ id: 'kept', run: async () => outcome });
    const { result } = renderHook(() => useVerbRun({ makeContext }));
    act(() => result.current.start(verb));
    act(() => result.current.confirm());
    act(() => result.current.minimise());

    await waitFor(() => expect(result.current.stage).toBe('results'));
    expect(vi.mocked(keepOutcome)).toHaveBeenCalledWith(outcome);
  });
});

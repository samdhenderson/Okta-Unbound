/**
 * Unit tests for the Ask card's state.
 *
 * Five rules carry the subject: slots are shared across verbs; filling
 * auto-advances; the open page never overwrites a value the reader chose; an
 * answer from an earlier run cannot land on a newer question; and only the
 * reader completing a sentence arms it to run.
 */
import { describe, it, expect } from 'vitest';
import { askReducer, INITIAL_ASK_STATE, type AskAction, type AskState } from './reducer';
import { prefill } from './then';
import {
  deptEng,
  everyAnswer,
  engineering,
  joe,
  jon,
  salesNa,
  salesforce,
} from '../../test/factories/ask';

const reduce = (actions: AskAction[], from: AskState = INITIAL_ASK_STATE): AskState =>
  actions.reduce(askReducer, from);

const answer = everyAnswer[0]!;

describe('askReducer', () => {
  it('keeps filled slots across a verb change', () => {
    const state = reduce([
      { type: 'fill', slot: 'u1', value: joe },
      { type: 'pickVerb', verb: 'access' },
    ]);
    expect(state.slots).toEqual({ u1: joe });
    expect(state.activeSlot).toBe('tgt');
  });

  it('advances to the next empty required slot on fill', () => {
    const state = reduce([{ type: 'fill', slot: 'u1', value: joe }]);
    expect(state.activeSlot).toBe('u2');
    expect(reduce([{ type: 'fill', slot: 'u2', value: jon }], state).activeSlot).toBeNull();
  });

  it('refuses a value of the wrong kind for a slot', () => {
    expect(reduce([{ type: 'fill', slot: 'u1', value: engineering }])).toBe(INITIAL_ASK_STATE);
  });

  it('runs only when ready, and tags the run', () => {
    expect(reduce([{ type: 'run' }])).toBe(INITIAL_ASK_STATE);
    const running = reduce([
      { type: 'fill', slot: 'u1', value: joe },
      { type: 'fill', slot: 'u2', value: jon },
      { type: 'run' },
    ]);
    expect(running.run).toEqual({ status: 'running', progress: null });
    expect(running.runId).toBe(1);
  });

  it('drops progress, answers and failures from a stale run', () => {
    const running = reduce([
      { type: 'fill', slot: 'u1', value: joe },
      { type: 'fill', slot: 'u2', value: jon },
      { type: 'run' },
    ]);
    for (const action of [
      { type: 'settle', runId: 0, answer },
      { type: 'fail', runId: 0, reason: 'request-failed' },
      { type: 'progress', runId: 0, progress: { step: 'user-groups', done: 1, total: null } },
    ] as AskAction[]) {
      expect(askReducer(running, action)).toBe(running);
    }
    expect(askReducer(running, { type: 'settle', runId: 1, answer }).run).toEqual({
      status: 'done',
      answer,
    });
  });

  it('abandons a run in flight when the verb changes, so its answer cannot land', () => {
    const running = reduce([
      { type: 'fill', slot: 'u1', value: joe },
      { type: 'fill', slot: 'u2', value: jon },
      { type: 'run' },
    ]);
    const switched = askReducer(running, { type: 'pickVerb', verb: 'access' });
    expect(switched.run).toEqual({ status: 'idle' });
    expect(askReducer(switched, { type: 'settle', runId: running.runId, answer })).toBe(switched);
  });

  it('locks the sentence while a run reads it', () => {
    const running = reduce([
      { type: 'fill', slot: 'u1', value: joe },
      { type: 'fill', slot: 'u2', value: jon },
      { type: 'run' },
    ]);
    expect(askReducer(running, { type: 'fill', slot: 'u2', value: joe })).toBe(running);
  });

  it('retires a settled answer when the sentence is edited', () => {
    const done = reduce([
      { type: 'fill', slot: 'u1', value: joe },
      { type: 'fill', slot: 'u2', value: jon },
      { type: 'run' },
      { type: 'settle', runId: 1, answer },
      { type: 'clear', slot: 'u2' },
    ]);
    expect(done.run).toEqual({ status: 'idle' });
    expect(done.activeSlot).toBe('u2');
  });

  it('holds a tapped value only on a shown answer, and drops it with the answer', () => {
    const done = reduce([
      { type: 'fill', slot: 'u1', value: joe },
      { type: 'fill', slot: 'u2', value: jon },
      { type: 'run' },
      { type: 'settle', runId: 1, answer },
    ]);
    const tapped = askReducer(done, { type: 'tap', value: deptEng });
    expect(tapped.run).toEqual({ status: 'done', answer, tapped: deptEng });
    expect(askReducer(tapped, { type: 'tap', value: null }).run).toEqual({
      status: 'done',
      answer,
    });
    expect(askReducer(tapped, { type: 'clear', slot: 'u2' }).run).toEqual({ status: 'idle' });
    const idle = reduce([]);
    expect(askReducer(idle, { type: 'tap', value: deptEng })).toBe(idle);
  });

  describe('pageChanged', () => {
    it('fills the page entity into its slot, marked as the page’s', () => {
      const state = reduce([
        { type: 'pickVerb', verb: 'access' },
        { type: 'pageChanged', page: joe },
      ]);
      expect(state.slots.u1).toEqual(joe);
      expect(state.provenance.u1).toBe('page');
    });

    it('replaces a value the page put there', () => {
      const state = reduce([
        { type: 'pickVerb', verb: 'access' },
        { type: 'pageChanged', page: joe },
        { type: 'pageChanged', page: jon },
      ]);
      expect(state.slots.u1).toEqual(jon);
    });

    it('never replaces a value the reader chose', () => {
      const state = reduce([
        { type: 'pickVerb', verb: 'access' },
        { type: 'fill', slot: 'u1', value: joe },
        { type: 'pageChanged', page: jon },
      ]);
      expect(state.slots.u1).toEqual(joe);
    });

    it('moves to a verb that can take the page entity when the current one cannot', () => {
      const state = reduce([
        { type: 'pickVerb', verb: 'find' },
        { type: 'pageChanged', page: engineering },
      ]);
      expect(state.verb).toBe('compose');
      expect(state.slots.grp).toEqual(engineering);
    });

    it('opens the next slot without letting the picker take focus', () => {
      const typing = reduce([{ type: 'pickVerb', verb: 'access' }]);
      expect(typing.pickerFocus).toBe(true);

      const state = reduce([{ type: 'pageChanged', page: joe }], typing);
      expect(state.activeSlot).toBe('tgt');
      expect(state.pickerFocus).toBe(false);
      // The reader's tap on the slot the page opened is what focuses it.
      expect(reduce([{ type: 'focusSlot', slot: 'tgt' }], state).pickerFocus).toBe(true);
    });

    it('never switches to a verb the card does not offer', () => {
      const state = reduce([{ type: 'pageChanged', page: engineering, verbs: ['compare'] }]);
      expect(state.verb).toBe('compare');
      expect(state.slots).toEqual({});
      expect(state.activeSlot).toBe(INITIAL_ASK_STATE.activeSlot);
    });

    it('puts an app page into the slot the current verb names for apps', () => {
      expect(reduce([{ type: 'pageChanged', page: salesforce }]).slots).toEqual({
        app: salesforce,
      });
      const access = reduce([
        { type: 'pickVerb', verb: 'access' },
        { type: 'pageChanged', page: salesforce },
      ]);
      expect(access.slots).toEqual({ tgt: salesforce });
    });

    it('does nothing while an answer or a run is showing', () => {
      const done = reduce([
        { type: 'fill', slot: 'u1', value: joe },
        { type: 'fill', slot: 'u2', value: jon },
        { type: 'run' },
        { type: 'settle', runId: 1, answer },
      ]);
      expect(askReducer(done, { type: 'pageChanged', page: engineering })).toBe(done);
    });
  });

  describe('apply', () => {
    it('lands a prefill and clears the slots it leaves open', () => {
      // A leftover counterpart must not silently answer the new question.
      const state = reduce([
        { type: 'fill', slot: 'u1', value: jon },
        { type: 'fill', slot: 'u2', value: salesNa as never },
        { type: 'fill', slot: 'u2', value: joe },
        { type: 'apply', prefill: prefill('compare', { u1: joe }), source: 'page' },
      ]);
      expect(state.slots).toEqual({ u1: joe });
      expect(state.provenance).toEqual({ u1: 'page' });
      expect(state.activeSlot).toBe('u2');
    });

    it('keeps slots another verb owns', () => {
      const state = reduce([
        { type: 'pickVerb', verb: 'compose' },
        { type: 'fill', slot: 'grp', value: engineering },
        { type: 'apply', prefill: prefill('access', { u1: joe }), source: 'reader' },
      ]);
      expect(state.slots).toEqual({ grp: engineering, u1: joe });
    });

    it('carries the picker scope a concierge card sets', () => {
      const state = reduce([
        {
          type: 'apply',
          prefill: prefill('find', {}, { kind: 'predicate-from-user', user: joe }),
          source: 'page',
        },
      ]);
      expect(state.scope).toEqual({ kind: 'predicate-from-user', user: joe });
      expect(state.activeSlot).toBe('pred');
    });

    it('drops the scope on request, keeping the open slot', () => {
      const scoped = reduce([
        {
          type: 'apply',
          prefill: prefill('find', {}, { kind: 'predicate-from-user', user: joe }),
          source: 'page',
        },
      ]);
      const state = reduce([{ type: 'unscope' }], scoped);
      expect(state.scope).toBeNull();
      expect(state.activeSlot).toBe('pred');
    });
  });

  describe('armed', () => {
    it('arms when the reader’s fill completes the sentence, and not before', () => {
      const half = reduce([{ type: 'fill', slot: 'u1', value: joe }]);
      expect(half.armed).toBe(false);
      expect(reduce([{ type: 'fill', slot: 'u2', value: jon }], half).armed).toBe(true);
    });

    it('arms when the reader switches to a verb the slots already complete', () => {
      const state = reduce([
        { type: 'pickVerb', verb: 'compose' },
        { type: 'fill', slot: 'grp', value: engineering },
        { type: 'disarm' },
        { type: 'pickVerb', verb: 'compare' },
        { type: 'fill', slot: 'u1', value: joe },
        { type: 'fill', slot: 'u2', value: jon },
        { type: 'disarm' },
        { type: 'pickVerb', verb: 'compose' },
      ]);
      expect(state.armed).toBe(true);
    });

    it('never arms when the page completes the sentence', () => {
      const state = reduce([
        { type: 'pickVerb', verb: 'compose' },
        { type: 'pageChanged', page: engineering },
      ]);
      expect(state.slots).toEqual({ grp: engineering });
      expect(state.armed).toBe(false);
    });

    it('arms a complete question the reader lands, and not a page-sourced one', () => {
      const complete = prefill('compare', { u1: joe, u2: jon });
      expect(reduce([{ type: 'apply', prefill: complete, source: 'reader' }]).armed).toBe(true);
      expect(reduce([{ type: 'apply', prefill: complete, source: 'page' }]).armed).toBe(false);
      const open = prefill('compare', { u1: joe });
      expect(reduce([{ type: 'apply', prefill: open, source: 'reader' }]).armed).toBe(false);
    });

    it('is spent by a run, dropped by disarm, and dropped when a slot is cleared', () => {
      const armed = reduce([
        { type: 'fill', slot: 'u1', value: joe },
        { type: 'fill', slot: 'u2', value: jon },
      ]);
      expect(reduce([{ type: 'run' }], armed).armed).toBe(false);
      expect(reduce([{ type: 'disarm' }], armed).armed).toBe(false);
      expect(reduce([{ type: 'clear', slot: 'u2' }], armed).armed).toBe(false);
    });
  });
});

/**
 * @module sidepanel/ask/reducer
 * @description The Ask card's state: which verb, which slots are filled and by
 * whom, where the cursor is, and what the current run is doing.
 *
 * Pure, so every rule below is a unit test rather than a render:
 *
 * - **Slots are shared across verbs.** Switching verb keeps every filled slot.
 * - **Filling auto-advances** to the next empty required slot.
 * - **Each slot remembers who filled it.** The open page may replace a value the
 *   page put there; it never replaces one the reader chose.
 * - **A sentence the reader completes is armed.** `armed` asks the panel to
 *   run it now if its quote allows (`ask/autoRun`); the page completing a
 *   sentence never arms it, so a page change never spends.
 * - **A run is identified by `runId`.** Progress, answers and failures from an
 *   earlier run are dropped, so a slow answer cannot overwrite a newer question.
 */
import type { AskAnswer } from './answers';
import { isReady, nextEmptySlot, slotsOf, VERB_ORDER, type VerbId } from './grammar';
import type { AskPrefill, PickerScope } from './then';
import {
  fitsSlot,
  withSlot,
  type EntityRef,
  type SlotId,
  type SlotMap,
  type SlotValue,
} from './slots';

/** Who put a value in a slot. */
export type SlotProvenance = 'page' | 'reader';

/** Where a run has got to. `step` is a code; the line beside it is copy. */
export interface AskProgress {
  /** What is being read. */
  step:
    | 'assignment'
    | 'user-groups'
    | 'user-apps'
    | 'app-groups'
    | 'members'
    | 'rules'
    | 'search'
    | 'schema';
  /** Items read so far. */
  done: number;
  /** Items in all, when known before the walk — `null` otherwise, never a guess. */
  total: number | null;
}

/** Why a run failed outright. A code; the sentence beside it is copy. */
export type AskFailure =
  /** No Okta tab is connected, so nothing can be read. */
  | 'not-connected'
  /** A read the answer cannot do without failed. */
  | 'request-failed'
  /** The reader stopped the run before anything answerable arrived. */
  | 'stopped'
  /** The predicate names no string attribute in this org's profile schema. */
  | 'attribute-not-searchable';

/** The current run. */
export type AskRun =
  | { status: 'idle' }
  | { status: 'running'; progress: AskProgress | null }
  | {
      status: 'done';
      answer: AskAnswer;
      /** A value the reader tapped inside the answer; the follow-ups may carry it. */
      tapped?: SlotValue;
    }
  | { status: 'failed'; reason: AskFailure };

/** The Ask card's whole state. */
export interface AskState {
  /** The active verb. */
  verb: VerbId;
  /** The shared slot map. */
  slots: SlotMap;
  /** Who filled each slot. */
  provenance: Partial<Record<SlotId, SlotProvenance>>;
  /** The slot the picker is open on, or `null`. */
  activeSlot: SlotId | null;
  /** A narrower picker for the active slot, when the question that opened it set one. */
  scope: PickerScope | null;
  /**
   * Whether the reader opened the picker, so it may take focus. A picker the
   * open page opened does not: a page change must never pull focus away from
   * what the reader is typing in.
   */
  pickerFocus: boolean;
  /** The current run. */
  run: AskRun;
  /** Identity of the latest run; anything tagged with another is stale. */
  runId: number;
  /**
   * The reader has just completed the sentence, and it has not run since. The
   * panel either runs it or disarms it, at once.
   */
  armed: boolean;
}

/** Everything that changes {@link AskState}. */
export type AskAction =
  | { type: 'pickVerb'; verb: VerbId }
  | { type: 'fill'; slot: SlotId; value: SlotValue }
  | { type: 'clear'; slot: SlotId }
  | { type: 'focusSlot'; slot: SlotId | null }
  /** Land a concierge card or a Then chip. `source` says who its values count as. */
  | { type: 'apply'; prefill: AskPrefill; source: SlotProvenance }
  | { type: 'run' }
  /** The armed sentence waits for Run: its quote is not one to spend unasked. */
  | { type: 'disarm' }
  | { type: 'progress'; runId: number; progress: AskProgress }
  | { type: 'settle'; runId: number; answer: AskAnswer }
  | { type: 'fail'; runId: number; reason: AskFailure }
  /** Tap a value inside the shown answer, or untap it with `null`. */
  | { type: 'tap'; value: SlotValue | null }
  /** Drop a card's narrower picker, so the open slot offers everything again. */
  | { type: 'unscope' }
  /**
   * The live page changed. `verbs` are the verbs the card offers; the page only
   * switches to one of them. Omitted, every verb is offered.
   */
  | { type: 'pageChanged'; page: EntityRef | null; verbs?: readonly VerbId[] };

/**
 * The state Home opens with: Compare, nothing filled, no picker open. The tray
 * shows what was asked earlier until the reader taps a slot; opening a picker
 * on mount would take focus from the jump bar.
 */
export const INITIAL_ASK_STATE: AskState = {
  verb: 'compare',
  slots: {},
  provenance: {},
  activeSlot: null,
  scope: null,
  pickerFocus: false,
  run: { status: 'idle' },
  runId: 0,
  armed: false,
};

/** The verb a page opens on, when the current verb has no slot for its entity. */
const VERB_FOR_PAGE: Readonly<Record<EntityRef['kind'], VerbId>> = {
  group: 'compose',
  user: 'access',
  app: 'access',
};

/** The slot a page entity fills under a verb, or `null` when the verb has none for it. */
function pageSlot(verb: VerbId, page: EntityRef): SlotId | null {
  const ids = slotsOf(verb);
  if (page.kind === 'user') return ids.includes('u1') ? 'u1' : null;
  if (page.kind === 'group') return ids.includes('grp') ? 'grp' : null;
  if (ids.includes('tgt')) return 'tgt';
  return ids.includes('app') ? 'app' : null;
}

/** A settled answer describes the old sentence; editing the sentence retires it. */
const retireAnswer = (run: AskRun): AskRun => (run.status === 'running' ? run : { status: 'idle' });

/**
 * Apply one action.
 *
 * @param state - The current state.
 * @param action - What happened.
 * @returns The next state; the same object when the action changes nothing.
 */
export function askReducer(state: AskState, action: AskAction): AskState {
  const running = state.run.status === 'running';
  switch (action.type) {
    case 'pickVerb': {
      if (action.verb === state.verb) return state;
      // A new verb abandons any run in flight: its answer would describe the old one.
      return {
        ...state,
        verb: action.verb,
        activeSlot: nextEmptySlot(action.verb, state.slots),
        scope: null,
        pickerFocus: true,
        run: { status: 'idle' },
        runId: running ? state.runId + 1 : state.runId,
        armed: isReady(action.verb, state.slots),
      };
    }
    case 'fill': {
      // The sentence is locked while a run reads it.
      if (running || !fitsSlot(action.slot, action.value)) return state;
      const slots = withSlot(state.slots, action.slot, action.value);
      return {
        ...state,
        slots,
        provenance: { ...state.provenance, [action.slot]: 'reader' },
        activeSlot: nextEmptySlot(state.verb, slots, action.slot),
        scope: state.activeSlot === action.slot ? null : state.scope,
        pickerFocus: true,
        run: retireAnswer(state.run),
        armed: isReady(state.verb, slots),
      };
    }
    case 'clear': {
      if (running || state.slots[action.slot] === undefined) return state;
      const provenance = { ...state.provenance };
      delete provenance[action.slot];
      return {
        ...state,
        slots: withSlot(state.slots, action.slot, undefined),
        provenance,
        activeSlot: action.slot,
        pickerFocus: true,
        run: retireAnswer(state.run),
        armed: false,
      };
    }
    case 'focusSlot':
      // Re-focusing the open slot still counts when the page opened it: the
      // reader's tap is what lets its picker take focus.
      if (running || (state.activeSlot === action.slot && state.pickerFocus)) return state;
      return { ...state, activeSlot: action.slot, scope: null, pickerFocus: true };
    case 'apply': {
      if (running) return state;
      const { verb, slots, activeSlot, scope } = action.prefill;
      // The prefill's values join the shared map; slots it does not name keep theirs.
      let next = state.slots;
      const provenance = { ...state.provenance };
      for (const id of slotsOf(verb)) {
        const value = slots[id];
        if (value !== undefined && fitsSlot(id, value)) {
          next = withSlot(next, id, value);
          provenance[id] = action.source;
        } else {
          // A slot the prefill leaves open is open: a leftover from an earlier
          // question must not silently answer this one.
          next = withSlot(next, id, undefined);
          delete provenance[id];
        }
      }
      return {
        ...state,
        verb,
        slots: next,
        provenance,
        activeSlot,
        scope: scope ?? null,
        pickerFocus: action.source === 'reader',
        run: { status: 'idle' },
        armed: action.source === 'reader' && isReady(verb, next),
      };
    }
    case 'run':
      if (running || !isReady(state.verb, state.slots)) return state;
      return {
        ...state,
        activeSlot: null,
        scope: null,
        run: { status: 'running', progress: null },
        runId: state.runId + 1,
        armed: false,
      };
    case 'disarm':
      return state.armed ? { ...state, armed: false } : state;
    case 'progress':
      if (!running || action.runId !== state.runId) return state;
      return { ...state, run: { status: 'running', progress: action.progress } };
    case 'settle':
      if (!running || action.runId !== state.runId) return state;
      return { ...state, run: { status: 'done', answer: action.answer } };
    case 'unscope':
      return state.scope === null ? state : { ...state, scope: null, pickerFocus: true };
    case 'tap': {
      if (state.run.status !== 'done') return state;
      const { answer } = state.run;
      return {
        ...state,
        run: action.value
          ? { status: 'done', answer, tapped: action.value }
          : { status: 'done', answer },
      };
    }
    case 'fail':
      if (!running || action.runId !== state.runId) return state;
      return { ...state, run: { status: 'failed', reason: action.reason } };
    case 'pageChanged': {
      // Only while nothing is showing: a page change must not rewrite a question
      // in flight or the sentence under a visible answer.
      if (state.run.status !== 'idle' || !action.page) return state;
      const offered = action.verbs ?? VERB_ORDER;
      const pageVerb = VERB_FOR_PAGE[action.page.kind];
      const verb =
        pageSlot(state.verb, action.page) || !offered.includes(pageVerb) ? state.verb : pageVerb;
      const slot = pageSlot(verb, action.page);
      if (!slot || state.provenance[slot] === 'reader') {
        return verb === state.verb
          ? state
          : {
              ...state,
              verb,
              activeSlot: nextEmptySlot(verb, state.slots),
              pickerFocus: false,
              armed: false,
            };
      }
      const slots = withSlot(state.slots, slot, action.page);
      return {
        ...state,
        verb,
        slots,
        provenance: { ...state.provenance, [slot]: 'page' },
        activeSlot: nextEmptySlot(verb, slots),
        scope: verb === state.verb ? state.scope : null,
        pickerFocus: false,
        armed: false,
      };
    }
  }
}

/**
 * @module sidepanel/hooks/useHomeAsk
 * @description The Ask card's behaviour: the sentence state, the run, the cost
 * quote, the follow-ups and the remembered questions.
 *
 * The rules themselves are pure and live in `sidepanel/ask/` — this hook only
 * wires them to the panel:
 *
 * - **The open page fills its own slot**, only while Home is on screen and only
 *   a slot the reader has not chosen ({@link askReducer}'s `pageChanged`).
 * - **A run goes through the scheduler**: every engine reads through the
 *   `useOktaApi` slice, so its requests are rate-limited and visible in the
 *   activity bar with a working Cancel.
 * - **A run started is a run finished or dropped**: a slow answer tagged with an
 *   older `runId` is discarded by the reducer, never shown under a newer
 *   question.
 * - **Only runnable verbs surface**: a follow-up chip or a remembered question
 *   that lands on a verb this build has no engine for is omitted.
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useOktaApi } from './useOktaApi';
import { askReducer, INITIAL_ASK_STATE, type AskState } from '../ask/reducer';
import { ASK_VERBS } from '../ask/registry';
import { ASK_ENGINES, isRunnable, RUNNABLE_VERBS } from '../ask/engines';
import { cacheCostFacts } from '../ask/engines/reads';
import type { AskApi } from '../ask/engines/types';
import { isReady, type VerbId } from '../ask/grammar';
import { thenChips, type AskPrefill } from '../ask/then';
import { suggestionsFor, type Suggestion, type SuggestionSources } from '../ask/suggest';
import { askHistoryStore, type AskHistoryEntry } from '../ask/historyStore';
import { SLOT_KIND, isEntityRef, type EntityRef, type SlotId, type SlotValue } from '../ask/slots';
import { costSentence } from '../selection/verbs/costSentence';
import { useAskAttributes } from './useAskAttributes';
import { useAskScope, type ScopedChoices } from './useAskScope';
import type { AttributeList } from '../ask/attributes';

/** Inputs to {@link useHomeAsk}. */
export interface UseHomeAskOptions {
  /** Whether Home is on screen. Gates the page sync and the history read. */
  isActive: boolean;
  /** Tab holding the Okta session; `null` when none is connected. */
  targetTabId: number | null;
  /** Org origin: scopes the history and the schema cache. */
  oktaOrigin?: string | null;
  /** The entity the live Okta tab is on, if a verb can take it. */
  page: EntityRef | null;
  /** Pinned and recent entities, for the picker's suggestions. */
  remembered: Pick<SuggestionSources, 'pinned' | 'recent'>;
}

/** What {@link useHomeAsk} returns. */
export interface UseHomeAsk {
  /** The sentence and run. */
  state: AskState;
  /** The verbs the strip offers — only those with an engine. */
  verbs: readonly VerbId[];
  /** Whether the current sentence can run. */
  ready: boolean;
  /** What running the sentence will spend, in words (ADR-0007). */
  cost: string;
  /** Follow-ups to a settled answer. */
  chips: AskPrefill[];
  /** Questions asked recently in this org, newest first. */
  history: AskHistoryEntry[];
  /** What the open slot's picker offers before the reader types. */
  suggestions: Suggestion[];
  pickVerb: (verb: VerbId) => void;
  fill: (slot: SlotId, value: SlotValue) => void;
  clear: (slot: SlotId) => void;
  focusSlot: (slot: SlotId | null) => void;
  run: () => void;
  /** Land a question (a chip, a card, a history row), running it when it is complete. */
  ask: (prefill: AskPrefill) => void;
  /** The org's attributes, read once a predicate slot opens. */
  attributes: AttributeList;
  /** Read the attributes again after a failed read. */
  retryAttributes: () => void;
  /** What the open slot's picker offers when a card narrowed it; `none` otherwise. */
  scoped: ScopedChoices;
  /** Drop the narrowing, so the open slot offers everything. */
  unscope: () => void;
  /** Tap a value inside the shown answer, or untap it with `null`; the chips follow it. */
  tap: (value: SlotValue | null) => void;
}

/** Ask's own slice of the client: the scheduler-routed reads its engines make. */
function useAskApi(targetTabId: number | null, oktaOrigin?: string | null): AskApi {
  const {
    makeApiRequest,
    runOperation,
    getUserApps,
    loadQualificationSubject,
    getAllGroupMembers,
    getUserProfileSchema,
  } = useOktaApi({
    targetTabId,
    oktaOrigin,
  });
  return useMemo(
    () => ({
      makeApiRequest,
      runOperation,
      getUserApps,
      loadQualificationSubject,
      getAllGroupMembers,
      getUserProfileSchema,
    }),
    [
      makeApiRequest,
      runOperation,
      getUserApps,
      loadQualificationSubject,
      getAllGroupMembers,
      getUserProfileSchema,
    ],
  );
}

/**
 * Drive the Ask card.
 *
 * @param options - See {@link UseHomeAskOptions}.
 */
export function useHomeAsk({
  isActive,
  targetTabId,
  oktaOrigin,
  page,
  remembered,
}: UseHomeAskOptions): UseHomeAsk {
  const [state, dispatch] = useReducer(askReducer, INITIAL_ASK_STATE);
  const api = useAskApi(targetTabId, oktaOrigin);
  const [history, setHistory] = useState<AskHistoryEntry[]>([]);

  // Keyed on the page's fields, not the object: a re-detection of the same page
  // is not a change.
  const pageKind = page?.kind;
  const pageId = page?.id;
  const pageName = page?.name;
  useEffect(() => {
    if (!isActive) return;
    const current =
      pageKind && pageId ? { kind: pageKind, id: pageId, name: pageName ?? '' } : null;
    dispatch({ type: 'pageChanged', page: current, verbs: RUNNABLE_VERBS });
  }, [isActive, pageKind, pageId, pageName]);

  useEffect(() => {
    if (!isActive) return;
    let cancelled = false;
    void askHistoryStore.read(oktaOrigin).then((list) => {
      if (!cancelled) setHistory(list);
    });
    const unsubscribe = askHistoryStore.subscribe(oktaOrigin, setHistory);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [isActive, oktaOrigin]);

  // One engine call per run id, even when an effect is replayed.
  const startedRef = useRef(0);
  const { run: currentRun, runId, verb, slots } = state;
  useEffect(() => {
    if (currentRun.status !== 'running' || startedRef.current === runId) return;
    startedRef.current = runId;
    const engine = ASK_ENGINES[verb];
    if (targetTabId === null || !engine) {
      dispatch({
        type: 'fail',
        runId,
        reason: targetTabId === null ? 'not-connected' : 'request-failed',
      });
      return;
    }
    void engine(
      {
        api,
        oktaOrigin,
        onProgress: (progress) => dispatch({ type: 'progress', runId, progress }),
      },
      slots,
    ).then((result) => {
      if (result.kind === 'failed') {
        dispatch({ type: 'fail', runId, reason: result.reason });
        return;
      }
      dispatch({ type: 'settle', runId, answer: result.answer });
      void askHistoryStore.record(oktaOrigin, { verb, slots });
    });
  }, [currentRun.status, runId, verb, slots, targetTabId, api, oktaOrigin]);

  const cost = useMemo(
    () => costSentence(ASK_VERBS[verb].cost(slots, cacheCostFacts(oktaOrigin))),
    [verb, slots, oktaOrigin],
  );

  const chips = useMemo(
    () =>
      currentRun.status === 'done'
        ? thenChips(currentRun.answer, currentRun.tapped).filter((chip) => isRunnable(chip.verb))
        : [],
    [currentRun],
  );

  const runnableHistory = useMemo(
    () => history.filter((entry) => isRunnable(entry.verb)),
    [history],
  );

  const { activeSlot } = state;
  const { list: attributes, retry: retryAttributes } = useAskAttributes(
    api,
    oktaOrigin,
    isActive &&
      targetTabId !== null &&
      activeSlot !== null &&
      SLOT_KIND[activeSlot] === 'attrPredicate',
  );
  // A scope narrows only the slot it was written for; any other slot gets the open picker.
  const scopeKind = state.scope?.kind;
  const openKind = activeSlot ? SLOT_KIND[activeSlot] : null;
  const scopeApplies =
    (scopeKind === 'groups-granting-app' && openKind === 'group') ||
    (scopeKind === 'predicate-from-user' && openKind === 'attrPredicate');
  const scoped = useAskScope({
    api,
    oktaOrigin,
    scope: scopeApplies ? state.scope : null,
    attributes,
    enabled: isActive && targetTabId !== null && scopeApplies,
  });
  const suggestions = useMemo(() => {
    if (!activeSlot) return [];
    const kind = SLOT_KIND[activeSlot];
    if (kind === 'attrPredicate') return [];
    // Never offer what another slot of the sentence already holds.
    const others = Object.entries(slots)
      .filter(([id]) => id !== activeSlot)
      .map(([, value]) => value as SlotValue)
      .filter(isEntityRef);
    return suggestionsFor(kind, { page, ...remembered }, others);
  }, [activeSlot, slots, page, remembered]);

  const ask = useCallback((prefill: AskPrefill) => {
    dispatch({ type: 'apply', prefill, source: 'reader' });
    if (isReady(prefill.verb, prefill.slots)) dispatch({ type: 'run' });
  }, []);

  return {
    state,
    verbs: RUNNABLE_VERBS,
    ready: isReady(verb, slots),
    cost,
    chips,
    history: runnableHistory,
    suggestions,
    attributes,
    retryAttributes,
    scoped,
    unscope: useCallback(() => dispatch({ type: 'unscope' }), []),
    pickVerb: useCallback((next: VerbId) => dispatch({ type: 'pickVerb', verb: next }), []),
    fill: useCallback(
      (slot: SlotId, value: SlotValue) => dispatch({ type: 'fill', slot, value }),
      [],
    ),
    clear: useCallback((slot: SlotId) => dispatch({ type: 'clear', slot }), []),
    focusSlot: useCallback((slot: SlotId | null) => dispatch({ type: 'focusSlot', slot }), []),
    run: useCallback(() => dispatch({ type: 'run' }), []),
    ask,
    tap: useCallback((value: SlotValue | null) => dispatch({ type: 'tap', value }), []),
  };
}

/**
 * @module sidepanel/hooks/useRulePreview
 * @description The rule builder's preview: who the condition in the editor would
 * place, and who would join or leave each target group — read from Okta and
 * decided by the rule evaluator, before anything is written.
 *
 * **Armed, not automatic.** A preview walks a user search or group rosters,
 * whose length is the org's size (ADR-0013), so it never runs on its own. The
 * hook states its {@link RulePreview.quote} — the walks it will make, named and
 * not guessed (ADR-0007) — and waits for {@link RulePreview.run}. The one read
 * it makes unasked is the org's profile schema (one request, cache-first,
 * shared with the Users tab), because the quote cannot be stated without it:
 * which attributes translate to a search is the schema's answer.
 *
 * **A result belongs to the text that produced it.** Every run is keyed by the
 * org, the condition text, the targets, and the rule; the moment any of them changes the
 * result is gone (the state falls back to `armed`) and an in-flight run is
 * stopped at its next page. Nothing stale is ever shown beside new text.
 *
 * The reads run as one operation (`useOktaApi/rulePreviewReads`), preceded by
 * a group search per name-based group argument when there is one: the
 * candidates (a search, the referenced rosters, or both), every target group's roster
 * with `expand=group-rules` for Okta's own rule credit, any excluded group's
 * roster, and the org's rules for the other rules feeding each target. The
 * arithmetic is the pure preview core (`shared/rules/builder/preview`), joined
 * up in `rulePreviewAssembly`.
 *
 * **The user-type info row (`customType`)** counts matches whose `type.id`
 * (kept by `oktaUserSchema`) is not the org's default user type, which the caller
 * reads once (`useDefaultUserTypeId`) and passes as `defaultUserTypeId`. Absent,
 * or a match whose type was not kept, the count is withheld as `member-user-type-not-read`
 * rather than guessed.
 *
 * Gated on `isActive` (tabs stay mounted): a run in flight stops at its next
 * page when the tab is hidden or the hook unmounts. Logs counts and outcome codes only:
 * never the condition, the search expression, or a user.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormattedRule } from '../../shared/types';
import type { OktaUserProfileSchema } from '../../shared/schemas/okta';
import { parseRuleSource } from '../../shared/rules/ruleParser';
import {
  RULE_CONDITION_FACTS,
  type RuleConditionFacts,
} from '../../shared/rules/ruleConditionFacts';
import {
  candidateSearch,
  type CandidateWithheldReason,
} from '../../shared/rules/builder/preview/candidateSearch';
import { membershipReferences } from '../../shared/rules/builder/preview/previewInputs';
import { createLogger } from '../../shared/utils/logger';
import { getOrFetch, invalidate } from '../cache/entityCache';
import { cacheKeys, TTL_LONG } from '../cache/keys';
import type { VerbCost } from '../selection/verbs/types';
import { useOktaApi } from './useOktaApi';
import {
  readRulePreviewInputs,
  type RulePreviewReadProgress,
  type RulePreviewTransport,
} from './useOktaApi/rulePreviewReads';
import {
  assemble,
  planFor,
  type RulePreviewResult,
  type RulePreviewSource,
} from './rulePreviewAssembly';

export type { RulePreviewResult, RulePreviewSource } from './rulePreviewAssembly';

const log = createLogger('useRulePreview');

/** Why there is no preview to offer. A code; the sentence is copy. */
export type RulePreviewWithheldReason =
  /** No Okta tab is connected, so nothing can be read. */
  'not-connected';

/** Why a preview failed. A code; the sentence is copy. */
export type RulePreviewFailure =
  /** The org's profile schema could not be read, so no candidate set can be built. */
  | 'schema-unavailable'
  /** The run threw unexpectedly. */
  | 'preview-failed';

/** The preview's state. */
export type RulePreviewState =
  /** No condition that parses, or the schema is still being read: nothing to quote. */
  | { readonly status: 'idle' }
  /** Ready to run; the quote says what it will read. */
  | { readonly status: 'armed'; readonly quote: VerbCost; readonly source: RulePreviewSource }
  /** Reading. */
  | { readonly status: 'running'; readonly progress: RulePreviewReadProgress }
  /** Read and decided. */
  | { readonly status: 'done'; readonly result: RulePreviewResult }
  /**
   * No search or roster set bounds the condition: only a scan of every user
   * can preview it. The scan path is built separately; this state offers it.
   */
  | {
      readonly status: 'needs-scan';
      readonly reason: CandidateWithheldReason;
      readonly canScan: true;
    }
  /** No preview can be offered. */
  | { readonly status: 'withheld'; readonly reason: RulePreviewWithheldReason }
  /** The preview could not be produced. `run()` tries again. */
  | { readonly status: 'failed'; readonly reason: RulePreviewFailure };

/** Options for {@link useRulePreview}. */
export interface UseRulePreviewOptions {
  /** The condition text in the editor. Untrusted; never logged. */
  source: string;
  /** The rule being edited; `null` for a new rule. Supplies the id and exclusions. */
  rule: FormattedRule | null;
  /** The groups the rule assigns into. Defaults to the rule's own targets. */
  targetGroupIds?: readonly string[];
  /** Whether the tab is on screen. Nothing is read while it is not. */
  isActive: boolean;
  /** The connected Okta tab, or `null`. */
  targetTabId: number | null;
  /** The connected org. */
  oktaOrigin?: string | null;
  /** The Okta behaviours the arithmetic rests on; a test or story varies one. */
  facts?: RuleConditionFacts;
  /** The org's default user type id, or `null`/absent when it was not read. */
  defaultUserTypeId?: string | null;
}

/** What {@link useRulePreview} returns. */
export interface RulePreview {
  /** Where the preview stands. */
  state: RulePreviewState;
  /** What a run will read, or `null` when no run is on offer. */
  quote: VerbCost | null;
  /** Start the preview. A no-op unless armed (or failed, to retry). */
  run: () => void;
  /** Stop a running preview and drop its result. */
  cancel: () => void;
}

/** A run in flight or settled, tied to the inputs that started it. */
type RunState =
  | { readonly key: string; readonly phase: 'running'; readonly progress: RulePreviewReadProgress }
  | { readonly key: string; readonly phase: 'done'; readonly result: RulePreviewResult }
  | { readonly key: string; readonly phase: 'failed'; readonly reason: RulePreviewFailure };

/** The profile schema read's state. */
type SchemaState =
  | { readonly status: 'unread' | 'failed' }
  | { readonly status: 'ready'; readonly schema: OktaUserProfileSchema };

/**
 * Drive the rule builder's preview.
 *
 * @param options - See {@link UseRulePreviewOptions}.
 */
export function useRulePreview({
  source,
  rule,
  targetGroupIds,
  isActive,
  targetTabId,
  oktaOrigin,
  facts = RULE_CONDITION_FACTS,
  defaultUserTypeId = null,
}: UseRulePreviewOptions): RulePreview {
  const { makeApiRequest, runOperation, getUserProfileSchema } = useOktaApi({
    targetTabId,
    oktaOrigin,
  });
  const transport = useMemo<RulePreviewTransport>(
    () => ({ makeApiRequest, runOperation }),
    [makeApiRequest, runOperation],
  );

  // The schema: one request, cache-first, read only while the tab is on screen.
  // Held per origin, so a different org's schema is never used.
  const origin = oktaOrigin ?? null;
  const [schemaRead, setSchemaRead] = useState<{ origin: string | null; state: SchemaState }>({
    origin,
    state: { status: 'unread' },
  });
  const schemaState: SchemaState =
    schemaRead.origin === origin ? schemaRead.state : { status: 'unread' };
  const requestedRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!isActive || targetTabId === null || schemaState.status !== 'unread') return;
    if (requestedRef.current === origin) return;
    requestedRef.current = origin;
    const cacheKey = cacheKeys.userSchema(origin);
    void getOrFetch<OktaUserProfileSchema | null>(cacheKey, () => getUserProfileSchema(), {
      ttl: TTL_LONG,
    })
      .catch(() => null)
      .then((schema) => {
        if (schema === null) {
          invalidate(cacheKey);
          log.warn('Rule preview could not read the profile schema', { code: 'schema_failed' });
          setSchemaRead({ origin, state: { status: 'failed' } });
        } else {
          setSchemaRead({ origin, state: { status: 'ready', schema } });
        }
      });
  }, [isActive, targetTabId, schemaState.status, origin, getUserProfileSchema]);
  const retrySchema = useCallback(() => {
    requestedRef.current = undefined;
    setSchemaRead({ origin, state: { status: 'unread' } });
  }, [origin]);

  const parse = useMemo(() => parseRuleSource(source), [source]);
  const ast = parse.ok ? parse.ast : null;
  const schema = schemaState.status === 'ready' ? schemaState.schema : null;

  const targetsKey = (targetGroupIds ?? rule?.groupIds ?? []).join(',');
  const targets = useMemo(() => (targetsKey ? targetsKey.split(',') : []), [targetsKey]);
  const excludedKey = (rule?.excludedGroupIds ?? []).join(',');
  const excludedGroups = useMemo(() => (excludedKey ? excludedKey.split(',') : []), [excludedKey]);

  const candidate = useMemo(
    () => (ast && schema ? candidateSearch(ast, schema, facts) : null),
    [ast, schema, facts],
  );
  const plan = useMemo(() => {
    if (!ast || !candidate || candidate.kind === 'none') return null;
    return planFor(candidate, membershipReferences(ast, facts), targets, excludedGroups);
  }, [ast, candidate, targets, excludedGroups, facts]);

  // Everything a result depends on. When it moves, the result goes — the org
  // included, so one org's users are never shown after a switch to another.
  const key = [
    origin ?? '',
    source,
    targetsKey,
    excludedKey,
    rule?.id ?? '',
    (rule?.excludedUserIds ?? []).join(','),
  ].join('\u0000');
  const [runState, setRunState] = useState<RunState | null>(null);
  const ticketRef = useRef<{ stopped: boolean } | null>(null);
  // A result for other inputs is dropped, not kept: reverting the text must not
  // bring an old result back. (State adjusted during render, React's sanctioned
  // pattern for state derived from a prop change.)
  if (runState !== null && runState.key !== key) setRunState(null);

  useEffect(() => {
    // The inputs moved: stop whatever is reading for the old ones and drop its result.
    if (ticketRef.current) ticketRef.current.stopped = true;
    ticketRef.current = null;
  }, [key]);

  // Hidden: nothing reads while the tab is off screen. A run in flight stops at
  // its next page and its partial result is dropped, so the state falls back to
  // armed and a fresh press reads again.
  if (!isActive && runState?.phase === 'running') setRunState(null);
  useEffect(() => {
    if (isActive || !ticketRef.current) return;
    ticketRef.current.stopped = true;
    ticketRef.current = null;
  }, [isActive]);

  // Unmounted: a run in flight stops at its next page.
  useEffect(
    () => () => {
      if (ticketRef.current) ticketRef.current.stopped = true;
    },
    [],
  );

  const cancel = useCallback(() => {
    if (ticketRef.current) ticketRef.current.stopped = true;
    ticketRef.current = null;
    setRunState(null);
  }, []);

  const run = useCallback(() => {
    if (!isActive || targetTabId === null) return;
    if (schemaState.status === 'failed') {
      retrySchema();
      return;
    }
    const current = plan;
    const tree = ast;
    const edited = rule;
    const verdicts = facts;
    const runKey = key;
    if (!current || !tree || ticketRef.current) return;
    // Armed only: a finished preview for these inputs is not re-read by a second press.
    if (runState?.key === runKey && runState.phase !== 'failed') return;

    const ticket = { stopped: false };
    ticketRef.current = ticket;
    setRunState({
      key: runKey,
      phase: 'running',
      progress: { legsDone: 0, legsTotal: 0, rowsRead: 0 },
    });

    void (async () => {
      try {
        const reads = await readRulePreviewInputs(transport, current.reads, {
          oktaOrigin,
          shouldStop: () => ticket.stopped,
          onProgress: (progress) => {
            if (!ticket.stopped) setRunState({ key: runKey, phase: 'running', progress });
          },
        });
        if (ticket.stopped) return;
        ticketRef.current = null;
        if (reads.cancelled) {
          log.info('Rule preview cancelled', { code: 'preview_cancelled' });
          setRunState(null);
          return;
        }
        const result = assemble(current, tree, reads, edited, verdicts, defaultUserTypeId);
        log.info('Rule preview finished', {
          code: 'preview_done',
          source: result.source,
          checked: result.stepDown.checked,
          complete: result.complete,
          exclusionsComplete: result.exclusionsComplete,
          targets: result.targets.length,
        });
        setRunState({ key: runKey, phase: 'done', result });
      } catch {
        if (ticket.stopped) return;
        ticketRef.current = null;
        log.warn('Rule preview failed', { code: 'preview_failed' });
        setRunState({ key: runKey, phase: 'failed', reason: 'preview-failed' });
      }
    })();
  }, [
    isActive,
    targetTabId,
    schemaState.status,
    retrySchema,
    transport,
    oktaOrigin,
    defaultUserTypeId,
    plan,
    ast,
    rule,
    facts,
    key,
    runState,
  ]);

  const state = useMemo((): RulePreviewState => {
    if (!ast) return { status: 'idle' };
    if (targetTabId === null) return { status: 'withheld', reason: 'not-connected' };
    if (runState && runState.key === key) {
      if (runState.phase === 'running') return { status: 'running', progress: runState.progress };
      if (runState.phase === 'done') return { status: 'done', result: runState.result };
      return { status: 'failed', reason: runState.reason };
    }
    if (schemaState.status === 'failed') return { status: 'failed', reason: 'schema-unavailable' };
    if (!candidate) return { status: 'idle' };
    if (candidate.kind === 'none') {
      return { status: 'needs-scan', reason: candidate.reason, canScan: true };
    }
    if (!plan) return { status: 'idle' };
    return { status: 'armed', quote: plan.quote, source: plan.source };
  }, [ast, targetTabId, runState, key, schemaState.status, candidate, plan]);

  const quote = state.status === 'armed' ? state.quote : null;
  return { state, quote, run, cancel };
}

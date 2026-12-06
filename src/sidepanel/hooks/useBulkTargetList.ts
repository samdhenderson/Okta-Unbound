/**
 * @module sidepanel/hooks/useBulkTargetList
 * @description The state behind `BulkTargetList`: a pasted list, its exact lookup cost, the two
 * separately priced lookups, and the users they resolved.
 *
 * @remarks
 * - Parsing and the lookups belong to {@link module:sidepanel/hooks/bulkTargets}. This hook
 *   owns the phases (`edit`: the text and its quote, `looking-up`, `resolved`: the chips) and
 *   the reader's edits to the result, such as removing a chip.
 * - The pasted text is held in memory only. Nothing is persisted, and
 *   {@link BulkTargetList.reset} drops it when the dialog closes.
 * - Lookups start only from a click.
 * - A pass still in flight when the list is reset or edited is ignored on arrival. A
 *   generation counter ensures an answer to a list the reader has already replaced never lands
 *   on the new one.
 *
 * @see docs/component-primitives.md
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import type { OktaUser } from '../../shared/types';
import {
  MAX_PASTED_TARGETS,
  emailPassIndexes,
  isSendable,
  parseTargetList,
  runLookupPass,
  usersToAdd,
  type TargetEntry,
  type TargetLookupApi,
} from './bulkTargets';

/** Which step of a paste the reader is on. */
export type BulkTargetPhase = 'edit' | 'looking-up' | 'resolved';

/** What {@link useBulkTargetList} hands the paste view. */
export interface BulkTargetList {
  phase: BulkTargetPhase;
  /** The pasted text, as typed. */
  text: string;
  setText: (text: string) => void;
  /** Distinct entries in the text. */
  distinct: number;
  /** Non-blank entries that repeated an earlier one, counted once. */
  repeated: number;
  /** Entries that cannot be sent as typed; flagged, and not counted in the cost. */
  unsendable: number;
  /** Exactly what the login lookup costs: one request per sendable distinct entry. */
  loginCost: number;
  /** Whether the list is over {@link MAX_PASTED_TARGETS} and refused whole. */
  overCap: boolean;
  /** The settled entries, in pasted order. Empty before a lookup. */
  entries: TargetEntry[];
  /** Exactly what the email search costs: one request per login miss shaped like an email. */
  emailCost: number;
  /** Which pass is running, while one is. */
  running: 'login' | 'email' | null;
  /** The users an add would write, once each. */
  users: OktaUser[];
  /** Run the login lookup over the text. No-op when nothing can be sent or over the cap. */
  lookUp: () => Promise<void>;
  /** Run the separately priced email search over the misses. */
  searchEmails: () => Promise<void>;
  /** Drop one entry from the result: the chip's ×. */
  remove: (index: number) => void;
  /** Back to the text, which is kept. */
  edit: () => void;
  /** Forget everything, as when the dialog closes. */
  reset: () => void;
}

/** Options for {@link useBulkTargetList}. */
export interface UseBulkTargetListOptions {
  /** The rung's one scheduler-routed client. */
  api: TargetLookupApi;
  /**
   * Ids of the group's loaded members, or `null` before the roster has loaded;
   * then no one is reported as already a member, because that is not known.
   */
  memberIds: ReadonlySet<string> | null;
}

/**
 * Own one paste.
 *
 * @param options - The client and the loaded roster's ids.
 * @returns The paste's state and its transitions.
 */
export function useBulkTargetList({ api, memberIds }: UseBulkTargetListOptions): BulkTargetList {
  const [text, setTextState] = useState('');
  const [phase, setPhase] = useState<BulkTargetPhase>('edit');
  const [entries, setEntries] = useState<TargetEntry[]>([]);
  const [running, setRunning] = useState<'login' | 'email' | null>(null);
  const generation = useRef(0);

  const parsed = useMemo(() => parseTargetList(text), [text]);
  const unsendable = parsed.entries.filter((entry) => !isSendable(entry)).length;
  const loginCost = parsed.entries.length - unsendable;
  const overCap = parsed.entries.length > MAX_PASTED_TARGETS;
  const emailCost = useMemo(() => emailPassIndexes(entries).length, [entries]);
  const users = useMemo(() => usersToAdd(entries), [entries]);

  const setText = useCallback((next: string) => {
    generation.current += 1;
    setTextState(next);
  }, []);

  const pass = useCallback(
    async (kind: 'login' | 'email', from: TargetEntry[]) => {
      const mine = ++generation.current;
      setRunning(kind);
      setPhase('looking-up');
      const next = await runLookupPass(api, from, kind, memberIds);
      if (mine !== generation.current) return;
      setEntries(next);
      setRunning(null);
      setPhase('resolved');
    },
    [api, memberIds],
  );

  const lookUp = useCallback(async () => {
    if (overCap || parsed.entries.length === 0) return;
    await pass(
      'login',
      parsed.entries.map((entry) => ({ text: entry, outcome: { kind: 'pending' } })),
    );
  }, [overCap, parsed.entries, pass]);

  const searchEmails = useCallback(async () => {
    if (emailCost === 0) return;
    await pass('email', entries);
  }, [emailCost, entries, pass]);

  const remove = useCallback((index: number) => {
    setEntries((was) => was.filter((_, at) => at !== index));
  }, []);

  const edit = useCallback(() => {
    generation.current += 1;
    setRunning(null);
    setEntries([]);
    setPhase('edit');
  }, []);

  const reset = useCallback(() => {
    generation.current += 1;
    setTextState('');
    setRunning(null);
    setEntries([]);
    setPhase('edit');
  }, []);

  return {
    phase,
    text,
    setText,
    distinct: parsed.entries.length,
    repeated: parsed.repeated,
    unsendable,
    loginCost,
    overCap,
    entries,
    emailCost,
    running,
    users,
    lookUp,
    searchEmails,
    remove,
    edit,
    reset,
  };
}

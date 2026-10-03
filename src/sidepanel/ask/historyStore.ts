/**
 * @module sidepanel/ask/historyStore
 * @description The questions recently asked on Home — "Earlier" in the Ask tray.
 *
 * One `chrome.storage.local` key holding one JSON blob, arranged like
 * {@link module:shared/storage/workingSetStore}: a handful of rows that must
 * repaint when another panel writes them, which `chrome.storage.onChanged`
 * gives for free. It lives beside the Ask domain rather than in `src/shared/`
 * because its entries are Ask's own types, and `src/shared/` does not import
 * `src/sidepanel/`.
 *
 * **Every entry is scoped to the org it came from**, capped at
 * {@link HISTORY_LIMIT}, and expires after {@link HISTORY_TTL_MS}. An entry is a
 * verb, its slots and a timestamp: entity ids and display names, and predicate
 * values the reader typed — no email, no status, no profile, because
 * `chrome.storage` is plaintext. Answers are never stored; re-asking re-reads.
 *
 * Every method is fire-and-forget: failures are logged as codes and never
 * propagate, and a read degrades to an empty list.
 */
import { createLogger } from '../../shared/utils/logger';
import { oktaIdKind } from '../../shared/utils/oktaId';
import { VERB_ORDER, type VerbId } from './grammar';
import {
  MAX_SLOT_TEXT,
  SLOT_KIND,
  fitsSlot,
  isWellFormedPredicate,
  sameValue,
  withSlot,
  type EntityKind,
  type SlotId,
  type SlotMap,
  type SlotValue,
} from './slots';

const log = createLogger('AskHistoryStore');

/** `chrome.storage.local` key under which the history is persisted. */
export const ASK_HISTORY_STORAGE_KEY = 'okta_unbound_ask_history';

/** How many questions are kept per org. */
export const HISTORY_LIMIT = 10;

/** How long a question survives without being asked again (14 days). */
export const HISTORY_TTL_MS = 14 * 24 * 60 * 60 * 1000;

/** One remembered question. */
export interface AskHistoryEntry {
  /** The verb asked. */
  verb: VerbId;
  /** The slots it was asked with. */
  slots: SlotMap;
  /** Epoch millis of the last time it was asked. */
  askedAt: number;
}

/** The persisted file: one history per org origin. */
interface AskHistoryFile {
  version: 1;
  origins: Record<string, AskHistoryEntry[]>;
}

const emptyFile = (): AskHistoryFile => ({ version: 1, origins: {} });

/**
 * Rebuild a stored slot value from its known fields, or `null` when it is not a
 * usable value for `slot`. Rebuilt rather than passed through, so nothing else a
 * stored blob carried survives.
 */
function cleanSlotValue(slot: SlotId, raw: unknown): SlotValue | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Record<string, unknown>;
  let value: SlotValue | null = null;
  if (
    typeof v.kind === 'string' &&
    typeof v.id === 'string' &&
    // A stored id reaches a request path, so it must be an Okta id of its own kind, exactly.
    v.id === v.id.trim() &&
    oktaIdKind(v.id) === v.kind &&
    typeof v.name === 'string' &&
    v.name.length <= MAX_SLOT_TEXT
  ) {
    value = { kind: v.kind as EntityKind, id: v.id, name: v.name };
  } else if (
    typeof v.attr === 'string' &&
    v.op === 'eq' &&
    typeof v.value === 'string' &&
    isWellFormedPredicate({ attr: v.attr, op: 'eq', value: v.value })
  ) {
    value = { attr: v.attr, op: 'eq', value: v.value };
  }
  return value && fitsSlot(slot, value) ? value : null;
}

/** Coerce one stored entry, or `null` when it cannot be trusted. */
function normalizeEntry(raw: unknown): AskHistoryEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const entry = raw as Partial<Record<keyof AskHistoryEntry, unknown>>;
  if (!VERB_ORDER.includes(entry.verb as VerbId) || typeof entry.askedAt !== 'number') return null;
  if (!entry.slots || typeof entry.slots !== 'object') return null;
  let slots: SlotMap = {};
  for (const [id, stored] of Object.entries(entry.slots as Record<string, unknown>)) {
    // One bad slot discards the question: half a question would re-ask something else.
    if (!(id in SLOT_KIND)) return null;
    const value = cleanSlotValue(id as SlotId, stored);
    if (!value) return null;
    slots = withSlot(slots, id as SlotId, value);
  }
  return { verb: entry.verb as VerbId, slots, askedAt: entry.askedAt };
}

/**
 * Coerce whatever is on disk into a usable file. A half-written, hand-edited or
 * future-schema blob degrades to "nothing asked" rather than crashing the tray.
 *
 * @param raw - The value read from `chrome.storage.local`.
 * @returns A well-formed file; empty when `raw` cannot be trusted.
 */
export function normalizeHistoryFile(raw: unknown): AskHistoryFile {
  if (!raw || typeof raw !== 'object') return emptyFile();
  const file = raw as Partial<AskHistoryFile>;
  if (file.version !== 1 || !file.origins || typeof file.origins !== 'object') return emptyFile();
  const origins: Record<string, AskHistoryEntry[]> = {};
  for (const [origin, list] of Object.entries(file.origins)) {
    if (!Array.isArray(list)) continue;
    origins[origin] = list
      .map(normalizeEntry)
      .filter((entry): entry is AskHistoryEntry => entry !== null)
      .slice(0, HISTORY_LIMIT);
  }
  return { version: 1, origins };
}

/** Whether two questions are the same question: same verb, same slots. */
function sameQuestion(a: AskHistoryEntry, b: AskHistoryEntry): boolean {
  if (a.verb !== b.verb) return false;
  const ids = new Set([...Object.keys(a.slots), ...Object.keys(b.slots)]) as Set<SlotId>;
  for (const id of ids) {
    const x = a.slots[id];
    const y = b.slots[id];
    if (x === undefined || y === undefined ? x !== y : !sameValue(x, y)) return false;
  }
  return true;
}

/**
 * Drop questions that have aged out.
 *
 * @param list - One org's history.
 * @param now - Current epoch millis.
 * @returns The list without expired entries; the same array when none expired.
 */
export function pruneHistory(list: AskHistoryEntry[], now: number): AskHistoryEntry[] {
  const fresh = list.filter((entry) => now - entry.askedAt < HISTORY_TTL_MS);
  return fresh.length === list.length ? list : fresh;
}

/**
 * Record a question: newest first, asked-again moves to the top rather than
 * appearing twice, capped at {@link HISTORY_LIMIT}.
 *
 * @param list - One org's history.
 * @param entry - The question just asked.
 * @returns The new list.
 */
export function applyAsked(list: AskHistoryEntry[], entry: AskHistoryEntry): AskHistoryEntry[] {
  return [entry, ...list.filter((other) => !sameQuestion(other, entry))].slice(0, HISTORY_LIMIT);
}

/**
 * `chrome.storage.local`-backed question history. Prefer the
 * {@link askHistoryStore} singleton over constructing new instances.
 */
class AskHistoryStore {
  private async readFile(): Promise<AskHistoryFile> {
    try {
      const stored = await chrome.storage.local.get(ASK_HISTORY_STORAGE_KEY);
      return normalizeHistoryFile(stored?.[ASK_HISTORY_STORAGE_KEY]);
    } catch {
      // Identifiers and outcomes only — a slot's name must not reach the log.
      log.error('Failed to read the ask history', { code: 'ask_history_read_failed' });
      return emptyFile();
    }
  }

  private async writeFile(file: AskHistoryFile): Promise<void> {
    try {
      await chrome.storage.local.set({ [ASK_HISTORY_STORAGE_KEY]: file });
    } catch {
      log.error('Failed to write the ask history', { code: 'ask_history_write_failed' });
    }
  }

  /**
   * Read one org's history, persisting any expiry it applies.
   *
   * @param origin - Okta org origin; a blank one reads nothing rather than another org's rows.
   * @param now - Current epoch millis, injected so the expiry is testable.
   * @returns The org's questions, newest first.
   */
  async read(origin: string | null | undefined, now = Date.now()): Promise<AskHistoryEntry[]> {
    if (!origin) return [];
    const file = await this.readFile();
    const list = file.origins[origin];
    if (!list) return [];
    const pruned = pruneHistory(list, now);
    if (pruned !== list) {
      await this.writeFile({ ...file, origins: { ...file.origins, [origin]: pruned } });
    }
    return pruned;
  }

  /**
   * Record a question as asked.
   *
   * @param origin - Okta org origin; a blank one writes nothing.
   * @param question - The verb and slots asked.
   * @param now - Current epoch millis.
   * @returns The org's updated history.
   */
  async record(
    origin: string | null | undefined,
    question: Omit<AskHistoryEntry, 'askedAt'>,
    now = Date.now(),
  ): Promise<AskHistoryEntry[]> {
    if (!origin) return [];
    const file = await this.readFile();
    const next = applyAsked(pruneHistory(file.origins[origin] ?? [], now), {
      ...question,
      askedAt: now,
    });
    await this.writeFile({ ...file, origins: { ...file.origins, [origin]: next } });
    return next;
  }

  /**
   * Drop everything remembered for one org.
   *
   * @param origin - Okta org origin to forget.
   */
  async clearOrigin(origin: string): Promise<void> {
    const file = await this.readFile();
    if (!(origin in file.origins)) return;
    const origins = { ...file.origins };
    delete origins[origin];
    await this.writeFile({ ...file, origins });
    log.info('Cleared the ask history for one origin', { code: 'ask_history_cleared' });
  }

  /**
   * Subscribe to writes from any surface, including another panel instance.
   *
   * @param origin - The org whose history the listener wants.
   * @param listener - Called with that org's questions whenever the key changes.
   * @returns An unsubscribe function.
   */
  subscribe(
    origin: string | null | undefined,
    listener: (list: AskHistoryEntry[]) => void,
  ): () => void {
    const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local' || !(ASK_HISTORY_STORAGE_KEY in changes)) return;
      const file = normalizeHistoryFile(changes[ASK_HISTORY_STORAGE_KEY]?.newValue);
      listener((origin && file.origins[origin]) || []);
    };
    chrome.storage.onChanged.addListener(handler);
    return () => chrome.storage.onChanged.removeListener(handler);
  }
}

/** Shared singleton. */
export const askHistoryStore = new AskHistoryStore();

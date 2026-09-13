/**
 * @module sidepanel/selection/collectionStore
 * @description Saved collections: a cohort the reader named and chose to keep.
 *
 * {@link module:sidepanel/selection/selectionStore} holds the basket in memory
 * and writes nothing to disk, because a basket is a by-product of ticking boxes
 * and has no bound. Its module doc names the sanctioned way to keep one anyway:
 * *a cohort worth keeping is kept deliberately, as a saved set*. This is that
 * store, and every difference from the basket follows from the word
 * **deliberately** — a collection exists because someone typed a name for it,
 * it is capped, and it is individually deletable.
 *
 * One `chrome.storage.local` key holding one JSON blob, arranged like
 * {@link module:shared/storage/workingSetStore}: a versioned envelope, rows
 * filed under the org origin they came from, a `normalizeFile` that treats
 * whatever is on disk as untrusted, pure reducers that are testable without
 * React, and fire-and-forget writes that log and never throw.
 *
 * It sits beside the basket rather than in `shared/storage/` with its template,
 * because a row's `kind` is `SelectionKind` and that union lives here.
 * `src/shared/` must not import `src/sidepanel/` (`shared/utils/oktaId.ts`), and
 * the alternative — a second kind union in `shared/` that has to agree with this
 * one — is the duplication `selectionStore` already refuses for the same reason.
 * Nothing outside the side panel reads a collection.
 *
 * ## Ids always, display names only where they buy something
 *
 * A row stores a `kind` and an `id`. It stores a `name` **only for users**, and
 * only when the reader left "remember display names" on.
 *
 * The asymmetry is not squeamishness, it is arithmetic. Groups, rules and apps
 * are in the org snapshot, so `useOrgEntityIndex.lookup` names one in O(1) with
 * no request at all; the whole access-policy list arrives in a single shared
 * fetch. Users are in none of that — the snapshot deliberately holds no user
 * rows, so `lookup` answers `unknown` for a user id and each name costs one
 * `GET /api/v1/users/{id}`. Those calls all key to the same scheduler bucket,
 * which admits **four** at a time, so naming a 1,200-person cohort from ids
 * alone is roughly 300 sequential rounds: half a minute to two minutes of
 * sustained traffic that will likely trip the rate-limit cooldown and stall
 * every interactive click sharing that bucket.
 *
 * So a user row may carry its name, and the reader is told what that costs
 * either way. Nothing else ever does. If OR-ed `id eq` on `/api/v1/users` is
 * ever verified against a real org, users join the free side and `name` simply
 * stops being written — it is optional already, so no stored file has to move.
 *
 * ## What that means for the file
 *
 * At the caps below, one org's worst case is {@link COLLECTION_LIMIT} ×
 * {@link COLLECTION_ROW_LIMIT} display names in plaintext. That is a real
 * number and it is stated rather than discovered: `docs/security.md` §7 and
 * `docs/security-risks.md` #9 carry it, and `docs/adr/0006-saved-collections.md`
 * carries the argument for why a named set may hold what a basket may not.
 *
 * Caps are enforced in the writer **and** re-applied in `normalizeFile`, so no
 * caller can bypass them and a hand-edited file cannot either. An over-cap write
 * is refused **whole** rather than truncated, and says so: a collection that
 * quietly dropped 200 people would make every count downstream a lie, and the
 * next thing that happens to a cohort is a bulk write.
 *
 * ## No expiry
 *
 * A collection is a decision the reader made, and only they should undo it —
 * the same argument `workingSetStore` gives for `pinned`, which is also capped
 * and also never expires. The cap is the sole bound.
 */
import { createLogger } from '../../shared/utils/logger';
import type { SelectionKind } from './selectionStore';

const log = createLogger('CollectionStore');

/** `chrome.storage.local` key under which every saved collection is persisted. */
export const COLLECTIONS_STORAGE_KEY = 'okta_unbound_collections';

/**
 * How many collections are kept per org.
 *
 * A backstop rather than a UX opinion, in `PINNED_LIMIT`'s sense — but a lower
 * one than it looks, because each collection may be three orders of magnitude
 * larger than a pin. Twenty named cohorts is more than a reader will hold in
 * their head; the limit exists so the file cannot grow without bound.
 */
export const COLLECTION_LIMIT = 20;

/**
 * How many rows one collection may hold.
 *
 * Deliberately equal to `SELECTION_LIMIT`: anything the basket would let you
 * tick is something this store will let you save, so the cap never arrives as
 * a surprise at the moment of naming.
 */
export const COLLECTION_ROW_LIMIT = 2000;

/** The longest a collection name may be, in characters. */
export const COLLECTION_NAME_MAX = 80;

/** One saved entity. */
export interface CollectionRow {
  /** Which partition it returns to, and which verbs can reach it. */
  kind: SelectionKind;
  /** Okta id — the identity of the row, and all that is needed to restore it. */
  id: string;
  /**
   * Display name as it read when saved.
   *
   * Present only for `kind: 'user'`, and only when the reader kept "remember
   * display names" on. Absent everywhere else because it would buy nothing: a
   * group, rule, app or policy name is recoverable without a request. See the
   * module doc.
   */
  name?: string;
}

/** One named cohort. */
export interface Collection {
  /** Stable local id. Not an Okta id — this object exists only on this device. */
  id: string;
  /** What the reader called it. Unique within an org, case-insensitively. */
  name: string;
  /** The saved entities, in the order they were picked. */
  rows: CollectionRow[];
  /** Epoch millis the collection was created or last replaced. */
  savedAt: number;
}

/** The persisted file: the collections of each org, filed under its origin. */
interface CollectionFile {
  version: 1;
  origins: Record<string, Collection[]>;
}

/** Returned whenever an org has nothing saved, or a read fails. */
export const EMPTY_COLLECTIONS: readonly Collection[] = [];

/** Every kind a row may name — the basket's partitions, unchanged. */
const KINDS: readonly SelectionKind[] = ['rule', 'group', 'user', 'app', 'policy'];

/** Whether a stored value is shaped like a usable row. */
function isRow(value: unknown): value is CollectionRow {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<CollectionRow>;
  return (
    typeof row.kind === 'string' &&
    (KINDS as readonly string[]).includes(row.kind) &&
    typeof row.id === 'string' &&
    row.id.length > 0 &&
    (row.name === undefined || typeof row.name === 'string')
  );
}

/** Whether a stored value is shaped like a usable collection. */
function isCollection(value: unknown): value is Collection {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Partial<Collection>;
  return (
    typeof entry.id === 'string' &&
    entry.id.length > 0 &&
    typeof entry.name === 'string' &&
    entry.name.trim().length > 0 &&
    typeof entry.savedAt === 'number' &&
    Array.isArray(entry.rows)
  );
}

/**
 * Coerce whatever is on disk into a usable file.
 *
 * Storage is untrusted in the same sense an Okta response is — a half-written
 * blob, a hand-edited one, or one from a schema this build has never seen must
 * degrade to "nothing saved" rather than crash the tab that reads it.
 *
 * Caps are re-applied here as well as in the writer, so a file that grew by any
 * route other than this module still reads back within bounds.
 *
 * @param raw - The value read from `chrome.storage.local`.
 * @returns A well-formed file; empty when `raw` cannot be trusted.
 */
export function normalizeFile(raw: unknown): CollectionFile {
  const empty: CollectionFile = { version: 1, origins: {} };
  if (!raw || typeof raw !== 'object') return empty;
  const file = raw as Partial<CollectionFile>;
  if (file.version !== 1 || !file.origins || typeof file.origins !== 'object') return empty;

  const origins: Record<string, Collection[]> = {};
  for (const [origin, saved] of Object.entries(file.origins)) {
    if (!Array.isArray(saved)) continue;
    origins[origin] = saved
      .filter(isCollection)
      .map((entry) => ({
        id: entry.id,
        name: entry.name,
        savedAt: entry.savedAt,
        rows: entry.rows.filter(isRow).slice(0, COLLECTION_ROW_LIMIT),
      }))
      .slice(0, COLLECTION_LIMIT);
  }
  return { version: 1, origins };
}

/** Names match when they differ only by case or surrounding space. */
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Why a save was refused, or that it was not.
 *
 * A reason code rather than a sentence: the copy that explains a refusal is
 * rewritten freely, and a gate must never read a string written for a human
 * (`docs/claims.md`).
 */
export type SaveRefusal =
  | 'duplicate-name'
  | 'blank-name'
  | 'name-too-long'
  | 'too-many'
  | 'too-big'
  /** No org is connected, so there is no org to file the collection under. */
  | 'no-origin';

/** The result of attempting to save. */
export interface SaveOutcome {
  /** The org's collections after the attempt — unchanged when refused. */
  collections: Collection[];
  /** The collection that was written, or `null` when refused. */
  saved: Collection | null;
  /** Why nothing was written, or `null` when it was. */
  refused: SaveRefusal | null;
}

/**
 * Add a collection, refusing rather than truncating or overwriting.
 *
 * Duplicate names are refused outright, unlike `GroupCollections` and
 * `presetStore`, which both accept them and leave the reader with two
 * identically-labelled rows and no way to tell which is which.
 *
 * @param collections - The org's current collections, newest first.
 * @param candidate - The collection to add.
 * @returns The outcome; `collections` is unchanged whenever `refused` is set.
 */
export function applySave(collections: Collection[], candidate: Collection): SaveOutcome {
  const refuse = (refused: SaveRefusal): SaveOutcome => {
    // Codes and counts only — a collection name is reader-authored text.
    log.warn('Refused to save a collection', { code: `collection_${refused.replace(/-/g, '_')}` });
    return { collections, saved: null, refused };
  };

  const name = candidate.name.trim();
  if (name.length === 0) return refuse('blank-name');
  if (name.length > COLLECTION_NAME_MAX) return refuse('name-too-long');
  if (collections.some((entry) => sameName(entry.name, name))) return refuse('duplicate-name');
  if (collections.length >= COLLECTION_LIMIT) return refuse('too-many');
  if (candidate.rows.length > COLLECTION_ROW_LIMIT) return refuse('too-big');

  const saved: Collection = { ...candidate, name };
  return { collections: [saved, ...collections], saved, refused: null };
}

/**
 * Forget one collection.
 *
 * @param collections - The org's current collections.
 * @param id - Which collection to drop.
 * @returns The remaining collections; the same array identity when `id` was not
 * present, so a no-op delete does not repaint.
 */
export function applyDelete(collections: Collection[], id: string): Collection[] {
  const next = collections.filter((entry) => entry.id !== id);
  return next.length === collections.length ? collections : next;
}

/**
 * Rename one collection, refusing a blank, over-long or colliding name.
 *
 * @param collections - The org's current collections.
 * @param id - Which collection to rename.
 * @param name - The new name.
 * @returns The outcome; unchanged whenever `refused` is set.
 */
export function applyRename(collections: Collection[], id: string, name: string): SaveOutcome {
  const refuse = (refused: SaveRefusal): SaveOutcome => {
    log.warn('Refused to rename a collection', {
      code: `collection_${refused.replace(/-/g, '_')}`,
    });
    return { collections, saved: null, refused };
  };

  const trimmed = name.trim();
  if (trimmed.length === 0) return refuse('blank-name');
  if (trimmed.length > COLLECTION_NAME_MAX) return refuse('name-too-long');
  if (collections.some((entry) => entry.id !== id && sameName(entry.name, trimmed))) {
    return refuse('duplicate-name');
  }

  const target = collections.find((entry) => entry.id === id);
  if (!target) return { collections, saved: null, refused: null };

  const saved: Collection = { ...target, name: trimmed };
  return {
    collections: collections.map((entry) => (entry.id === id ? saved : entry)),
    saved,
    refused: null,
  };
}

/**
 * `chrome.storage.local`-backed saved collections. Prefer the
 * {@link collectionStore} singleton over constructing new instances.
 */
class CollectionStore {
  private async readFile(): Promise<CollectionFile> {
    try {
      const stored = await chrome.storage.local.get(COLLECTIONS_STORAGE_KEY);
      return normalizeFile(stored?.[COLLECTIONS_STORAGE_KEY]);
    } catch {
      // Identifiers and outcomes only — neither a collection name nor an
      // entity name may reach the log.
      log.error('Failed to read saved collections', { code: 'collections_read_failed' });
      return { version: 1, origins: {} };
    }
  }

  private async writeFile(file: CollectionFile): Promise<void> {
    try {
      await chrome.storage.local.set({ [COLLECTIONS_STORAGE_KEY]: file });
    } catch {
      log.error('Failed to write saved collections', { code: 'collections_write_failed' });
    }
  }

  /**
   * Read one org's collections.
   *
   * @param origin - Okta org origin; a blank one reads nothing rather than
   * another org's rows.
   * @returns That org's collections, newest first.
   */
  async read(origin: string | null | undefined): Promise<Collection[]> {
    if (!origin) return [...EMPTY_COLLECTIONS];
    const file = await this.readFile();
    return file.origins[origin] ?? [];
  }

  /** Apply `mutate` to one org's collections and persist the result. */
  private async update<T>(
    origin: string | null | undefined,
    mutate: (collections: Collection[]) => { collections: Collection[]; result: T },
    fallback: T,
  ): Promise<T> {
    if (!origin) return fallback;
    const file = await this.readFile();
    const { collections, result } = mutate(file.origins[origin] ?? []);
    await this.writeFile({ ...file, origins: { ...file.origins, [origin]: collections } });
    return result;
  }

  /**
   * Save a named cohort.
   *
   * @param origin - Okta org origin.
   * @param name - What the reader called it.
   * @param rows - The entities to keep.
   * @param now - Current epoch millis, injected so the timestamp is testable.
   * @param id - Local id, injected so a test can pin it.
   * @returns The outcome, refused whole rather than truncated.
   */
  async save(
    origin: string | null | undefined,
    name: string,
    rows: CollectionRow[],
    now = Date.now(),
    // Typed rather than inferred: `crypto.randomUUID()` returns a template-literal
    // type, and inferring it here would stop any caller passing a plain string.
    id: string = crypto.randomUUID(),
  ): Promise<SaveOutcome> {
    // A missing origin is its own refusal, not a blank name: the reader may have
    // typed a perfectly good name and there is simply no org to file it under.
    const noOrigin: SaveOutcome = { collections: [], saved: null, refused: 'no-origin' };
    return this.update(
      origin,
      (collections) => {
        const outcome = applySave(collections, { id, name, rows, savedAt: now });
        return { collections: outcome.collections, result: outcome };
      },
      noOrigin,
    );
  }

  /**
   * Forget one collection.
   *
   * @param origin - Okta org origin.
   * @param id - Which collection to drop.
   * @returns That org's remaining collections.
   */
  async remove(origin: string | null | undefined, id: string): Promise<Collection[]> {
    return this.update(
      origin,
      (collections) => {
        const next = applyDelete(collections, id);
        return { collections: next, result: next };
      },
      [],
    );
  }

  /**
   * Rename one collection.
   *
   * @param origin - Okta org origin.
   * @param id - Which collection to rename.
   * @param name - The new name.
   * @returns The outcome, refused whole on a collision.
   */
  async rename(origin: string | null | undefined, id: string, name: string): Promise<SaveOutcome> {
    const noOrigin: SaveOutcome = { collections: [], saved: null, refused: 'no-origin' };
    return this.update(
      origin,
      (collections) => {
        const outcome = applyRename(collections, id, name);
        return { collections: outcome.collections, result: outcome };
      },
      noOrigin,
    );
  }

  /**
   * Drop everything saved for one org.
   *
   * @param origin - Okta org origin to forget.
   */
  async clearOrigin(origin: string): Promise<void> {
    const file = await this.readFile();
    if (!(origin in file.origins)) return;
    const origins = { ...file.origins };
    delete origins[origin];
    await this.writeFile({ ...file, origins });
    log.info('Cleared saved collections for one origin', { code: 'collections_cleared' });
  }

  /**
   * Subscribe to writes from any surface — including another panel instance.
   *
   * @param listener - Called with the whole file whenever the key changes.
   * @returns An unsubscribe function.
   */
  subscribe(listener: (file: { origins: Record<string, Collection[]> }) => void): () => void {
    const handler = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local' || !(COLLECTIONS_STORAGE_KEY in changes)) return;
      listener(normalizeFile(changes[COLLECTIONS_STORAGE_KEY]?.newValue));
    };
    chrome.storage.onChanged.addListener(handler);
    return () => chrome.storage.onChanged.removeListener(handler);
  }

  /**
   * Read one org's collections out of a broadcast file, so a subscriber does not
   * have to re-read storage to answer a change it was just handed.
   *
   * @param file - The file from {@link CollectionStore.subscribe}.
   * @param origin - Okta org origin.
   * @returns That org's collections.
   */
  select(
    file: { origins: Record<string, Collection[]> },
    origin: string | null | undefined,
  ): Collection[] {
    return (origin && file.origins[origin]) || [];
  }
}

/** Shared singleton. */
export const collectionStore = new CollectionStore();

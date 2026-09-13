/**
 * @module test/factories/idb
 * @description Fake `idb` (`openDB`) factory for suites that back a Map-based
 * store in place of IndexedDB.
 *
 * `fake-indexeddb` is not a dependency here, so suites exercising an
 * IndexedDB-backed store mock `idb`'s `openDB` with this Map-backed stub (D-042).
 *
 * It must be built inside `vi.hoisted`, because `vi.mock('idb', …)` is hoisted
 * above the file's imports and needs the fake to exist by the time its factory
 * runs. A static `import` would be hoisted with it and throw "cannot access
 * before initialization", so reach for this module with a dynamic `import()`:
 *
 * ```ts
 * const { fakeDB, tables } = await vi.hoisted(async () => {
 *   const { createFakeIdb } = await import('@/test/factories/idb');
 *   return createFakeIdb();
 * });
 *
 * vi.mock('idb', () => ({ openDB: vi.fn(async () => fakeDB) }));
 * ```
 */

/** One named table: a plain `Map` keyed by the serialized compound key. */
type Table = Map<string, unknown>;

/** Shape every suite's `openDB` mock resolves to. */
export interface FakeIdb {
  get: (name: string, key: unknown) => Promise<unknown>;
  put: (name: string, value: unknown, key?: unknown) => Promise<unknown>;
  delete: (name: string, key: unknown) => Promise<void>;
  getAllFromIndex: (name: string, index: string, origin: string) => Promise<unknown[]>;
  getAllKeysFromIndex: (name: string, index: string, origin: string) => Promise<unknown[]>;
  transaction: (name: string) => {
    store: { put: (value: unknown) => Promise<void>; delete: (key: unknown) => Promise<void> };
    done: Promise<void>;
  };
}

/** Options controlling how much of the real `idb` surface the fake honors. */
export interface CreateFakeIdbOptions {
  /**
   * Compute the primary key `put` persists a row under, mirroring the real
   * store's `keyPath`. Without it `put` is a no-op, which is what the read-only
   * hook suites want; pass it to get real persistence.
   */
  primaryKeyOf?: (name: string, value: unknown) => unknown;
}

const keyOf = (key: unknown): string => (Array.isArray(key) ? key.join('::') : String(key));

/**
 * Build a fresh Map-backed fake of the `idb` database plus the `tables` map
 * backing it.
 *
 * @param options - See {@link CreateFakeIdbOptions}.
 * @returns `{ fakeDB, tables, control }` — `fakeDB` is what `openDB` should
 *   resolve to; `tables` is keyed by store name for direct seeding/inspection;
 *   `control.failAll`, when set `true`, makes every method reject as a real
 *   IndexedDB failure would (used to pin the swallow-and-degrade paths).
 */
export function createFakeIdb(options: CreateFakeIdbOptions = {}): {
  fakeDB: FakeIdb;
  tables: Map<string, Table>;
  control: { failAll: boolean };
} {
  const tables = new Map<string, Table>();
  const control = { failAll: false };

  const table = (name: string): Table => {
    if (!tables.has(name)) tables.set(name, new Map());
    return tables.get(name) as Table;
  };
  const guard = (): void => {
    if (control.failAll) throw new Error('IndexedDB unavailable');
  };
  const persist = (name: string, value: unknown): void => {
    const key = options.primaryKeyOf ? options.primaryKeyOf(name, value) : undefined;
    if (key !== undefined) table(name).set(keyOf(key), value);
  };

  const fakeDB: FakeIdb = {
    get: async (name, key) => {
      guard();
      return table(name).get(keyOf(key));
    },
    put: async (name, value) => {
      guard();
      persist(name, value);
    },
    delete: async (name, key) => {
      guard();
      table(name).delete(keyOf(key));
    },
    getAllFromIndex: async (name, _index, origin) => {
      guard();
      return [...table(name).values()].filter((v) => (v as { origin: string }).origin === origin);
    },
    getAllKeysFromIndex: async (name, _index, origin) => {
      guard();
      const primaryKeyOf = options.primaryKeyOf;
      if (!primaryKeyOf) return [];
      return [...table(name).values()]
        .filter((v) => (v as { origin: string }).origin === origin)
        .map((v) => primaryKeyOf(name, v));
    },
    transaction: (name) => {
      guard();
      return {
        store: {
          put: async (value: unknown) => {
            guard();
            persist(name, value);
          },
          delete: async (key: unknown) => {
            guard();
            table(name).delete(keyOf(key));
          },
        },
        done: Promise.resolve(),
      };
    },
  };

  return { fakeDB, tables, control };
}

/**
 * Unit tests for the Ask question history.
 *
 * The stored blob is untrusted and plaintext: a bad row costs the reader that
 * row, never the tray, and nothing beyond the fields a question needs survives a
 * round trip. Every org's questions stay with that org.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  askHistoryStore,
  applyAsked,
  normalizeHistoryFile,
  pruneHistory,
  ASK_HISTORY_STORAGE_KEY,
  HISTORY_LIMIT,
  HISTORY_TTL_MS,
  type AskHistoryEntry,
} from './historyStore';
import { deptEng, engineering, joe, jon } from '../../test/factories/ask';

const ORG_A = 'https://a.example.okta.com';
const ORG_B = 'https://b.example.okta.com';
const NOW = 1_800_000_000_000;

const storage = chrome.storage.local as unknown as {
  get: ReturnType<typeof vi.fn>;
  set: ReturnType<typeof vi.fn>;
};

let store: Record<string, unknown> = {};

beforeEach(() => {
  vi.clearAllMocks();
  store = {};
  storage.get.mockImplementation(async (key: string) =>
    key in store ? { [key]: store[key] } : {},
  );
  storage.set.mockImplementation(async (items: Record<string, unknown>) => {
    Object.assign(store, items);
  });
});

const entry = (over: Partial<AskHistoryEntry> = {}): AskHistoryEntry => ({
  verb: 'compare',
  slots: { u1: joe, u2: jon },
  askedAt: NOW,
  ...over,
});

describe('normalizeHistoryFile', () => {
  it.each([undefined, null, 42, 'nonsense', {}, { version: 2, origins: {} }])(
    'returns an empty file for %p rather than throwing',
    (raw) => {
      expect(normalizeHistoryFile(raw)).toEqual({ version: 1, origins: {} });
    },
  );

  it('drops a question with an unknown verb, a slot of the wrong kind, or an unknown slot', () => {
    const file = normalizeHistoryFile({
      version: 1,
      origins: {
        [ORG_A]: [
          entry(),
          { ...entry(), verb: 'delete' },
          { ...entry(), slots: { u1: engineering } },
          { ...entry(), slots: { owner: joe } },
          { ...entry(), askedAt: 'yesterday' },
        ],
      },
    });
    expect(file.origins[ORG_A]).toEqual([entry()]);
  });

  it('keeps only the fields a question needs', () => {
    const file = normalizeHistoryFile({
      version: 1,
      origins: {
        [ORG_A]: [
          {
            verb: 'find',
            slots: { pred: { ...deptEng, email: 'joe.park@example.com' } },
            askedAt: NOW,
          },
        ],
      },
    });
    expect(file.origins[ORG_A]).toEqual([{ verb: 'find', slots: { pred: deptEng }, askedAt: NOW }]);
  });

  it('drops a remembered id that is not an Okta id of its slot’s kind', () => {
    const tampered = (id: string) => ({ ...entry(), slots: { u1: { ...joe, id } } });
    const file = normalizeHistoryFile({
      version: 1,
      origins: {
        [ORG_A]: [
          entry(),
          tampered('../../groups'),
          tampered(`${joe.id}/lifecycle/deactivate`),
          tampered(` ${joe.id}`),
          tampered(engineering.id),
        ],
      },
    });
    expect(file.origins[ORG_A]).toEqual([entry()]);
  });

  it('drops a remembered name or predicate longer than any we write', () => {
    const long = 'x'.repeat(513);
    const file = normalizeHistoryFile({
      version: 1,
      origins: {
        [ORG_A]: [
          { ...entry(), slots: { u1: { ...joe, name: long } } },
          { verb: 'find', slots: { pred: { ...deptEng, value: long } }, askedAt: NOW },
          { verb: 'find', slots: { pred: { ...deptEng, attr: long } }, askedAt: NOW },
        ],
      },
    });
    expect(file.origins[ORG_A]).toEqual([]);
  });

  it('drops a remembered predicate no reader could have entered', () => {
    const stored = (pred: Record<string, unknown>) => ({
      verb: 'find',
      slots: { pred },
      askedAt: NOW,
    });
    const file = normalizeHistoryFile({
      version: 1,
      origins: {
        [ORG_A]: [
          stored({ ...deptEng, attr: 'department") or (status' }),
          stored({ ...deptEng, value: 'Engineering\u0000' }),
          stored({ ...deptEng, value: '' }),
        ],
      },
    });
    expect(file.origins[ORG_A]).toEqual([]);
  });

  it('caps an over-long stored list rather than trusting it', () => {
    const many = Array.from({ length: 30 }, (_, i) => entry({ askedAt: NOW - i }));
    expect(
      normalizeHistoryFile({ version: 1, origins: { [ORG_A]: many } }).origins[ORG_A],
    ).toHaveLength(HISTORY_LIMIT);
  });
});

describe('applyAsked / pruneHistory', () => {
  it('moves a question asked again to the top instead of listing it twice', () => {
    const older = entry({ askedAt: NOW - 10 });
    const other = entry({ verb: 'compose', slots: { grp: engineering }, askedAt: NOW - 5 });
    // The same question with a renamed entity is still the same question.
    const again = entry({ slots: { u1: { ...joe, name: 'Joseph Park' }, u2: jon } });
    expect(applyAsked([other, older], again)).toEqual([again, other]);
  });

  it(`keeps at most ${HISTORY_LIMIT}`, () => {
    const list = Array.from({ length: HISTORY_LIMIT }, (_, i) =>
      entry({ verb: 'find', slots: { pred: { ...deptEng, value: `v${i}` } } }),
    );
    expect(applyAsked(list, entry())).toHaveLength(HISTORY_LIMIT);
  });

  it('expires a question not asked inside the window, and returns the same list when none did', () => {
    const list = [
      entry({ askedAt: NOW - HISTORY_TTL_MS }),
      entry({ verb: 'compose', slots: { grp: engineering } }),
    ];
    expect(pruneHistory(list, NOW)).toEqual([list[1]]);
    const fresh = [entry()];
    expect(pruneHistory(fresh, NOW)).toBe(fresh);
  });
});

describe('the store', () => {
  it('reads and writes nothing without an origin', async () => {
    expect(await askHistoryStore.read(null)).toEqual([]);
    await askHistoryStore.record(undefined, { verb: 'compare', slots: { u1: joe } }, NOW);
    expect(storage.set).not.toHaveBeenCalled();
  });

  it('keeps two orgs apart', async () => {
    await askHistoryStore.record(ORG_A, { verb: 'compare', slots: { u1: joe } }, NOW);
    expect(await askHistoryStore.read(ORG_B, NOW)).toEqual([]);
    expect(await askHistoryStore.read(ORG_A, NOW)).toEqual([
      { verb: 'compare', slots: { u1: joe }, askedAt: NOW },
    ]);
  });

  it('persists the expiry it applies on read', async () => {
    await askHistoryStore.record(ORG_A, { verb: 'compare', slots: { u1: joe } }, NOW);
    expect(await askHistoryStore.read(ORG_A, NOW + HISTORY_TTL_MS)).toEqual([]);
    const file = store[ASK_HISTORY_STORAGE_KEY] as { origins: Record<string, AskHistoryEntry[]> };
    expect(file.origins[ORG_A]).toEqual([]);
  });

  it('clears one org without touching the other', async () => {
    await askHistoryStore.record(ORG_A, { verb: 'compare', slots: { u1: joe } }, NOW);
    await askHistoryStore.record(ORG_B, { verb: 'compare', slots: { u1: jon } }, NOW);
    await askHistoryStore.clearOrigin(ORG_A);
    expect(await askHistoryStore.read(ORG_A, NOW)).toEqual([]);
    expect(await askHistoryStore.read(ORG_B, NOW)).toHaveLength(1);
  });

  it('degrades to an empty list when the read throws', async () => {
    storage.get.mockRejectedValueOnce(new Error('quota'));
    expect(await askHistoryStore.read(ORG_A, NOW)).toEqual([]);
  });
});

/**
 * `greetingStore` against the chrome fake in `src/test/setup.ts`.
 *
 * The store is one boolean under one key. What is pinned: a read reports the
 * flag only when it is literally `true`, a failed read counts as not played, and
 * mark/reset write and remove that one key and nothing else.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  GREETING_PLAYED_STORAGE_KEY,
  markGreetingPlayed,
  readGreetingPlayed,
  resetGreetingPlayed,
} from './greetingStore';

const storageGet = () => chrome.storage.local.get as ReturnType<typeof vi.fn>;
const storageSet = () => chrome.storage.local.set as ReturnType<typeof vi.fn>;
const storageRemove = () => chrome.storage.local.remove as ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('readGreetingPlayed', () => {
  it('reports played when the flag is stored as true', async () => {
    storageGet().mockResolvedValue({ [GREETING_PLAYED_STORAGE_KEY]: true });

    await expect(readGreetingPlayed()).resolves.toBe(true);
    expect(storageGet()).toHaveBeenCalledWith(GREETING_PLAYED_STORAGE_KEY);
  });

  it('reports not played when the key is absent', async () => {
    storageGet().mockResolvedValue({});

    await expect(readGreetingPlayed()).resolves.toBe(false);
  });

  it('reports not played for any stored value other than true', async () => {
    storageGet().mockResolvedValue({ [GREETING_PLAYED_STORAGE_KEY]: 'true' });

    await expect(readGreetingPlayed()).resolves.toBe(false);
  });

  it('counts a failed read as not played', async () => {
    storageGet().mockRejectedValue(new Error('storage unavailable'));

    await expect(readGreetingPlayed()).resolves.toBe(false);
  });
});

describe('markGreetingPlayed', () => {
  it('writes the flag as true under its one key', async () => {
    storageSet().mockResolvedValue(undefined);

    await markGreetingPlayed();

    expect(storageSet()).toHaveBeenCalledTimes(1);
    expect(storageSet()).toHaveBeenCalledWith({ [GREETING_PLAYED_STORAGE_KEY]: true });
  });

  it('swallows a failed write', async () => {
    storageSet().mockRejectedValue(new Error('storage unavailable'));

    await expect(markGreetingPlayed()).resolves.toBeUndefined();
  });
});

describe('resetGreetingPlayed', () => {
  it('removes the key rather than writing false', async () => {
    storageRemove().mockResolvedValue(undefined);

    await resetGreetingPlayed();

    expect(storageRemove()).toHaveBeenCalledWith(GREETING_PLAYED_STORAGE_KEY);
    expect(storageSet()).not.toHaveBeenCalled();
  });

  it('swallows a failed remove', async () => {
    storageRemove().mockRejectedValue(new Error('storage unavailable'));

    await expect(resetGreetingPlayed()).resolves.toBeUndefined();
  });
});

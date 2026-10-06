/**
 * Tests for the first-run gate behind the concierge: nothing is decided until
 * both flags are read, the greeting retires when it has played, the invitation
 * only when the reader answers it, and Replay brings both back.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { GREETING_PLAYED_STORAGE_KEY } from '../../shared/storage/greetingStore';
import { WELCOME_SEEN_STORAGE_KEY } from '../../shared/storage/welcomeStore';

vi.mock('../../shared/guide', () => ({ openGuide: vi.fn(async () => {}) }));
const logError = vi.hoisted(() => vi.fn());
vi.mock('../../shared/utils/logger', () => ({
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: logError }),
}));
const { openGuide } = await import('../../shared/guide');
const { useFirstRun } = await import('./useFirstRun');

const get = () => chrome.storage.local.get as ReturnType<typeof vi.fn>;
const set = () => chrome.storage.local.set as ReturnType<typeof vi.fn>;
const remove = () => chrome.storage.local.remove as ReturnType<typeof vi.fn>;

const stored = (values: Record<string, unknown>) =>
  get().mockImplementation(async (key: string) => (key in values ? { [key]: values[key] } : {}));

beforeEach(() => {
  vi.clearAllMocks();
  set().mockResolvedValue(undefined);
  remove().mockResolvedValue(undefined);
});

describe('useFirstRun', () => {
  it('decides nothing until both flags are read', async () => {
    let release: () => void = () => {};
    get().mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({});
        }),
    );
    const { result } = renderHook(() => useFirstRun());
    expect(result.current).toMatchObject({ greeting: 'unknown', invite: 'unknown' });
    await act(async () => release());
  });

  it('plays the greeting and offers the invitation to a new reader', async () => {
    stored({});
    const { result } = renderHook(() => useFirstRun());
    await waitFor(() => expect(result.current).toMatchObject({ greeting: 'play', invite: 'open' }));
  });

  it('keeps an earlier dismissal of the welcome as an answered invitation', async () => {
    stored({ [WELCOME_SEEN_STORAGE_KEY]: true, [GREETING_PLAYED_STORAGE_KEY]: true });
    const { result } = renderHook(() => useFirstRun());
    await waitFor(() =>
      expect(result.current).toMatchObject({ greeting: 'played', invite: 'answered' }),
    );
  });

  it('retires each only by its own verb', async () => {
    stored({});
    const { result } = renderHook(() => useFirstRun());
    await waitFor(() => expect(result.current.greeting).toBe('play'));

    act(() => result.current.markPlayed());
    expect(result.current).toMatchObject({ greeting: 'played', invite: 'open' });
    expect(set()).toHaveBeenCalledWith({ [GREETING_PLAYED_STORAGE_KEY]: true });

    act(() => result.current.openGuide());
    expect(result.current.invite).toBe('answered');
    expect(set()).toHaveBeenCalledWith({ [WELCOME_SEEN_STORAGE_KEY]: true });
    expect(openGuide).toHaveBeenCalledWith('welcome');
  });

  it('opens the guide from Home without answering the invitation, and logs a tab that will not open', async () => {
    stored({});
    const { result } = renderHook(() => useFirstRun());
    await waitFor(() => expect(result.current.invite).toBe('open'));
    const refused = new Error('tabs.create refused');
    vi.mocked(openGuide).mockRejectedValueOnce(refused);

    await act(async () => result.current.browseGuide());

    expect(openGuide).toHaveBeenCalledWith('welcome');
    // D-187: a fixed string only; the rejection never reaches the logger.
    expect(logError).toHaveBeenCalledWith('Failed to open the guide');
    for (const call of logError.mock.calls) {
      for (const arg of call) expect(arg).not.toBeInstanceOf(Error);
    }
    expect(result.current.invite).toBe('open');
    expect(set()).not.toHaveBeenCalledWith({ [WELCOME_SEEN_STORAGE_KEY]: true });
  });

  it('brings both back on Replay', async () => {
    stored({ [WELCOME_SEEN_STORAGE_KEY]: true, [GREETING_PLAYED_STORAGE_KEY]: true });
    const { result } = renderHook(() => useFirstRun());
    await waitFor(() => expect(result.current.greeting).toBe('played'));

    act(() => result.current.replay());
    expect(result.current).toMatchObject({ greeting: 'play', invite: 'open' });
    expect(remove()).toHaveBeenCalledWith(GREETING_PLAYED_STORAGE_KEY);
    expect(remove()).toHaveBeenCalledWith(WELCOME_SEEN_STORAGE_KEY);
  });

  it('keeps a Replay made before the flags were read', async () => {
    const releases: Array<() => void> = [];
    get().mockImplementation(
      (key: string) =>
        new Promise((resolve) => {
          releases.push(() => resolve({ [key]: true }));
        }),
    );
    const { result } = renderHook(() => useFirstRun());

    act(() => result.current.replay());
    await act(async () => releases.forEach((release) => release()));

    expect(result.current).toMatchObject({ greeting: 'play', invite: 'open' });
  });
});

/**
 * Unit tests for the level gate on the lazy debug surface: in a production
 * build a `debugLazy` thunk is never run, so a hot path pays nothing for its
 * debug arguments.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

/** Load a fresh copy of the logger with `import.meta.env.DEV` set to `dev`. */
async function loadLogger(dev: boolean) {
  vi.resetModules();
  vi.stubEnv('DEV', dev);
  return import('./logger');
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetModules();
});

describe('createLogger — debug gating', () => {
  it('never runs a debugLazy thunk in a production build', async () => {
    const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});
    const { createLogger } = await loadLogger(false);
    const log = createLogger('Test');
    const thunk = vi.fn(() => ['built']);

    log.debugLazy(thunk);

    expect(thunk).not.toHaveBeenCalled();
    expect(debugSpy).not.toHaveBeenCalled();
    expect(log.isDebugEnabled()).toBe(false);
  });

  it('runs the thunk and writes its arguments, scoped, in a dev build', async () => {
    const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});
    const { createLogger } = await loadLogger(true);
    const log = createLogger('Test');

    log.debugLazy(() => ['built', { n: 1 }]);

    expect(debugSpy).toHaveBeenCalledExactlyOnceWith('[Test]', 'built', { n: 1 });
    expect(log.isDebugEnabled()).toBe(true);
  });
});

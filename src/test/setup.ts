/**
 * @module test/setup
 * @description Global Vitest setup: the Testing Library matchers, per-test cleanup, and a
 * stubbed `chrome` API and `fetch`.
 *
 * @remarks
 * - Runs before each test file. After every test it resets the module-level entity and
 *   current-user caches, so cached data never suppresses a fetch in the next test.
 *
 * @see docs/testing.md
 */
import '@testing-library/jest-dom';
import { afterEach, vi } from 'vitest';
import { cleanup, configure } from '@testing-library/react';
import { resetEntityCache } from '../sidepanel/cache/entityCache';
import { resetCurrentUserCache } from '../sidepanel/hooks/useOktaApi/currentUserCache';

// `StableWidth` reserves a slot by rendering its widest state invisibly in the same
// grid cell. That twin is `aria-hidden`, so no reader meets it, but a text query
// would match it and make every reserved label ambiguous. The subtree is named
// explicitly: `ignore` filters nodes that *match* the selector, so a reserved chip's
// inner spans would otherwise still be found.
configure({ defaultIgnore: 'script, style, [data-reserve-width], [data-reserve-width] *' });

// Cleanup after each test
afterEach(() => {
  cleanup();
  // The entity cache is a module-level singleton; reset it so cached data from
  // one test never suppresses a fetch (or a loading state) asserted by the next.
  resetEntityCache();
  // Same for the per-tab current-user TTL cache: a cached admin identity must never
  // suppress a /users/me fetch (and shift a mockResolvedValueOnce sequence) later.
  resetCurrentUserCache();
});

// Mock Chrome APIs
globalThis.chrome = {
  runtime: {
    sendMessage: vi.fn(),
    onMessage: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
    getURL: vi.fn((path) => `chrome-extension://mock-id/${path}`),
  },
  tabs: {
    query: vi.fn(),
    onActivated: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
    onUpdated: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
  },
  storage: {
    local: {
      get: vi.fn(),
      set: vi.fn(),
      remove: vi.fn(),
    },
    sync: {
      get: vi.fn(),
      set: vi.fn(),
      remove: vi.fn(),
    },
    session: {
      get: vi.fn(),
      set: vi.fn(),
      remove: vi.fn(),
    },
    // `workingSetStore.subscribe` and `AuditLogViewer` both register here; a spy is
    // enough, and a missing member would make them throw on mount.
    onChanged: {
      addListener: vi.fn(),
      removeListener: vi.fn(),
    },
  },
} as any;

// Mock fetch globally
globalThis.fetch = vi.fn();

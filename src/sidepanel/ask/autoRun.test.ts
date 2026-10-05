/**
 * Tests for the auto-run gate: one entity's lists run at once; an org-sized walk
 * or a quote over the request ceiling waits for Run.
 */
import { describe, expect, it } from 'vitest';
import { AUTO_RUN_MAX_REQUESTS, runsItself } from './autoRun';

describe('runsItself', () => {
  it('runs a question that spends nothing', () => {
    expect(runsItself({ requests: 0, writes: 0 })).toBe(true);
  });

  it('runs a question that walks one entity’s lists', () => {
    expect(
      runsItself({
        requests: 2,
        walks: [
          { kind: 'user-membership', count: 2 },
          { kind: 'app-assignment', count: 2 },
          { kind: 'group-rule', count: 1 },
          { kind: 'app-group-assignment', count: 1 },
        ],
        writes: 0,
      }),
    ).toBe(true);
  });

  it('waits for Run on a group roster of unknown size', () => {
    expect(runsItself({ requests: 0, walks: [{ kind: 'membership', count: 1 }], writes: 0 })).toBe(
      false,
    );
  });

  it('waits for Run on a user search', () => {
    expect(runsItself({ requests: 1, walks: [{ kind: 'user-search', count: 1 }], writes: 0 })).toBe(
      false,
    );
  });

  it('runs at the request ceiling and waits above it', () => {
    expect(runsItself({ requests: AUTO_RUN_MAX_REQUESTS, writes: 0 })).toBe(true);
    expect(runsItself({ requests: AUTO_RUN_MAX_REQUESTS + 1, writes: 0 })).toBe(false);
  });
});

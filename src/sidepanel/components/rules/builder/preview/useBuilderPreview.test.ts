/**
 * useBuilderPreview: which answer is on screen, and a held group scope
 * re-decided on each settled edit with no request — or, for a projection
 * missing an attribute the edit reads, a re-read asked for. The two I/O hooks
 * are replaced at their module boundary by controllable fakes; the scope's
 * `evaluate` stays the real evaluator and projection check over fake users.
 * Fakes only (`00uFAKE…`, `example.com`).
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type jsep from 'jsep';
import type { OktaUser } from '../../../../../shared/types';
import { evaluatePopulation } from '../../../../../shared/rules/builder/preview/evaluatePopulation';
import {
  missingReads,
  projectionFor,
} from '../../../../../shared/rules/builder/preview/scopeProjection';
import { stepDown } from '../../../../../shared/rules/builder/preview/stepDown';
import type {
  RulePreview,
  RulePreviewResult,
  RulePreviewState,
} from '../../../../hooks/useRulePreview';
import type {
  GroupScopeState,
  HeldScope,
  UseGroupScopedPreviewResult,
} from '../../../../hooks/useGroupScopedPreview';
import { RESCAN_DEBOUNCE_MS, useBuilderPreview } from './useBuilderPreview';

const QUOTE = { requests: 0, walks: [{ kind: 'user-search' as const, count: 1 }], writes: 0 };
const SCOPE_QUOTE = { requests: 0, walks: [{ kind: 'membership' as const, count: 1 }], writes: 0 };
const SALES_GROUP = { id: '00gFAKE0000000000003', name: 'Sales' };

const preview = {
  state: { status: 'armed', quote: QUOTE, source: 'search' } as RulePreviewState,
  run: vi.fn(),
  cancel: vi.fn(),
};
const scope = {
  state: { phase: 'unpicked' } as GroupScopeState,
  pick: vi.fn(),
  walk: vi.fn(),
  cancel: vi.fn(),
  clear: vi.fn(),
};

/** A held scope over `users`, whole or projected to what `reads` names. */
function holdScope(users: OktaUser[], stop: HeldScope['stop'], reads?: string[]): void {
  const held: HeldScope = {
    group: SALES_GROUP,
    memberCount: users.length,
    mode: reads ? 'projected' : 'full',
    kept: reads ? projectionFor(new Set(reads)) : null,
    users,
    stop,
  };
  scope.state = { phase: 'held', held, quote: SCOPE_QUOTE };
}

vi.mock('../../../../hooks/useRulePreview', () => ({
  useRulePreview: (): RulePreview => ({
    state: preview.state,
    quote: preview.state.status === 'armed' ? preview.state.quote : null,
    run: preview.run,
    cancel: preview.cancel,
  }),
}));

vi.mock('../../../../hooks/useGroupScopedPreview', () => ({
  useGroupScopedPreview: (): UseGroupScopedPreviewResult => ({
    state: scope.state,
    pick: scope.pick,
    walk: scope.walk,
    cancel: scope.cancel,
    clear: scope.clear,
    rosters: new Map(),
    quoteFor: () => SCOPE_QUOTE,
    evaluate: (ast: jsep.Expression) => {
      if (scope.state.phase !== 'held') return null;
      const { held } = scope.state;
      const missing = missingReads(ast, held.kept);
      if (missing.length > 0) return { kind: 'stale-attributes', missing, held };
      return { kind: 'rows', rows: evaluatePopulation(ast, held.users), held };
    },
  }),
}));

vi.mock('../../../../hooks/useOktaApi', () => {
  const api = { makeApiRequest: vi.fn(), runOperation: vi.fn(), checkCancelled: vi.fn() };
  return { useOktaApi: () => api };
});

function user(n: number, department: string): OktaUser {
  return {
    id: `00uFAKE${String(n).padStart(13, '0')}`,
    status: 'ACTIVE',
    profile: {
      login: `user${n}@example.com`,
      email: `user${n}@example.com`,
      firstName: 'Fake',
      lastName: `User${n}`,
      department,
    },
  };
}

/** A finished search preview over `candidates`, every one decided a non-match. */
function previewResult(candidates: OktaUser[]): RulePreviewResult {
  return {
    source: 'search',
    complete: true,
    exclusionsComplete: true,
    groupNamesOverCap: false,
    stepDown: stepDown({
      rows: [],
      complete: true,
      statusScope: { status: 'pending' },
      excludedUserIds: new Set(),
      defaultUserTypeId: null,
    }),
    targets: [],
    changed: { sample: [], total: { state: 'known', n: 0 } },
    sampleUsers: new Map(),
    candidates,
  };
}

const ENG = 'user.department == "Engineering"';
const SALES = 'user.department == "Sales"';

const render = (source: string) =>
  renderHook(
    (props: { source: string }) =>
      useBuilderPreview({ source: props.source, rule: null, isActive: true, targetTabId: 1 }),
    { initialProps: { source } },
  );

beforeEach(() => {
  vi.useFakeTimers();
  preview.state = { status: 'armed', quote: QUOTE, source: 'search' };
  scope.state = { phase: 'unpicked' };
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useBuilderPreview', () => {
  it('offers Preview with its quote when armed', () => {
    const { result } = render(ENG);
    expect(result.current.view).toEqual({ kind: 'armed', quote: QUOTE });
  });

  it('offers the group picker when no search can bound the condition', () => {
    preview.state = { status: 'needs-scan', reason: 'negation', canScan: true };
    const { result } = render(ENG);
    expect(result.current.view).toEqual({
      kind: 'needs-scope',
      reason: 'negation',
      scope: { phase: 'unpicked' },
    });
  });

  it('shows a running walk with the group and its count, and routes Cancel to the walk', () => {
    scope.state = { phase: 'walking', group: SALES_GROUP, memberCount: 1240, read: 400 };
    const { result } = render(ENG);
    expect(result.current.view).toEqual({
      kind: 'running',
      progress: { kind: 'scope', groupName: 'Sales', read: 400, memberCount: 1240 },
    });
    act(() => result.current.cancel());
    expect(scope.cancel).toHaveBeenCalled();
    expect(preview.cancel).not.toHaveBeenCalled();
  });

  it('re-decides a held scope after an edit settles, marking it stale until then', () => {
    holdScope([user(1, 'Engineering'), user(2, 'Engineering'), user(3, 'Sales')], 'finished');
    const { result, rerender } = render(ENG);
    const first = result.current.view;
    expect(first).toMatchObject({ kind: 'done', stale: false, expression: ENG });
    if (first.kind !== 'done') throw new Error('not done');
    expect(first.outcome.stepDown.matches).toEqual({ state: 'known', n: 2 });
    expect(first.outcome.coverage.scope?.group).toEqual(SALES_GROUP);

    rerender({ source: SALES });
    expect(result.current.view).toMatchObject({ kind: 'done', stale: true, expression: ENG });

    act(() => vi.advanceTimersByTime(RESCAN_DEBOUNCE_MS));
    const settled = result.current.view;
    if (settled.kind !== 'done') throw new Error('not done');
    expect(settled).toMatchObject({ stale: false, expression: SALES });
    expect(settled.outcome.stepDown.matches).toEqual({ state: 'known', n: 1 });
  });

  it('asks for a re-read when an edit reads an attribute the projection dropped', () => {
    holdScope([user(1, 'Engineering')], 'finished', ['department']);
    const { result, rerender } = render(ENG);
    expect(result.current.view.kind).toBe('done');
    rerender({ source: 'user.title == Director' });
    act(() => vi.advanceTimersByTime(RESCAN_DEBOUNCE_MS));
    expect(result.current.view).toEqual({
      kind: 'stale-attributes',
      group: SALES_GROUP,
      missing: ['title'],
      quote: SCOPE_QUOTE,
    });
    expect(result.current.population).toBeNull();
  });

  it("puts the pressed preview's outcome over a held scope", () => {
    holdScope([user(1, 'Engineering')], 'finished');
    preview.state = { status: 'failed', reason: 'preview-failed' };
    const { result } = render(ENG);
    expect(result.current.view).toEqual({ kind: 'failed', reason: 'preview-failed' });
  });

  it('holds no population until a preview or walk has users', () => {
    expect(render(ENG).result.current.population).toBeNull();
    scope.state = { phase: 'walking', group: SALES_GROUP, memberCount: 1240, read: 200 };
    expect(render(ENG).result.current.population).toBeNull();
  });

  it("offers a held scope's members, named for its group, complete only when the walk finished", () => {
    const users = [user(1, 'Engineering'), user(2, 'engineering')];
    holdScope(users, 'finished');
    expect(render(ENG).result.current.population).toEqual({
      users,
      source: 'group-scope',
      groupName: 'Sales',
      complete: true,
      expression: null,
    });
    holdScope(users, 'capped');
    expect(render(ENG).result.current.population).toMatchObject({ complete: false });
  });

  it('ties a projected scope to the text it can decide', () => {
    holdScope([user(1, 'Engineering')], 'finished', ['department']);
    expect(render(ENG).result.current.population).toMatchObject({ expression: ENG });
  });

  it("offers a finished preview's candidates, tied to the text that read them", () => {
    const candidates = [user(1, 'Engineering'), user(2, 'Sales')];
    preview.state = { status: 'done', result: previewResult(candidates) };
    const { result, rerender } = render(ENG);
    expect(result.current.population).toEqual({
      users: candidates,
      source: 'candidates',
      complete: true,
      expression: ENG,
    });
    // An edit drops the result (useRulePreview), and the population with it.
    preview.state = { status: 'armed', quote: QUOTE, source: 'search' };
    rerender({ source: SALES });
    expect(result.current.population).toBeNull();
  });

  it('cancels any armed preview and walks for the current text', () => {
    const { result } = render(ENG);
    act(() => result.current.walkScope());
    expect(preview.cancel).toHaveBeenCalled();
    expect(scope.walk).toHaveBeenCalledTimes(1);
  });
});

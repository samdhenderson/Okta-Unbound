/**
 * useRuleLint's data-backed findings: none until the preview holds users; once
 * it does, case variants and zero matches appear for the settled text; a
 * finished preview's candidates stop answering the moment the text moves away
 * from what read them; and the Aa fix lands as one edit. Fakes only
 * (`00uFAKE…`, `example.com`).
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HeldPopulation, LintContext } from '../../../../shared/rules/builder/lint';
import type { OktaUser } from '../../../../shared/types';
import { useRuleLint } from './useRuleLint';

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

const USERS = [user(1, 'Engineering'), user(2, 'engineering'), user(3, 'Sales')];
const ENG = 'user.department == "Engineering"';
const OPS = 'user.department == "Ops"';
const SETTLE_MS = 250;

const editor = { selectRange: vi.fn(), edit: vi.fn() };

const render = (source: string, ctx: LintContext) =>
  renderHook(
    (props: { source: string; ctx: LintContext }) => useRuleLint(props.source, props.ctx, editor),
    { initialProps: { source, ctx } },
  );

const codes = (findings: readonly { code: string }[]) => findings.map((f) => f.code);

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useRuleLint — data-backed findings', () => {
  it('appear only once the preview holds users', () => {
    const { result, rerender } = render(ENG, {});
    expect(result.current.findings).toEqual([]);

    const population: HeldPopulation = {
      users: USERS,
      source: 'group-scope',
      groupName: 'Fake Group',
      complete: true,
      expression: null,
    };
    rerender({ source: ENG, ctx: { population } });
    expect(codes(result.current.findings)).toEqual(['case-variants']);
  });

  it('answer each settled text from a held group with whole profiles', () => {
    const ctx: LintContext = {
      population: {
        users: USERS,
        source: 'group-scope',
        groupName: 'Fake Group',
        complete: true,
        expression: null,
      },
    };
    const { result, rerender } = render(ENG, ctx);
    rerender({ source: OPS, ctx });
    act(() => vi.advanceTimersByTime(SETTLE_MS));
    expect(codes(result.current.findings)).toEqual(['zero-matches']);
  });

  it("drop a preview's candidates once the text moves from what read them", () => {
    const ctx: LintContext = {
      population: { users: USERS, source: 'candidates', complete: true, expression: ENG },
    };
    const { result, rerender } = render(ENG, ctx);
    expect(codes(result.current.findings)).toEqual(['case-variants']);
    rerender({ source: OPS, ctx });
    act(() => vi.advanceTimersByTime(SETTLE_MS));
    expect(result.current.findings).toEqual([]);
  });

  it('apply the Aa fix as one edit', () => {
    const { result } = render(ENG, {
      population: {
        users: USERS,
        source: 'group-scope',
        groupName: 'Fake Group',
        complete: true,
        expression: null,
      },
    });
    act(() => result.current.applyFix(result.current.findings[0]));
    expect(editor.edit).toHaveBeenCalledWith(
      'String.toLowerCase(user.department) == "engineering"',
      expect.any(Number),
    );
  });
});

# Testing

Unfamiliar word? See the [glossary](./README.md#glossary).

Stack: **Vitest 4** + **@testing-library/react**, jsdom environment
(`src/test/setup.ts`; jsdom simulates a browser inside Node, with no layout). Coverage runs through v8 with thresholds of lines 75%,
statements 75%, functions 70% and branches 65%, enforced in CI (the automated checks that run on every pull request).
`vitest.config.ts` is the single source of truth for those numbers. This is the one
place prose spells them out, and no other doc, comment, badge or agent file may restate
them.

There are two projects. `unit` (jsdom, browser-free) runs with `npm run test:run`, and
`storybook` (headless Chromium, meaning no visible window; every story, a Storybook example of one component in one state, is a render test) runs with
`npm run test:storybook`. Only `unit` feeds the coverage gate (the check that fails when coverage falls below those thresholds).

## What to test where

- **Pure logic and utils** get unit tests (the rule engine `ruleEvaluator`, `mfaUtils`,
  `auditStore`, `memberAnalytics`). Every new util meets this bar.
- **Hooks** (React functions that hold a component's logic) are tested directly with
  `renderHook`. A hook extracted from a god component (one that grew to do everything)
  gets a test.
- **Components** get RTL (React Testing Library, which drives components the way a user does) tests when they have real behavior: interactions, conditional
  states, error paths. Query by role and assert what the user sees. A component whose
  whole contract is "renders these props" gets a story instead, never both.

### What a story asserts

A story without a `play` function (code in the story that interacts with the component and asserts) asserts two things: it renders without throwing, and
it is axe-clean (axe is an automated accessibility checker). It does not check that the right text appeared, that a callback fired,
or that a derived value is correct. Only a `play` function does, and most story files
have one, so read the story you are leaning on.

"There's already a story" is not on its own a reason to delete a test. Even a story with
a `play` function usually covers different ground: `AuthPoliciesTab`'s play expands a
policy, while its test also pins re-expansion caching and the deferral that keeps a
hidden tab from fetching. Collapsing duplicate coverage requires the story to assert the
same behavior, and the PR note says so after reading its `play`. Do not write a
render-only test for a component that already has a story.

## Mocking the network at the facade

The side panel never calls `fetch`: every Okta request goes side panel, background
scheduler, content script, and the content script holds the only `fetch` in the codebase.
There is nothing for MSW to intercept, so MSW is not used. Mock at the layer under test:

- **Component and hook tests** mock the `useOktaApi` facade, the one front the panel calls Okta through (or the specific operations
  module), returning resolved or rejected `ApiResponse` shapes.
- **`useOktaApi/*` operation tests** pass a fake `CoreApi` whose `makeApiRequest` is a
  `vi.fn()`. `makeFakeCore` in `src/test/factories/` builds it; pass per-suite defaults
  through its `overrides` rather than changing the factory.
- **Scheduler and content-script tests** use `globalThis.fetch`, already a `vi.fn()` from
  `src/test/setup.ts`. Set its resolved value per case.
- **Stories** mock the facade through `.storybook/mocks/useOktaApi.mock.ts`
  ([component-explorer.md](./component-explorer.md)).

`src/test/mocks/fixtures.ts` exports the `mockUsers` / `mockGroup` fixtures that stories
and tests share. Fixtures (canned test data) or factories (functions that build it) used by three or more files live in `src/test/`.

## Conventions

- Co-locate `Foo.test.ts(x)` next to `Foo`.
- Test behavior, not implementation: query by role or text, and avoid snapshotting (saving a render's output to compare later) large
  trees.
- For a refactor, write the test against current behavior first (it should pass), then
  refactor and keep it green ([state-management.md](./state-management.md)).
- **Never modify or delete an existing test to make it pass.** A red test is a signal to
  investigate. Fix the code, or, if the behavior legitimately changed, update only the
  test's setup, mocks and fixtures. The observable contract (assertions, and the
  existence of a case) may not be quietly weakened to resolve a failure, and rewriting an
  assertion or skipping a case to silence one is banned. If the assertion itself looks
  wrong, flag it in the PR and stop: a human decides. PRs are squash-merged (collapsed into one commit), so a
  weakened assertion cannot be recovered from history.
- **Removing a test is not the same as silencing one.** Four cases are allowed, because
  in each the test's subject moved or vanished:
  1. **Subject deleted.** The module, export or component is gone.
  2. **Duplicate coverage collapsed.** A story already asserts the same observable
     behavior. Keep the test where there is interaction logic, and keep only the story
     for a pure-render component.
  3. **Unit retargeted.** The unit was replaced and the suite moves onto it
     assertion-by-assertion. A dropped case needs its own justification under (1) or (2).
  4. **Implementation-detail assertion removed.** It pins something the "what we don't
     test" list below bans.

  Each needs a PR note naming what was removed and what behavior stays covered. A
  behavior that legitimately changed is still an assertion change: prefer inverting the
  case over deleting it, in its own commit that changes nothing else.

- **What we don't test:** CSS class or inline-style assertions (`toHaveClass`,
  `className).toContain`, `[style*=]`), referential identity (`Object.is` on props,
  callbacks or shared instances, whether two references are the same object), props brokered to mocked children (passed through to a mocked child), static literal
  tables, and a second runner for a pure-render component that already has a story.
  Assert the user-visible consequence instead: a label, a role, an `aria-*` state,
  presence or absence. A tree too heavy to render without mocking its children is a
  signal to decompose the component.

## Running tests locally

**Run single files with `npm run test:file -- <file>`**, never a bare `npx vitest run`.
It stops vitest and every worker after 240 seconds (`TEST_FILE_TIMEOUT` changes the limit)
and exits 124, on macOS, Linux and Windows. `--testTimeout` does not stop a render loop,
because an infinite loop (a component that re-renders endlessly) starves the timer. A hanging file also poisons
unrelated commits, since the husky pre-commit (the Git hook that runs before each commit) runs `vitest related --run --project unit`
(through `lint-staged`).

If a runner survives anyway, reap it on macOS or Linux with
`pkill -9 -f '^[^ ]*node[^ ]* .*vitest'`, and make that `pkill` its own final command.
Never chain it ahead of anything that still needs to run: a bare `-f vitest` pattern also
kills the invoking shell, and everything sequenced after it silently vanishes. The
`^[^ ]*node[^ ]* ` anchor matches only a process whose command line starts with a node
binary, but it matches every vitest runner on the machine, including another agent's. When
writers run in parallel, `pgrep -a -f '^[^ ]*node[^ ]* .*vitest'` first and
`kill -9 <pid>` only the run you started.

CI installs Chromium for the browser project. Locally, point `VITEST_BROWSER_EXECUTABLE`
at an installed Chromium instead of letting Playwright download one, and never skip the
browser project to get a green run.

## Coverage gate

The gate is a ratchet (a floor that stops slipping backward) against regression, not a quality target. It sits a few points
below actual coverage so a real drop trips it while routine work stays green. The
`verify` job in CI runs `npm run test:coverage`. Raising the thresholds is separate work
that must be preceded by writing the tests. Keep new code covered so the gate stays green
Malformed-Okta-payload rejection is covered by the
zod schema tests.

Coverage says nothing about whether code is reachable:

- A fully tested dead module scores 100% and inflates the average, so deleting it makes
  the percentage go down.
- An untested dead module never appears. `vitest.config.ts` sets no `coverage.include`,
  so v8 reports only files a test loads, and a file no test imports is absent from the
  denominator.

The gate cannot see dead code in either direction, and a small coverage drop from a
deletion PR is expected. `npm run knip:production` finds dead code
([development.md](./development.md)).

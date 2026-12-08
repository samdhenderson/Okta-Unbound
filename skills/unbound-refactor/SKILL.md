---
name: unbound-refactor
description: >-
  Restructure code in Unbound for Okta without changing behaviour: decompose an
  oversized component, extract hooks, move helpers to shared utils, or migrate a
  call onto the scheduler path. Covers finding targets from the code rather than a
  list, checking reachability first (deleting beats decomposing), pinning
  behaviour with tests before touching anything, the step order, and carrying
  comments through. Use when asked to refactor, split, decompose, clean up or
  restructure, or when a component nears the 400-line stretch limit. Not for
  changing behaviour (use unbound-bugfix) or for proving something is unused
  before deleting it (use unbound-claim-check).
metadata:
  version: "1.0.0"
---

# Refactoring without changing behaviour

Read `docs/architecture.md` (the pipeline, the `useOktaApi/` module pattern, all
API traffic through the scheduler) and `docs/state-management.md` (hook, context
or local state, and the decomposition recipe) before you start.

## Finding targets

Work from the code, not from a list; lists go stale.

```
git ls-files 'src/**/*.tsx' | grep -vE '\.(test|stories)\.tsx$' | xargs wc -l | sort -rn | head -20
npm run knip:production   # alive only because a test imports it
npm run knip:circular     # import cycles
```

A component over 300 lines is a candidate. `npm run lint:rules` fails one over
500. Before decomposing anything, check it is reachable at all with
`unbound-claim-check`: deleting is cheaper than refactoring.

## Method

1. **Pin behaviour first.** Code with no test gets one before it changes
   (`unbound-test`, "Before a refactor"). The pin must be green on today's code.
2. Extract logic into `use*` hooks, mirroring the `useOktaApi/` module split.
3. Move pure helpers to `src/shared/utils/`. Check the helper doesn't already
   exist before writing it.
4. Split the UI into subcomponents with one concern each, as
   `src/sidepanel/components/members/` does.
5. Run the tests and `npm run type-check` after every step.

One component per PR, in small sequential steps.

## Guardrails

- Public props and observable behaviour stay the same. A pinning test that turns
  red means behaviour changed: fix the code, not the assertion. If the test itself
  is wrong, flag it in the PR and stop.
- When the unit under test is replaced, retarget its suite assertion by assertion
  (`unbound-test`, "Retargeting, done properly"). When a subject is deleted, its
  tests go with it. Either way the PR names what stays covered.
- Migrate any direct side-panel→content call onto the scheduler path.
- No new `any`; validate external data with zod.
- Every module, hook and helper you create or move carries a short `@module`
  header. Carry existing comments through verbatim, including `CHARACTERIZED:`
  notes.

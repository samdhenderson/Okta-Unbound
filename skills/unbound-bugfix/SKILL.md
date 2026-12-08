---
name: unbound-bugfix
description: >-
  Fix a correctness bug in Unbound for Okta: behaviour that is wrong today, such
  as a wiring gap, a swallowed failure or incorrect logic. Covers scoping the fix
  to one done-when, pinning the wrong behaviour in a test first, reusing a correct
  path that already exists, updating a test that encoded the wrong behaviour
  without weakening it, and what the PR must say. Use when asked to fix a bug,
  when a report says something shows the wrong value or silently fails, or when a
  test proves current behaviour is wrong. Not for behaviour-preserving
  restructuring (use unbound-refactor) or for writing tests on their own (use
  unbound-test).
metadata:
  version: "1.0.0"
---

# Fixing a bug

A bug fix changes observable behaviour on purpose, from wrong to right. A
refactor must never change it (`unbound-refactor`). Keep the two in separate PRs.

## Scope

- Write the done-when in one sentence: the wrong behaviour, and what right looks
  like. If you cannot, stop and ask; don't infer it from a title.
- Fix that one bug. When a proper fix needs a second, unrelated area, note it in
  the PR and leave it for its own change.
- Read `docs/architecture.md` when the fix touches the message-passing pipeline,
  and `docs/scheduler.md` when it touches throttling, rate limits or 401s. Match the
  pattern already in the area.

## Method

1. **Pin the wrong behaviour.** Write a test that asserts today's wrong output and
   passes against today's code. It documents the bug.
2. **Make the smallest change that meets the done-when.** First check whether a
   correct implementation already lives one call away and just isn't wired
   through; reuse it before writing new logic.
3. **Flip the pin** to the correct value. Prove it isn't vacuous with
   `unbound-test`'s back-out-the-fix procedure: red without the fix, green with it.
4. Run `npm run type-check` and the touched test files under the timeout wrapper.

## Tests that encoded the bug

An existing test that asserted the wrong behaviour your fix corrects gets updated
to the correct expectation, and the PR says so explicitly. That is not weakening a
test. Weakening is changing an assertion to silence a failure the fix did not
intend.

## The answer must be assertable

A fix that can only render "probably", "likely" or a `?`-suffixed label restates
the defect (`docs/claims.md`). Refine it until the panel can state the answer, or
make it withhold and say why.

## Security-sensitive fixes

When the bug touches auth, the session, messaging, logging or the audit trail, run
the diff past `security-logging-reviewer` before it merges, however small the fix.

## Definition of done

- `npm run type-check` and the relevant tests are green.
- The pinning test fails without the change and passes with it.
- The done-when is met exactly, and nothing beyond it.
- Touched modules keep a current `@module` header.
- The PR names the bug it closes and the observable behaviour that changed. When
  that behaviour belongs to a user-facing feature, the Home task rows that lead to
  it are updated, or the PR says why none change (`docs/home-feature-list.md`).
